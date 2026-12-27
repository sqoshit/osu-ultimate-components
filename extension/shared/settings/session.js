const API_URL = "https://viptob.pp.ua";
const DISCORD_URL = "https://discord.gg/9qMTkYETy5";
const EXTENSION_POWER_KEY = 'vipExtensionPaused';
// Each extension document owns its session. Only persisted settings cross documents.
const account = { username: null, userId: null, loggedIn: false, supporter: false };
const power = { paused: false, pending: true, notice: '' };
const powerReady = chrome.storage.local.get(EXTENSION_POWER_KEY).then(stored => {
    power.paused = stored[EXTENSION_POWER_KEY] === true;
}, () => {});
/**
 * Proxy fetch through background.js to avoid CORS issues in Firefox.
 * Falls back to direct fetch if background script is unavailable.
 * Returns a Response-like object with .ok, .json(), .text() methods.
 */
async function bgFetch(url, options = {}) {
    await powerReady;
    if (power.paused) return { ok: false, status: 0, json: async () => ({}), text: async () => '' };
    const opts = { ...(options || {}) };
    try {
        if (new URL(url).origin === new URL(API_URL).origin) opts.credentials = 'include';
    } catch (_) {}

    // Try proxy through background.js first
    try {
        const response = await new Promise((resolve, reject) => {
            chrome.runtime.sendMessage(
                { action: "proxyFetchJSON", url, options: opts },
                (resp) => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                        return;
                    }
                    resolve(resp);
                }
            );
        });

        if (response && typeof response.httpOk !== 'undefined') {
            return {
                ok: response.httpOk,
                status: response.httpStatus || 0,
                json: async () => response.data,
                text: async () => JSON.stringify(response.data)
            };
        }
        // Old proxyFetch format (success/data) — still handle it
        if (response && response.success) {
            return {
                ok: true,
                status: 200,
                json: async () => response.data,
                text: async () => JSON.stringify(response.data)
            };
        }
        // proxyFetch returned failure
        return {
            ok: false,
            status: 0,
            json: async () => (response && response.data) || {},
            text: async () => JSON.stringify((response && response.data) || {})
        };
    } catch (bgErr) {
        // Background script unavailable — fall back to direct fetch
        console.log('[bgFetch] background proxy failed, falling back to direct fetch:', bgErr.message);
        if (power.paused || !['GET', 'HEAD'].includes(String(opts.method || 'GET').toUpperCase())) throw bgErr;
        const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) });
        return res;
    }
}
const isHalloweenEventActive = async () => {
    try {
        const response = await bgFetch(`${API_URL}/api/frame-events`, { method: 'GET', cache: 'no-store' });
        if (!response?.ok) return false;
        const data = await response.json();
        return Array.isArray(data?.events) && data.events.some(event => event?.active === true
            && (!event.event_id || event.event_id.startsWith('halloween-')));
    } catch (_) {
        // The control is event-only; hide it unless the server confirms an active event.
        return false;
    }
};

export { API_URL, DISCORD_URL, EXTENSION_POWER_KEY, account, power, powerReady, bgFetch, isHalloweenEventActive };
