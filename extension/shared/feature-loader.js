// Classic content scripts stay in the isolated world. The background accepts
// bundle names only; callers cannot choose code, paths, worlds or target tabs.
(() => {
    if (globalThis.VipFeatures) return;
    const pending = new Map();
    const ready = {
        zip: () => !!globalThis.JSZip,
        importer: () => !!globalThis.VipRefSheetImport,
        tournaments: () => !!globalThis.VipTournaments,
        playerCompare: () => !!globalThis.VipPlayerCompare,
        lobbyFinder: () => !!globalThis.VipLobbyFinder,
        inventory: () => !!globalThis.VipInventory,
        matchCost: () => !!globalThis.VipMatchCost,
        chatMedia: () => !!globalThis.VipChatMedia,
        homeBeatmapStats: () => !!globalThis.VipHomeBeatmapStats,
        homeClientStats: () => !!globalThis.VipHomeClientStats,
        osuKai: () => !!globalThis.VipOsuKai,
        osuGd: () => !!globalThis.VipOsuGd,
    };
    const load = name => {
        if (!Object.hasOwn(ready, name)) return Promise.reject(new Error('Unknown feature: ' + name));
        if (ready[name]()) return Promise.resolve();
        if (pending.has(name)) return pending.get(name);
        const task = (async () => {
            for (const dependency of globalThis.VipFeatureCatalog[name]?.dependencies || []) await load(dependency);
            await new Promise((resolve, reject) => {
                chrome.runtime.sendMessage({action:'loadFeature', feature:name}, response => {
                    const error = chrome.runtime.lastError;
                    if (error || !response?.success) reject(new Error(error?.message || response?.error || 'Feature load failed'));
                    else resolve();
                });
            });
            if (!ready[name]()) throw new Error('Feature did not initialize: ' + name);
        })();
        pending.set(name, task);
        const forget = () => { if (pending.get(name) === task) pending.delete(name); };
        task.then(forget, forget);
        return task;
    };
    globalThis.VipFeatures = Object.freeze({load});
})();
