// Track native Turbo navigation in MAIN without replacing its renderer,
// network requests, teardown, history, or links outside known page tabs.
(() => {
    if (window.__vipThemeNavigationBridge) return;
    window.__vipThemeNavigationBridge=true;
    let pendingUrl=null;
    const publishDestination=value => {
        try {
            const url=new URL(String(value),location.href);
            if(url.origin!==location.origin) return;
            document.documentElement?.setAttribute('data-vip-theme-next-path',url.pathname);
        } catch (_) {}
    };
    const syncLobbyRoute = value => {
        try {
            const url = new URL(value, location.href);
            const enabled = url.origin === location.origin && /^\/users\/\d+\/realtime\/?$/.test(url.pathname)
                && url.searchParams.get('vip-lobbies') === '1';
            const root = document.documentElement;
            if (enabled && !root.hasAttribute('data-vip-lobby-route')) root.setAttribute('data-vip-lobby-route', '');
            else if (!enabled && root.hasAttribute('data-vip-lobby-route')) root.removeAttribute('data-vip-lobby-route');
        } catch (_) {}
    };
    syncLobbyRoute(location.href);
    const clearNativeRender = () => document.documentElement?.removeAttribute('data-vip-theme-native-render');
    document.addEventListener('turbo:before-visit', event => { clearNativeRender(); pendingUrl=event.detail?.url || null; if(pendingUrl) publishDestination(pendingUrl); },true);
    document.addEventListener('turbo:visit', event => {
        if (event.detail?.action !== 'restore') return;
        clearNativeRender();
        pendingUrl = event.detail.url || location.href;
        publishDestination(pendingUrl);
        document.dispatchEvent(new Event('vip-theme:restore'));
    }, true);
    document.addEventListener('turbo:before-render', event => {
        const visit=window.Turbo?.navigator?.currentVisit;
        const url=visit?.location?.href || visit?.location?.toString?.() || pendingUrl || location.href;
        publishDestination(url);
        const detail=event.detail || {};
        if(typeof detail.render!=='function') {
            syncLobbyRoute(url);
            clearNativeRender();
            return;
        }
        const nativeRender=detail.render;
        document.documentElement?.setAttribute('data-vip-theme-native-render','pending');
        detail.render=function(...args) {
            try {
                publishDestination(url);
                syncLobbyRoute(url);
                // CustomEvent.detail page objects are opaque in extension worlds.
                // A native DOM relatedTarget transfers the pending body without
                // reparenting it or exposing page JavaScript objects.
                const target=args[1] || detail.newBody || document.body;
                document.dispatchEvent(new FocusEvent('vip-theme:commit',{relatedTarget:target}));
                return nativeRender.apply(this,args);
            } finally {
                clearNativeRender();
            }
        };
    },true);
    document.addEventListener('turbo:render', () => { clearNativeRender(); },true);
    document.addEventListener('turbo:load', () => { pendingUrl=null; syncLobbyRoute(location.href); document.documentElement?.removeAttribute('data-vip-theme-next-path'); clearNativeRender(); },true);
    const tabFamily=pathname => {
        const profile=/^\/users\/(?!create(?:\/|$)|lookup(?:\/|$)|disabled(?:\/|$))([^/]+)(?:\/(?:osu|taiko|fruits|mania|playlists|realtime|ranked-play|multiplayer|posts|modding(?:\/(?:discussions|posts|votes|votes-given|votes-received|kudosu))?))?\/?$/.exec(pathname);
        if(profile) return 'profile:'+profile[1];
        const team=/^\/teams\/(\d+)(?:\/(?:osu|taiko|fruits|mania|leaderboard(?:\/(?:osu|taiko|fruits|mania))?|members|edit))?\/?$/.exec(pathname);
        if(team) return 'team:'+team[1];
        const beatmapset=/^\/beatmapsets\/(\d+)(?:\/(?:discussion(?:\/[^/]+){0,3}|discussions))?\/?$/.exec(pathname);
        if(beatmapset) return 'beatmapset:'+beatmapset[1];
        if(/^\/beatmaps\/packs\/?$/.test(pathname)) return 'packs';
        const room=/^\/(?:multiplayer\/rooms|community\/matches|rooms)\/(\d+)(?:\/[^/]+)?\/?$/.exec(pathname);
        if(room) return 'match:'+room[1];
        // This is an allow-list of genuine tab groups, not a general-purpose
        // site link interceptor. Native data-turbo=false always wins below.
        for(const family of ['rankings','artists','news','changelog','download','search','store','contests','groups','account','friends','follows','notifications']) {
            if(new RegExp('^/'+family+'(?:/|$)').test(pathname)) return family;
        }
        if(/^\/beatmaps\/artists(?:\/|$)/.test(pathname)) return 'artists';
        const home=/^\/home\/(account|friends|follows|notifications|news|changelog|download|search)(?:\/|$)/.exec(pathname);
        if(home) return home[1];
        const forum=/^\/community\/forums(?:\/|$)/.test(pathname);
        if(forum) return 'forum';
        if(/^\/community\/chat(?:\/|$)/.test(pathname)) return 'chat';
        return null;
    };
    window.addEventListener('click',event => {
        if(event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link=event.target?.closest?.('a.header-nav-v4__link, a.header-nav-mobile__item');
        if(!link || link.hasAttribute('download') || (link.target && link.target!=='_self') || link.closest('[data-turbo="false"]')) return;
        if(!document.getElementById('custom-osu-style') && !document.getElementById('vip-theme-early-style')) return;
        let target; try {target=new URL(link.href,location.href);} catch(_) {return;}
        const family=tabFamily(location.pathname);
        const targetFamily=tabFamily(target.pathname);
        if(target.origin!==location.origin || !family || !targetFamily || target.href===location.href || target.hash || typeof window.Turbo?.visit!=='function') return;
        publishDestination(target.pathname);
        try {window.Turbo.visit(target.href);} catch(_) {return;}
        event.preventDefault();
        event.stopImmediatePropagation();
    },true);
})();
