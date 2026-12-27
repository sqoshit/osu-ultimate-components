// Shared by the page buttons and the viewer. Cache availability, never archive contents.
(function (global) {
  "use strict";
  if (global.VipOszMirrors) return;
  const LIMITS = Object.freeze({ archive: 128 * 1024 * 1024, expanded: 512 * 1024 * 1024, resource: 96 * 1024 * 1024, chart: 8 * 1024 * 1024, entries: 4096, charts: 256, objects: 200000 });
  const archiveLimit = LIMITS.archive;
  const nativeFetch = global.fetch?.bind(global);
  const abortError = () => new DOMException("Завантаження скасовано", "AbortError");
  function checkAbort(signal) { if (signal?.aborted) throw abortError(); }
  function reportProgress(callback, value) { try { callback?.(value); } catch {} }
  const sources = Object.freeze({
    mino: "https://catboy.best/d/",
    nekoha: "https://mirror.nekoha.moe/api4/download/",
    nerinyan: "https://api.nerinyan.moe/v2/d/",
    direct: "https://osu.direct/api/d/",
    sayobot: "https://dl.sayobot.cn/beatmaps/download/full/",
  });
  const retryAfter = new Map();
  const cooling = key => retryAfter.get(key) > Date.now();

  function safePath(value) {
    const path = String(value).replace(/\\/g, "/");
    if (!path || path.length > 1024 || /[\x00-\x1f]/.test(path) || path.startsWith("/") || /^[a-zA-Z]:/.test(path) || path.split("/").some(part => part === "..")) throw new Error("Небезпечний шлях у ZIP-архіві");
    return path.replace(/^(?:\.\/)+/, "");
  }
  function validateZip(bytes) {
    const buffer = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (buffer.byteLength < 22 || buffer.byteLength > LIMITS.archive) throw new Error("Архів порожній або завеликий");
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength); let eocd = -1;
    for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 65557); offset--) if (view.getUint32(offset, true) === 0x06054b50 && offset + 22 + view.getUint16(offset + 20, true) === buffer.length) { eocd = offset; break; }
    if (eocd < 0) throw new Error("Пошкоджений ZIP-архів");
    const count = view.getUint16(eocd + 10, true), centralSize = view.getUint32(eocd + 12, true), centralOffset = view.getUint32(eocd + 16, true);
    if (view.getUint16(eocd + 4, true) || view.getUint16(eocd + 6, true) || view.getUint16(eocd + 8, true) !== count || count === 65535 || !count || count > LIMITS.entries || centralOffset + centralSize > eocd) throw new Error("Непідтримуваний або завеликий ZIP-архів");
    const names = new Set(), entries = []; let offset = centralOffset, total = 0;
    for (let index = 0; index < count; index++) {
      if (offset + 46 > eocd || view.getUint32(offset, true) !== 0x02014b50) throw new Error("Пошкоджений каталог ZIP");
      const flags = view.getUint16(offset + 8, true), method = view.getUint16(offset + 10, true), compressed = view.getUint32(offset + 20, true), size = view.getUint32(offset + 24, true), length = view.getUint16(offset + 28, true), extra = view.getUint16(offset + 30, true), comment = view.getUint16(offset + 32, true), attributes = view.getUint32(offset + 38, true), localOffset = view.getUint32(offset + 42, true);
      if (offset + 46 + length + extra + comment > eocd || (flags & 1) || ![0, 8].includes(method) || size === 0xffffffff || size > LIMITS.resource || ((attributes >>> 16) & 0xf000) === 0xa000 || localOffset + 30 > centralOffset) throw new Error("Небезпечний або непідтримуваний ZIP-файл");
      const name = safePath(new TextDecoder(flags & 0x800 ? "utf-8" : "windows-1252").decode(buffer.subarray(offset + 46, offset + 46 + length)));
      if (names.has(name.toLowerCase())) throw new Error("ZIP містить дублікати імен файлів"); names.add(name.toLowerCase());
      if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error("Пошкоджений ZIP запис");
      const dataOffset = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
      if (dataOffset + compressed > centralOffset) throw new Error("ZIP файл виходить за межі архіву");
      total += size; if (total > LIMITS.expanded) throw new Error("Розпакований архів завеликий");
      entries.push({ name, size, directory: name.endsWith("/") }); offset += 46 + length + extra + comment;
    }
    if (offset !== centralOffset + centralSize) throw new Error("Некоректний розмір каталогу ZIP");
    return entries;
  }
  async function fetchBytes(url, signal, limit = archiveLimit, progress = null) {
    checkAbort(signal); if (!nativeFetch) throw new Error("Браузер не підтримує завантаження файлів");
    // Bound both a stalled connection/body and a continuously trickling response.
    // A mirror timeout must fall through to the next mirror, while user cancellation
    // must stop the entire operation without starting another request.
    const controller = new AbortController(), idleMs = limit === archiveLimit ? 8000 : 5000;
    let idleTimer, totalTimer, reader;
    const timeout = () => controller.abort(new DOMException("Сервер мап не відповідає", "TimeoutError"));
    const armIdle = () => { clearTimeout(idleTimer); idleTimer = setTimeout(timeout, idleMs); };
    const abort = () => controller.abort(abortError());
    signal?.addEventListener("abort", abort, { once: true });
    const interrupted = new Promise((resolve, reject) => {
      controller.signal.addEventListener("abort", () => reject(controller.signal.reason || abortError()), { once: true });
    });
    const check = () => { checkAbort(signal); if (controller.signal.aborted) throw controller.signal.reason || abortError(); };
    armIdle(); totalTimer = setTimeout(timeout, limit === archiveLimit ? 120000 : 15000);
    try {
      return await Promise.race([interrupted, (async () => {
        const response = await nativeFetch(url, { signal: controller.signal, credentials: "omit", redirect: "follow", cache: "no-store" });
        check(); armIdle(); if (!response.ok) throw Object.assign(new Error("HTTP " + response.status), {status: response.status});
        if (response.url) { const final = new URL(response.url); if (final.protocol !== "https:" || /^(?:localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(final.hostname)) throw new Error("Неприпустиме перенаправлення mirror"); }
        const size = Number(response.headers.get("Content-Length")) || 0;
        if (size > limit) throw new Error("Завантажений файл завеликий");
        if (!response.body?.getReader) { const bytes = new Uint8Array(await response.arrayBuffer()); check(); if (bytes.length > limit) throw new Error("Завантажений файл завеликий"); reportProgress(progress, { received: bytes.length, total: size }); return bytes; }
        reader = response.body.getReader(); const chunks = []; let total = 0, lastReport = 0;
        while (true) {
          check(); const result = await reader.read(); check(); if (result.done) break;
          armIdle(); total += result.value.byteLength; if (total > limit) throw new Error("Завантажений файл завеликий"); chunks.push(result.value);
          if (Date.now() - lastReport >= 150) { reportProgress(progress, { received: total, total: size }); lastReport = Date.now(); }
        }
        reportProgress(progress, { received: total, total: size });
        const bytes = new Uint8Array(total); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; } check(); return bytes;
      })()]);
    } finally {
      clearTimeout(idleTimer); clearTimeout(totalTimer); signal?.removeEventListener("abort", abort);
      controller.abort(abortError());
      if (reader) reader.cancel().catch(() => {});
    }
  }

  async function download(setId, consume, {signal, onProgress, preferred, viewer = false} = {}) {
    if (!/^[1-9]\d{0,11}$/.test(String(setId))) throw new Error("Invalid beatmapset ID");
    const keys = viewer ? Object.keys(sources) : ["mino", "nekoha"];
    // Defer unavailable mirrors, but still try them if the others have no copy.
    const order = keys.filter(k => !cooling(k)).concat(keys.filter(cooling));
    if (keys.includes(preferred)) order.unshift(...order.splice(order.indexOf(preferred), 1));
    let lastError;
    for (const key of order) {
      checkAbort(signal);
      const base = sources[key];
      const mirror = new URL(base).hostname;
      const progress = value => reportProgress(onProgress, { stage: "download", mirror, ...value });
      progress({received: 0, total: 0});
      let bytes;
      try {
        bytes = await fetchBytes(base + setId, signal, archiveLimit, progress);
        if (bytes.length < 22 || bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) {
          throw Object.assign(new Error("Invalid .osz response"), {invalidArchive: true});
        }
        retryAfter.delete(key);
      } catch (error) {
        checkAbort(signal);
        if (error.name === "AbortError") throw error;
        if (error.name === "TimeoutError" || error instanceof TypeError || error.invalidArchive
            || [403, 429].includes(error.status) || error.status >= 500) {
          retryAfter.set(key, Date.now() + 15 * 60 * 1000);
        }
        lastError = error;
        continue;
      }
      checkAbort(signal);
      try {
        return await consume(bytes);
      } catch (error) {
        checkAbort(signal);
        if (error.name === "AbortError") throw error;
        // Invalid ZIP, missing difficulty or audio: try the other copy of this set.
        lastError = error;
      }
    }
    throw new Error("Не вдалося завантажити повний .osz з mirror. Спробуйте знову або імпортуйте завантажений .osz", {cause: lastError});
  }
  global.VipOszMirrors = Object.freeze({download, fetchBytes, validateZip, safePath, LIMITS});
  if (typeof module === "object" && module.exports) module.exports = global.VipOszMirrors;
})(globalThis);
