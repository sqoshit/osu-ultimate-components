(function (global) {
  "use strict";

  // Native ruleset viewing, adapted from ppy/osu MIT algorithms. Object time,
  // column, slider events and scroll control points come from the .osu chart.
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const modes = ["osu!", "osu!taiko", "osu!catch", "osu!mania"];
  const caches = new WeakMap();
  const color = (r, g, b, a = 1) => [r / 255, g / 255, b / 255, a];
  const palette = [color(248, 109, 149), color(100, 202, 250), color(170, 139, 255), color(255, 222, 120)];
  const white = color(240, 245, 255);
  const shade = color(14, 17, 28, 0.82);
  const faint = color(214, 220, 247, 0.15);
  const animationCaches = new WeakMap();

  function skinConfig(options) { return options.skinConfig || options.skinRuntime?.config || {}; }
  function configNumber(config, key, fallback) {
    const value = Number(config[key]);
    return Number.isFinite(value) ? value : fallback;
  }
  function configArray(config, key) {
    const value = config[key];
    return Array.isArray(value) ? value.map(Number) : typeof value === "string" ? value.split(",").map(Number) : [];
  }
  function rgbaSetting(value, fallback) {
    if (typeof value === "string" && /^#[a-f\d]{6}$/i.test(value)) return color(parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16));
    const parts = Array.isArray(value) ? value : typeof value === "string" ? value.split(",").map(Number) : null;
    return parts?.length >= 3 && parts.slice(0, 3).every(Number.isFinite) ? color(parts[0], parts[1], parts[2], Number.isFinite(parts[3]) ? parts[3] / 255 : 1) : fallback;
  }
  function normalizeImageKey(key) { return String(key || "").replace(/\\/g, "/").replace(/\.(png|jpe?g)$/i, "").replace(/@2x$/i, "").toLowerCase(); }

  function imageFrames(scene, name) {
    const images = scene.images || {}, key = normalizeImageKey(name);
    let cache = animationCaches.get(images);
    if (!cache) { cache = new Map(); animationCaches.set(images, cache); }
    if (!cache.has(key)) {
      const frames = [], separator = /^pippidon(?:idle|clear|kiai|fail)$/.test(key) ? "" : "-";
      for (let index = 0; index < 256 && images[`${key}${separator}${index}`]; index += 1) frames.push(`${key}${separator}${index}`);
      cache.set(key, frames);
    }
    return cache.get(key);
  }
  function imageFrame(scene, names, index = 0, loop = true) {
    for (const name of Array.isArray(names) ? names : [names]) {
      const key = normalizeImageKey(name);
      if (!key) continue;
      const frames = imageFrames(scene, key);
      if (frames.length) return frames[loop ? Math.max(0, Math.floor(index)) % frames.length : clamp(Math.floor(index), 0, frames.length - 1)];
      if (scene.images?.[key]) return key;
      // Shared standard sprites keep their camel-case runtime names.
      if (scene.images?.[name]) return name;
    }
    return null;
  }
  function imageKey(scene, names, time, frameRate = 0) {
    for (const name of Array.isArray(names) ? names : [names]) {
      const frames = imageFrames(scene, name);
      const key = imageFrame(scene, name, Math.max(0, time) * (frameRate > 0 ? frameRate : frames.length || 1) / 1000);
      if (key) return key;
    }
    return null;
  }
  function imageSize(scene, key, options, fallbackWidth = 64, fallbackHeight = 64) {
    const logical = options.skinRuntime?.logicalSize?.(key, 64, fallbackWidth, fallbackHeight);
    if (logical) return logical;
    const image = scene.images?.[key];
    return { width: Number(image?.naturalWidth) || fallbackWidth, height: Number(image?.naturalHeight) || fallbackHeight };
  }
  function sprite(scene, key, x, y, width, height, name, opacity = 1, settings = {}) {
    if (!key || !scene.images?.[key] || opacity <= 0 || width <= 0 || height <= 0) return false;
    const anchorY = settings.anchorY ?? 0.5;
    const originalTop = y - height * anchorY;
    const originalBottom = originalTop + height;
    const top = Math.max(originalTop, settings.clipTop ?? -Infinity);
    const bottom = Math.min(originalBottom, settings.clipBottom ?? Infinity);
    if (bottom <= top) return true;
    const v0 = (top - originalTop) / height, v1 = (bottom - originalTop) / height;
    const originalLeft = x - width * (settings.anchorX ?? 0.5), originalRight = originalLeft + width;
    const left = Math.max(originalLeft, settings.clipLeft ?? -Infinity), right = Math.min(originalRight, settings.clipRight ?? Infinity);
    if (right <= left) return true;
    const horizontalClip = settings.clipLeft !== undefined || settings.clipRight !== undefined;
    scene.primitives.push({ type: "sprite", image: key, x: horizontalClip ? (left + right) / 2 : x, y: (top + bottom) / 2,
      width: right - left, height: bottom - top, anchorX: horizontalClip ? 0.5 : settings.anchorX ?? 0.5, anchorY: 0.5,
      u0: horizontalClip && settings.flipX ? 1 - (right - originalLeft) / width : (left - originalLeft) / width,
      u1: horizontalClip && settings.flipX ? 1 - (left - originalLeft) / width : (right - originalLeft) / width,
      v0: settings.flipY ? 1 - v1 : v0, v1: settings.flipY ? 1 - v0 : v1,
      rotation: settings.rotation || 0, flipX: Boolean(settings.flipX), flipY: Boolean(settings.flipY),
      opacity: clamp(opacity, 0, 1), additive: Boolean(settings.additive), color: settings.tint || [1, 1, 1, 1], name });
    return true;
  }

  function intervalIndex(objects) {
    const sustained = objects.map((object, index) => ({ object, index })).filter(entry => Number(entry.object.endTime) > entry.object.time);
    const maxEnd = new Float64Array(Math.max(1, sustained.length * 4));
    function build(node, low, high) {
      if (low === high) return maxEnd[node] = Number(sustained[low].object.endTime);
      const mid = (low + high) >>> 1;
      return maxEnd[node] = Math.max(build(node * 2, low, mid), build(node * 2 + 1, mid + 1, high));
    }
    if (sustained.length) build(1, 0, sustained.length - 1);
    return { at(time) {
      const result = [];
      function find(node, low, high) {
        if (maxEnd[node] < time || sustained[low].object.time > time) return;
        if (low === high) { result.push(sustained[low].index); return; }
        const mid = (low + high) >>> 1;
        find(node * 2, low, mid); find(node * 2 + 1, mid + 1, high);
      }
      if (sustained.length) find(1, 0, sustained.length - 1);
      return result;
    } };
  }
  function visibleIndices(chart, runtime, time, limit, recent = 80) {
    const first = lowerBound(chart.hitObjects, time - recent);
    const result = runtime.sustained.at(time).filter(index => index < first);
    for (let index = first; index < limit; index += 1) result.push(index);
    return result;
  }

  class LegacyRandom {
    constructor(seed = 1337) { this.x = seed >>> 0; this.y = 842502087; this.z = 3579807591; this.w = 273326509; this.bitIndex = 32; this.bitBuffer = 0; }
    uint() { const t = (this.x ^ (this.x << 11)) >>> 0; this.x = this.y; this.y = this.z; this.z = this.w; return this.w = (this.w ^ (this.w >>> 19) ^ t ^ (t >>> 8)) >>> 0; }
    next() { return this.uint() & 0x7fffffff; }
    double() { return this.next() / 2147483648; }
    range(min, max) { return Math.trunc(min + this.double() * (max - min)); }
    bool() { if (this.bitIndex === 32) { this.bitBuffer = this.uint(); this.bitIndex = 1; return (this.bitBuffer & 1) === 1; } this.bitIndex += 1; this.bitBuffer >>>= 1; return (this.bitBuffer & 1) === 1; }
  }

  function lowerBound(objects, time, key = "time") {
    let low = 0; let high = objects.length;
    while (low < high) { const middle = (low + high) >>> 1; if (objects[middle][key] < time) low = middle + 1; else high = middle; }
    return low;
  }

  function commonBeatLength(chart, timing) {
    const end = (chart.hitObjects || []).reduce((end, object) => Math.max(end, Number(object.endTime) || Number(object.time) || 0), 0);
    const durations = new Map();
    for (let index = 0; index < timing.length; index += 1) {
      const point = timing[index];
      const next = Math.min(end, timing[index + 1]?.time ?? end);
      const duration = Math.max(0, next - Math.max(0, point.time));
      durations.set(point.beatLength, (durations.get(point.beatLength) || 0) + duration);
    }
    return Array.from(durations).sort((a, b) => b[1] - a[1])[0]?.[0] || timing[0]?.beatLength || 500;
  }

  function scrollObjectLimit(objects, scroll, maximumPosition) {
    let low = 0; let high = objects.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (scroll.at(objects[middle].time) <= maximumPosition) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function scrollTimeline(chart, rules) {
    const timing = rules.resolveTimingStates(chart.timingPoints);
    const referenceBeatLength = Number(chart.mode) === 3 ? commonBeatLength(chart, timing) : 500;
    const states = [];
    let cumulative = 0;
    let previousTime = 0;
    let velocity = 1;
    for (const point of timing) {
      cumulative += (point.time - previousTime) * velocity;
      velocity = Number(point.sliderVelocity) || 1;
      // Native scrolling combines the red-line BPM and inherited effect SV.
      // Mania normalizes against the most common BPM, as in osu!lazer.
      if (Number(chart.mode) === 1 || Number(chart.mode) === 3) velocity *= referenceBeatLength / point.beatLength;
      states.push({ time: point.time, cumulative, velocity });
      previousTime = point.time;
    }
    return { states, at(time) {
      const index = lowerBound(states, time + 1e-7) - 1;
      if (index < 0) return time;
      const state = states[index];
      return state.cumulative + (time - state.time) * state.velocity;
    } };
  }

  function juiceEvents(chart, object, rules) {
    const points = [{ time: object.time, progress: 0, kind: "fruit", edge: 0 }];
    for (const tick of rules.sliderTickEvents(object)) points.push({ time: tick.time, progress: tick.pathProgress, kind: "droplet" });
    const spans = Math.max(1, Number(object.repeats) || 1);
    const duration = (object.endTime - object.time) / spans;
    for (let edge = 1; edge <= spans; edge += 1) {
      // Slider tail reaches a real path endpoint, including reverse spans.
      points.push({ time: object.time + duration * edge, progress: edge % 2 ? 1 : 0, kind: "fruit", edge });
    }
    const lastTickTime = Math.max(object.time + (object.endTime - object.time) / 2, object.endTime - 36);
    points.push({ time: lastTickTime, progress: rules.sliderProgress(object, lastTickTime), kind: "lastTick" });
    points.sort((a, b) => a.time - b.time);
    const events = [];
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index];
      if (index) {
        const previous = points[index - 1];
        const gap = Math.trunc(point.time) - Math.trunc(previous.time);
        if (gap > 80) {
          let spacing = gap;
          while (spacing > 100) spacing /= 2;
          for (let delta = spacing; delta < gap && events.length < 200000; delta += spacing) {
            const progress = previous.progress + delta / gap * (point.progress - previous.progress);
            const position = rules.pointAlongPath(object.runtimePath, progress);
            events.push({ time: previous.time + delta, x: position.x, kind: "tiny", object });
          }
        }
      }
      if (point.kind !== "lastTick") events.push({ ...point, x: rules.pointAlongPath(object.runtimePath, point.progress).x, object });
    }
    return events;
  }

  function catchEvents(chart, rules, mods = new Set()) {
    const rng = new LegacyRandom(1337);
    const events = [];
    let lastPosition = null; let lastTime = 0;
    for (const object of chart.hitObjects) {
      if (object.kind === "slider") {
        lastPosition = Number(object.points?.at(-1)?.[0] ?? object.x);
        lastTime = object.time;
        for (const event of juiceEvents(chart, object, rules)) {
          if (event.kind === "tiny") event.x += clamp(rng.range(-20, 20), -event.x, 512 - event.x);
          else if (event.kind === "droplet") rng.next();
          event.x = clamp(event.x, 0, 512);
          events.push(event);
        }
      } else if (object.endTime > object.time && (object.kind === "spinner" || object.kind === "hold")) {
        let spacing = Math.fround(object.endTime - object.time);
        while (spacing > 100) spacing = Math.fround(spacing / 2);
        if (spacing > 0) for (let time = Math.trunc(object.time); time <= Math.trunc(object.endTime) && events.length < 200000; time = Math.fround(time + spacing)) {
          const x = Math.fround(rng.double() * 512);
          rng.next(); rng.next(); rng.next();
          events.push({ time, x, kind: "banana", object });
        }
      } else {
        let x = clamp(Number(object.x) || 0, 0, 512);
        if (mods.has("HR")) {
          if (lastPosition === null || lastPosition === 0 || object.time - lastTime > 1000) {
            lastPosition = x; lastTime = object.time;
          } else {
            const diff = x - lastPosition;
            const elapsed = Math.trunc(object.time - lastTime);
            if (diff === 0) {
              const right = rng.bool();
              const delta = Math.min(20, rng.range(0, Math.max(0, elapsed / 4)));
              if (right) x += x + delta <= 512 ? delta : -delta;
              else x += x - delta >= 0 ? -delta : delta;
            } else {
              if (Math.abs(diff) < Math.trunc(elapsed / 3)) {
                if ((diff > 0 && x + diff < 512) || (diff < 0 && x + diff > 0)) x += diff;
              }
              lastPosition = x; lastTime = object.time;
            }
          }
        }
        events.push({ time: object.time, x, kind: "fruit", object });
      }
    }
    return events.sort((a, b) => a.time - b.time);
  }

  function prepare(chart, rules, mods = new Set()) {
    let entries = caches.get(chart);
    if (!entries) { entries = new Map(); caches.set(chart, entries); }
    const modKey = mods.has("HR") ? "HR" : "NM";
    if (entries.has(modKey)) return entries.get(modKey);
    rules.prepareChart(chart);
    const mode = Number(chart.mode) || 0;
    const runtime = { mode, scroll: scrollTimeline(chart, rules), events: [], keys: clamp(Math.round(Number(chart.difficulty?.cs) || 4), 1, 18) };
    runtime.sustained = intervalIndex(chart.hitObjects);
    if (mode === 1) {
      runtime.events = taikoSoundEvents(chart, rules);
      runtime.comboEvents = chart.hitObjects.filter(object => object.kind !== "slider").map(object => ({ time: object.endTime, object })).sort((a,b) => a.time - b.time);
      runtime.clears = runtime.comboEvents.filter((event,index) => (index + 1) % 50 === 0 || event.object.kind === "spinner" || event.object.kind === "hold");
    }
    if (mode === 2) {
      runtime.events = catchEvents(chart, rules, mods);
      runtime.objectIndices = new Map(chart.hitObjects.map((object,index) => [object,index]));
    }
    entries.set(modKey, runtime);
    return runtime;
  }

  function capsule(scene, a, b, radius, rgba, name, opacity = 1, innerRadius = 0) {
    if (opacity <= 0 || radius <= 0) return;
    scene.primitives.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, radius, innerRadius, color: [rgba[0], rgba[1], rgba[2], rgba[3] * opacity], name });
  }
  function circle(scene, x, y, radius, rgba, name, opacity = 1) { capsule(scene, { x, y }, { x, y }, radius, rgba, name, opacity); }
  function ring(scene, x, y, radius, width, rgba, name, opacity = 1) { capsule(scene, { x, y }, { x, y }, radius, rgba, name, opacity, Math.max(0, radius - width)); }
  function bar(scene, x1, x2, y, thickness, rgba, name, opacity = 1) { capsule(scene, { x: x1 + thickness / 2, y }, { x: x2 - thickness / 2, y }, thickness / 2, rgba, name, opacity); }
  function box(scene, left, top, right, bottom, rgba, name, opacity = 1) {
    if (opacity <= 0 || right <= left || bottom <= top) return;
    scene.primitives.push({ type: "box", x1: left, y1: top, x2: right, y2: bottom, color: [rgba[0], rgba[1], rgba[2], rgba[3] * opacity], name });
  }
  function flatBar(scene, left, right, y, thickness, rgba, name, opacity = 1) {
    box(scene, left, y - thickness / 2, right, y + thickness / 2, rgba, name, opacity);
  }
  function hiddenAlpha(timeToHit, preempt, mods) {
    return mods.has("HD") ? clamp((timeToHit / Math.max(1, preempt) - 0.12) / 0.45, 0, 1) : 1;
  }

  function maniaConfiguration(options, keys) {
    const sections = skinConfig(options).mania;
    return Array.isArray(sections) ? sections.find(section => Number(section.keys) === keys) || {} : sections && Number(sections.keys) === keys ? sections : {};
  }

  function maniaColumnType(column, keys, config) {
    const special = configNumber(config, "specialstyle", 0);
    const split = configNumber(config, "splitstages", keys > 9 ? 1 : 0) !== 0;
    const stageKeys = split ? Math.ceil(keys / 2) : keys;
    const local = column % stageKeys;
    if (stageKeys % 2 && local === Math.floor(stageKeys / 2)) return "s";
    if (!(stageKeys % 2) && special === 1 && local === 0 || !(stageKeys % 2) && special === 2 && local === stageKeys - 1) return "s";
    return Math.min(local, stageKeys - 1 - local) % 2 ? "2" : "1";
  }

  function maniaLayout(keys, config) {
    const unit = 384 / 480;
    const widths = configArray(config, "columnwidth");
    const spacings = configArray(config, "columnspacing");
    const lines = configArray(config, "columnlinewidth");
    const split = configNumber(config, "splitstages", keys > 9 ? 1 : 0) !== 0;
    const stageKeys = split ? Math.ceil(keys / 2) : keys;
    const separation = configNumber(config, "stageseparation", 40) * unit;
    const columns = [];
    let width = 0;
    for (let column = 0; column < keys; column += 1) {
      if (column && split && column % stageKeys === 0) width += separation;
      const columnWidth = Math.max(1, Number.isFinite(widths[column]) ? widths[column] : 30) * unit;
      const lineWidth = Math.max(0, Number.isFinite(lines[column]) ? lines[column] : 2) * unit;
      columns.push({ left: width, width: columnWidth, lineWidth });
      width += columnWidth + lineWidth;
      if (column + 1 < keys) width += Math.max(0, Number.isFinite(spacings[column]) ? spacings[column] : 0) * unit;
    }
    const stageScale = Math.min(1, 440 / Math.max(1, width));
    width *= stageScale;
    const configuredLeft = Number(config.columnstart);
    const left = Number.isFinite(configuredLeft) ? clamp((configuredLeft - 64) * unit, 0, 512 - width) : (512 - width) / 2;
    columns.forEach(column => { column.left = left + column.left * stageScale; column.width *= stageScale; column.lineWidth *= stageScale; column.x = column.left + column.width / 2; });
    const hitPosition = clamp(configNumber(config, "hitposition", 402) * unit, 32, 366);
    const upsideDown = configNumber(config, "upsidedown", 0) === 1;
    return { columns, left, width, top: 0, bottom: 384, unit, target: upsideDown ? 384 - hitPosition : hitPosition, upsideDown, heightScale: (configNumber(config, "widthfornoteheightscale", Math.min(...columns.map(column => column.width / unit))) * unit) };
  }

  function maniaSpriteKey(scene, config, column, keys, suffix, time, isKey = false) {
    const type = maniaColumnType(column, keys, config);
    const setting = `${isKey ? "keyimage" : "noteimage"}${column}${suffix}`;
    const candidates = [config[setting], `mania-${isKey ? "key" : "note"}${type}${suffix}`];
    if (suffix === "h" || suffix === "t") candidates.push(config[`noteimage${column}`], `mania-note${type}`);
    if (suffix === "d") candidates.push(config[`keyimage${column}`], `mania-key${type}`);
    return imageKey(scene, candidates, time, 60);
  }

  function drawManiaHoldBody(scene, key, column, top, bottom, config, options, alpha, flipped) {
    if (bottom <= top) return;
    const image = imageSize(scene, key, options, column.width, 8);
    const tileHeight = Math.max(0.5, image.height / Math.max(1, image.width) * column.width);
    const bodyStyle = configNumber(config, `notebodystyle${column.index}`, configNumber(config, "notebodystyle", 1));
    if (!key) { box(scene, column.x - column.width * 0.3, top, column.x + column.width * 0.3, bottom, palette[column.index % 2], "mania-hold", alpha * 0.8); return; }
    if (bodyStyle === 0 || image.height <= 1) { sprite(scene, key, column.x, (top + bottom) / 2, column.width, bottom - top, "mania-hold", alpha, { flipY: flipped }); return; }
    // Tile from the requested end and crop only the edge tile. UVs retain the
    // original image proportions instead of stretching arrows/striped bodies.
    const fromBottom = bodyStyle === 2;
    for (let y = fromBottom ? bottom - tileHeight : top; fromBottom ? y > top - tileHeight : y < bottom; y += fromBottom ? -tileHeight : tileHeight) {
      sprite(scene, key, column.x, y + tileHeight / 2, column.width, tileHeight, "mania-hold", alpha, { flipY: flipped, clipTop: top, clipBottom: bottom });
    }
  }

  function renderMania(scene, chart, runtime, time, options, rules) {
    const keys = runtime.keys;
    const config = maniaConfiguration(options, keys);
    const layout = maniaLayout(keys, config);
    const { left, width, top, bottom, target, upsideDown } = layout;
    const direction = upsideDown ? -1 : 1;
    const clockRate = Math.max(0.05, Number(options.playbackRate) || (options.mods.has("DT") ? 1.5 : options.mods.has("HT") ? 0.75 : 1));
    const scrollSetting = clamp(Number(options.maniaScrollSpeed) || 24, 1, 40);
    // Same native speed -> time-range conversion as DrawableManiaRuleset.
    // Rate mods preserve apparent scroll speed in real time, while authored
    // timing/SV control points still affect distances inside the chart.
    const timeRange = 11485 / scrollSetting * clockRate;
    const scrollSpeed = (upsideDown ? bottom - target : target - top) / timeRange;
    const current = runtime.scroll.at(time);
    const limit = scrollObjectLimit(chart.hitObjects, runtime.scroll, current + timeRange + layout.heightScale / scrollSpeed);
    const indices = visibleIndices(chart, runtime, time - (options.replay?.window || 0), limit);
    const active = new Set();
    const heldColumns = new Set();
    const positions = [];
    const noteAnchor = upsideDown ? 0 : 1;
    const clipped = { clipTop: top, clipBottom: bottom };
    for (const index of indices) {
      const object = chart.hitObjects[index];
      const column = options.replay ? options.replay.column(object) : clamp(Math.floor((Number(object.x) || 0) * keys / 512), 0, keys - 1);
      const held = object.endTime > object.time && time >= object.time && time < object.endTime && (!options.replay || options.replay.held(object, time));
      if (held || time >= object.time && time < object.time + 70) active.add(column);
      if (held) heldColumns.add(column);
    }
    if (options.replay) { active.clear(); const bits = options.replay.sample(time)?.columns || 0; for (let i=0;i<keys;i++) if (bits & (1<<i)) active.add(i); }
    for (let index = 0; index < keys; index += 1) {
      const column = layout.columns[index]; column.index = index;
      box(scene, column.left, top, column.left + column.width, bottom, rgbaSetting(config[`colour${index + 1}`], shade), "mania-lane");
      if (column.lineWidth) box(scene, column.left + column.width, top, column.left + column.width + column.lineWidth, bottom, rgbaSetting(config.colourcolumnline, faint), "mania-column-line");
    }
    for (const side of ["left", "right"]) {
      const key = imageKey(scene, [config[`stage${side}`], `mania-stage-${side}`], time);
      if (key) {
        const size = imageSize(scene, key, options);
        sprite(scene, key, side === "left" ? left : left + width, bottom, size.width * layout.unit, size.height * layout.unit, `mania-stage-${side}`, 1, { anchorX: side === "left" ? 1 : 0, anchorY: 1, flipY: upsideDown });
      }
    }
    function receptors() {
      for (let index = 0; index < keys; index += 1) {
        const column = layout.columns[index];
        const pressed = active.has(index);
        const key = maniaSpriteKey(scene, config, index, keys, pressed ? "d" : "", time, true);
        const flip = upsideDown && configNumber(config, `keyflipwhenupsidedown${index}${pressed ? "d" : ""}`, configNumber(config, "keyflipwhenupsidedown", 1)) !== 0;
        if (key) {
          const size = imageSize(scene, key, options);
          const height = size.height / Math.max(1, size.width) * column.width;
          sprite(scene, key, column.x, upsideDown ? top : bottom, column.width, height, "mania-receptor", 1, { anchorY: upsideDown ? 0 : 1, flipY: flip });
        } else flatBar(scene, column.left + column.width * 0.05, column.left + column.width * 0.95, target + direction * 13, 10, pressed ? palette[index % 2] : faint, "mania-receptor");
        if (pressed) {
          const light = imageKey(scene, [config.stagelight, "mania-stage-light"], time, configNumber(config, "lightframepersecond", 60));
          if (light) { const size = imageSize(scene, light, options); sprite(scene, light, column.x, configNumber(config, "lightposition", 413) * layout.unit, column.width, size.height / Math.max(1, size.width) * column.width, "mania-key-glow", 1, { tint: rgbaSetting(config[`colourlight${index + 1}`], white), flipY: upsideDown }); }
          else box(scene, column.left, Math.min(target - direction * 30, target), column.left + column.width, Math.max(target - direction * 30, target), color(255, 240, 255, 0.25), "mania-key-glow");
        }
      }
    }
    if (configNumber(config, "keysundernotes", 0)) receptors();
    for (let cursor = indices.length - 1; cursor >= 0; cursor -= 1) {
      const object = chart.hitObjects[indices[cursor]];
      const endTime = Number(object.endTime) || object.time;
      const record = options.replay?.records.get(object);
      if (endTime < time && (!record || time > record.expire || record.hitTime !== null && record.hitTime <= time)) continue;
      if (endTime === object.time && record?.hitTime != null && record.hitTime <= time) continue;
      const columnIndex = options.replay ? options.replay.column(object) : clamp(Math.floor((Number(object.x) || 0) * keys / 512), 0, keys - 1);
      const column = layout.columns[columnIndex];
      const held = endTime > object.time && time >= object.time && time < endTime && (!options.replay || record?.hitTime != null && record.hitTime <= time && options.replay.held(object, time));
      const headY = target - direction * (runtime.scroll.at(object.time) - current) * scrollSpeed;
      const tailY = target - direction * (runtime.scroll.at(endTime) - current) * scrollSpeed;
      const alpha = held ? 1 : hiddenAlpha(object.time - time, timeRange, options.mods);
      const hold = endTime > object.time;
      const spriteKey = maniaSpriteKey(scene, config, columnIndex, keys, hold ? "h" : "", time);
      const size = imageSize(scene, spriteKey, options, column.width, 9);
      const height = layout.heightScale * size.height / Math.max(1, size.width);
      if (!held && (upsideDown ? headY > bottom : headY < top)) continue;
      const flipNote = suffix => upsideDown && configNumber(config, `noteflipwhenupsidedown${columnIndex}${suffix}`, configNumber(config, "noteflipwhenupsidedown", 1)) !== 0;
      if (hold) {
        const bodyKey = maniaSpriteKey(scene, config, columnIndex, keys, "l", time);
        const bodyTop = Math.max(top, Math.min(held ? target : headY, tailY));
        const bodyBottom = Math.min(bottom, Math.max(held ? target : headY, tailY));
        drawManiaHoldBody(scene, bodyKey, column, bodyTop, bodyBottom, config, options, alpha, flipNote("l"));
        const tailKey = maniaSpriteKey(scene, config, columnIndex, keys, "t", time);
        const tailSize = imageSize(scene, tailKey, options, column.width, 5);
        const tailHeight = layout.heightScale * tailSize.height / Math.max(1, tailSize.width);
        if (!sprite(scene, tailKey, column.x, tailY, column.width, tailHeight, "mania-tail", alpha, { ...clipped, anchorY: noteAnchor, flipY: flipNote("t") })) {
          if (tailY >= top && tailY <= bottom) flatBar(scene, column.left + column.width * 0.05, column.left + column.width * 0.95, tailY, 5, white, "mania-tail", alpha);
        }
      }
      const noteY = held ? target : headY;
      if (!sprite(scene, spriteKey, column.x, noteY, column.width, height, "mania-note", alpha, { ...clipped, anchorY: noteAnchor, flipY: flipNote(hold ? "h" : "") })) {
        if (noteY >= top && noteY <= bottom) flatBar(scene, column.left + column.width * 0.05, column.left + column.width * 0.95, noteY, 9, palette[columnIndex % 2], "mania-note", alpha);
      }
      positions.push({ column: columnIndex, headY, tailY, held });
    }
    const stageBottom = imageKey(scene, [config.stagebottom, "mania-stage-bottom"], time);
    if (stageBottom) { const size = imageSize(scene, stageBottom, options); sprite(scene, stageBottom, left + width / 2, upsideDown ? top : bottom, size.width * layout.unit, size.height * layout.unit, "mania-stage-bottom", 1, { anchorY: upsideDown ? 0 : 1, flipY: upsideDown }); }
    const hint = imageKey(scene, [config.stagehint, "mania-stage-hint"], time);
    if (hint) { const size = imageSize(scene, hint, options); sprite(scene, hint, left + width / 2, target, width, size.height * layout.unit, "mania-stage-hint", 1, { flipY: upsideDown }); }
    if (configNumber(config, "judgementline", hint ? 0 : 1)) flatBar(scene, left, left + width, target, 2, rgbaSetting(config.colourjudgementline, white), "mania-judgement-line");
    if (!configNumber(config, "keysundernotes", 0)) receptors();
    for (const index of active) {
      const column = layout.columns[index];
      const held = heldColumns.has(index);
      const light = imageKey(scene, [config[held ? "lightingl" : "lightingn"], held ? "lightingl" : "lightingn"], time, 60);
      if (light) {
        const size = imageSize(scene, light, options);
        const widths = configArray(config, held ? "lightinglwidth" : "lightingnwidth");
        const lightWidth = Number.isFinite(widths[index]) ? widths[index] * layout.unit : column.width;
        sprite(scene, light, column.x, target, lightWidth, size.height / Math.max(1, size.width) * lightWidth, "mania-hit-light", 1, { flipY: upsideDown });
      }
    }
    return { keys, activeKeys: Array.from(active), notePositions: positions, visibleNotes: positions.length, consideredObjects: indices.length, scrollSpeed: scrollSetting, timeRangeMs: timeRange, stageWidth: width, hitPosition: target, skinnedNotes: scene.primitives.filter(primitive => primitive.type === "sprite" && primitive.name === "mania-note").length };
  }
  function taikoSoundEvents(chart, rules) {
    const events = [];
      for (const object of chart.hitObjects) {
        if (object.kind === "slider") {
          const tickRate = Number(chart.difficulty.sliderTickRate) === 3 ? 3 : 4;
          const spacing = rules.timingStateAt(chart.timingPoints, object.time).beatLength / tickRate;
          for (let time = object.time; time < object.endTime + spacing / 2 && events.length < 200000; time += spacing) events.push({ time, kind: "sliderTick", hitSound: 0, object });
        } else if (object.kind === "spinner" || object.kind === "hold") {
          const od = clamp(Number(chart.difficulty.od) || 5, 0, 10);
          const perSecond = (od < 5 ? 3 + od * 0.4 : 5 + (od - 5) * 0.5) * 1.65;
          const count = Math.max(1, Math.trunc((object.endTime - object.time) / 1000 * perSecond));
          for (let index = 0; index < count && events.length < 200000; index += 1) events.push({ time: object.time + (object.endTime - object.time) * index / count, kind: "hit", hitSound: index % 2 ? 2 : 0, object });
        } else events.push({ time: object.time, kind: "hit", hitSound: object.hitSound || 0, object });
      }
    return events.sort((a,b) => a.time - b.time);
  }

  function taikoOverlay(scene, strong, time, beat, combo) {
    // Circle overlay animation ignores AnimationFramerate: it follows the beat
    // after 50 combo and doubles its rate after 150, like the legacy client.
    const multiplier = combo >= 150 ? 2 : combo >= 50 ? 1 : 0;
    const frame = multiplier ? (Math.floor(Math.abs(time - beat.anchorTime) * multiplier / beat.beatLength) % 2 === 0 ? 1 : 0) : 0;
    return imageFrame(scene, strong ? ["taikobigcircleoverlay", "taikohitcircleoverlay"] : "taikohitcircleoverlay", frame, false);
  }
  function drawTaikoNote(scene, options, strong, rim, x, y, radius, alpha, overlayKey, flying = false) {
    const baseKey = imageFrame(scene, strong ? ["taikobigcircle", "taikohitcircleclap", "taikohitcircle"] : "taikohitcircle");
    const tint = rim ? color(68, 141, 171) : color(235, 69, 44);
    const name = flying ? "taiko-flying-note" : rim ? "taiko-kat" : "taiko-don";
    if (baseKey) {
      const size = imageSize(scene, baseKey, options, 128, 128);
      sprite(scene, baseKey, x, y, size.width * radius / 64, size.height * radius / 64, name, alpha, { tint });
      if (overlayKey) { const overlay = imageSize(scene, overlayKey, options, 128, 128); sprite(scene, overlayKey, x, y, overlay.width * radius / 64, overlay.height * radius / 64, flying ? "taiko-flying-overlay" : "taiko-note-overlay", alpha); }
    } else {
      circle(scene, x, y, radius + 2, white, flying ? "taiko-flying-border" : "taiko-note-border", alpha);
      circle(scene, x, y, radius, tint, name, alpha);
      circle(scene, x - radius * .3, y - radius * .1, radius * .09, shade, "taiko-eye", alpha);
      circle(scene, x + radius * .3, y - radius * .1, radius * .09, shade, "taiko-eye", alpha);
    }
  }
  function renderTaiko(scene, chart, runtime, time, options, rules) {
    const hitEvents = options.replay?.hits || runtime.events;
    const target = 88, centerY = 178, laneHeight = 86, laneTop = centerY - laneHeight / 2, drumWidth = 66;
    const legacyScale = laneHeight / 200;
    const clockRate = Math.max(0.05, Number(options.playbackRate) || (options.mods.has("DT") ? 1.5 : options.mods.has("HT") ? .75 : 1));
    const speed = 0.28 * (Number(chart.difficulty.sliderMultiplier) || 1.4) * 1.4 / clockRate;
    const config = skinConfig(options), rate = configNumber(config, "animationFramerate", 0);
    const beat = rules.timingStateAt(chart.timingPoints, time), kiai = Boolean(beat.kiai);
    const combo = options.replay ? options.replay.progress(time).combo : lowerBound(runtime.comboEvents, time + 1e-7);
    const clear = options.replay ? null : runtime.clears[lowerBound(runtime.clears, time + 1e-7) - 1];
    const clearAge = clear ? time - clear.time : Infinity;
    const clearFrames = [0,1,2,3,4,5,6,5,6,5,4,3,2,1,0];
    const clearing = clearAge >= 0 && clearAge < clearFrames.length * 100;
    const mascotState = clearing ? "clear" : kiai ? "kiai" : "idle";
    const mascotFrame = clearing ? clearFrames[Math.floor(clearAge / 100)] : Math.max(0, Math.floor((time - beat.anchorTime) / beat.beatLength));
    const mascot = imageFrame(scene, ["pippidon" + mascotState,"pippidonidle"], mascotFrame, !clearing);

    // Seamless skin scroller above the drum lane. Crop UVs as well as bounds;
    // only visible tiles are submitted, regardless of playback time.
    const scroller = imageKey(scene, "taiko-slider", time, rate);
    if (scroller) {
      const size = imageSize(scene, scroller, options, 776, 162);
      const width = Math.max(32, size.width * legacyScale * 1.4), height = size.height * legacyScale * 1.4;
      const offset = ((time * .1 * legacyScale) % width + width) % width;
      for (let x = -offset; x < 512; x += width) sprite(scene, scroller, x, laneTop, width, height, "taiko-scroller", 1, { anchorX:0,anchorY:1,clipLeft:0,clipRight:512 });
    }
    const laneKey = imageKey(scene, "taiko-bar-right", time, rate);
    const modern = config.version === "latest" || Number(config.version) >= 2.1;
    const laneLeft = modern ? 0 : drumWidth;
    if (!sprite(scene, laneKey, laneLeft, centerY, 512 - laneLeft, laneHeight, "taiko-lane", 1, { anchorX:0 })) box(scene, 0, laneTop, 512, laneTop + laneHeight, shade, "taiko-lane");
    if (kiai) sprite(scene, imageKey(scene,"taiko-bar-right-glow",time,rate),laneLeft,centerY,512-laneLeft,laneHeight,"taiko-lane-kiai",.75 + .25 * Math.cos((time-beat.anchorTime) / beat.beatLength * Math.PI * 2),{anchorX:0});
    const recentStart = lowerBound(hitEvents, time - 800 * clockRate), recentEnd = lowerBound(hitEvents, time + 1e-7);
    const lastHit = hitEvents[recentEnd - 1], lastAge = lastHit ? (time - lastHit.time) / clockRate : Infinity;
    if (kiai) {
      const glow = imageFrame(scene,"taiko-glow"),size = imageSize(scene,glow,options,232,232);
      const expand = 1 + .2 * (1 - clamp(lastAge / 80,0,1)) ** 2;
      sprite(scene,glow,target,centerY,size.width*legacyScale*.8*expand,size.height*legacyScale*.8*expand,"taiko-kiai-glow",.8,{tint:color(255,228,0)});
    }
    const targetKey = imageFrame(scene,["taikobigcircle","taikohitcircle"]);
    if (!sprite(scene,targetKey,target,centerY,58,58,"taiko-target",.22)) ring(scene,target,centerY,29,3,white,"taiko-target",.5);
    const approach = imageFrame(scene,["approachcircle","approachCircle"]);
    if (approach) { const size=imageSize(scene,approach,options,126,126);sprite(scene,approach,target,centerY,size.width*legacyScale*.83,size.height*legacyScale*.83,"taiko-target-border",.47); }
    const drum = imageFrame(scene,"taiko-bar-left");
    if (drum) sprite(scene,drum,0,centerY,drumWidth,laneHeight,"taiko-drum",1,{anchorX:0});
    else { box(scene,0,laneTop,drumWidth,laneTop+laneHeight,shade,"taiko-drum");circle(scene,drumWidth/2,centerY,24,color(90,60,48),"taiko-drum-face");ring(scene,drumWidth/2,centerY,25,3,white,"taiko-drum-border"); }
    if (clearing) {
      const flower = imageKey(scene,"taiko-flower-group",clear.time,1),size=imageSize(scene,flower,options);
      const alpha = Math.min(1,clearAge/100) * (1 - clamp((clearAge - 800) / 700,0,1));
      sprite(scene,flower,8,laneTop+8,size.width*legacyScale*.6*(.6+.4*clamp(clearAge/250,0,1)),size.height*legacyScale*.6,"taiko-comboburst",alpha,{anchorX:0,anchorY:1});
    }
    if (mascot) { const size=imageSize(scene,mascot,options,365,335);sprite(scene,mascot,0,laneTop+8,size.width*legacyScale*.6,size.height*legacyScale*.6,"taiko-mascot",1,{anchorX:0,anchorY:1}); }

    const current = runtime.scroll.at(time);
    let don=0,kat=0,rolls=0,swells=0,flyingNotes=0,hitEffects=0;
    const limit=scrollObjectLimit(chart.hitObjects,runtime.scroll,current+(545-target)/speed);
    const indices=visibleIndices(chart,runtime,time,limit,0);
    for (const timestamp of rules.beatSubdivisionTimes(chart.timingPoints,time,time+2200,1)) {
      const x=target+(runtime.scroll.at(timestamp)-current)*speed;
      if(x>target && x<512) {
        const barline=imageFrame(scene,"taiko-barline");
        if(barline){const size=imageSize(scene,barline,options,3,175);sprite(scene,barline,x,centerY,size.width*legacyScale,size.height*legacyScale,"taiko-beatline",.5);}
        else capsule(scene,{x,y:centerY-40},{x,y:centerY+40},.7,faint,"taiko-beatline");
      }
    }
    for (let cursor=indices.length-1;cursor>=0;cursor-=1) {
      const object=chart.hitObjects[indices[cursor]],strong=Boolean(Number(object.hitSound)&4),rim=Boolean(Number(object.hitSound)&10),radius=strong?26:20;
      const x=target+(runtime.scroll.at(object.time)-current)*speed;
      const tailX=target+(runtime.scroll.at(object.endTime)-current)*speed;
      if (x>545 || (tailX<target-45 && object.endTime<time)) continue;
      const active=time>=object.time && time<=object.endTime;
      const alpha=hiddenAlpha(object.time-time,1300,options.mods);
      if (object.kind === "slider") {
        if (object.endTime <= time) continue;
        const rollStart = clamp(x, target, 540), rollEnd = clamp(tailX, target, 540);
        const rollKey = imageKey(scene, "taiko-roll-middle", 0);
        const endKey = imageKey(scene, "taiko-roll-end", 0);
        const headKey = imageKey(scene, strong ? ["taikobigcircle", "taikohitcircle"] : "taikohitcircle", 0);
        const headOverlay = taikoOverlay(scene, strong, time, beat, combo);
        const rollTint = color(252, 83, 6);
        if (!sprite(scene, rollKey, (rollStart + rollEnd) / 2, centerY, rollEnd - rollStart, radius * 2, "taiko-drumroll", active ? 1 : alpha, { tint: rollTint })) capsule(scene, { x: rollStart, y: centerY }, { x: rollEnd, y: centerY }, radius, rollTint, "taiko-drumroll", active ? 1 : alpha);
        if (endKey && tailX < 545) { const size = imageSize(scene, endKey, options, 64, 128); sprite(scene, endKey, tailX, centerY, size.width * radius / 64, size.height * radius / 64, "taiko-roll-tail", active ? 1 : alpha, { anchorX: 0, tint: rollTint }); }
        if (headKey) { const size = imageSize(scene, headKey, options, 118, 118); sprite(scene, headKey, rollStart, centerY, size.width * radius / 64, size.height * radius / 64, "taiko-roll-head", active ? 1 : alpha, { tint: rollTint }); }
        else ring(scene, rollStart, centerY, radius, 3, white, "taiko-roll-head", active ? 1 : alpha);
        if (headOverlay) { const size = imageSize(scene, headOverlay, options, 118, 118); sprite(scene, headOverlay, rollStart, centerY, size.width * radius / 64, size.height * radius / 64, "taiko-note-overlay", active ? 1 : alpha); }
        rolls += 1;
      } else if (object.kind === "spinner" || object.kind === "hold") {
        if (object.endTime <= time) continue;
        const position = active ? target : x;
        const progress = active ? clamp((time - object.time) / Math.max(1, object.endTime - object.time), 0, 1) : 0;
        const spinnerKey = imageKey(scene, "spinner-circle", 0);
        if (spinnerKey) { const size = imageSize(scene, spinnerKey, options, 128, 128); sprite(scene, spinnerKey, position, centerY, size.width * 0.6, size.height * 0.6, "taiko-swell", 1, { rotation: -progress * Math.PI * 12 }); }
        else { ring(scene, position, centerY, 39, 7, color(247, 158, 64), "taiko-swell"); circle(scene, position, centerY, 22 + Math.sin(progress * Math.PI * 20) * 2, palette[3], "taiko-swell-center"); }
        const approachKey = imageKey(scene, "spinner-approachcircle", 0);
        if (approachKey) { const size = imageSize(scene, approachKey, options, 128, 128); sprite(scene, approachKey, position, centerY, size.width * (1 - progress) * 0.6, size.height * (1 - progress) * 0.6, "taiko-swell-approach"); }
        swells += 1;
      } else if (object.time >= time || options.replay && time < (options.replay.records.get(object)?.hitTime ?? object.time + options.replay.window)) {
        drawTaikoNote(scene,options,strong,rim,x,centerY,radius,alpha,taikoOverlay(scene,strong,time,beat,combo));
        if (rim) kat+=1;else don+=1;
      }
    }
    // Notes already hit belong to a separate, bounded lifetime window. Their
    // position and alpha are pure functions of map time, including after seek.
    for (let index=recentStart;index<recentEnd;index+=1) {
      const event=hitEvents[index],object=event.object,age=(time-event.time)/clockRate;
      const strong=Boolean(Number(event.hitSound)&4),rim=Boolean(Number(event.hitSound)&10);
      if (object.kind === "circle" && age>0 && age<800) {
        const rise=clamp(age/300,0,1),fall=clamp((age-300)/600,0,1);
        const y=age<=300?centerY-laneHeight*(1-(1-rise)**2):centerY-laneHeight+3*laneHeight*fall**2;
        const scale=1-.2*(1-(1-clamp(age/600,0,1))**2);
        drawTaikoNote(scene,options,strong,rim,target,y,(strong?26:20)*scale,1-age/800,taikoOverlay(scene,strong,time,beat,combo),true);
        flyingNotes+=1;
      }
      if (age<250) {
        const key=imageFrame(scene,rim?"taiko-drum-outer":"taiko-drum-inner"),size=imageSize(scene,key,options,90,200);
        const opacity=age<80?1-(1-age/80)**2:age<180?1:1-(age-180)/70;
        const side=event.side ?? (strong?2:index%2);
        // Outer-rim artwork is the right half; inner artwork is the left half.
        // Mirror the rim on the left and the centre on the right, as osu! does.
        // The panel uses a 180 x 200 drum coordinate space; its compressed
        // horizontal scale must also apply to the flashes, before UV clipping.
        const drumScaleX=drumWidth/180;
        const x=modern?0:(rim?8:18)*drumScaleX,y=laneTop+(modern?0:(rim?23:31)*legacyScale);
        if(side!==1)sprite(scene,key,x,y,size.width*drumScaleX,size.height*legacyScale,"taiko-drum-flash",opacity,{anchorX:0,anchorY:0,flipX:rim,clipLeft:0,clipRight:drumWidth/2,clipTop:laneTop,clipBottom:laneTop+laneHeight});
        if(side!==0)sprite(scene,key,drumWidth-x,y,size.width*drumScaleX,size.height*legacyScale,"taiko-drum-flash",opacity,{anchorX:1,anchorY:0,flipX:!rim,clipLeft:drumWidth/2,clipRight:drumWidth,clipTop:laneTop,clipBottom:laneTop+laneHeight});
      }
      if (age>0 && age<300 && object.kind === "circle") {
        const own=options.skinRuntime?.manifest?.assets?.modeImages || {};
        const ownNormal=Object.keys(own).some(key=>/^taiko-hit300(?:-\d+)?$/.test(key));
        const ownStrong=Object.keys(own).some(key=>/^taiko-hit300k(?:-\d+)?$/.test(key));
        const hitNames=event.result === 100 || event.result === 50 ? ["taiko-hit100"] : strong && (!ownNormal || ownStrong)?["taiko-hit300k","taiko-hit300"]:["taiko-hit300"];
        const frameRate=rate>0?rate:Math.max(1,imageFrames(scene,hitNames[0]).length);
        const hit=imageFrame(scene,hitNames,age*frameRate/1000,false),size=imageSize(scene,hit,options,192,192);
        const scale=age<96?.6+.5*age/96:age<144?1.1-.2*(age-96)/48:age<168?.9+.1*(age-144)/24:1;
        const opacity=age<120?age/120:1-(age-120)/180;
        if(!sprite(scene,hit,target,centerY,size.width*legacyScale*scale,size.height*legacyScale*scale,"taiko-judgement",opacity)) ring(scene,target,centerY,32+age*.07,2.5,rim?palette[1]:palette[0],"taiko-hit",opacity);
        hitEffects+=1;
      }
      if (event.kind === "sliderTick" && age>=0 && age<120) {
        const tick=imageFrame(scene,["sliderscorepoint","sliderScorePoint"]),size=imageSize(scene,tick,options,16,16);
        sprite(scene,tick,target,centerY,size.width*legacyScale,size.height*legacyScale,"taiko-roll-hit",1-age/120);
        ring(scene,target,centerY,24+age*.12,2,palette[3],"taiko-roll-pulse",1-age/120);
        hitEffects+=1;
      }
    }
    return {don,kat,rolls,swells,combo,flyingNotes,hitEffects,mascotState,mascotFrame:mascot,kiai,consideredObjects:indices.length+recentEnd-recentStart,skinnedNotes:scene.primitives.filter(p=>p.type==="sprite" && (p.name==="taiko-kat" || p.name==="taiko-don")).length};
  }

  function prepareCatchVisuals(runtime, cs, rules) {
    if (runtime.catchCs === cs) return;
    runtime.catchCs = cs;
    const halfWidth = 106.75 * rules.circleRadius(cs) / 64;
    let direction = 0, excess = halfWidth, combo = 0;
    runtime.movement = runtime.events.filter(event => event.kind !== "tiny");
    runtime.plate = runtime.events.filter(event => event.kind === "fruit");
    for (let i = 0; i < runtime.movement.length; i += 1) {
      const current = runtime.movement[i], next = runtime.movement[i + 1];
      // Nested slider fruits share their parent object's visual representation.
      current.visualIndex = runtime.objectIndices.get(current.object) || 0;
      if (current.kind !== "banana") combo += 1;
      current.combo = combo;
      current.direction = next && next.x !== current.x ? Math.sign(next.x - current.x) : runtime.movement[i-1]?.direction || 1;
      current.hyperdash = false;
    }
    // Banana showers do not participate in native hyperdash generation.
    const hyperObjects = runtime.movement.filter(event => event.kind !== "banana");
    for (let i = 0; i < hyperObjects.length - 1; i += 1) {
      const current = hyperObjects[i], next = hyperObjects[i + 1];
      const nextDirection = next.x > current.x ? 1 : -1;
      const interval = Math.trunc(next.time) - Math.trunc(current.time) - 1000 / 60 / 4;
      const distance = Math.abs(next.x - current.x) - (direction === nextDirection ? excess : halfWidth);
      const remaining = interval - distance;
      current.hyperdash = remaining < 0;
      excess = current.hyperdash ? halfWidth : clamp(remaining, 0, halfWidth);
      direction = nextDirection;
    }
    let groupStart = 0, previousObject = null;
    for (let i = 0; i < runtime.plate.length; i += 1) {
      const event = runtime.plate[i];
      if (event.object !== previousObject && event.object.newCombo) groupStart = i;
      event.plateStart = groupStart;
      event.plateLevel = i - groupStart;
      previousObject = event.object;
    }
  }

  function catcherAt(events, time) {
    if (!events.length) return { x: 256, dash: false, hyperdash: false, direction: 1, moving: false };
    const nextIndex = lowerBound(events, time);
    const next = events[Math.min(events.length - 1, nextIndex)];
    const previous = nextIndex ? events[nextIndex - 1] : { time: 0, x: 256, direction: 1 };
    const duration = Math.max(1, next.time - previous.time);
    const distance = Math.abs(next.x - previous.x);
    const hyperdash = Boolean(previous.hyperdash) && time < next.time;
    const dash = !hyperdash && distance / duration > 0.5;
    const travel = Math.min(duration, distance / (hyperdash ? Math.max(1, distance / duration) : dash ? 1 : 0.5));
    const start = next.time - Math.max(1, travel);
    const amount = clamp((time - start) / Math.max(1, travel), 0, 1);
    return { x: previous.x + (next.x - previous.x) * amount, dash, hyperdash,
      direction: distance ? Math.sign(next.x - previous.x) : previous.direction || 1,
      moving: distance > 0 && time >= start && time < next.time };
  }

  function catchColour(config, name, fallback) {
    const value = config.catch?.[name.toLowerCase()] ?? config.catch?.[name] ?? config[name];
    const rgba = rgbaSetting(value, fallback);
    // Legacy catch colour settings use RGB; the client supplies effect opacity.
    return [rgba[0], rgba[1], rgba[2], 1];
  }

  function catchSpriteKeys(scene, event) {
    if (event.kind === "banana") return [imageKey(scene, ["fruit-bananas", "fruit-banana"], 0), imageKey(scene, ["fruit-bananas-overlay", "fruit-banana-overlay"], 0)];
    if (event.kind !== "fruit") return [imageKey(scene, "fruit-drop", 0), imageKey(scene, "fruit-drop-overlay", 0)];
    const type = ["pear", "grapes", "apple", "orange"][(event.visualIndex || 0) % 4];
    return [imageKey(scene, ["fruit-"+type, "fruit-apple", "fruit-pear", "fruit-grapes", "fruit-orange"], 0), imageKey(scene, "fruit-"+type+"-overlay", 0)];
  }

  function renderCatch(scene, chart, runtime, time, options, rules) {
    const target = 326, preempt = rules.approachPreempt(options.ar);
    const radius = rules.circleRadius(options.cs), objectScale = radius / 64;
    prepareCatchVisuals(runtime, options.cs, rules);
    const config = skinConfig(options);
    const comboColors = Array.isArray(config.comboColors) && config.comboColors.length ? config.comboColors.map(value => rgbaSetting(value, white)) : palette;
    const eventColour = event => event.kind === "banana" ? color(255, 240, 0) : comboColors[((Number(event.object.comboColor) || 0) % comboColors.length + comboColors.length) % comboColors.length];
    const start = lowerBound(runtime.events, time);
    const end = lowerBound(runtime.events, time + preempt + 1e-7);
    let fruits = 0, droplets = 0, bananas = 0, hitEffects = 0;
    function drawObject(event, x, y, scale, alpha, name, rotation = 0) {
      const [key, overlay] = catchSpriteKeys(scene, event);
      const tint = eventColour(event);
      const settings = { tint, rotation, clipTop: -48, clipBottom: 430 };
      if (key) {
        const size = imageSize(scene, key, options, 128, 128);
        const fit = Math.min(1, 160 / Math.max(size.width, size.height));
        if (event.hyperdash && name !== "catch-plate-fruit") sprite(scene, key, x, y, size.width * fit * scale * 1.2, size.height * fit * scale * 1.2, "catch-hyper-fruit", alpha * .7, { ...settings, tint: catchColour(config, "hyperdashfruit", catchColour(config, "hyperdash", color(255,0,0))), additive: true });
        sprite(scene, key, x, y, size.width * fit * scale, size.height * fit * scale, name, alpha, settings);
        if (overlay) { const size = imageSize(scene, overlay, options, 128, 128); const fit = Math.min(1,160 / Math.max(size.width,size.height)); sprite(scene, overlay, x, y, size.width * fit * scale, size.height * fit * scale, "catch-fruit-overlay", alpha, { ...settings, tint: [1,1,1,1] }); }
      } else circle(scene, x, y, 64 * scale, tint, name, alpha);
    }
    // Kiai lighting is behind incoming notes, using the skin's actual PNG.
    const kiai = Boolean(rules.timingStateAt(chart.timingPoints, time).kiai);
    const lighting = imageKey(scene, "lighting", 0);
    if (kiai && lighting) {
      const timing = rules.timingStateAt(chart.timingPoints, time);
      const pulse = 1 - ((time - timing.anchorTime) % timing.beatLength + timing.beatLength) % timing.beatLength / timing.beatLength;
      for (let i = start; i < end; i += 1) {
        const event = runtime.events[i];
        if (event.kind !== "fruit") continue;
        const size = imageSize(scene, lighting, options, 100, 100);
        sprite(scene, lighting, event.x, target, size.width * objectScale, size.height * objectScale, "catch-kiai-light", .22 + .35 * pulse, { tint: eventColour(event), additive: true });
      }
    }
    for (let i = end - 1; i >= start; i -= 1) {
      const event = runtime.events[i], y = target - (event.time - time) / preempt * 384;
      const alpha = hiddenAlpha(event.time - time, preempt, options.mods);
      const random = ((Math.imul(Math.trunc(event.time) || 1, 1103515245) >>> 0) / 4294967296);
      if (event.kind === "banana") {
        const progress = clamp(1 - (event.time - time) / preempt, 0, 1);
        drawObject(event,event.x,y,objectScale * (.6 + 1.6 * random * (1-progress)),alpha,"catch-banana",(random-.5)*Math.PI * 2 * (1-progress)); bananas += 1;
      } else if (event.kind === "fruit") { drawObject(event,event.x,y,objectScale,alpha,"catch-fruit",(random-.5)*40*Math.PI/180); fruits += 1; }
      else { drawObject(event,event.x,y,objectScale * (event.kind === "tiny" ? .4 : .8),alpha,event.kind === "tiny" ? "catch-tiny-droplet" : "catch-droplet"); droplets += 1; }
    }
    bar(scene, 0, 512, target + 1, 1, faint, "catch-floor");
    const positionAt = options.replay ? options.replay.catcher : time => catcherAt(runtime.movement, time);
    const catcher = positionAt(time);
    const lastIndex = lowerBound(runtime.movement, time + 1e-7) - 1;
    const last = runtime.movement[lastIndex];
    const catcherKiai = last ? Boolean(rules.timingStateAt(chart.timingPoints, last.time).kiai) : false;
    const catcherKey = imageKey(scene, catcherKiai ? ["fruit-catcher-kiai", "fruit-catcher-idle", "fruit-ryuuta"] : ["fruit-catcher-idle", "fruit-ryuuta"], time, configNumber(config,"animationFramerate",0));
    const catcherScale = objectScale * .7;
    function drawCatcher(at, opacity, name, tint) {
      if (!catcherKey) return;
      const size = imageSize(scene, catcherKey, options, 302, 196);
      sprite(scene, catcherKey, at.x, target - 16 * catcherScale, size.width * catcherScale, size.height * catcherScale, name, opacity, { anchorY:0, flipX:at.direction < 0, tint });
    }
    if (catcher.moving && (catcher.dash || catcher.hyperdash)) {
      for (let age = 30; age <= 180; age += 30) {
        const at = positionAt(time-age);
        if (!at.moving) continue;
        drawCatcher(at,(1-age/210)*.22,"catch-dash-trail",catcher.hyperdash ? catchColour(config,"hyperdashafterimage",catchColour(config,"hyperdash",color(255,0,0))) : [1,1,1,1]);
      }
    }
    if (catcherKey) drawCatcher(catcher,1,"catch-catcher",catcher.hyperdash ? catchColour(config,"hyperdash",color(255,0,0)) : [1,1,1,1]);
    else flatBar(scene, catcher.x - 106.75*objectScale, catcher.x + 106.75*objectScale, target+4, 8, white, "catch-catcher");
    // Caught fruits retain their own textures at half of the falling note scale.
    const plateEnd = lowerBound(runtime.plate,time+1e-7);
    if (plateEnd) {
      const latest = runtime.plate[plateEnd-1];
      for (let i = latest.plateStart; i < plateEnd; i += 1) {
        const event = runtime.plate[i];
        if (options.replay && !options.replay.caught(event)) continue;
        const y = target - 6 - event.plateLevel * Math.max(2,5*objectScale);
        if (y < -48) break; // physically outside the visible gameplay area.
        drawObject(event,catcher.x + Math.sin(event.visualIndex*2.399)*radius*.2,y,objectScale*.5,1,"catch-plate-fruit");
      }
    }
    // Actual default legacy explosion PNGs: additive, 300/700ms lifetimes.
    const recentStart = lowerBound(runtime.movement,time-700);
    for (let i = recentStart; i <= lastIndex; i += 1) {
      const event = runtime.movement[i], age = time-event.time;
      if (age < 0 || age >= 700 || options.replay && !options.replay.caught(event)) continue;
      const tint = eventColour(event), at = positionAt(event.time);
      const x = catcher.x + clamp(event.x-at.x,-radius*.9,radius*.9);
      if (event.kind !== "droplet" && age < 300) {
        const size = imageSize(scene,"catch-explosion1",options,42,73);
        const ease = 1-(1-clamp(age/160,0,1))**2;
        const scale = clamp((event.combo||1)/200,.35,1.125);
        sprite(scene,"catch-explosion1",x,target,size.width * objectScale * (1+(16*scale-1)*ease),size.height * objectScale * (.9+.2*ease),"catch-hit-beam",1-age/300,{tint,rotation:-Math.PI/2,anchorX:0,additive:true});
      }
      const size = imageSize(scene,"catch-explosion2",options,39,105);
      sprite(scene,"catch-explosion2",x,target,size.width*objectScale*.9,size.height*objectScale*(1+.3*(1-(1-clamp(age/500,0,1))**2)),"catch-hit-glow",1-age/700,{tint,rotation:-Math.PI/2,anchorX:0,additive:true});
      hitEffects += 1;
    }
    return { fruits,droplets,bananas,consideredObjects:end-start,catcherX:catcher.x,catcherDash:catcher.dash,catcherHyperdash:catcher.hyperdash,catcherState:catcherKiai?"kiai":"idle",hitEffects,skinnedObjects:scene.primitives.filter(p=>p.type==="sprite").length };
  }
  function render(scene, chart, time, options, rules = global.OsuLazerRules) {
    const runtime = prepare(chart, rules, options.mods);
    if (runtime.mode === 1) return renderTaiko(scene, chart, runtime, time, options, rules);
    if (runtime.mode === 2) return renderCatch(scene, chart, runtime, time, options, rules);
    if (runtime.mode === 3) return renderMania(scene, chart, runtime, time, options, rules);
    return null;
  }

  function soundEvents(chart, rules = global.OsuLazerRules) {
    const runtime = prepare(chart, rules);
    const events = [];
    if (runtime.mode === 2) {
      for (const event of runtime.events) if (event.kind !== "tiny") {
        events.push({ time: event.time, kind: event.kind === "droplet" ? "sliderTick" : "hit", hitSound: event.object.edgeSounds?.[event.edge] ?? event.object.hitSound ?? 0, edgeSet: event.object.edgeSets?.[event.edge] || "", object: event.object });
      }
    } else if (runtime.mode === 1) {
      return runtime.events;
    } else if (runtime.mode === 3) {
      for (const object of chart.hitObjects) {
        events.push({ time: object.time, kind: "hit", hitSound: object.hitSound || 0, object });
        if (object.endTime > object.time) events.push({ time: object.endTime, kind: "hit", hitSound: object.hitSound || 0, object });
      }
    }
    return events.sort((a, b) => a.time - b.time);
  }

  const api = Object.freeze({ modes, prepare, render, soundEvents, catchEvents, juiceEvents, catcherAt, LegacyRandom, scrollTimeline, commonBeatLength, maniaConfiguration, maniaLayout, maniaColumnType });
  global.VipRulesetViewer = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);







