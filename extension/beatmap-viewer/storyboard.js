/* Legacy osu! storyboard timelines. Authored map assets are supplied by the viewer. */
(function (global) {
  "use strict";

  const layers = ["Background", "Fail", "Pass", "Foreground", "Overlay"];
  const anchors = {
    TopLeft: [0, 0], TopCentre: [0.5, 0], TopRight: [1, 0],
    CentreLeft: [0, 0.5], Centre: [0.5, 0.5], CentreRight: [1, 0.5],
    BottomLeft: [0, 1], BottomCentre: [0.5, 1], BottomRight: [1, 1],
  };
  const legacyAnchors = ["TopLeft", "Centre", "CentreLeft", "TopRight", "BottomCentre", "TopCentre", "Custom", "CentreRight", "BottomLeft", "BottomRight"];
  const channels = { F: ["alpha"], M: ["x", "y"], MX: ["x"], MY: ["y"], S: ["sx"], V: ["sx", "sy"], R: ["angle"], C: ["r", "g", "b"] };
  const parameters = { A: "additive", H: "flipX", V: "flipY" };
  const maxSprites = 16000, maxCommands = 240000;
  const maxFrames = 2048;
  const finite = (value, fallback = 0) => value !== "" && Number.isFinite(Number(value)) ? Number(value) : fallback;
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  const keyOf = path => String(path || "").replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").toLowerCase();
  const assetPattern = /\.(?:png|jpe?g|webp|gif|bmp)$/i;
  const samplePattern = /\.(?:wav|ogg|mp3)$/i;

  function extract(text) {
    let section = "", result = [];
    for (const line of String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("//")) continue;
      if (/^\[\w+\]$/.test(trimmed)) {
        section = trimmed;
        if (["[General]", "[Variables]", "[Events]"].includes(section)) result.push(section);
      } else if (section === "[Variables]" || section === "[Events]"
        || (section === "[General]" && /^(?:WidescreenStoryboard|UseSkinSprites)\s*:/i.test(trimmed))) result.push(line);
    }
    return result.join("\n");
  }

  function fields(line) {
    const values = [];
    let value = "", quote = false;
    for (const character of line) {
      if (character === '"') quote = !quote;
      else if (character === "," && !quote) { values.push(value.trim()); value = ""; }
      else value += character;
    }
    values.push(value.trim());
    return values;
  }

  function framePath(path, index) {
    return path.replace(/(\.[^./]+)$/, `${index}$1`);
  }

  function animationPath(sprite, time) {
    const frame = Math.max(0, Math.floor((time - sprite.start) / sprite.delay));
    return framePath(sprite.path, sprite.once ? Math.min(frame, sprite.count - 1) : frame % sprite.count);
  }

  function parse(text) {
    const sprites = [], samples = [], assets = new Set();
    const variables = new Map();
    let section = "", sprite = null, group = null, order = 0, wide;
    for (const raw of String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith("//")) continue;
      if (/^\[\w+\]$/.test(trimmed)) { section = trimmed; sprite = group = null; continue; }
      if (section === "[Variables]") {
        const match = /^(\$[\w]+)\s*=(.*)$/.exec(trimmed);
        if (match && match[2].length <= 8192) variables.set(match[1], match[2].trim());
        continue;
      }
      if (section === "[General]") {
        const match = /^WidescreenStoryboard\s*:\s*([01])$/i.exec(trimmed);
        if (match) wide = match[1] === "1";
        continue;
      }
      if (section !== "[Events]" || raw.length > 32768 || order >= maxCommands || sprites.length >= maxSprites) continue;
      const depth = /^[\s_]*/.exec(raw)[0].length;
      const line = raw.slice(depth).replace(/\$[\w]+/g, name => variables.get(name) ?? name);
      if (line.length > 32768) continue;
      const args = fields(line);
      const [kind, a, b, c, d, e] = args;
      if (!depth) {
        sprite = group = null;
        if (kind === "Sample" || kind === "5") {
          const path = keyOf(c), layer = layers.includes(b) ? b : layers[Number(b)];
          if (layer && samplePattern.test(path) && assets.size < 4096 && samples.length < 4096) {
            samples.push({ time: finite(a), layer, path, volume: clamp(finite(d, 100) / 100, 0, 1) });
            assets.add(path);
          }
          continue;
        }
        const animation = kind === "Animation" || kind === "6";
        if (kind !== "Sprite" && kind !== "4" && !animation) continue;
        const layer = layers.includes(a) ? a : layers[Number(a)];
        const path = keyOf(c);
        if (!layer || !assetPattern.test(path)) continue;
        const anchor = Object.hasOwn(anchors, b) ? anchors[b] : anchors[legacyAnchors[Number(b)]] || anchors.TopLeft;
        const count = animation ? clamp(Math.trunc(finite(args[6], 1)), 1, maxFrames) : 0;
        sprite = { layer, anchor, path, x: finite(d), y: finite(e), count, delay: Math.max(1, finite(args[7], 100)), once: args[8] === "LoopOnce" || args[8] === "1", commands: [], groups: [] };
        sprites.push(sprite);
        if (count) for (let i = 0; i < count && assets.size < 4096; i++) assets.add(framePath(path, i));
        else if (assets.size < 4096) assets.add(path);
        continue;
      }
      if (!sprite) continue;
      if (depth === 1) group = null;
      if (kind === "L" && depth === 1) {
        group = { start: finite(a), count: Math.max(1, Math.trunc(finite(b, 1))), commands: [] };
        sprite.groups.push(group);
        continue;
      }
      if (kind === "T" && depth === 1) {
        group = { type: a, start: finite(b, -Infinity), end: finite(c, Infinity), commands: [] };
        sprite.groups.push(group);
        continue;
      }
      if (depth > 1 && !group) continue;
      const keys = kind === "P" ? [parameters[d]] : channels[kind];
      if (!keys?.[0] || b === undefined || d === undefined) continue;
      const start = finite(b), end = Math.max(start, finite(c, start));
      const from = kind === "P" ? [1] : keys.map((_, i) => finite(args[4 + i]));
      const to = kind === "P" ? [Number(start === end)] : keys.map((_, i) => finite(args[4 + keys.length + i], from[i]));
      const list = group?.commands || sprite.commands;
      // Repeated values in legacy shorthand extend the command by its duration.
      const repeats = kind === "P" ? 1 : Math.max(1, Math.ceil((args.length - 4) / keys.length) - 1);
      for (let repeat = 0; repeat < repeats && order < maxCommands; repeat++) {
        const offset = repeat * (end - start);
        const first = repeat === 0 ? from : keys.map((_, i) => finite(args[4 + repeat * keys.length + i], to[i]));
        const last = repeat === 0 ? to : keys.map((_, i) => finite(args[4 + (repeat + 1) * keys.length + i], first[i]));
        list.push({ start: start + offset, end: end + offset, kind, keys, from: first, to: last, easing: finite(a), order: order++ });
      }
    }
    return { sprites, samples, assets: [...assets], wide };
  }

  function bounce(t) {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t - 1.5 / d) ** 2 + 0.75;
    if (t < 2.5 / d) return n * (t - 2.25 / d) ** 2 + 0.9375;
    return n * (t - 2.625 / d) ** 2 + 0.984375;
  }

  function ease(kind, time) {
    const t = clamp(time, 0, 1);
    if (t === 0 || t === 1 || kind === 0) return t;
    if (kind === 1) return 1 - (1 - t) ** 2;
    if (kind === 2) return t ** 2;
    const both = (inside, outside) => t < 0.5 ? inside(2 * t) / 2 : (outside(2 * t - 1) + 1) / 2;
    if (kind >= 3 && kind <= 14) {
      const power = 2 + Math.floor((kind - 3) / 3), direction = (kind - 3) % 3;
      const inside = x => x ** power, outside = x => 1 - (1 - x) ** power;
      return direction === 0 ? inside(t) : direction === 1 ? outside(t) : both(inside, outside);
    }
    const elastic = (x, cycles = 1) => 1 - 2 ** (-10 * x) * Math.cos(x * (2 * Math.PI / 0.3) * cycles);
    const back = x => x * x * (2.70158 * x - 1.70158);
    switch (kind) {
      case 15: return 1 - Math.cos(t * Math.PI / 2);
      case 16: return Math.sin(t * Math.PI / 2);
      case 17: return (1 - Math.cos(t * Math.PI)) / 2;
      case 18: return 2 ** (10 * (t - 1));
      case 19: return 1 - 2 ** (-10 * t);
      case 20: return both(x => 2 ** (10 * (x - 1)), x => 1 - 2 ** (-10 * x));
      case 21: return 1 - Math.sqrt(1 - t * t);
      case 22: return Math.sqrt(1 - (1 - t) ** 2);
      case 23: return both(x => 1 - Math.sqrt(1 - x * x), x => Math.sqrt(1 - (1 - x) ** 2));
      case 24: return 1 - elastic(1 - t);
      case 25: return elastic(t);
      case 26: return elastic(t, 0.5);
      case 27: return elastic(t, 0.25);
      case 28: return both(x => 1 - elastic(1 - x), elastic);
      case 29: return back(t);
      case 30: return 1 - back(1 - t);
      case 31: return both(back, x => 1 - back(1 - x));
      case 32: return 1 - bounce(1 - t);
      case 33: return bounce(t);
      case 34: return both(x => 1 - bounce(1 - x), bounce);
      default: return t;
    }
  }

  const defaults = { sx: 1, sy: 1, angle: 0, alpha: 1, r: 255, g: 255, b: 255, additive: 0, flipX: 0, flipY: 0 };
  const paramKeys = new Set(Object.values(parameters));

  function upperBound(list, time, accessor = item => item.start) {
    let lo = 0, hi = list.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (accessor(list[mid]) <= time) lo = mid + 1; else hi = mid; }
    return lo;
  }

  function compileTracks(commands) {
    const tracks = Object.create(null);
    for (const command of commands) {
      const { keys, start, end, easing, order } = command;
      keys.forEach((key, i) => (tracks[key] ||= []).push({ start, end, easing, order, from: command.from[i], to: command.to[i] }));
      if (command.kind === "S") (tracks.sy ||= []).push({ start, end, easing, order, from: command.from[0], to: command.to[0] });
    }
    for (const track of Object.values(tracks)) track.sort((a, b) => a.start - b.start || a.order - b.order);
    return tracks;
  }

  function matchTrigger(type, event) {
    if (type === event.type) return true;
    if (event.type !== "HitSound") return false;
    const match = /^HitSound(All|Normal|Soft|Drum)?(All|Normal|Soft|Drum)?(Whistle|Clap|Finish)?(\d+)?$/i.exec(type);
    if (!match) return false;
    let [, bank, addition, sound, index] = match.map(value => value?.toLowerCase());
    if (bank && !addition && sound) { addition = bank; bank = null; }
    const bits = { whistle: 2, finish: 4, clap: 8 };
    return (!bank || bank === "all" || bank === event.bank) && (!addition || addition === "all" || addition === event.addition)
      && (!sound || Boolean(bits[sound] & event.bits)) && (!index || Number(index) === event.index);
  }

  function compile(sources, transitions = []) {
    const sprites = [], samples = [];
    const triggers = transitions.slice().sort((a,b) => a.time - b.time);
    let triggerBudget = maxCommands, triggerSearchBudget = 1000000;
    let wide = false;
    for (const [sourceIndex, source] of (sources || []).entries()) {
      const parsed = parse(source.text);
      if (parsed.wide !== undefined) wide = parsed.wide;
      for (const sample of parsed.samples) if (source.assets?.[sample.path]) {
        samples.push({ ...sample, url: source.assets[sample.path], key: `storyboard/${sourceIndex}/${sample.path}`, kind: "storyboardSample" });
      }
      for (const sprite of parsed.sprites) {
        const direct = sprite.commands.slice();
        const loops = [];
        for (const group of sprite.groups) {
          if (!group.commands.length) continue;
          if (group.type) {
            for (let i = upperBound(triggers, group.start - 1e-7, event => event.time); i < triggers.length && triggerBudget > 0 && triggerSearchBudget > 0; i++) {
              const event = triggers[i];
              if (event.time > group.end) break;
              triggerSearchBudget--;
              if (matchTrigger(group.type, event)) for (const command of group.commands) {
                if (triggerBudget-- <= 0) break;
                direct.push({ ...command, start: event.time + command.start, end: event.time + command.end });
              }
            }
          } else {
            const duration = group.commands.reduce((latest, command) => Math.max(latest, command.end), 0);
            loops.push({ ...group, duration, tracks: compileTracks(group.commands) });
          }
        }
        const tracks = compileTracks(direct);
        let start = Infinity, end = -Infinity;
        for (const command of direct) { start = Math.min(start, command.start); end = Math.max(end, command.end); }
        for (const loop of loops) {
          for (const command of loop.commands) start = Math.min(start, loop.start + command.start);
          end = Math.max(end, loop.start + loop.duration * loop.count);
        }
        if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
        sprites.push({ ...sprite, tracks, loops, start, end, assets: source.assets || {}, index: sprites.length });
      }
    }
    return { sprites: sprites.sort((a,b) => a.start - b.start), samples, wide };
  }

  function evaluate(sprite, time) {
    if (time < sprite.start || time > sprite.end) return null;
    const values = { ...defaults, x: sprite.x, y: sprite.y };
    for (const key of Object.keys(values)) {
      let selected, selectedOffset = 0, earliest, earliestTime = Infinity;
      function scan(track, offset) {
        if (!track?.length) return;
        if (track[0].start + offset < earliestTime) { earliest = track[0]; earliestTime = track[0].start + offset; }
        const n = upperBound(track, time - offset);
        if (!n) return;
        const command = track[n - 1], at = command.start + offset;
        const previousAt = selected ? selected.start + selectedOffset : -Infinity;
        if (at > previousAt || (at === previousAt && command.order >= selected.order)) { selected = command; selectedOffset = offset; }
      }
      scan(sprite.tracks[key], 0);
      for (const loop of sprite.loops) {
        const track = loop.tracks[key];
        if (!track?.length) continue;
        const first = loop.start + track[0].start;
        const repetition = loop.duration > 0 ? clamp(Math.floor((time - first) / loop.duration), 0, loop.count - 1) : 0;
        if (first < earliestTime) { earliest = track[0]; earliestTime = first; }
        scan(track, loop.start + repetition * loop.duration);
      }
      if (selected) {
        const local = time - selectedOffset;
        values[key] = local >= selected.end ? selected.to : paramKeys.has(key) ? selected.from
          : selected.from + (selected.to - selected.from) * ease(selected.easing, (local - selected.start) / (selected.end - selected.start));
      } else if (earliest && !paramKeys.has(key)) values[key] = earliest.from;
    }
    values.path = sprite.count ? animationPath(sprite, time) : sprite.path;
    return values;
  }

  function create(background, foreground, onAssetReady) {
    const canvases = [background, foreground];
    const contexts = canvases.map(canvas => canvas.getContext("2d"));
    let model = { sprites: [] }, active = [], next = 0, previous = -Infinity, generation = 0, painted = false, frame = 0;
    const images = new Map(), tinted = new Map();
    function imageFor(url) {
      if (!url) return null;
      const existing = images.get(url);
      if (existing) { existing.frame = frame; return existing.image; }
      if (images.size >= 192) {
        let evicted = false;
        for (const [key, asset] of images) if (asset.frame < frame - 1) {
          images.delete(key);
          evicted = true;
          break;
        }
        if (!evicted) return null;
      }
      const image = new Image(), token = generation;
      image.decoding = "async";
      image.onload = () => { if (token === generation) onAssetReady(); };
      image.src = url;
      images.set(url, { image, frame });
      return image;
    }
    function tint(image, r, g, b) {
      const colour = [r, g, b].map(n => clamp(Math.round(n), 0, 255));
      if (colour.every(n => n === 255)) return image;
      const key = `${image.src}|${colour.join(",")}`;
      if (tinted.has(key)) return tinted.get(key);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = `rgb(${colour.join(",")})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (tinted.size >= 12) tinted.delete(tinted.keys().next().value);
      tinted.set(key, canvas);
      return canvas;
    }
    function clear() {
      if (!painted) return;
      contexts.forEach((ctx, i) => ctx.clearRect(0, 0, canvases[i].width, canvases[i].height));
      painted = false;
    }
    function set(sources, transitions) {
      generation++;
      clear(); images.clear(); tinted.clear();
      model = compile(sources, transitions);
      if (!model.sprites.length) for (const canvas of canvases) { canvas.width = 1; canvas.height = 1; }
      active = []; next = 0; previous = -Infinity;
    }
    function draw(time, view, enabled, passing = true) {
      if (!enabled || !model.sprites.length) { clear(); return; }
      frame++;
      if (time < previous) { active = []; next = 0; }
      previous = time;
      const kept = active.filter(sprite => sprite.end >= time);
      let changed = kept.length !== active.length;
      while (next < model.sprites.length && model.sprites[next].start <= time) {
        const sprite = model.sprites[next++];
        if (sprite.end >= time) { kept.push(sprite); changed = true; }
      }
      active = kept;
      if (changed) active.sort((a,b) => layers.indexOf(a.layer) - layers.indexOf(b.layer) || a.index - b.index);
      for (let i = next; i < model.sprites.length && i < next + 8 && model.sprites[i].start <= time + 500; i++) {
        const sprite = model.sprites[i];
        imageFor(sprite.assets[sprite.count ? framePath(sprite.path, 0) : sprite.path]);
      }
      if (!active.length) { clear(); return; }
      const width = Math.round(view.width * view.dpr), height = Math.round(view.height * view.dpr);
      const scale = view.scale * view.dpr;
      for (let i = 0; i < contexts.length; i++) {
        const canvas = canvases[i], ctx = contexts[i];
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, view.x * view.dpr - 64 * scale, view.y * view.dpr - 48 * scale);
        ctx.beginPath();
        const worldWidth = model.wide ? 480 * 16 / 9 : 640;
        ctx.rect((640 - worldWidth) / 2, 0, worldWidth, 480);
        ctx.clip();
      }
      painted = true;
      for (const sprite of active) {
        if ((sprite.layer === "Pass" && !passing) || (sprite.layer === "Fail" && passing)) continue;
        const value = evaluate(sprite, time);
        if (!value || value.alpha <= 0 || !value.sx || !value.sy) continue;
        const image = imageFor(sprite.assets[value.path]);
        if (sprite.count > 1) {
          imageFor(sprite.assets[animationPath(sprite, Math.min(sprite.end, time + sprite.delay))]);
        }
        if (!image?.complete || !image.naturalWidth) continue;
        const ctx = contexts[Number(sprite.layer === "Overlay")];
        ctx.save();
        ctx.globalAlpha = clamp(value.alpha, 0, 1);
        ctx.globalCompositeOperation = value.additive ? "lighter" : "source-over";
        ctx.translate(value.x, value.y);
        ctx.rotate(value.angle);
        ctx.scale(value.sx * (value.flipX ? -1 : 1), value.sy * (value.flipY ? -1 : 1));
        const [x, y] = sprite.anchor, w = image.naturalWidth, h = image.naturalHeight;
        ctx.drawImage(tint(image, value.r, value.g, value.b), -x * w, -y * h, w, h);
        ctx.restore();
      }
      contexts.forEach(ctx => ctx.restore());
    }
    const usesBackground = url => !!url && model.sprites.some(sprite => sprite.assets[sprite.path] === url);
    return { set, draw, usesBackground, samples: () => model.samples || [] };
  }

  const api = { extract, parse, compile, evaluate, create, upperBound };
  global.VipStoryboard = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(globalThis);
