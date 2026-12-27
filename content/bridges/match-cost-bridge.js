// Passively observe osu!'s existing match-history requests. No polling or API token.
(() => {
    'use strict';
    if (window.__vipMatchCostBridge) return;
    window.__vipMatchCostBridge = true;
    function matchId(value) {
        try { const url = new URL(value, location.href); return url.origin === location.origin ? url.pathname.match(/^\/community\/matches\/(\d+)\/?$/)?.[1] : null; } catch (_) { return null; }
    }
    function publish(match, data) {
        if (!data || String(data.match?.id) !== match || !Array.isArray(data.events) || data.events.length > 500) return;
        window.postMessage({ type: 'VIP_MATCH_COST_DATA', match, data }, location.origin);
    }
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...args) {
        const match = String(method).toUpperCase() === 'GET' ? matchId(url) : null;
        if (match) this.addEventListener('load', () => {
            if (this.status !== 200) return;
            try { publish(match, this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch (_) {}
        }, { once: true });
        return open.call(this, method, url, ...args);
    };
    const fetch = window.fetch;
    window.fetch = function (input, options) {
        const match = matchId(typeof input === 'string' || input instanceof URL ? input : input?.url);
        const result = fetch.call(this, input, options);
        if (match && String(options?.method ?? input?.method ?? 'GET').toUpperCase() === 'GET') result.then(response => {
            if (response.ok && response.headers.get('content-type')?.includes('json')) response.clone().json().then(data => publish(match, data)).catch(() => {});
        }).catch(() => {});
        return result;
    };
})();
