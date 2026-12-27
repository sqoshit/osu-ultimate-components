// VIP Osu! Styler — beatmap card data bridge.
// Працює у MAIN world (див. manifest.json), бо тут ми маємо доступ до
// глобалів сторінки: window.osuCore.beatmapsetSearchController.
// Завдання: дістати дані з in-memory mobx-store React-додатку osu! та
// віддати їх у isolated world content.js через postMessage. Це той же
// масив сетів, який osu! сам використовує для рендерингу карток —
// жодних власних звернень до API ми не робимо.

(() => {
    if (window.__vipBmCardBridgeReady) return;
    window.__vipBmCardBridgeReady = true;

    const TAG = 'VIP_BMCARD_DATA';
    const sentSignatures = new Map();
    const MAX_SENT_SIGNATURES = 2000;

    const normalizeSet = (s) => ({
        id: s.id,
        bpm: s.bpm,
        play_count: s.play_count,
        favourite_count: s.favourite_count,
        creator: s.creator,
        ranked_date: s.ranked_date,
        last_updated: s.last_updated,
        beatmaps: Array.isArray(s.beatmaps) ? s.beatmaps.map((b) => ({
            id: b.id,
            difficulty_rating: b.difficulty_rating,
            total_length: b.total_length,
            hit_length: b.hit_length,
            mode: b.mode,
            version: b.version,
        })) : [],
    });

    const send = (sets, force = false) => {
        try {
            if (!Array.isArray(sets) || !sets.length) return;
            const changed = [];
            for (const raw of sets) {
                if (!raw || raw.id == null) continue;
                const minimal = normalizeSet(raw);
                const key = String(minimal.id);
                const signature = JSON.stringify(minimal);
                if (!force && sentSignatures.get(key) === signature) continue;
                if (!sentSignatures.has(key) && sentSignatures.size >= MAX_SENT_SIGNATURES) {
                    const oldest = sentSignatures.keys().next().value;
                    if (oldest != null) sentSignatures.delete(oldest);
                }
                sentSignatures.set(key, signature);
                changed.push(minimal);
            }
            if (changed.length) {
                window.postMessage({ tag: TAG, sets: changed }, location.origin);
            }
        } catch (_) {}
    };

    const dumpStore = (force = false) => {
        try {
            const ctrl = window.osuCore && window.osuCore.beatmapsetSearchController;
            const map = ctrl && ctrl.beatmapsetSearch
                && ctrl.beatmapsetSearch.beatmapsetStore
                && ctrl.beatmapsetSearch.beatmapsetStore.beatmapsets;
            if (!map || typeof map.forEach !== 'function') return false;
            const sets = [];
            map.forEach((bs) => bs && sets.push(bs));
            if (sets.length) send(sets, force);
            return sets.length > 0;
        } catch (_) {
            return false;
        }
    };

    // Періодично пробуємо зчитати store, поки React не змонтує
    // beatmapsetSearchController. Зупиняємось після ~10 секунд.
    let tries = 0;
    const tick = () => {
        if (tries++ > 40) return;
        const ctrl = window.osuCore && window.osuCore.beatmapsetSearchController;
        if (ctrl && ctrl.beatmapsetSearch && ctrl.beatmapsetSearch.beatmapsetStore) {
            if (dumpStore()) return;
        }
        setTimeout(tick, 250);
    };
    tick();

    const isSearchUrl = (raw) => {
        try {
            const u = new URL(String(raw || ''), location.origin);
            return /^\/beatmapsets\/search(?:\/|$)/i.test(u.pathname);
        } catch (_) { return false; }
    };

    // /users/{id}/beatmapsets/{type}?... — paginated lazy-load endpoint that
    // osu! uses on the user profile page ("Показати більше" button). We listen
    // to the response and feed it into the same card-enhancement cache.
    const isUserBeatmapsetsUrl = (raw) => {
        try {
            const u = new URL(String(raw || ''), location.origin);
            return /^\/users\/\d+\/beatmapsets\/[a-z_]+(?:\/|$)/i.test(u.pathname);
        } catch (_) { return false; }
    };

    // Walk up the React fiber chain attached to a DOM node to find the first
    // ancestor whose pendingProps include a `beatmapset` object. This is how
    // osu's BeatmapsetPanel component is hydrated everywhere on the site
    // (listing, user profile, modding, search, etc.) so we can pull data from
    // any rendered card without depending on stores or inline JSON scripts.
    const fiberFindBeatmapset = (node) => {
        if (!node) return null;
        const fk = Object.keys(node).find((k) => k.startsWith('__reactFiber$'));
        if (!fk) return null;
        let f = node[fk];
        let depth = 0;
        while (f && depth < 20) {
            const bs = f.pendingProps && f.pendingProps.beatmapset;
            if (bs && bs.id != null) return bs;
            f = f.return;
            depth++;
        }
        return null;
    };

    const dumpFromPanels = (panelSource, force = false) => {
        try {
            const panels = panelSource
                ? Array.from(panelSource)
                : Array.from(document.querySelectorAll('.beatmapset-panel.js-audio--player'));
            if (!panels.length) return;
            const sets = [];
            const seen = new Set();
            for (const p of panels) {
                const bs = fiberFindBeatmapset(p);
                if (!bs || seen.has(bs.id)) continue;
                seen.add(bs.id);
                sets.push(bs);
            }
            if (sets.length) send(sets, force);
        } catch (_) {}
    };

    // Pull data from the inline <script id="json-user"> tag that osu! puts on
    // some user profile responses. Kept as a secondary source; the React-fiber
    // path above usually fires first and is more reliable.
    const dumpFromUserJson = (force = false) => {
        try {
            const tag = document.getElementById('json-user');
            if (!tag || !tag.textContent) return;
            const data = JSON.parse(tag.textContent);
            const sets = [];
            const keys = [
                'favourite_beatmapsets', 'graveyard_beatmapsets', 'loved_beatmapsets',
                'pending_beatmapsets', 'ranked_beatmapsets', 'guest_beatmapsets',
                'nominated_beatmapsets',
            ];
            for (const k of keys) {
                const arr = data && data[k];
                if (Array.isArray(arr)) {
                    for (const bs of arr) if (bs && bs.id != null) sets.push(bs);
                }
            }
            if (sets.length) send(sets, force);
        } catch (_) {}
    };

    // Content-script може попросити свіжий dump після перемикання тогла —
    // через CustomEvent замість postMessage, щоб не плутати з даними.
    window.addEventListener('VIP_BMCARD_DUMP', () => {
        // Initial data may arrive before the document_idle listener exists.
        // Requested snapshots must resend unchanged data to that listener.
        dumpStore(true);
        dumpFromUserJson(true);
        dumpFromPanels(null, true);
    });

    // Стежимо за додаванням нових панелей у DOM і витягуємо дані потрібні
    // для картки. Це покриває "Показати більше" на сторінці користувача,
    // фільтри на /beatmapsets, тощо — всі випадки, коли React монтує нові панелі.
    let dumpScheduled = false;
    const pendingPanels = new Set();
    const queuePanelsFromNode = (node) => {
        if (!node || node.nodeType !== 1) return;
        if (node.matches?.('.beatmapset-panel.js-audio--player')) {
            pendingPanels.add(node);
        }
        node.querySelectorAll?.('.beatmapset-panel.js-audio--player')
            .forEach((panel) => pendingPanels.add(panel));
    };
    const scheduleDumpFromPanels = () => {
        if (dumpScheduled) return;
        dumpScheduled = true;
        const run = () => {
            dumpScheduled = false;
            const panels = Array.from(pendingPanels);
            pendingPanels.clear();
            if (panels.length) dumpFromPanels(panels);
        };
        if (typeof queueMicrotask === 'function') queueMicrotask(run); else setTimeout(run, 0);
    };
    try {
        const mo = new MutationObserver((mutations) => {
            let foundPanels = false;
            for (const m of mutations) {
                const target = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
                const panel = target?.closest?.('.beatmapset-panel.js-audio--player');
                if (panel) { pendingPanels.add(panel); foundPanels = true; }
                for (const n of m.addedNodes) {
                    const before = pendingPanels.size;
                    queuePanelsFromNode(n);
                    if (pendingPanels.size !== before) foundPanels = true;
                }
            }
            if (foundPanels) scheduleDumpFromPanels();
        });
        const startObserver = () => {
            // Turbo replaces body; its parent survives navigation.
            if (document.documentElement) mo.observe(document.documentElement, { childList: true, subtree: true });
        };
        if (document.body) startObserver();
        else document.addEventListener('DOMContentLoaded', startObserver, { once: true });
    } catch (_) {}

    // Свіжий dump з json-user при першій можливості (сторінка профіля).
    if (document.readyState !== 'loading') {
        dumpFromUserJson();
        dumpFromPanels();
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            dumpFromUserJson();
            dumpFromPanels();
        }, { once: true });
    }

    // Hook fetch: коли osu! фетчить нову сторінку списку або якийсь блок
    // бітмап на сторінці користувача — підхоплюємо дані сетів зі
    // відповіді (ми не робимо власних запитів).
    try {
        const nativeFetch = window.fetch.bind(window);
        window.fetch = function(input, init) {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            const p = nativeFetch(input, init);
            const isSearch = isSearchUrl(url);
            const isUserBmsets = isUserBeatmapsetsUrl(url);
            if (isSearch || isUserBmsets) {
                p.then((res) => {
                    if (!res || !res.ok) return;
                    res.clone().json().then((j) => {
                        if (isSearch && j && Array.isArray(j.beatmapsets)) {
                            send(j.beatmapsets);
                        } else if (isUserBmsets) {
                            // /users/{id}/beatmapsets/{type} returns either an
                            // array of sets directly or { beatmapsets: [...] }.
                            if (Array.isArray(j)) send(j);
                            else if (j && Array.isArray(j.beatmapsets)) send(j.beatmapsets);
                        }
                    }).catch(() => {});
                }).catch(() => {});
            }
            return p;
        };
    } catch (_) {}

    // Hook XHR (osu! використовує XHR для search-запитів).
    try {
        const NX = window.XMLHttpRequest;
        const nOpen = NX.prototype.open;
        NX.prototype.open = function(method, url, ...rest) {
            this.__vipBmU = url;
            return nOpen.call(this, method, url, ...rest);
        };
        const nSend = NX.prototype.send;
        NX.prototype.send = function(body) {
            try {
                const isSearch = isSearchUrl(this.__vipBmU);
                const isUserBmsets = isUserBeatmapsetsUrl(this.__vipBmU);
                if (isSearch || isUserBmsets) {
                    this.addEventListener('load', () => {
                        if (this.status >= 200 && this.status < 300) {
                            try {
                                const j = JSON.parse(this.responseText);
                                if (isSearch && j && Array.isArray(j.beatmapsets)) {
                                    send(j.beatmapsets);
                                } else if (isUserBmsets) {
                                    if (Array.isArray(j)) send(j);
                                    else if (j && Array.isArray(j.beatmapsets)) send(j.beatmapsets);
                                }
                            } catch (_) {}
                        }
                    });
                }
            } catch (_) {}
            return nSend.call(this, body);
        };
    } catch (_) {}

    // --- GLOBAL CONSOLE DEBUG TRIGGER (debugtolik) ---
    try {
        const toggleDebug = () => {
            window.dispatchEvent(new CustomEvent('vip-toggle-debug'));
            return "Osu! ultimate Debug Toggled!";
        };
        window.debugtolik = toggleDebug;
        if (!Object.prototype.hasOwnProperty.call(window, 'debugtolik')) {
            Object.defineProperty(window, 'debugtolik', {
                get: toggleDebug,
                configurable: true
            });
        }
    } catch (_) {}
})();
