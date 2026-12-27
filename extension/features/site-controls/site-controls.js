/* Host for the standalone in-page settings menu. */
(() => {
    if (window.top !== window || !chrome?.runtime?.id || window.__vipSiteControlsReady) return;
    window.__vipSiteControlsReady = true;
    const lifetime = globalThis.VipLifecycle.createScope();

    const siteMenuUrl = chrome.runtime.getURL("site-menu/site-menu.html");
    const menuLocation = new URL(siteMenuUrl);
    // URL.origin reports 'null' for extension schemes, but MessageEvent.origin
    // uses chrome-extension://id (or moz-extension://id).
    const extensionOrigin = menuLocation.origin === 'null'
        ? menuLocation.protocol + '//' + menuLocation.host : menuLocation.origin;
    const labels = {
        en: ['Open Osu! ultimate', 'Close menu', 'The embedded menu could not be opened.', 'Try again'],
        ua: ['Відкрити Osu! ultimate', 'Закрити меню', 'Не вдалося відкрити вбудоване меню.', 'Спробувати ще раз'],
        ja: ['Osu! ultimate を開く', 'メニューを閉じる', '埋め込みメニューを開けませんでした。', '再試行'],
        de: ['Osu! ultimate öffnen', 'Menü schließen', 'Das eingebettete Menü konnte nicht geöffnet werden.', 'Erneut versuchen'],
        zh: ['打开 Osu! ultimate', '关闭菜单', '无法打开嵌入式菜单。', '重试'],
        pl: ['Otwórz Osu! ultimate', 'Zamknij menu', 'Nie można otworzyć osadzonego menu.', 'Spróbuj ponownie'],
    };
    const language = () => {
        let code = 'en';
        try { code = String(localStorage.getItem('osu_custom_bg_lang') || localStorage.getItem('osu_popup_lang') || 'en').toLowerCase(); } catch (_) {}
        if (code === 'uk' || code.startsWith('uk-')) return 'ua';
        return Object.keys(labels).find(key => code === key || code.startsWith(`${key}-`)) || 'en';
    };
    const host = document.createElement('div');
    host.id = 'vip-site-controls';
    host.style.cssText = 'position:fixed;inset:0 auto auto 0;width:0;height:0;z-index:999998;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { all:initial; font-family:Inter,'Segoe UI',Arial,sans-serif; color:#fff; }
        *, *::before, *::after { box-sizing:border-box; }
        button { font:inherit; cursor:pointer; }
        /* Fixed launcher rail outside the centered navbar; no scroll-dependent
           y coordinate, height measurement or toolbar collision correction. */
        .launcher { position:fixed; left:clamp(8px,calc(50% + var(--vip-ui-content-max-width,1000px) / 2 + 12px),calc(100% - 44px)); top:8px; display:block; width:36px; height:36px; padding:0; border:0; background:transparent; z-index:2; }
        .launcher:hover { filter:brightness(1.1); }
        .launcher.guided { outline:3px solid #ff80b6; outline-offset:3px; }
        .launcher.guided::after {
            content:""; position:absolute; pointer-events:none; left:50%; top:calc(100% + 13px);
            width:34px; height:48px; background:#ff80b6; transform:translateX(-50%);
            clip-path:polygon(50% 0,100% 38%,65% 38%,65% 100%,35% 100%,35% 38%,0 38%);
            animation:vip-point .65s ease-in-out infinite alternate;
        }
        @keyframes vip-point { to { transform:translate(-50%,12px); } }
        @media (prefers-reduced-motion:reduce) { .launcher.guided::after { animation:none; } }
        .launcher:focus-visible { outline:2px solid #ff71ab; outline-offset:3px; }
        .launcher-cover { display:block; width:100%; height:100%; object-fit:cover; }
        .panel-tools {
            position:fixed; right:12px; bottom:12px;
            width:clamp(110px,calc((100vw - var(--vip-ui-content-max-width,1000px)) / 2 - 18px),178px);
            display:grid; gap:3px; padding:4px;
            border:1px solid #ffffff24; border-radius:13px;
            background:#191821f5; box-shadow:0 4px 16px #0003;
        }
        .panel-tools button {
            display:flex; align-items:center; gap:6px; padding:8px; min-height:36px;
            font-size:12px; line-height:1.3; font-weight:600; text-align:left;
            border:0; border-radius:9px; color:#e4e3ed; background:none;
        }
        .panel-tools span { flex:1; min-width:0; overflow-wrap:anywhere; }
        .panel-tools svg { width:18px; height:18px; flex:none; color:#bbb8cb; }
        .panel-tools button:hover { background:#ffffff12; color:white; }
        .panel-tools button:focus-visible { outline:2px solid #ff80b6; }
        .panel-tools button[aria-pressed=true] { background:#ff66aa25; color:white; }
        .panel-tools button[aria-pressed=true] svg { color:#ff80b6; }
        .panel-tools button::after {
            content:""; width:6px; height:10px; margin:0 2px 3px auto;
            transform:rotate(45deg); border:solid #ff98c4; border-width:0 2px 2px 0; flex:none;
            visibility:hidden;
        }
        .panel-tools button[aria-pressed=true]::after { visibility:visible; }
        @media (max-width:1310px) {
            .panel-tools { width:44px; }
            .panel-tools button { justify-content:center; padding:6px; }
            .panel-tools span, .panel-tools button::after { display:none; }
        }
        @media (max-width:1100px) {
            .panel-tools { right:8px; bottom:8px; width:38px; padding:2px; }
        }
        [hidden] { display:none !important; }
      </style>
      <div class="panel-tools" hidden>
        <button type="button" data-panel="dark" aria-pressed="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
            <path d="M20.7 14.1A9 9 0 0 1 9.9 3.3a9 9 0 1 0 10.8 10.8Z"/>
          </svg><span></span>
        </button>
        <button type="button" data-panel="blur" aria-pressed="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/><path d="M12 3v18m3-14v10m3-7v4"/>
          </svg><span></span>
        </button>
      </div>
      <button type="button" class="launcher" aria-expanded="false" title="Osu! ultimate"><img class="launcher-cover" src="${chrome.runtime.getURL("assets/icons/icon128.png")}" alt=""></button>
      <section class="popup-panel" role="dialog" aria-label="Osu! ultimate" hidden>
        <iframe class="popup-frame" title="Osu! ultimate"></iframe>
        <div class="popup-fallback" hidden><span></span><button type="button"></button></div>
      </section>`;
    const launcher = shadow.querySelector('.launcher');
    const panel = shadow.querySelector('.popup-panel');
    host.append(panel);
    const panelSlot = document.createElement('slot');
    panelSlot.style.display = 'contents';
    shadow.append(panelSlot);
    const frame = panel.querySelector('.popup-frame');
    const fallback = panel.querySelector('.popup-fallback');
    const panelStyle = document.createElement('style');
    panelStyle.id = 'vip-site-controls-panel-style';
    panelStyle.textContent = `
      #vip-site-controls, #vip-site-controls * { box-sizing:border-box; }
      /* Raise the avatar popup above settings. The winter layers follow body
         in document order, so at the same level they stay above the header. */
      html body .nav2-header:has(.nav2__col--avatar .js-click-menu--active),
      html[data-vip-new-year] > body:has(.nav2__col--avatar .js-click-menu--active) ~ :is(#vip-halloween-top-web, #vip-new-year-snow),
      html body .login-box:has(.js-nav2--login-box.js-click-menu--active) {
          z-index:2147483647 !important;
      }
      /* Only narrow viewports lack the external gutter: reserve a native slot
         there so the fixed launcher remains accessible without covering the avatar. */
      @media (max-width:1112px) { html .nav2-header__body .nav2 { padding-right:52px !important; } }
      @media (min-width:761px) and (max-width:1400px) {
          body .vip-extra-floating-actions { top:72px; }
      }
      #vip-site-controls .popup-panel {
          position:fixed; left:var(--vip-panel-x); top:var(--vip-panel-y); z-index:4; transition:none;
          --narrow-width:410px;
          width:min(var(--narrow-width),calc(100vw - 16px)); height:min(790px,calc(100vh - var(--vip-panel-inset) - 8px));
          padding:0; border:1px solid #44404e; border-radius:var(--vip-ui-panel-radius, 16px); background:#191821;
          box-shadow:0 12px 40px #0007; overflow:hidden;
      }
      #vip-site-controls .popup-panel[data-wide] {
          width:min(880px,calc(100vw - 16px));
      }
      @media (min-width:716px) {
          #vip-site-controls .popup-panel[data-wide] { height:min(680px,calc(100vh - var(--vip-panel-inset) - 8px)); }
      }
      /* The ranking controls may load after the home page heading. Keep the
         outline on the controls as soon as they appear, or on the heading alone. */
      .vip-setting-location:not(:has(+ .vip-home-stats)),
      .vip-setting-location + .vip-home-stats {
          outline:3px solid #ff79ad !important; outline-offset:3px;
      }
      #vip-site-controls .popup-panel[data-location-dock="left"] { left:clamp(8px,1.9vw,48px); right:auto; }
      #vip-site-controls .popup-panel[data-location-dock="right"] { left:auto; right:clamp(8px,1.9vw,48px); }
      #vip-site-controls .popup-panel[data-location-dock="below-slider"] { top:auto; bottom:8px; }
      #vip-site-controls .popup-panel[data-location-dock="peek"] { opacity:.12; pointer-events:none; }
      #vip-site-controls .popup-panel[data-location-dock="bottom"] { top:auto; bottom:8px; height:min(320px,38vh); }
      #vip-site-controls .popup-panel[data-location-dock="top"] { top:8px; height:min(320px,38vh); }
      #vip-site-controls .popup-frame { display:block; width:100%; height:100%; border:0; border-radius:0; background:#191821; visibility:hidden; }
      #vip-site-controls .popup-fallback { position:absolute; inset:5px; display:grid; place-content:center; gap:16px; padding:24px; text-align:center; border-radius:15px; background:#11111b; color:#ddd; font-size:15px; z-index:3; }
      #vip-site-controls .popup-fallback button { padding:12px 18px; border:1px solid #ff71ab88; border-radius:10px; background:#ff71ab22; color:#fff; font-weight:700; cursor:pointer; }
      #vip-site-controls .popup-panel[hidden], #vip-site-controls .popup-fallback[hidden] { display:none !important; }
    `;
    (document.head || document.documentElement).append(panelStyle);
    let readyTimer = null;
    let frameReady = false, frameResetting=false, activeCategory='', activeMenuScroll=0;
    const revealPanel=()=>{
        if(panel.hidden)return;
        panel.style.opacity='1'; panel.style.pointerEvents='';
        frame.style.visibility=frameReady?'visible':'hidden';
    };

    // The launcher and the theme renderer can start in either order.
    const tools = globalThis.VipPanelTools ??= {};
    const toolbar = shadow.querySelector('.panel-tools');
    const toolLabels = {
        ua: ['Затемнити панелі', 'Блюр панелей'],
        en: ['Darken panels', 'Blur panels'],
        de: ['Panels abdunkeln', 'Panels weichzeichnen'],
        pl: ['Przyciemnij panele', 'Rozmycie paneli'],
        ja: ['パネルを暗くする', 'パネルをぼかす'],
        zh: ['加深面板背景', '模糊面板'],
    };
    const toolButtons = toolbar.querySelectorAll('button');
    for (const button of toolButtons) {
        button.addEventListener('click', () => tools.toggle?.(button.dataset.panel));
    }
    tools.render = () => {
        toolbar.hidden = !tools.state;
        if (toolbar.hidden) return;
        const names = toolLabels[language()];
        toolButtons.forEach((button, index) => {
            button.querySelector('span').textContent = button.title = names[index];
            button.setAttribute('aria-label', names[index]);
            button.setAttribute('aria-pressed', String(tools.state[button.dataset.panel]));
        });
    };
    lifetime.listen(window, 'vip-language-changed', tools.render);
    lifetime.listen(window, 'storage', event => {
        if (event.key === 'osu_custom_bg_lang') tools.render();
    });
    const applyLanguage = () => {
        tools.render();
        const [open, close, failed, retry] = labels[language()];
        launcher.setAttribute('aria-label', panel.hidden ? open : close);
        fallback.querySelector('span').textContent = failed;
        fallback.querySelector('button').textContent = retry;
    };
    // Clear a marker left by a previous build, without touching any other
    // native navbar padding or layout.
    for(const nav of document.querySelectorAll('.nav2[data-vip-launcher-inset="1"]')){
        if(nav.style.getPropertyValue('padding-right')==='48px'&&nav.style.getPropertyPriority('padding-right')==='important')nav.style.removeProperty('padding-right');
        nav.removeAttribute('data-vip-launcher-inset');
    }
    // Align fresh windows with the first content panel below the navbar. Only an ongoing visit carries a drag position.
    let manualPosition = null, panelDrag = null;
    const positionPanel = () => {
        if (panel.hidden || panelDrag?.moving) return;
        const button = launcher.getBoundingClientRect();
        const top = 104;
        panel.style.setProperty('--vip-panel-inset', top + 'px');
        const {width, height} = panel.getBoundingClientRect();
        const clamp = (v, max) => Math.max(0, Math.min(manualPosition ? v : Math.round(v), max));
        // Start the narrow panel below the launcher and expand to the left.
        // Reserve room for the profile shortcuts when both layouts fit.
        const viewport = document.documentElement.clientWidth;
        const narrowWidth = parseFloat(getComputedStyle(panel).getPropertyValue('--narrow-width'));
        const gutter = Math.max(8, Math.min(74, viewport - 880 - 8));
        const right = manualPosition?.right ?? (Math.min(button.left + 4 + narrowWidth, viewport - gutter) - 1);
        const x = clamp(right - width, innerWidth - width);
        // If the panel hit the viewport edge, reuse its visible anchor.
        if (manualPosition) manualPosition.right = x + width;
        const y = manualPosition?.y ?? top;
        panel.style.setProperty('--vip-panel-x', x + 'px');
        panel.style.setProperty('--vip-panel-y', clamp(y, innerHeight - height) + 'px');
    };
    const finishPanelDrag = (fromFrame = false) => {
        if (!panelDrag) return;
        if (fromFrame !== true) {
            frame.contentWindow?.postMessage({source:'VIP_OSU_SITE',type:'site-panel-drag-stop',id:panelDrag.id},extensionOrigin);
        }
        const {moving} = panelDrag;
        panelDrag = null;
        if (!moving) return;
        panel.style.transform = '';
        positionPanel();
    };
    const handlePanelDrag=data=>{
        if(data.type==='site-panel-drag-end'){
            if(panelDrag?.id===data.id)finishPanelDrag(true);
            return;
        }
        if(panel.hidden||!frameReady||
            !Number.isFinite(data.x)||!Number.isFinite(data.y)||!Number.isSafeInteger(data.id))return;
        if(data.type==='site-panel-drag-start'){
            finishPanelDrag();
            const rect=panel.getBoundingClientRect();
            panelDrag={id:data.id,startX:data.x,startY:data.y,rect};
        }else if(panelDrag?.id===data.id){
            const dx=data.x-panelDrag.startX,dy=data.y-panelDrag.startY;
            if(!panelDrag.moving){
                if(Math.abs(dx)+Math.abs(dy)<2)return;
                if(panel.dataset.locationDock){
                    delete panel.dataset.locationDock;
                    panel.style.setProperty('--vip-panel-x',panelDrag.rect.left+'px');
                    panel.style.setProperty('--vip-panel-y',panelDrag.rect.top+'px');
                    panelDrag.rect=panel.getBoundingClientRect();
                }
                panelDrag.moving=true;
            }
            const {left,top,width,height}=panelDrag.rect;
            const x=Math.max(0,Math.min(left+dx,innerWidth-width));
            const y=Math.max(0,Math.min(top+dy,innerHeight-height));
            manualPosition={right:x+width,y};
            panel.style.transform=`translate3d(${x-left}px,${y-top}px,0)`;
        }
    };
    // A fast release may land outside the moving iframe.
    lifetime.listen(window,'pointerup',finishPanelDrag,true);
    lifetime.listen(window,'pointercancel',finishPanelDrag,true);
    lifetime.listen(window,'blur',finishPanelDrag);
    let locationRequest = 0, locationHighlight = null, highlightTimer;
    const clearHighlight = () => {
        clearTimeout(highlightTimer);
        if (panel.dataset.locationDock === 'peek') delete panel.dataset.locationDock;
        locationHighlight?.classList.remove('vip-setting-location');
        locationHighlight = null;
    };
    const cancelLocation = () => {
        locationRequest++;
        clearHighlight();
        delete panel.dataset.locationDock;
    };
    const close = (keepFrame=false) => {
        activeCategory='';activeMenuScroll=0;
        finishPanelDrag();
        cancelLocation();
        clearNavigation();
        clearTimeout(readyTimer);
        host.style.zIndex = '999998';
        panel.hidden = true;
        fallback.hidden = true;
        launcher.setAttribute('aria-expanded', 'false');
        frame.style.visibility = 'hidden';
        if(keepFrame&&frameReady&&frame.contentWindow){
            frameResetting=true;
            frame.contentWindow.postMessage({source:'VIP_OSU_SITE',type:'site-menu-reset'},extensionOrigin);
        }else{
            frame.removeAttribute('src');frameReady=false;frameResetting=false;
        }
        manualPosition = null;
        applyLanguage();
    };
    const openMenu = (category = '',scrollTop=0,retry=false) => {
        if (!panel.hidden && !retry) return;
        activeCategory=category;
        activeMenuScroll=category?normalizeMenuScroll(scrollTop):0;
        host.style.zIndex = '2147483646';
        panel.hidden = false;
        fallback.hidden = true;
        launcher.setAttribute('aria-expanded','true');
        applyLanguage();
        panel.style.opacity='0';
        panel.style.pointerEvents='none';
        positionPanel();
        if(frameReady&&!category&&!retry){
            // A normal close preserves the fully initialized dashboard.
            if(!frameResetting){revealPanel();frame.contentWindow?.postMessage({source:'VIP_OSU_SITE',type:'site-menu-refresh'},extensionOrigin);}
        } else {
            frameReady=false;frameResetting=false;
            frame.style.visibility='hidden';
            const url = new URL(siteMenuUrl);
            if (category) url.searchParams.set('category', category);
            if (activeMenuScroll) url.searchParams.set('menuScroll', activeMenuScroll);
            frame.src = url.href;
        }
        clearTimeout(readyTimer);
        readyTimer=setTimeout(()=>{
            if(!panel.hidden&&(!frameReady||frameResetting)){
                fallback.hidden=false;
                revealPanel();
            }
        },5000);
    };
    let hintTimer;
    const hideHint = () => {
        clearTimeout(hintTimer);
        launcher.classList.remove('guided');
    };
    const showHint = () => {
        hideHint();
        launcher.classList.add('guided');
        hintTimer = setTimeout(hideHint, 8000);
    };
    chrome.runtime.onMessage.addListener((message, sender, respond) => {
        if (message?.action !== 'vipShowLauncher' || sender.id !== chrome.runtime.id) return;
        showHint();
        respond(true);
    });
    launcher.addEventListener('click', () => {
        hideHint();
        if (!panel.hidden) { requestClose(); return; }
        openMenu();
    });
    const validUserId = value => /^[1-9]\d*$/.test(String(value || '')) ? String(value) : '';
    const isOwnProfileRoute = id => new RegExp(`^/users/${id}(?:/(?:osu|taiko|fruits|mania))?/?$`).test(location.pathname);
    const nativeOwnUserId = () => {
        try {
            const user = JSON.parse(document.getElementById('json-current-user')?.textContent || 'null');
            const id = validUserId(user?.id || user?.user?.id);
            if (id) return id;
        } catch (_) {}
        for (const link of document.querySelectorAll('a.js-user-header.u-current-user-avatar, a.simple-menu__header.u-current-user-cover')) {
            try {
                const url = new URL(link.href,location.href);
                const id = url.origin === location.origin && url.pathname.match(/^\/users\/([1-9]\d*)(?:\/|$)/)?.[1];
                if (id) return id;
            } catch (_) {}
        }
        return '';
    };
    // Use the site's normal same-origin link navigation (Turbo when available),
    // instead of forcing a hard reload and exposing the loading background.
    const navigateSite=destination=>{
        const link=document.createElement('a');
        link.href=destination;link.dataset.turbo='true';link.hidden=true;
        document.body.append(link);link.click();link.remove();
    };
    // The settings iframe lives above the replaceable Turbo body. Only a new
    // document needs to reconstruct it. An empty category is the dashboard.
    const navigationKey = 'vip-site-controls-navigation-v2';
    const navigationDocumentId = crypto.randomUUID();
    const lastBeatmapKey = 'vip-site-controls-last-beatmap-v1';
    const utilityTargets = globalThis.VipSettings.utilityPageTargets;
    const allowedCategory = value => ['profile','beatmap','addons','other','gallery'].includes(value);
    const categoryOpen = () => !panel.hidden && allowedCategory(activeCategory);
    const normalizeMenuScroll = value => Number.isFinite(Number(value)) ? Math.min(100000, Math.max(0, Math.round(Number(value)))) : 0;
    function readNavigation() {
        try {
            const value = JSON.parse(sessionStorage.getItem(navigationKey) || 'null');
            if (value && (value.category === '' || allowedCategory(value.category)) && Number.isFinite(value.expiresAt)
                && value.expiresAt > Date.now() && (value.key == null || Object.hasOwn(utilityTargets, value.key))) return value;
        } catch (_) {}
        return null;
    }
    let pendingNavigation = readNavigation();
    function clearNavigation() {
        pendingNavigation = null;
        try { sessionStorage.removeItem(navigationKey); } catch (_) {}
    }
    function rememberNavigation(key = null) {
        pendingNavigation = {
            category: activeCategory, scroll: activeMenuScroll, key, position: manualPosition,
            sourceHref: location.href, sourceDocument: navigationDocumentId,
            expiresAt: Date.now() + 120000,
        };
        try { sessionStorage.setItem(navigationKey, JSON.stringify(pendingNavigation)); } catch (_) {}
    }
    function navigateWithMenu(destination, key = null) {
        rememberNavigation(key);
        navigateSite(destination);
    }
    const profilePath = path => /^\/users\/(?!create(?:\/|$)|lookup(?:\/|$)|disabled(?:\/|$))[^/]+(?:\/(?:osu|taiko|fruits|mania))?\/?$/.test(path);
    const beatmapPath = path => /^\/beatmapsets\/[1-9]\d*\/?$/.test(path);
    const mapsPath = path => /^\/beatmapsets\/?$/.test(path);
    function visitCategoryPage({category, userId, scroll}) {
        if (!categoryOpen() || activeCategory !== category || !['profile', 'beatmap'].includes(category)) return 'unavailable';
        const profile = category === 'profile';
        const id = profile && (nativeOwnUserId() || validUserId(userId));
        if (profile && !id) return 'unknown';
        if (profile ? isOwnProfileRoute(id) : mapsPath(location.pathname)) return 'stay';
        cancelLocation();
        activeMenuScroll = normalizeMenuScroll(scroll);
        navigateWithMenu(profile ? '/users/' + id : '/beatmapsets');
        return 'navigating';
    }
    const targetPath = (route,path) => ({
        profile:profilePath,beatmap:beatmapPath,maps:mapsPath,
        home:p=>p==='/' || (/^\/home\/?$/.test(p) && Boolean(document.querySelector('.user-home, .js-popular-beatmapsets'))),friends:p=>/^\/home\/friends\/?$/.test(p)
    })[route]?.(path);
    const mapUrl = value => {
        try {
            const url = new URL(value, location.origin);
            if (url.origin === location.origin && beatmapPath(url.pathname)) return url.pathname + url.search + url.hash;
        } catch (_) {}
        return '';
    };
    let lastRememberedBeatmap = '';
    const rememberBeatmap = () => {
        if (!beatmapPath(location.pathname)) return;
        const url = location.pathname+location.search+location.hash;
        if (url === lastRememberedBeatmap) return;
        lastRememberedBeatmap = url;
        try { sessionStorage.setItem(lastBeatmapKey,url); } catch (_) {}
    };
    const destinationFor = (route,userId) => {
        if (route === 'profile') {
            const id = nativeOwnUserId() || validUserId(userId);
            return id ? '/users/'+id : '';
        }
        if (route === 'home') return '/';
        if (route === 'friends') return '/home/friends';
        if (route === 'maps') return '/beatmapsets';
        if (route === 'beatmap') {
            let last = '';
            try { last = mapUrl(sessionStorage.getItem(lastBeatmapKey)); } catch (_) {}
            if (last) return last;
            // A map already linked on this page is a real, usable example.
            for (const link of document.querySelectorAll('a[href*="/beatmapsets/"]')) {
                if (link.closest('#vip-site-controls') || !isVisibleAnchor(link)) continue;
                const found = mapUrl(link.href);
                if (found) return found;
            }
        }
        return '';
    };
    const resultLocation = (key,result) => {
        if (frameReady && !panel.hidden) frame.contentWindow?.postMessage({source:'VIP_OSU_SITE',type:'setting-location-result',key,result},extensionOrigin);
    };
    const isVisibleAnchor = el => Boolean(el?.isConnected && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
    const findLocation = target => {
        if (target.section) {
            const found = globalThis.VipScorePageLocation?.(target.section);
            return isVisibleAnchor(found?.anchor) ? found : null;
        }
        for (const selector of target.selectors || []) {
            const element = Array.from(document.querySelectorAll(selector)).find(isVisibleAnchor);
            if (element) return {anchor:element,target:element};
        }
        return null;
    };
    const revealLocation = (found,key) => {
        clearHighlight();
        const {anchor,target} = found;
        const rect = anchor.getBoundingClientRect();
        const header = document.querySelector('.nav2-header')?.getBoundingClientRect();
        const headerBottom = header && header.top <= 5 && header.bottom > 0 && header.bottom < 180 ? header.bottom : 76;
        const timePanel = key === 'oep-util-top-time-highlight';
        // Profile tabs can become sticky during this jump, even from the top of the page.
        const tabsHeight = timePanel ? document.querySelector('.sticky-toolbar:has(.page-mode--profile-page-extra)')?.getBoundingClientRect().height || 0 : 0;
        const topInset = timePanel ? Math.min(60, headerBottom) + tabsHeight : headerBottom;
        const position = getComputedStyle(anchor).position;
        if (position !== 'fixed' && !anchor.closest('#vip-profile-action-stack,#randomizer-wrapper,.vip-extra-floating-actions')) {
            window.scrollTo({top:Math.max(0,window.scrollY+rect.top-topInset-18),behavior:'instant'});
        }
        // Temporarily move the panel out of the way without overwriting the
        // user's drag position. Narrow screens need vertical separation.
        const pr = panel.getBoundingClientRect(), tr = target.getBoundingClientRect();
        if (tr.left < pr.right && tr.right > pr.left && tr.top < pr.bottom && tr.bottom > pr.top) {
            const space = pr.width + Math.min(48, Math.max(8, innerWidth * .019)) + 6;
            if (tr.left >= space) panel.dataset.locationDock = 'left';
            else if (innerWidth - tr.right >= space) panel.dataset.locationDock = 'right';
            else if (timePanel) {
                // Keep the settings iframe at its normal size and preserve its scroll position.
                panel.dataset.locationDock = tr.bottom + 16 + pr.height <= innerHeight ? 'below-slider' : 'peek';
            }
            else if (innerWidth < space * 2) panel.dataset.locationDock = tr.top > innerHeight / 2 ? 'top' : 'bottom';
            else if (tr.left + tr.right > innerWidth) panel.dataset.locationDock = 'left';
        }
        locationHighlight = target;
        target.classList.add('vip-setting-location');
        highlightTimer = setTimeout(clearHighlight, panel.dataset.locationDock === 'peek' ? 1600 : 3200);
        resultLocation(key,'ok');
    };
    const showLocation = (key,category,userId,options={}) => {
        if (!Object.hasOwn(utilityTargets,key) || !allowedCategory(category) || panel.hidden || activeCategory!==category) return;
        cancelLocation();
        if(options.navigate!==false)clearNavigation();
        if(Number.isFinite(options.scroll))activeMenuScroll=normalizeMenuScroll(options.scroll);
        const target = utilityTargets[key], request = locationRequest;
        if (!targetPath(target.route,location.pathname)) {
            if(options.navigate===false){
                // Native redirects must not close the settings or trigger a navigation loop.
                resultLocation(key,target.route==='beatmap'?'need-map':'missing');return;
            }
            const destination = destinationFor(target.route,userId);
            if (!destination) { resultLocation(key,target.route==='beatmap'?'need-map':'missing'); return; }
            navigateWithMenu(destination, key);
            return;
        }
        const path = location.pathname;
        const needsSlider = key === 'oep-util-top-time-highlight';
        const until = Date.now() + (needsSlider ? 15000 : 6500);
        let requestedSection = null;
        const attempt = () => {
            if (request !== locationRequest || panel.hidden || path !== location.pathname) return;
            const found = findLocation(target);
            if (found) return revealLocation(found,key);
            // osu! mounts the score rows only after their placeholder enters the viewport.
            if (needsSlider && !requestedSection?.isConnected) {
                const section = document.querySelector('.user-profile-pages [data-page-id="top_ranks"]');
                if (isVisibleAnchor(section)) {
                    requestedSection = section;
                    section.scrollIntoView({block:'start', behavior:'instant'});
                }
            }
            if (Date.now() < until) setTimeout(attempt,125);
            else resultLocation(key,'missing');
        };
        // Let the site finish rendering and the side panel settle first.
        requestAnimationFrame(attempt);
    };
    function resumeNavigation(committed = false) {
        const pending = pendingNavigation;
        if (!pending) return;
        if (pending.expiresAt < Date.now()) { clearNavigation(); return; }
        const newDocument = pending.sourceDocument !== navigationDocumentId;
        if (!newDocument && !committed && location.href === pending.sourceHref) return;
        if (panel.hidden) {
            if (newDocument) {
                const pos = pending.position;
                manualPosition = Number.isFinite(pos?.right) && Number.isFinite(pos?.y) ? {right:pos.right,y:pos.y} : null;
                openMenu(pending.category, normalizeMenuScroll(pending.scroll));
            }
            return;
        }
        // A cached preview, a second body replacement or a slow frame must
        // never consume the pending target before it can actually be shown.
        if (!frameReady || activeCategory !== pending.category || turboLoading ||
            document.documentElement.hasAttribute('data-turbo-preview')) return;
        clearNavigation();
        if (pending.key) showLocation(pending.key, pending.category, null, {navigate:false, scroll:pending.scroll});
    }
    function requestClose() {
        if (frameReady && frame.contentWindow) frame.contentWindow.postMessage({source:'VIP_OSU_SITE',type:'request-close'},extensionOrigin);
        else close();
    }
    lifetime.listen(document, 'pointerdown', event => {
        if (panel.hidden || activeCategory || event.composedPath().includes(host)) return;
        if (event.target.closest?.('a[href], .nav2-header, .header-nav-mobile, .login-box, [data-turbo-frame]')) return;
        requestClose();
    }, true);
    fallback.querySelector('button').addEventListener('click', () => {
        // Reload in place. Clearing src first can race the new load with about:blank.
        openMenu(activeCategory, activeMenuScroll, true);
    });
    lifetime.listen(document, 'keydown', event => { if (event.key === 'Escape' && !panel.hidden) requestClose(); });
    const replyToMenu=(requestId,result)=>frame.contentWindow?.postMessage({source:'VIP_OSU_SITE',type:'site-menu-response',requestId,result},extensionOrigin);
    lifetime.listen(window, 'message', event => {
        if (event.origin !== extensionOrigin || event.source !== frame.contentWindow || event.data?.source !== 'VIP_OSU_SITE_MENU') return;
        if (event.data.type === 'site-menu-layout' || event.data.type === 'site-menu-ready') {
            finishPanelDrag();
            panel.toggleAttribute('data-wide', event.data.wide === true);
            positionPanel();
            if (event.data.type === 'site-menu-layout') return;
        }
        if (event.data.type === 'site-menu-ready') {
            if (panel.hidden) return;
            clearTimeout(readyTimer);
            frameReady = true;
            fallback.hidden = true;
            resumeNavigation();
            revealPanel();
        } else if(event.data.type==='site-menu-failed'){
            clearTimeout(readyTimer);fallback.hidden=false;revealPanel();
        } else if(event.data.type==='site-menu-reset-done'){
            frameResetting=false;
            if(!panel.hidden){clearTimeout(readyTimer);fallback.hidden=true;revealPanel();frame.contentWindow?.postMessage({source:'VIP_OSU_SITE',type:'site-menu-refresh'},extensionOrigin);}
        } else if (event.data.type === 'site-menu-close') {
            close(true);
        } else if (event.data.type === 'site-open-category-page') {
            if (frameReady) replyToMenu(event.data.requestId, visitCategoryPage(event.data));
        } else if (['site-panel-drag-start','site-panel-drag-move','site-panel-drag-end'].includes(event.data.type)) {
            handlePanelDrag(event.data);
        } else if(event.data.type==='site-utility-menu-scroll'){
            if(activeCategory===event.data.category&&!panel.hidden)activeMenuScroll=normalizeMenuScroll(event.data.scroll);
        } else if (event.data.type === 'site-show-setting') {
            if (frameReady && !panel.hidden) showLocation(event.data.key,event.data.category,event.data.userId,{scroll:event.data.scroll});
        } else if (event.data.type === 'utils-open' || event.data.type === 'utils-close') {
            if (panel.hidden) return;
            const next = event.data.type === 'utils-open' ? event.data.category : '';
            if (next && !allowedCategory(next)) return;
            if (activeCategory !== next) {
                cancelLocation();
                clearNavigation();
                activeCategory = next;
                activeMenuScroll = 0;
                positionPanel();
            }
        }
        else if (event.data.type === 'language-changed') {
            try { localStorage.setItem('osu_custom_bg_lang', event.data.lang); } catch (_) {}
            window.dispatchEvent(new Event('vip-language-changed'));
            applyLanguage();
        }
    });
    frame.addEventListener('error', () => { if (!panel.hidden) {fallback.hidden=false;revealPanel();} });
    let mountedBody = null, turboLoading = false, routeCommitPending = false;
    const mount = () => {
        if (!document.body) return;
        const bodyChanged = mountedBody !== document.body;
        const bodyReplaced=bodyChanged&&Boolean(mountedBody);
        const committed=bodyReplaced||routeCommitPending;
        routeCommitPending=false;
        mountedBody = document.body;
        // The launcher is a document-level overlay, outside Turbo's replaceable
        // body. Its live iframe remains attached during all settings jumps.
        if (bodyChanged) mountedBody.querySelectorAll('#vip-site-controls').forEach(copy => copy.remove());
        if (host.parentNode !== document.documentElement) document.documentElement.append(host);
        if (!panelStyle.isConnected) (document.head || document.documentElement).append(panelStyle);
        if (bodyChanged) {
            applyLanguage();
            window.VipBeatmapCards?.render(document);
        }
        rememberBeatmap();
        resumeNavigation(committed);
    };
    let positionScheduled = false;
    const schedulePosition = () => {
        if (panelDrag) finishPanelDrag();
        if (positionScheduled) return;
        positionScheduled = true;
        lifetime.frame(() => { positionScheduled = false; mount(); positionPanel(); });
    };
    mount();
    chrome.runtime.sendMessage({action:'vipTakeLauncher'}).then(action => {
        if (action === 'open') openMenu();
        if (action === 'hint') showHint();
    }).catch(() => {});
    applyLanguage();
    positionPanel();
    lifetime.listen(window, 'resize', schedulePosition, { passive:true });
    lifetime.listen(window.visualViewport, 'resize', schedulePosition, { passive:true });
    lifetime.listen(document, 'turbo:before-visit', () => { turboLoading = true; });
    const commitRoute = () => {
        turboLoading = document.documentElement.hasAttribute('data-turbo-preview');
        routeCommitPending = true;
        schedulePosition();
    };
    lifetime.listen(document, 'turbo:render', commitRoute);
    lifetime.listen(document, 'turbo:load', commitRoute);
    lifetime.listen(document, 'turbo:before-cache', () => {
        cancelLocation();
        if (!panel.hidden) finishPanelDrag();
    });
    lifetime.listen(window, 'pagehide', () => {
        if (!panel.hidden) rememberNavigation(pendingNavigation?.key);
    });
    lifetime.listen(window, 'pageshow', event => {
        if (event.persisted) {
            // A history entry may hold an old iframe, even if the user closed
            // that panel or selected another category on the page just left.
            const saved = readNavigation();
            if (!panel.hidden && (!saved || saved.category !== activeCategory)) close();
            pendingNavigation = saved;
            turboLoading = false;
            if (saved && categoryOpen() && frameReady) {
                activeMenuScroll = normalizeMenuScroll(saved.scroll);
                frame.contentWindow?.postMessage({source:'VIP_OSU_SITE',type:'site-menu-scroll',scroll:activeMenuScroll},extensionOrigin);
            }
        }
        schedulePosition();
    });
    const positionObserver = new MutationObserver(mutations => {
        if (mutations.every(m => m.target === host || host.contains(m.target))) return;
        schedulePosition();
    });
    // The launcher is fixed. DOM changes within individual scores, timers and
    // animated site widgets do not need to trigger layout work on every frame.
    positionObserver.observe(document.documentElement, { childList:true, attributes:true, attributeFilter:['data-turbo-preview'] });
    if (document.head) positionObserver.observe(document.head, { childList:true });
    lifetime.listen(window, 'hashchange', rememberBeatmap);
    lifetime.own(() => positionObserver.disconnect());
    lifetime.own(cancelLocation);
    lifetime.own(() => clearTimeout(readyTimer));
})();
