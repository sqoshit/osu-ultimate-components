// Native search links own the filter change; do not alter profile/game modes.
(() => {
    'use strict';
    const flagKey = 'oep-util-remember-beatmap-mode', modeKey = 'vip-beatmap-search-mode-v1';
    const valid = value => ['any', '0', '1', '2', '3'].includes(value);
    const listing = () => /^\/beatmapsets\/?$/.test(location.pathname);
    let enabled = true, mode = null, observer = null, timer = null, revision = 0;
    const readLocal = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
    const setLocal = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };
    const stop = () => { observer?.disconnect(); observer = null; clearTimeout(timer); timer = null; };
    const remember = value => {
        if (!enabled || !valid(value)) return;
        revision++; mode = value; setLocal(modeKey, value);
        try { chrome.storage.local.set({ [modeKey]: value }); } catch (_) {}
    };
    const modeGroup = element => {
        const group = element?.closest('.beatmapsets-search-filter');
        return group && ['0', '1', '2', '3'].every(value => group.querySelector(`a[data-filter-value="${value}"]`)) ? group : null;
    };
    const restore = () => {
        if (!enabled || !listing()) { stop(); return; }
        const url = new URL(location.href);
        if (url.searchParams.has('m')) {
            const explicit = url.searchParams.get('m');
            if (valid(explicit)) remember(explicit);
            stop(); return; // Explicit links always take precedence, even unknown future values.
        }
        if (!valid(mode) || mode === 'any') { stop(); return; }
        const link = [...document.querySelectorAll(`.beatmapsets-search-filter a[data-filter-value="${mode}"]`)]
            .find(element => modeGroup(element));
        if (!link) return;
        stop();
        // React updates its own controller, URL and results through this handler.
        link.click();
    };
    const begin = () => {
        stop();
        if (!enabled || !listing()) return;
        observer = new MutationObserver(restore);
        observer.observe(document.documentElement, { childList: true, subtree: true });
        timer = setTimeout(stop, 10000);
        restore();
    };
    document.addEventListener('click', event => {
        if (!enabled || !listing() || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link = event.target?.closest?.('.beatmapsets-search-filter a[data-filter-value], .beatmapsets-search-filter a:not([data-filter-value])');
        if (!modeGroup(link)) return;
        const url = new URL(link.href, location.href);
        if (url.origin === location.origin && /^\/beatmapsets\/?$/.test(url.pathname)) remember(url.searchParams.get('m') ?? 'any');
    }, true);
    document.addEventListener('turbo:load', begin);
    window.addEventListener('popstate', () => {
        stop();
        if (listing()) remember(new URL(location.href).searchParams.get('m') ?? 'any');
    });
    window.addEventListener('pagehide', stop);
    const localFlag = readLocal(flagKey);
    if (localFlag !== null) enabled = localFlag === '1';
    mode = readLocal(modeKey);
    const initialRevision = revision;
    try {
        chrome.storage.local.get([flagKey, modeKey], stored => {
            if (chrome.runtime.lastError) { begin(); return; }
            if (stored?.[flagKey] != null) enabled = [true, 1, '1'].includes(stored[flagKey]);
            if (revision === initialRevision && valid(stored?.[modeKey])) mode = stored[modeKey];
            begin();
        });
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local') return;
            if (changes[flagKey]) {
                enabled = changes[flagKey].newValue == null || [true, 1, '1'].includes(changes[flagKey].newValue);
                setLocal(flagKey, enabled ? '1' : '0'); begin();
            }
            if (valid(changes[modeKey]?.newValue)) mode = changes[modeKey].newValue;
        });
    } catch (_) { begin(); }
})();
