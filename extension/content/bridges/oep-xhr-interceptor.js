(() => {
if (window.__vipScoresInterceptorReady) return;
window.__vipScoresInterceptorReady = true;
window.__OEP_LB_LIMIT = 100;
window.__OEP_LB_OFFSET = 0;

(function() {
    function patchUrl(rawUrl) {
        const src = String(rawUrl || '');
        if (!src) return src;
        try {
            const u = new URL(src, location.origin);
            if (u.origin !== location.origin) return src;
            if (!/^\/beatmaps\/\d+\/scores$/i.test(u.pathname)) return src;
            
            u.searchParams.set('limit', String(window.__OEP_LB_LIMIT));
            if (window.__OEP_LB_OFFSET > 0) {
                u.searchParams.set('offset', String(window.__OEP_LB_OFFSET));
            } else {
                u.searchParams.delete('offset');
            }
            
            if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(src)) return u.toString();
            if (src.startsWith('//')) return '//' + u.host + u.pathname + u.search + u.hash;
            return u.pathname + u.search + u.hash;
        } catch (e) {
            return src;
        }
    }
    
    const nativeXhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url, ...rest) {
        return nativeXhrOpen.call(this, method, patchUrl(url), ...rest);
    };
    
    const nativeFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
        if (typeof input === 'string' || input instanceof URL) {
            return nativeFetch(patchUrl(String(input)), init);
        } else if (input instanceof Request) {
            const newUrl = patchUrl(input.url);
            if (newUrl !== input.url) {
                return nativeFetch(new Request(newUrl, input), init);
            }
        }
        return nativeFetch(input, init);
    };
})();

window.addEventListener('message', (e) => {
    if (e.source === window && e.origin === location.origin && e.data) {
        if (e.data.action === 'OEP_NEXT_PAGE') {
            window.__OEP_LB_OFFSET += 100;
        } else if (e.data.action === 'OEP_PREV_PAGE') {
            window.__OEP_LB_OFFSET = Math.max(0, window.__OEP_LB_OFFSET - 100);
        } else if (e.data.action === 'OEP_RESET_PAGE') {
            window.__OEP_LB_OFFSET = 0;
        }
    }
});

})();
