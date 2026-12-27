(function (global) {
  "use strict";
  // Keep original archives, never blob URLs: those expire when the viewer closes.
  const DATABASE = "vip-osu-styler-skins";
  const VERSION = 1;
  const MAX_ARCHIVE_BYTES = 128 * 1024 * 1024;
  let databasePromise = null;

  function open() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) { reject(new Error("Локальне сховище скінів недоступне")); return; }
      const request = global.indexedDB.open(DATABASE, VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("skins")) request.result.createObjectStore("skins", { keyPath: "id" });
      };
      request.onerror = () => reject(request.error || new Error("Не вдалося відкрити сховище скінів"));
      request.onblocked = () => reject(new Error("Сховище скінів зайняте іншим вікном. Закрийте інші переглядачі"));
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => { database.close(); databasePromise = null; };
        resolve(database);
      };
    }).catch(error => { databasePromise = null; throw error; });
    return databasePromise;
  }

  async function transaction(mode, action) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const operation = database.transaction("skins", mode);
      let result;
      operation.oncomplete = () => resolve(result);
      operation.onabort = () => reject(operation.error || new Error("Не вдалося зберегти скін"));
      operation.onerror = () => { /* Abort reports the actual IndexedDB failure. */ };
      try { action(operation.objectStore("skins"), value => { result = value; }); }
      catch (error) { try { operation.abort(); } catch {} reject(error); }
    });
  }

  function metadata(record) {
    if (!record || !/^skin-[0-9a-f]{16}$/.test(record.id)) return null;
    return { id: record.id, name: record.name, author: record.author, filename: record.filename,
      importedAt: record.importedAt, size: record.size, config: record.config || {},
      builtin: false, sprite: true, persisted: true, archiveStored: true };
  }

  async function putArchive(file, manifest) {
    if (!file || typeof file.arrayBuffer !== "function" || !file.size || file.size > MAX_ARCHIVE_BYTES) {
      throw new Error("Архів скіну порожній або перевищує 128 МБ");
    }
    if (!global.crypto?.subtle) throw new Error("Сховище скінів потребує захищеної сторінки");
    const bytes = await file.arrayBuffer();
    const digest = new Uint8Array(await global.crypto.subtle.digest("SHA-256", bytes));
    const id = "skin-" + Array.from(digest.subarray(0, 8), value => value.toString(16).padStart(2, "0")).join("");
    const record = {
      id, name: String(manifest?.name || file.name || "Imported skin").slice(0, 96),
      author: String(manifest?.author || "").slice(0, 96),
      filename: String(file.name || "skin.osk").slice(0, 256),
      importedAt: Date.now(), size: bytes.byteLength,
      config: manifest?.config && typeof manifest.config === "object" ? manifest.config : {},
      archive: new Blob([bytes], { type: "application/octet-stream" }),
    };
    await transaction("readwrite", store => { store.put(record); });
    return metadata(record);
  }

  function list() {
    return transaction("readonly", (store, complete) => {
      const rows = [], request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { complete(rows.sort((a, b) => a.importedAt - b.importedAt)); return; }
        const item = metadata(cursor.value);
        if (item) rows.push(item);
        cursor.continue();
      };
    });
  }

  function getArchive(id) {
    return transaction("readonly", (store, complete) => {
      const request = store.get(String(id));
      request.onsuccess = () => {
        const record = request.result;
        complete(record && record.archive instanceof Blob ? { ...metadata(record), archive: record.archive } : null);
      };
    });
  }

  function remove(id) {
    if (!/^skin-[0-9a-f]{16}$/.test(String(id))) return Promise.reject(new TypeError("Invalid stored skin ID"));
    return transaction("readwrite", store => { store.delete(id); });
  }

  const api = Object.freeze({ putArchive, list, getArchive, remove });
  global.ViewerSkinStore = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);