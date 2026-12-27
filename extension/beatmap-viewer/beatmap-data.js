/* Local osu! archive adapter. Full chart and media stay inside this extension frame. */
(function (global) {
  "use strict";
  const mirrors = global.VipOszMirrors || (typeof require === "function" ? require("./osz-mirrors.js") : null);
  const {fetchBytes, validateZip, safePath, LIMITS} = mirrors;
  const MIME = { wav: "audio/wav", ogg: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", bmp: "image/bmp", mp4: "video/mp4", webm: "video/webm", avi: "video/x-msvideo", osu: "text/plain" };
  const nativeFetch = typeof global.fetch === "function" ? global.fetch.bind(global) : null;
  const storyboard = global.VipStoryboard || (typeof require === "function" ? require("./storyboard.js") : null);
  const maps = new Map(), charts = new Map(), skins = new Map(), controllers = new Set(), objectUrls = new Set();
  let sequence = 0, disposed = false, committedMapsetId = null;
  const finite = (value, fallback = 0) => Number.isFinite(Number(value)) && value !== "" && value !== null && value !== undefined ? Number(value) : fallback;
  const integer = (value, fallback = 0) => Math.trunc(finite(value, fallback));
  const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  const positiveId = (value) => /^\d{1,12}$/.test(String(value || "")) && Number(value) > 0 ? String(Number(value)) : null;
  const abortError = () => new DOMException("Завантаження скасовано", "AbortError");
  function checkAbort(signal) { if (disposed || signal?.aborted) throw abortError(); }
  function sections(text) {
    const result = Object.create(null); let current = "";
    for (let line of String(text).replace(/^\uFEFF/, "").split(/\r?\n/)) {
      line = line.trim(); if (!line || line.startsWith("//")) continue;
      if (/^\[.+\]$/.test(line)) { current = line.slice(1, -1); result[current] ||= []; }
      else if (current) result[current].push(line);
    }
    return result;
  }
  function keyValues(lines) {
    const result = Object.create(null);
    for (const line of lines || []) { const index = line.indexOf(":"); if (index >= 0) result[line.slice(0, index).trim()] = line.slice(index + 1).trim(); }
    return result;
  }
  function csv(line) {
    const fields = []; let field = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const character = line[i];
      if (character === '"') { if (quoted && line[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted; }
      else if (character === "," && !quoted) { fields.push(field.trim()); field = ""; }
      else field += character;
    }
    fields.push(field.trim()); return fields;
  }
  function sampleBank(value) {
    const name = String(value ?? "normal").trim().toLowerCase();
    return name === "2" || name === "soft" ? "soft" : name === "3" || name === "drum" ? "drum" : "normal";
  }
  function sampleTimeline(points) {
    const output = [];
    for (let index = 0; index < points.length;) {
      const time = points[index].time; let end = index + 1;
      while (end < points.length && points[end].time === time) end++;
      const group = points.slice(index, end);
      // Legacy decoder: green sample points override red regardless of file order.
      const greens = group.filter(point => !point.uninherited);
      const point = greens.length ? greens[greens.length - 1] : group[0];
      output.push({ time, sampleSet: sampleBank(point.sampleSet), sampleIndex: Math.max(0, integer(point.sampleIndex)), volume: clamp(point.volume, 0, 100) / 100 });
      index = end;
    }
    return output;
  }
  function parseTiming(lines, defaultBank = "normal", defaultVolume = 100, offset = 0) {
    const points = [];
    (lines || []).forEach((line, sourceIndex) => {
      const parts = line.split(","); if (parts.length < 2) return;
      const time = Number(parts[0]) + offset, beatLength = Number(parts[1]);
      if (!Number.isFinite(time)) return;
      const uninherited = integer(parts[6], 1) === 1, effects = integer(parts[7]);
      // Inherited NaN is a supported legacy switch: SV=1 and no slider ticks.
      // Keep a JSON-safe null plus the explicit flag, rather than dropping it.
      const tickless = /^nan$/i.test(parts[1].trim());
      if (tickless && uninherited) throw new Error("NaN is invalid in an uninherited timing point");
      if (!Number.isFinite(beatLength) && !tickless) return;
      points.push({ time, beatLength: tickless ? null : beatLength, generateTicks: !tickless, meter: Math.max(1, integer(parts[2], 4)), sampleSet: integer(parts[3], { normal: 1, soft: 2, drum: 3 }[sampleBank(defaultBank)]), sampleIndex: integer(parts[4]), volume: clamp(integer(parts[5], defaultVolume), 0, 100), uninherited, effects, sourceIndex, kiai: !!(effects & 1), omitFirstBarLine: !!(effects & 8), bpm: uninherited ? 60000 / clamp(beatLength, 6, 60000) : null, sliderVelocity: !uninherited && beatLength < 0 ? clamp(100 / -beatLength, .1, 10) : 1 });
    });
    return points.sort((a, b) => a.time - b.time || a.sourceIndex - b.sourceIndex);
  }
  function timingStates(points) {
    const firstRed = points.find(point => point.uninherited);
    let beatLength = firstRed ? clamp(firstRed.beatLength, 6, 60000) : 1000, sliderVelocity = 1, generateTicks = true, meter = firstRed?.meter || 4, anchorTime = firstRed?.time || 0, redIndex = null, greenIndex = null;
    const output = [];
    for (let i = 0; i < points.length;) {
      const time = points[i].time; let end = i + 1;
      while (end < points.length && points[end].time === time) end++;
      const group = points.slice(i, end), red = group.find(point => point.uninherited), greens = group.filter(point => !point.uninherited);
      if (red) { beatLength = clamp(red.beatLength, 6, 60000); meter = red.meter; anchorTime = time; redIndex = red.sourceIndex; sliderVelocity = 1; generateTicks = true; greenIndex = null; }
      if (greens.length) { const green = greens[greens.length - 1]; sliderVelocity = green.beatLength < 0 ? clamp(100 / -green.beatLength, .1, 10) : 1; generateTicks = green.generateTicks !== false; greenIndex = green.sourceIndex; }
      const adjustedBeatLength = beatLength * clamp(Math.fround(100 / sliderVelocity), 10, 1000) / 100;
      output.push({ time, beatLength, adjustedBeatLength, bpm: 60000 / beatLength, meter, sliderVelocity, generateTicks, anchorTime, redIndex, greenIndex }); i = end;
    }
    return output;
  }
  function timingAt(states, time) {
    let low = 0, high = states.length;
    while (low < high) { const middle = (low + high) >>> 1; if (states[middle].time <= time) low = middle + 1; else high = middle; }
    const beatLength = states[0]?.beatLength || 1000;
    return states[low - 1] || { beatLength, adjustedBeatLength: beatLength, sliderVelocity: 1 };
  }
  function parseObjects(lines, states, multiplier, offset = 0, formatVersion = 14, mode = 0) {
    // ConvertHitObjectParser decodes float32 before clamping legacy heads.
    // Path anchors may lie outside the playfield and must remain unclamped.
    const coordinate = (raw, head = false) => {
      const value = Number(raw);
      const decoded = Math.fround(value);
      if (!Number.isFinite(decoded) || Math.abs(decoded) > 131072) return null;
      const bounded = head ? clamp(decoded, 0, 512) : decoded;
      return formatVersion >= 128 ? bounded : Math.trunc(bounded);
    };
    const objects = []; let comboNumber = 0, comboColor = -1;
    for (const line of lines || []) {
      if (objects.length >= LIMITS.objects) throw new Error("Мапа містить забагато об’єктів");
      const parts = line.split(","); if (parts.length < 5) continue;
      const numeric = parts.slice(0, 5).map(Number); if (!numeric.every(Number.isFinite)) continue;
      const [rawX, rawY, rawTime, rawType, rawHitSound] = numeric;
      const x = coordinate(rawX, true), y = coordinate(rawY, true);
      if (x === null || y === null) continue;
      const time = rawTime + offset, type = Math.trunc(rawType), hitSound = Math.trunc(rawHitSound);
      const newCombo = !!(type & 4) || !objects.length, comboOffset = (type >> 4) & 7;
      if (newCombo) { comboColor += 1 + comboOffset; comboNumber = 1; } else comboNumber++;
      const object = { x, y, time, endTime: time, rawType: type, type, hitSound, newCombo, comboOffset, comboNumber, comboColor };
      if (type & 1) { object.kind = "circle"; object.hitSample = String(parts[5] || "").slice(0, 512); }
      else if ((type & 2) && parts.length >= 8) {
        const path = parts[5].split("|"), points = [];
        for (const raw of path.slice(1)) { const pair = raw.split(":").map(value => coordinate(value)); if (pair.length === 2 && pair.every(value => value !== null)) points.push(pair); }
        if (points.length > 4096) throw new Error("Забагато контрольних точок слайдера");
        const repeats = clamp(integer(parts[6], 1), 1, 128), pixelLength = clamp(finite(parts[7]), 0, 1000000);
        const timing = timingAt(states, time), spanDuration = pixelLength * timing.adjustedBeatLength / (100 * multiplier);
        Object.assign(object, { kind: "slider", curveType: path[0] || "B", points, repeats, pixelLength, spanDuration, endTime: time + spanDuration * repeats, sliderVelocity: timing.sliderVelocity, edgeSounds: (parts[8] ? parts[8].split("|").slice(0, 129).map(value => integer(value)) : []), edgeSets: (parts[9] ? parts[9].split("|").slice(0, 129) : []), hitSample: String(parts[10] || "").slice(0, 512) });
      } else if ((type & 8) && parts.length >= 6) Object.assign(object, { kind: "spinner", endTime: Math.max(time, finite(parts[5], rawTime) + offset), hitSample: String(parts[6] || "").slice(0, 512) });
      else if ((type & 128) && parts.length >= 6) {
        const separator = parts[5].indexOf(":");
        Object.assign(object, { kind: "hold", endTime: Math.max(time, finite(separator < 0 ? parts[5] : parts[5].slice(0, separator), rawTime) + offset), hitSample: separator < 0 ? "" : parts[5].slice(separator + 1, separator + 513) });
      } else continue;
      if (mode === 0) {
        // Legacy decoding forces circles/sliders after a spinner into a new
        // combo. Offset bits only apply to explicitly flagged new combos.
        const circleOrSlider = object.kind === "circle" || object.kind === "slider";
        object.newCombo = circleOrSlider ? !!(type & 4) || !objects.length || objects.at(-1).kind === "spinner" : !!(type & 4);
        object.comboOffset = circleOrSlider && (type & 4) ? (type >> 4) & 7 : 0;
      }
      objects.push(object);
    }
    objects.sort((a, b) => a.time - b.time);
    if (mode === 0) assignOsuCombos(objects);
    return objects;
  }
  function assignOsuCombos(objects, breaks = []) {
    // osu! combo colours ignore spinner new-combo flags. Recompute after
    // stable sorting, preserving forced boundaries from decode order.
    const orderedBreaks = [...breaks].sort((a, b) => a.endTime - b.endTime);
    let number = 0, color = -1, previous = null, breakIndex = 0;
    for (const object of objects) {
      while (breakIndex < orderedBreaks.length && orderedBreaks[breakIndex].endTime < object.time) {
        object.newCombo = true; breakIndex++;
      }
      if (object.kind !== "spinner" && (object.newCombo || !previous || previous.kind === "spinner")) {
        object.newCombo = true; number = 1; color += 1 + object.comboOffset;
      } else number++;
      object.comboNumber = number; object.comboColor = color; previous = object;
    }
  }
  function parseOsu(text, fallbackId = "local") {
    if (!/^\s*osu file format v\d+\s*$/im.test(String(text).slice(0, 1024))) throw new Error("Файл не є .osu мапою");
    const groups = sections(text);
    if (!groups.Metadata || !groups.HitObjects) throw new Error("У .osu відсутні Metadata або HitObjects");
    const general = keyValues(groups.General), editor = keyValues(groups.Editor), metadata = keyValues(groups.Metadata), rawDifficulty = keyValues(groups.Difficulty);
    const mode = integer(general.Mode); if (mode < 0 || mode > 3) throw new Error("Невідомий режим osu!");
    const od = finite(rawDifficulty.OverallDifficulty, 5), difficulty = { hp: finite(rawDifficulty.HPDrainRate, 5), cs: finite(rawDifficulty.CircleSize, 5), od, ar: finite(rawDifficulty.ApproachRate, od), sliderMultiplier: clamp(finite(rawDifficulty.SliderMultiplier, 1.4), .4, 3.6), sliderTickRate: clamp(finite(rawDifficulty.SliderTickRate, 1), .5, 8) };
    const formatVersion = integer(String(text).match(/osu file format v(\d+)/i)?.[1], 14), legacyOffset = formatVersion < 5 ? 24 : 0;
    const sampleVolume = clamp(integer(general.SampleVolume, 100), 0, 100);
    const timingPoints = parseTiming(groups.TimingPoints, general.SampleSet, sampleVolume, legacyOffset), resolved = timingStates(timingPoints), hitObjects = parseObjects(groups.HitObjects, resolved, difficulty.sliderMultiplier, legacyOffset, formatVersion, mode);
    let durationMs = 1200; for (const object of hitObjects) durationMs = Math.max(durationMs, object.endTime + 1200);
    const colors = [];
    for (const line of groups.Colours || []) { if (!/^combo\d+\s*:/i.test(line)) continue; const channels = line.slice(line.indexOf(":") + 1).split(",").slice(0, 3).map(Number); if (channels.length === 3 && channels.every(Number.isFinite)) colors.push("#" + channels.map(value => clamp(Math.trunc(value), 0, 255).toString(16).padStart(2, "0")).join("")); }
    let background = null, video = null, videoStartTime = 0; const breaks = [];
    for (const line of groups.Events || []) {
      const event = csv(line);
      if ((event[0] === "0" || event[0] === "Background") && !background && event[2]) background = event[2];
      else if ((event[0] === "1" || event[0] === "Video") && !video && event[2]) { video = event[2]; videoStartTime = Math.max(0, integer(event[1])); }
      else if (event[0] === "2" || event[0] === "Break") { const start = Number(event[1]), end = Number(event[2]); if (Number.isFinite(start) && Number.isFinite(end)) breaks.push({ startTime: Math.max(0, start + legacyOffset), endTime: Math.max(0, start + legacyOffset, end + legacyOffset) }); }
    }
    const firstRed = timingPoints.find(point => point.uninherited && point.beatLength > 0);
    if (mode === 0) assignOsuCombos(hitObjects, breaks);
    return { formatVersion, mode, osuSource: String(text),
      general: { audioLeadIn: Math.max(0, integer(general.AudioLeadIn)), previewTime: integer(general.PreviewTime, -1) === -1 ? -1 : finite(general.PreviewTime, -1) + legacyOffset, countdown: Math.max(0, integer(general.Countdown)), sampleSet: (general.SampleSet || "Normal").slice(0, 32), sampleVolume, samplesMatchPlaybackRate: integer(general.SamplesMatchPlaybackRate) === 1, stackLeniency: clamp(finite(general.StackLeniency, .7), 0, 1) },
      metadata: { title: metadata.Title || "Untitled", titleUnicode: metadata.TitleUnicode || "", artist: metadata.Artist || "Unknown artist", artistUnicode: metadata.ArtistUnicode || "", creator: metadata.Creator || "Unknown mapper", version: metadata.Version || "Difficulty", source: metadata.Source || "", tags: metadata.Tags || "", beatmapId: metadata.BeatmapID || String(fallbackId), beatmapSetId: metadata.BeatmapSetID || "" },
      difficulty, timingPoints, timingStates: resolved, sampleTimeline: sampleTimeline(timingPoints), editor: { bookmarks: (editor.Bookmarks || "").split(",").map(value => value.trim()).filter(value => /^\d+$/.test(value)).map(Number), beatDivisor: clamp(integer(editor.BeatDivisor, 4), 1, 16) },
      breaks, samples: {}, colors, hitObjects, durationMs, bpm: firstRed ? Math.round(60000 / firstRed.beatLength * 100) / 100 : 0, videoStartTime, _audio_ref: general.AudioFilename || null, _background_ref: background, _video_ref: video };
  }
  function parseSource(source) {
    const text = String(source || "").trim(); let beatmapId = null, setId = null;
    if (/^s:\d{1,12}$/.test(text)) setId = positiveId(text.slice(2));
    else if (/^\d{1,12}$/.test(text)) beatmapId = positiveId(text);
    else {
      let url; try { url = new URL(text); } catch { throw new Error("Введіть beatmap ID або посилання osu!"); }
      if (url.protocol !== "https:" || url.hostname !== "osu.ppy.sh" || url.username || url.password || url.port) throw new Error("Підтримуються лише https://osu.ppy.sh посилання");
      const map = url.pathname.match(/^\/(?:beatmaps|b)\/(\d+)\/?$/), set = url.pathname.match(/^\/(?:beatmapsets|s)\/(\d+)\/?$/);
      if (map) beatmapId = positiveId(map[1]);
      if (set) { setId = positiveId(set[1]); beatmapId = positiveId(url.hash.match(/^#(?:osu|taiko|fruits|mania)\/(\d+)$/)?.[1]); }
    }
    if (!beatmapId && !setId) throw new Error("Некоректний ідентифікатор мапи");
    return { beatmapId, setId };
  }
  function decodeText(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
  }
  function reportProgress(callback, value) { try { callback?.(value); } catch {} }
  function makeUrl(bytes, name, owned) {
    const suffix = name.split(".").pop().toLowerCase(), url = URL.createObjectURL(new Blob([bytes], { type: MIME[suffix] || "application/octet-stream" }));
    owned.add(url); objectUrls.add(url); return url;
  }
  function release(owned) { for (const url of owned) { URL.revokeObjectURL(url); objectUrls.delete(url); } owned.clear(); }
  function releaseMap(mapsetId) {
    const record = maps.get(mapsetId); if (!record) return false;
    for (const removeListener of record.abortCleanup) removeListener(); record.abortCleanup.clear();
    release(record.owned); record.manifest.difficulties.forEach(item => charts.delete(item.chartUrl)); maps.delete(mapsetId); return true;
  }
  function pruneMaps() {
    // An archive returned to an asynchronous loader is pinned until commit or discard.
    for (const [mapsetId, record] of maps) { if (maps.size <= 2) break; if (record.state === "retired") releaseMap(mapsetId); }
  }
  function discard(mapsetId) { return mapsetId !== committedMapsetId && releaseMap(mapsetId); }
  function commit(mapsetId) {
    const record = maps.get(mapsetId); if (!record || disposed) return false;
    const previous = maps.get(committedMapsetId); if (previous && previous !== record) previous.state = "retired";
    committedMapsetId = mapsetId; record.state = "committed";
    for (const removeListener of record.abortCleanup) removeListener(); record.abortCleanup.clear(); pruneMaps(); return true;
  }
  function protectStage(manifest, signal) {
    const record = maps.get(manifest.mapsetId); if (!signal || !record || record.state !== "staged") return;
    const abort = () => discard(manifest.mapsetId), remove = () => signal.removeEventListener("abort", abort);
    record.abortCleanup.add(remove); signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) { abort(); throw abortError(); }
  }
  function readEntry(entry, limit, signal) {
    checkAbort(signal);
    if (entry.file._data?.uncompressedSize > limit) return Promise.reject(new Error("Файл у ZIP-архіві завеликий"));
    // Check decompressed chunks before assembling them, including ZIPs with forged size fields.
    return new Promise((resolve, reject) => {
      const chunks = []; let total = 0, settled = false, stream;
      const cleanup = () => signal?.removeEventListener("abort", abort);
      const fail = error => { if (settled) return; settled = true; stream?.pause(); cleanup(); reject(error); };
      const abort = () => fail(abortError());
      signal?.addEventListener("abort", abort, { once: true });
      try {
        stream = entry.file.internalStream("uint8array");
        stream.on("data", chunk => { if (settled) return; try { checkAbort(signal); total += chunk.byteLength; if (total > limit) throw new Error("Файл у ZIP-архіві завеликий"); chunks.push(chunk); } catch (error) { fail(error); } });
        stream.on("error", fail);
        stream.on("end", () => { if (settled) return; try { checkAbort(signal); const bytes = new Uint8Array(total); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; } settled = true; cleanup(); resolve(bytes); } catch (error) { fail(error); } });
        checkAbort(signal); stream.resume();
      } catch (error) { fail(error); }
    });
  }
  async function openZip(bytes, signal) {
    const inventory = validateZip(bytes); checkAbort(signal);
    const JSZip = global.JSZip || (typeof require === "function" ? require("../vendor/jszip.min.js") : null);
    if (!JSZip?.loadAsync) throw new Error("ZIP бібліотека не завантажилась");
    const zip = await JSZip.loadAsync(bytes); checkAbort(signal); const entries = new Map();
    for (const entry of Object.values(zip.files)) { const name = safePath(entry.unsafeOriginalName || entry.name); if (!entry.dir) entries.set(name.toLowerCase(), { name, file: entry }); }
    return { entries, inventory };
  }
  // Pre-ID charts can only be associated with a set by matching their exact
  // checksums against the official set. Never override a conflicting numeric ID.
  async function identifyLegacyCharts(staged, expectedSet, signal) {
    const missing = staged.filter(({chart}) => !positiveId(chart.metadata.beatmapSetId) || !positiveId(chart.metadata.beatmapId));
    if (!missing.length) return;
    const html = decodeText(await fetchBytes("https://osu.ppy.sh/beatmapsets/" + expectedSet, signal, 8 * 1024 * 1024));
    const json = html.match(/<script[^>]+id="json-beatmapset"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
    if (!json) return;
    const set = JSON.parse(json);
    if (positiveId(set.id) !== expectedSet || !Array.isArray(set.beatmaps)) return;
    for (const {chart} of missing) {
      const meta = chart.metadata;
      const match = set.beatmaps.find(b => b.checksum && b.checksum === meta.beatmapHash);
      const id = positiveId(match?.id);
      if (!id || (positiveId(meta.beatmapId) && positiveId(meta.beatmapId) !== id)) continue;
      if (!positiveId(meta.beatmapSetId)) meta.beatmapSetId = expectedSet;
      if (!positiveId(meta.beatmapId)) meta.beatmapId = id;
    }
  }
  async function archiveMap(bytes, filename, selectedId, expectedSet, signal) {
    const owned = new Set(), id = "local-" + (++sequence), staged = [], resourceCache = new Map();
    try {
      checkAbort(signal);
      if (selectedId != null && !positiveId(selectedId)) throw new Error("Некоректний ідентифікатор складності");
      selectedId = positiveId(selectedId); expectedSet = positiveId(expectedSet);
      let archive = null;
      if (/\.osu$/i.test(filename)) { if (bytes.length > LIMITS.chart) throw new Error(".osu файл завеликий"); staged.push({ name: filename, chart: hashedChart(bytes, id + "-0") }); }
      else {
        archive = await openZip(bytes, signal);
        const osuEntries = [...archive.entries.values()].filter(entry => /\.osu$/i.test(entry.name));
        if (!osuEntries.length || osuEntries.length > LIMITS.charts) throw new Error("Архів не містить мап або містить забагато складностей");
        for (const entry of osuEntries) { checkAbort(signal); const size = entry.file._data?.uncompressedSize; if (size > LIMITS.chart) throw new Error(".osu файл завеликий");
          const payload = await readEntry(entry, LIMITS.chart, signal);
          staged.push({ name: entry.name, chart: hashedChart(payload, id + "-" + staged.length) }); }
      }
      if (expectedSet && staged.some(({chart}) => !positiveId(chart.metadata.beatmapSetId) || (selectedId && !positiveId(chart.metadata.beatmapId)))) {
        await identifyLegacyCharts(staged, expectedSet, signal);
      }
      if (expectedSet && !staged.every(item => positiveId(item.chart.metadata.beatmapSetId) === expectedSet)) throw new Error("Mirror повернув інший beatmapset");
      if (selectedId && staged.filter(item => positiveId(item.chart.metadata.beatmapId) === selectedId).length !== 1) throw new Error("У завантаженому наборі немає вибраної складності або її ID повторюється");
      const chartIds = new Set();
      for (const item of staged) { const beatmapId = positiveId(item.chart.metadata.beatmapId); item.chart.metadata.beatmapId = beatmapId && !chartIds.has(beatmapId) ? beatmapId : id + "-" + chartIds.size; chartIds.add(item.chart.metadata.beatmapId); }
      async function resource(name, reference, limit = LIMITS.resource) {
        if (!archive || !reference) return null;
        let normalized; try { normalized = safePath(String(reference).trim().replace(/^"|"$/g, "")); } catch { return null; }
        const directory = name.includes("/") ? name.slice(0, name.lastIndexOf("/") + 1) : "", key = (directory + normalized).toLowerCase();
        const entry = archive.entries.get(key) || archive.entries.get(normalized.toLowerCase()); if (!entry) return null;
        if (resourceCache.has(entry.name)) return resourceCache.get(entry.name);
        const data = await readEntry(entry, limit, signal);
        const url = makeUrl(data, entry.name, owned); resourceCache.set(entry.name, url); return url;
      }
      const storyboardCache = new Map(), sharedScripts = new Map(), storyboardFiles = archive
        ? [...archive.entries.values()].filter(entry => /\.osb$/i.test(entry.name)).sort((a, b) => a.name.localeCompare(b.name)) : [];
      let storyboardBytes = 0;
      const directoryOf = name => name.slice(0, name.lastIndexOf("/") + 1).toLowerCase();
      async function storyboardSource(name, script) {
        if (!storyboard || !script) return null;
        const assets = Object.create(null), directory = directoryOf(name);
        const parsed = storyboard.parse(script);
        for (const ref of parsed.assets) {
          let key; try { key = safePath(ref).toLowerCase(); } catch { continue; }
          const entry = archive?.entries.get(directory + key) || archive?.entries.get(key);
          if (!entry) continue;
          const size = entry.file._data?.uncompressedSize || 0;
          if (size > 16 * 1024 * 1024 || storyboardBytes + size > 128 * 1024 * 1024) continue;
          if (!storyboardCache.has(entry.name)) {
            const alreadyRead = resourceCache.has(entry.name);
            try { storyboardCache.set(entry.name, await resource("", entry.name, 16 * 1024 * 1024)); }
            catch (error) { if (error.name === "AbortError") throw error; storyboardCache.set(entry.name, null); }
            if (!alreadyRead) storyboardBytes += size;
          }
          const url = storyboardCache.get(entry.name);
          if (url) assets[ref] = url;
        }
        return Object.keys(assets).length || parsed.wide !== undefined ? { text: script, assets } : null;
      }
      for (const item of staged) {
        checkAbort(signal); const chart = item.chart;
        item.audioUrl = await resource(item.name, chart._audio_ref); item.backgroundUrl = await resource(item.name, chart._background_ref); item.videoUrl = await resource(item.name, chart._video_ref);
        const embeddedStoryboard = await storyboardSource(item.name, chart._storyboardSource);
        const osb = storyboardFiles.find(entry => directoryOf(entry.name) === directoryOf(item.name))
          || storyboardFiles.find(entry => directoryOf(entry.name) === "");
        if (osb && !sharedScripts.has(osb.name)) {
          const limit = 8 * 1024 * 1024;
          sharedScripts.set(osb.name, osb.file._data?.uncompressedSize > limit ? null
            : await storyboardSource(osb.name, storyboard?.extract(decodeText(await readEntry(osb, limit, signal)))));
        }
        const sources = [embeddedStoryboard, osb && sharedScripts.get(osb.name)].filter(Boolean);
        if (sources.some(source => Object.keys(source.assets).length)) chart.storyboard = sources;
        delete chart._storyboardSource;
        if (archive) {
          const directory = item.name.includes("/") ? item.name.slice(0, item.name.lastIndexOf("/") + 1).toLowerCase() : "";
          const sampleDirectory = entry => entry.name.includes("/") ? entry.name.slice(0, entry.name.lastIndexOf("/") + 1).toLowerCase() : "";
          // A different difficulty's subdirectory must never supply this map's
          // samples. Prefer exact chart directory, then the shared archive root.
          const sampleEntries = [...archive.entries.values()].filter(entry => sampleDirectory(entry) === directory || sampleDirectory(entry) === "")
            .sort((a, b) => Number(sampleDirectory(a) !== directory) - Number(sampleDirectory(b) !== directory)
              || ({ wav: 0, ogg: 1, mp3: 2 }[a.name.split(".").pop().toLowerCase()] ?? 3) - ({ wav: 0, ogg: 1, mp3: 2 }[b.name.split(".").pop().toLowerCase()] ?? 3)
              || a.name.localeCompare(b.name));
          for (const entry of sampleEntries) { const base = entry.name.split("/").pop().toLowerCase(); if (!/^(?:taiko-)?(?:normal|soft|drum)-(?:hitnormal|hitwhistle|hitfinish|hitclap|slidertick|sliderslide|sliderwhistle)\d*\.(?:wav|ogg|mp3)$/i.test(base)) continue;
            const url = await resource("", entry.name); chart.samples[base] ||= url; chart.samples[base.replace(/\.[^.]+$/, "")] ||= url; }
          for (const object of chart.hitObjects) { const reference = object.hitSample?.split(":").slice(4).join(":").trim(); if (!reference) continue;
            const url = await resource(item.name, reference); if (!url) continue; const lower = reference.replace(/\\/g, "/").toLowerCase(), base = lower.split("/").pop(); chart.samples[lower] = url; chart.samples[base] = url; chart.samples[base.replace(/\.[^.]+$/, "")] = url; }
        }
      }
      checkAbort(signal);
      const selected = staged.find(item => item.chart.metadata.beatmapId === String(selectedId)) || staged[0], meta = selected.chart.metadata;
      const manifest = { version: 1, mapsetId: id, artist: meta.artist, title: meta.title, creator: meta.creator, selectedBeatmapId: meta.beatmapId, selectedChart: selected.chart,
        difficulties: staged.map(item => ({ beatmapId: item.chart.metadata.beatmapId, name: item.chart.metadata.version, mode: item.chart.mode, cs: item.chart.difficulty.cs, ar: item.chart.difficulty.ar, od: item.chart.difficulty.od, hp: item.chart.difficulty.hp, bpm: item.chart.bpm, durationMs: item.chart.durationMs, objectCount: item.chart.hitObjects.length, chartUrl: "/viewer-data/" + id + "/" + encodeURIComponent(item.chart.metadata.beatmapId) + ".json", audioUrl: item.audioUrl, backgroundUrl: item.backgroundUrl, videoUrl: item.videoUrl, videoStartTime: item.chart.videoStartTime })) };
      for (let i = 0; i < staged.length; i++) charts.set(manifest.difficulties[i].chartUrl, staged[i].chart);
      maps.set(id, { manifest, owned, state: "staged", abortCleanup: new Set() });
      protectStage(manifest, signal); pruneMaps(); return manifest;
    } catch (error) { release(owned); throw error; }
  }
  function hashedChart(bytes, id) {
    const text = decodeText(bytes), chart = parseOsu(text, id);
    if (storyboard) chart._storyboardSource = storyboard.extract(text);
    chart.metadata.beatmapHash = global.VipReplay.md5(bytes);
    return chart;
  }
  async function resolveReplayMap(body, signal, onProgress) {
    const hash = String(body.beatmapHash || "").toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(hash)) throw new Error("Некоректний MD5 реплею");
    for (const record of maps.values()) for (const difficulty of record.manifest.difficulties) {
      const chart = charts.get(difficulty.chartUrl);
      if (chart?.metadata.beatmapHash === hash) return {...record.manifest, selectedBeatmapId: difficulty.beatmapId, selectedChart: chart};
    }
    // The user explicitly authorized ONLY this checksum lookup at Mino.
    // No player name, replay data, or local BeatmapID is transmitted.
    let value;
    try { value = JSON.parse(decodeText(await fetchBytes("https://catboy.best/api/v2/md5/" + hash, signal, 1024 * 1024))); }
    catch (error) { if (error.name === "AbortError") throw error; throw new Error("Mino не знайшов мапу за MD5. Імпортуйте відповідний .osz або .osu — реплей підключиться після точного збігу."); }
    value = value.data || value; if (Array.isArray(value)) value = value[0];
    const mapId = positiveId(value?.id || value?.beatmap_id || value?.BeatmapID);
    const setId = positiveId(value?.beatmapset_id || value?.beatmapSetID || value?.beatmapset?.id || value?.ParentSetID);
    if (!mapId || !setId) throw new Error("Mino не повернув мапу для цього MD5. Імпортуйте .osz або .osu.");
    const manifest = await resolveMap({source: String(mapId), setId}, signal, onProgress);
    if (manifest.selectedChart.metadata.beatmapHash !== hash) { discard(manifest.mapsetId); throw new Error("У mirror інша версія мапи. Імпортуйте оригінальний .osz або .osu."); }
    return manifest;
  }
  async function resolveSet(beatmapId, signal) {
    try { const text = decodeText(await fetchBytes("https://osu.ppy.sh/osu/" + beatmapId, signal, LIMITS.chart)), chart = parseOsu(text, beatmapId), setId = positiveId(chart.metadata.beatmapSetId); if (setId && positiveId(chart.metadata.beatmapId) === beatmapId) return setId; } catch (error) { if (error.name === "AbortError") throw error; }
    for (const endpoint of ["https://storage.ripple.moe/api/b/", "https://api.chimu.moe/v1/map/"]) {
      try { const payload = JSON.parse(decodeText(await fetchBytes(endpoint + beatmapId, signal, 1024 * 1024))), value = payload.data || payload, setId = positiveId(value.ParentSetID || value.BeatmapSetID || value.beatmapset_id), mapId = positiveId(value.BeatmapID || value.MapID || value.id);
        if (setId && (!mapId || mapId === beatmapId)) return setId; } catch (error) { if (error.name === "AbortError") throw error; }
    }
    throw new Error("Не вдалося знайти набір. Вставте повне osu! посилання або імпортуйте .osz");
  }
  async function resolveMap(body, signal, onProgress) {
    const query = new URLSearchParams(global.location?.search || "");
    const initialId = positiveId(query.get("b") || query.get("beatmapId")), initialSet = positiveId(query.get("s") || query.get("setId") || query.get("set") || query.get("beatmapsetId"));
    const source = parseSource(body.source || initialId || (initialSet ? "s:" + initialSet : ""));
    let setId = source.setId || positiveId(body.setId);
    if (!setId && source.beatmapId === positiveId(query.get("b") || query.get("beatmapId"))) setId = positiveId(query.get("s") || query.get("setId") || query.get("set") || query.get("beatmapsetId"));
    const withRequestedMode = manifest => {
      const modes = { osu: 0, standard: 0, taiko: 1, fruits: 2, catch: 2, mania: 3 };
      const hashMode = String(body.source || "").match(/#(osu|taiko|fruits|mania)\//)?.[1];
      const value = body.mode ?? hashMode ?? (source.beatmapId === initialId ? query.get("mode") : null);
      const requestedMode = /^[0-3]$/.test(String(value)) ? Number(value) : modes[String(value).toLowerCase()];
      if (requestedMode == null) return manifest;
      const nativeModeMismatch = manifest.selectedChart.mode !== requestedMode;
      return { ...manifest, requestedMode, nativeModeMismatch, nativeModeMessage: nativeModeMismatch ? "Ця складність має інший рідний режим. Виберіть складність потрібного режиму в списку." : "" };
    };
    for (const record of maps.values()) if (record.manifest.difficulties.some(item => item.beatmapId === source.beatmapId)) {
      const selected = record.manifest.difficulties.find(item => item.beatmapId === source.beatmapId);
      if (setId && positiveId(charts.get(selected.chartUrl)?.metadata.beatmapSetId) !== setId) throw new Error("Вибрана складність належить іншому beatmapset");
      return withRequestedMode({ ...record.manifest, selectedBeatmapId: selected.beatmapId, selectedChart: charts.get(selected.chartUrl) });
    }
    if (!setId) {
      reportProgress(onProgress, { stage: "lookup" });
      setId = await resolveSet(source.beatmapId, signal);
    }
    return mirrors.download(setId, async bytes => {
      checkAbort(signal);
      reportProgress(onProgress, { stage: "unpack" });
      return withRequestedMode(await archiveMap(bytes, "download.osz", source.beatmapId, setId, signal));
    }, { signal, onProgress, preferred: String(body.mirror || "auto").toLowerCase(), viewer: true });
  }
  async function bodyBytes(body) {
    if (body?.arrayBuffer) return new Uint8Array(await body.arrayBuffer());
    if (body instanceof ArrayBuffer) return new Uint8Array(body);
    if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    throw new Error("Відсутній файл для імпорту");
  }
  function json(payload, status = 200) { return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } }); }
  async function request(input, options = {}) {
    const inputUrl = typeof input === "string" ? input : input.url, url = new URL(inputUrl, "https://viewer.invalid"), pathname = url.pathname;
    if (!pathname.startsWith("/api/v1/") && !pathname.startsWith("/viewer-data/")) return nativeFetch(input, options);
    const controller = new AbortController(), abort = () => controller.abort(); options.signal?.addEventListener("abort", abort, { once: true }); if (options.signal?.aborted) abort(); controllers.add(controller);
    try {
      checkAbort(controller.signal);
      if (charts.has(pathname)) return json(charts.get(pathname));
      if (pathname === "/api/v1/skins") return json({ skins: [...skins.values()].map(record => record.manifest) });
      if (pathname === "/api/v1/resolve") { const manifest = await resolveMap(JSON.parse(options.body || "{}"), controller.signal, options.onProgress); protectStage(manifest, options.signal); checkAbort(controller.signal); return json(manifest); }
      if (pathname === "/api/v1/imports") { const name = url.searchParams.get("filename") || "map.osz"; if (!/\.(?:osu|osz)$/i.test(name)) throw new Error("Підтримуються лише .osu та .osz"); if (Number(options.body?.size) > LIMITS.archive) throw new Error("Файл завеликий"); const manifest = await archiveMap(await bodyBytes(options.body), name, null, null, controller.signal); protectStage(manifest, options.signal); checkAbort(controller.signal); return json(manifest); }
      if (pathname === "/api/v1/skins/import") { if (Number(options.body?.size || options.body?.byteLength) > LIMITS.archive) throw new Error("Файл завеликий"); return json(await importSkin(await bodyBytes(options.body), url.searchParams.get("filename") || "skin.osk", controller.signal)); }
      if (pathname === "/api/v1/replays/resolve") { const manifest = await resolveReplayMap(JSON.parse(options.body || "{}"), controller.signal, options.onProgress); protectStage(manifest, options.signal); checkAbort(controller.signal); return json(manifest); }
      return json({ detail: "Дані цієї мапи вже вивільнено. Відкрийте її ще раз" }, 404);
    } catch (error) { if (error.name === "AbortError") throw error; return json({ detail: error.message || "Не вдалося прочитати мапу" }, 422); }
    finally { options.signal?.removeEventListener("abort", abort); controllers.delete(controller); }
  }
  async function importSkin(bytes, filename, signal) {
    const owned = new Set();
    try {
      if (!/\.(?:osk|zip)$/i.test(filename)) throw new Error("Підтримуються .osk або .zip скіни");
      const archive = await openZip(bytes, signal), byBase = new Map();
      [...archive.entries.values()].sort((a, b) => a.name.length - b.name.length).forEach(entry => { const base = entry.name.split("/").pop().toLowerCase(); if (!byBase.has(base)) byBase.set(base, entry); });
      let ini = {}; const iniFile = byBase.get("skin.ini");
      if (iniFile) { const parsed = sections(decodeText(await readEntry(iniFile, 512 * 1024, signal))); for (const [name, values] of Object.entries(parsed)) ini[name.toLowerCase()] = Object.fromEntries(Object.entries(keyValues(values)).map(([key, value]) => [key.toLowerCase(), value])); }
      const general = ini.general || {}, fonts = ini.fonts || {}, colours = ini.colours || {}, assets = { hitsounds: {}, digits: [], modeImages: {}, animations: {} };
      const mania = [];
      const rawIni = iniFile ? decodeText(await readEntry(iniFile, 512 * 1024, signal)) : "";
      let maniaSection = null;
      for (let line of rawIni.replace(/^\uFEFF/, "").split(/\r?\n/)) {
        line = line.trim();
        if (!line || line.startsWith("//")) continue;
        if (/^\[.+\]$/.test(line)) { maniaSection = line.slice(1,-1).toLowerCase() === "mania" ? {} : null; if (maniaSection) mania.push(maniaSection); continue; }
        if (!maniaSection) continue;
        const separator = line.indexOf(":");
        if (separator < 0) continue;
        const key = line.slice(0,separator).trim().toLowerCase(), value = line.slice(separator+1).trim();
        if (/^(columnwidth|columnlinewidth|columnspacing|colour[0-9]+|colourhold|colourbarline|colours|colourlight[0-9]+)$/.test(key)) maniaSection[key] = value.split(",").map(Number).filter(Number.isFinite);
        else if (/^-?\d+(?:\.\d+)?$/.test(value)) maniaSection[key] = Number(value);
        else maniaSection[key] = value;
      }
      const assetCache = new Map();
      async function asset(...names) {
        const entry = names.map(name => archive.entries.get(name.toLowerCase()) || byBase.get(name.toLowerCase())).find(Boolean); if (!entry) return null;
        if (assetCache.has(entry.name)) return assetCache.get(entry.name);
        const data = await readEntry(entry, LIMITS.resource, signal), descriptor = { url: makeUrl(data, entry.name, owned), pixelRatio: /@2x\./i.test(entry.name) ? 2 : 1 };
        assetCache.set(entry.name, descriptor); return descriptor;
      }
      const specs = { hitCircle: "hitcircle", hitCircleOverlay: "hitcircleoverlay", approachCircle: "approachcircle", sliderBall: "sliderb0", sliderBallNd: "sliderb-nd", sliderBallSpec: "sliderb-spec", sliderFollowCircle: "sliderfollowcircle", reverseArrow: "reversearrow", sliderScorePoint: "sliderscorepoint", cursor: "cursor", cursorTrail: "cursortrail", sliderStartCircle: "sliderstartcircle", sliderStartCircleOverlay: "sliderstartcircleoverlay", sliderEndCircle: "sliderendcircle", sliderEndCircleOverlay: "sliderendcircleoverlay", followPoint: "followpoint", spinnerBackground: "spinner-background", spinnerCircle: "spinner-circle", spinnerApproachCircle: "spinner-approachcircle", spinnerMiddle: "spinner-middle", spinnerMiddle2: "spinner-middle2", spinnerTop: "spinner-top", spinnerBottom: "spinner-bottom", spinnerGlow: "spinner-glow" };
      for (const [key, name] of Object.entries(specs)) { const item = key === "sliderBall" ? await asset("sliderb@2x.png", "sliderb.png", name + "@2x.png", name + ".png") : await asset(name + "@2x.png", name + ".png"); if (item) assets[key] = item; }
      const customModeNames = new Set(mania.flatMap(section => Object.entries(section).filter(([key,value]) => typeof value === "string" && /^(noteimage|keyimage|stage|lighting|light)/.test(key)).map(([,value]) => value.replace(/\.(?:png|jpg|jpeg)$/i, "").replace(/@2x$/i, "").toLowerCase())));
      const modePaths = new Map();
      for (const entry of archive.entries.values()) {
        if (!/\.png$/i.test(entry.name)) continue;
        const name = entry.name.replace(/\.png$/i, "").replace(/@2x$/i, "").toLowerCase(), base = name.split("/").pop();
        if (!/^(?:taiko|pippidon|fruit-|mania-|lighting|hit(?:0|50|100|300)(?:[gk]|-|$))/i.test(base) && !customModeNames.has(name) && !customModeNames.has(base) && !customModeNames.has(name.replace(/-\d+$/, "")) && !customModeNames.has(base.replace(/-\d+$/, ""))) continue;
        const previous = modePaths.get(name);
        if (!previous || /@2x\./i.test(entry.name)) modePaths.set(name, entry.name);
      }
      for (const [name, path] of modePaths) {
        const descriptor = await asset(path);
        if (!descriptor) continue;
        assets.modeImages[name] = descriptor;
        const base = name.split("/").pop();
        if (!assets.modeImages[base]) assets.modeImages[base] = descriptor;
      }
      for (const [key, pattern] of Object.entries({ sliderBall: /^sliderb(\d+)$/, sliderFollowCircle: /^sliderfollowcircle-(\d+)$/, sliderScorePoint: /^sliderscorepoint-(\d+)$/, followPoint: /^followpoint-(\d+)$/, hitCircleOverlay: /^hitcircleoverlay-(\d+)$/, cursor: /^cursor-(\d+)$/ })) {
        const frames = new Map();
        for (const base of byBase.keys()) {
          const normalized = base.replace(/@2x\.png$|\.png$/i, ""), match = normalized.match(pattern);
          if (match) frames.set(Number(match[1]), normalized);
        }
        const descriptors = [];
        for (const [index, name] of [...frames].sort(([a],[b]) => a-b)) {
          if (index !== descriptors.length) break;
          const descriptor = await asset(name + "@2x.png", name + ".png");
          if (descriptor) descriptors.push(descriptor);
        }
        if (descriptors.length) assets.animations[key] = descriptors;
      }
      if (!assets.hitCircle && !Object.keys(assets.modeImages).length) throw new Error("У скіні немає зображень ігрових об’єктів");
      let prefix = fonts.hitcircleprefix || "default"; try { prefix = safePath(prefix); } catch { prefix = "default"; }
      for (let digit = 0; digit < 10; digit++) assets.digits.push(await asset(prefix + "-" + digit + "@2x.png", prefix + "-" + digit + ".png"));
      for (const set of ["normal", "soft", "drum"]) for (const sound of ["hitnormal", "hitwhistle", "hitfinish", "hitclap", "slidertick", "sliderslide", "sliderwhistle"]) { const key = set + "-" + sound, item = await asset(key + ".wav", key + ".ogg", key + ".mp3"); if (item) assets.hitsounds[key] = item.url; }
      for (const set of ["normal", "soft", "drum"]) for (const sound of ["hitnormal", "hitwhistle", "hitfinish", "hitclap"]) {
        const key = "taiko-" + set + "-" + sound, item = await asset(key + ".wav", key + ".ogg", key + ".mp3");
        if (item) assets.hitsounds[key] = item.url;
      }
      const comboBreak = await asset("combobreak.wav", "combobreak.ogg", "combobreak.mp3");
      if (comboBreak) assets.hitsounds.combobreak = comboBreak.url;
      const color = (value, fallback) => { const channels = String(value || "").split(",").map(Number); return channels.length === 3 && channels.every(Number.isFinite) ? "#" + channels.map(item => clamp(Math.trunc(item), 0, 255).toString(16).padStart(2, "0")).join("") : fallback; };
      const comboColors = Array.from({ length: 8 }, (_, index) => color(colours["combo" + (index + 1)], "")).filter(Boolean);
      const manifest = { schemaVersion: 1, id: "skin-local-" + (++sequence), name: String(general.name || filename.replace(/\.(osk|zip)$/i, "")).slice(0, 96), author: String(general.author || "Imported skin").slice(0, 96), builtin: false, sprite: true,
        config: { catch: Object.fromEntries(["hyperdash", "hyperdashfruit", "hyperdashafterimage"].map(key => [key, String(ini.catchthebeat?.[key] || "").split(",").slice(0,3).map(Number)]).filter(([,value]) => value.length === 3 && value.every(Number.isFinite))), mania, version: String(general.version || (iniFile ? "1.0" : "latest")), animationFramerate: finite(general.animationframerate, -1), cursorRotate: general.cursorrotate === "1", cursorExpand: general.cursorexpand !== "0", cursorCentre: general.cursorcentre !== "0", layeredHitSounds: general.layeredhitsounds !== "0", hitCircleOverlap: integer(fonts.hitcircleoverlap), hitCircleOverlayAboveNumber: (general.hitcircleoverlayabovenumber || general.hitcircleoverlayabovenumer || "1") !== "0", comboColors: comboColors.length ? comboColors : ["#ffffff"], sliderBorder: color(colours.sliderborder, "#ffffff"), sliderTrackOverride: color(colours.slidertrackoverride, null), allowSliderBallTint: general.allowsliderballtint === "1", sliderBallFlip: general.sliderballflip !== "0" }, assets };
      checkAbort(signal); skins.set(manifest.id, { manifest, owned }); return manifest;
    } catch (error) { release(owned); throw error; }
  }
  function releaseSkin(id) {
    const record = skins.get(String(id));
    if (!record) return false;
    release(record.owned); skins.delete(String(id)); return true;
  }
  function dispose() { disposed = true; controllers.forEach(controller => controller.abort()); controllers.clear(); for (const mapsetId of [...maps.keys()]) releaseMap(mapsetId); objectUrls.forEach(url => URL.revokeObjectURL(url)); objectUrls.clear(); maps.clear(); charts.clear(); skins.clear(); committedMapsetId = null; }
  const api = Object.freeze({ request, commit, discard, dispose, parseOsu, parseSource, parseTiming, timingStates, sampleTimeline, validateZip, decodeText, archiveMap, importSkin, releaseSkin, limits: LIMITS });
  global.VipViewerData = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

