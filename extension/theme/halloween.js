// Panel-bound seasonal art: CSS owns placement; scrolling never rewrites coordinates.
(() => {
    if (globalThis.VipHalloween) return;
    const KEY = 'oep-util-halloween';
    const NEW_YEAR_KEY = 'oep-util-new-year';
    const MARKER = 'data-vip-halloween-panel';
    const ANCHOR = 'data-vip-halloween-anchor';
    const PAINT = 'data-vip-halloween-paint';
    const STATIC = 'data-vip-halloween-static';
    const TOP_WEB = 'vip-halloween-top-web';
    const SHARED = ['library', 'home', 'page-shell', 'header-shell', 'map-details', 'discussion-list', 'search-shell', 'popup-shell', 'forum-reply']
        .map(role => `[${MARKER}="${role}"]`).join(', ');
    const flag = globalThis.VipSettings.utilityFlag;
    // Turbo can redraw a tab after Chrome invalidates its extension context.
    let assetRoot;
    try {
        assetRoot = chrome.runtime.getURL('assets/');
    } catch (error) {
        if (error.message?.includes('Extension context invalidated')) return;
        throw error;
    }
    const url = name => `${assetRoot}halloween/${name}.png`;
    const winterUrl = name => `${assetRoot}new-year/${name}.webp`;
    const mounts = new Map();
    const marked = new Set();
    const repaint = new WeakSet();
    const setIfChanged = (el, key, value) => {
        if (el.getAttribute(key) !== value) el.setAttribute(key, value);
    };
    const boundToggles = new WeakSet();
    const preferences = new Map();
    let preferencesReady = false;
    let enabled = false, serverEventActive = false;
    let previewMode = null, themeActive = false;
    let scanTimer = 0, geometryTimer = 0, topWeb = null, lastBody = null, language = 'en';
    let snow = null;
    let eventCheckAt = 0, eventCheckPromise = null;
    // Native slide animations write these inline properties every frame. They
    // move an existing panel without changing which layer owns its paint.
    const geometryProperties = new Set([
        'height', 'min-height', 'max-height', 'width', 'min-width', 'max-width',
        'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'margin-block', 'margin-block-start', 'margin-block-end', 'margin-inline', 'margin-inline-start', 'margin-inline-end',
        'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'padding-block', 'padding-block-start', 'padding-block-end', 'padding-inline', 'padding-inline-start', 'padding-inline-end',
        'overflow', 'overflow-x', 'overflow-y', 'top', 'right', 'bottom', 'left',
        'inset', 'inset-block', 'inset-inline', 'opacity', 'transform', 'transform-origin', 'translate', 'scale', 'rotate', 'will-change',
    ]);
    const styleProbe = document.createElement('span').style;
    const paintStyleSignature = text => {
        styleProbe.cssText = text || '';
        return [...styleProbe].filter(name => !geometryProperties.has(name)).sort()
            .map(name => `${name}:${styleProbe.getPropertyValue(name)}!${styleProbe.getPropertyPriority(name)}`).join(';');
    };
    const updateToggle = button => {
        const uk = ['ua', 'uk'].includes(language);
        const name = eventTheme === 'new-year' ? (uk ? 'Новий рік' : 'New Year') : 'Halloween';
        const label = (uk ? (enabled ? 'Вимкнути ' : 'Увімкнути ') : (enabled ? 'Disable ' : 'Enable ')) + name;
        setIfChanged(button, 'aria-label', label);
        setIfChanged(button, 'aria-pressed', String(enabled));
        setIfChanged(button, 'title', label);
    };

    let participationBusy = false;
    // Local decorations can run without an event. Participation and rewards
    // always require a confirmed active event from the server.
    let winterDisabled = false;
    const localWinter = () => {
        const month = new Date().getMonth();
        return !winterDisabled && (month === 11 || month === 0);
    };
    let eventTheme = 'halloween';
    let serverTheme = 'halloween';
    let frameReward = null;
    let confirmedFrameClaim = null;
    const setFrameReward = next => {
        const changed = Boolean(frameReward) !== Boolean(next);
        frameReward = next;
        if (changed) document.dispatchEvent(new Event('vip-frame-reward-change'));
    };
    const markFrameRewardClaimed = (userId, eventId) => {
        if (!userId || !eventId) return;
        confirmedFrameClaim = { userId, eventId };
        if (frameReward?.userId === userId && frameReward.eventId === eventId) setFrameReward(null);
    };
    const activeEvent = response => response?.httpOk && Array.isArray(response.data?.events)
        ? response.data.events.find(event => event.active && (!event.event_id || /^(?:halloween|new-year)-[0-9]{4}$/.test(event.event_id))) : null;
    const themeOf = event => event?.event_id?.startsWith('new-year-') ? 'new-year' : 'halloween';
    const updateServerEvent = response => {
        const valid = response?.httpOk && Array.isArray(response.data?.events);
        const event = activeEvent(response);
        if (valid) {
            const now = new Date();
            const year = now.getFullYear() + Number(now.getMonth() === 11);
            winterDisabled = response.data.events.some(e => e?.event_id === 'new-year-' + year && e.active === false);
        }
        serverEventActive = Boolean(event);
        serverTheme = themeOf(event);
        const userId = response?.httpOk ? String(response.data?.user_id || '') : '';
        const eventId = event?.event_id;
        // An in-flight status response may predate the inventory's successful claim.
        const justClaimed = confirmedFrameClaim?.eventId === eventId && confirmedFrameClaim?.userId === userId;
        if (userId && eventId && !justClaimed) confirmedFrameClaim = null;
        setFrameReward(userId && eventId && event.rewards_ready && !event.claimed_key && !justClaimed
            ? { userId, eventId } : null);
        apply();
        return event;
    };
    const eventRequest = (path, method = 'GET') => new Promise(resolve => {
        chrome.runtime.sendMessage({action: 'proxyFetchJSON', url: `https://viptob.pp.ua/api/frame-events${path || '?seasonal=2'}`,
            options: {method, credentials: 'include', cache: 'no-store'}}, response => resolve(chrome.runtime.lastError ? null : response));
    });
    const refreshServerStatus = (force = false) => {
        if (eventCheckPromise) return eventCheckPromise;
        if (Date.now() - eventCheckAt < (force ? 2000 : 10000)) return Promise.resolve(serverEventActive);
        eventCheckAt = Date.now();
        eventCheckPromise = eventRequest('').then(response => {
            return Boolean(updateServerEvent(response));
        }).catch(() => {
            serverEventActive = false;
            setFrameReward(null);
            apply();
            return false;
        }).finally(() => { eventCheckPromise = null; });
        return eventCheckPromise;
    };
    const recordParticipation = async (clickedTheme = eventTheme) => {
        if (participationBusy) return;
        participationBusy = true;
        try {
            const existing = await eventRequest('');
            if (!existing?.httpOk) return;
            const event = updateServerEvent(existing);
            if (!event || themeOf(event) !== clickedTheme || event.participated || event.claimed_key || existing.data?.guest_participated) {
                document.getElementById('vip-halloween-reward')?.remove();
                return;
            }
            const suffix = event.event_id ? `?event_id=${encodeURIComponent(event.event_id)}` : '';
            const response = await eventRequest('/participate' + suffix, 'POST');
            if (!response) return;
            const uk = ['ua', 'uk'].includes(language);
            const data = response.data || {};
            const active = (data.events || []).find(item => item.active && item.event_id === event.event_id);
            if (!active && response.httpOk) return;
            if (data.new_participation === false || active?.claimed_key) {
                document.getElementById('vip-halloween-reward')?.remove();
                return;
            }
            // Older servers lack guest status. Remember only the guest notice, never an account's eligibility.
            if (data.status === 'login_required') {
                const noticeKey = `vip-halloween-guest-notice:${event.event_id}`;
                const stored = await new Promise(resolve => chrome.storage.local.get([noticeKey], resolve));
                if (stored[noticeKey]) { document.getElementById('vip-halloween-reward')?.remove(); return; }
                chrome.storage.local.set({[noticeKey]: true});
            }
            let box = document.getElementById('vip-halloween-reward');
            if (!box) {
                box = document.createElement('div'); box.id = 'vip-halloween-reward';
                box.setAttribute('role', 'status'); document.body.append(box);
            }
            box.dataset.season = clickedTheme;
            box.replaceChildren();
            const message = document.createElement('span');
            const rewardsPending = active?.rewards_ready === false;
            message.textContent = !response.httpOk ?
                (response.httpStatus === 401 ? (uk ? 'Увійди в Styler і натисни декорацію, щоб зберегти участь.' : 'Sign in to Styler, then click the decoration to save your participation.') :
                (uk ? 'Не вдалося зберегти участь. Повтори клік пізніше.' : 'Could not save participation. Try clicking again later.')) :
                data.status === 'login_required' ?
                (uk ? 'Клік збережено в цьому браузері на 90 днів. Увійди в Styler, щоб прив’язати участь до акаунта.' : 'Your click is saved in this browser for 90 days. Sign in to Styler to link participation to your account.') :
                rewardsPending ? (uk ? 'Участь збережено. Новорічні рамки ще готуються.' : 'Participation saved. New Year frames are coming soon.') :
                (active?.claimed_key ? (uk ? 'Твоя рамка цього року вже збережена назавжди.' : 'Your frame for this year is already yours forever.') :
                (uk ? 'Обери одну рамку назавжди.' : 'Choose one frame to keep forever.'));
            const link = document.createElement('a');
            link.href = 'https://viptob.pp.ua/frames'; link.target = '_blank'; link.rel = 'noopener';
            link.textContent = uk ? 'Обрати рамку ↗' : 'Choose frame ↗';
            const close = document.createElement('button'); close.type = 'button'; close.textContent = '×';
            close.setAttribute('aria-label', uk ? 'Закрити' : 'Close'); close.addEventListener('click', () => box.remove());
            box.append(message);
            if (!rewardsPending) box.append(link);
            box.append(close);
        } finally { participationBusy = false; }
    };
    const unmount = (element, layer) => {
        layer.remove();
        element.removeAttribute(ANCHOR);
        element.removeAttribute(STATIC);
        mounts.delete(element);
    };
    const bindToggle = button => {
        updateToggle(button);
        // Turbo snapshots clone DOM, not listeners. Adopt their image nodes and
        // reconnect each cloned button once instead of duplicating decorations.
        if (boundToggles.has(button)) return;
        boundToggles.add(button);
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            if (previewMode) {
                document.dispatchEvent(new Event('vip-new-year:preview-toggle'));
                return;
            }
            const theme = eventTheme;
            chrome.storage.local.set({[theme === 'new-year' ? NEW_YEAR_KEY : KEY]: !enabled});
            if (serverEventActive) recordParticipation(theme);
        });
    };
    const clear = (keepToggle = false) => {
        topWeb?.remove();
        topWeb = null;
        snow?.remove();
        snow = null;
        for (const [element, layer] of mounts) {
            if (!keepToggle || !element.isConnected || !layer.querySelector('.vip-halloween-toggle')) unmount(element, layer);
        }
        for (const element of marked) {
            element.removeAttribute(MARKER);
            element.removeAttribute(PAINT);
        }
        marked.clear();
    };
    const visible = element => element && element.offsetWidth >= 120 && element.offsetHeight >= 32 &&
        !element.closest('[hidden], [aria-hidden="true"]') && getComputedStyle(element).visibility !== 'hidden';
    const nativePaint = (element, pseudo = null) => {
        const css = getComputedStyle(element, pseudo);
        const result = {image: css.backgroundImage, color: css.backgroundColor, content: css.content, display: css.display, radius: css.borderRadius};
        return result;
    };
    const hasPaint = css => css.image !== 'none' || !['transparent', 'rgba(0, 0, 0, 0)'].includes(css.color);
    const paintLayer = element => {
        for (const name of ['after', 'before']) {
            const css = nativePaint(element, `::${name}`);
            if (!['none', 'normal'].includes(css.content) && css.display !== 'none' && hasPaint(css)) return name;
        }
        return 'self';
    };
    const surface = (element, role, layer) => {
        // The existing winter texture is ours, not native cover artwork.
        const image = nativePaint(element, layer === 'self' ? null : `::${layer}`).image;
        if (image.includes(winterUrl('frost-top'))) return role;
        return /(?:url|image-set)\(/i.test(image) ? 'artwork' : role;
    };
    const collect = () => {
        const panels = [], seen = new Set();
        const add = (element, role) => {
            if (visible(element) && !seen.has(element)) {
                panels.push({element, role});
                seen.add(element);
            }
        };
        const nativeNav = document.querySelector('.nav2-header');
        add(eventTheme === 'new-year' && nativeNav && paintLayer(nativeNav) !== 'self'
            ? nativeNav : document.querySelector('.nav2-header__body'), 'nav');
        add(document.querySelector('.landing-nav'), 'nav');
        // Route families (home, friends, follows, account, news, wiki, rankings,
        // teams, contests, etc.) use the same enclosing Glass pseudo-backdrop.
        // Discover its actual paint instead of maintaining a list of page URLs.
        document.querySelectorAll('.osu-layout__section, .js-react[data-react="artist-tracks-index"]').forEach(el => {
            const css = nativePaint(el);
            if (paintLayer(el) !== 'self' || (hasPaint(css) && parseFloat(css.radius) >= 8)) add(el, el.querySelector('.beatmapsets') ? 'library' :
                el.querySelector('.user-home') ? 'home' : 'page-shell');
        });
        document.querySelectorAll('.header-v4').forEach(el => {
            if (paintLayer(el) !== 'self') add(el, 'header-shell');
        });
        document.querySelectorAll('.header-v4__content').forEach(el => {
            if (hasPaint(nativePaint(el)) || paintLayer(el) !== 'self') add(el, 'header-shell');
        });
        document.querySelectorAll('.header-v4__row--title, .header-v4__row--bar')
            .forEach(el => add(el, 'header'));
        // Map description, nominators, graphs and tag suggestions share one
        // enclosing Glass panel. Colour its full backdrop without inner tinting.
        document.querySelectorAll('.beatmapset-info').forEach(el => add(el, 'map-details'));
        document.querySelectorAll('.beatmap-discussions, .beatmapset-discussions-toolbar ~ .beatmapset-events')
            .forEach(el => add(el, 'discussion-list'));
        add(document.querySelector('.profile-info'), 'hero');
        document.querySelectorAll('#profile-unified-stack, #vip-modding-detail-stack, .page-mode--profile-page-extra, .profile-detail, .profile-detail-bar, .profile-links, .profile-detail-header')
            .forEach(el => add(el, 'surface'));
        document.querySelectorAll('.osu-page--beatmapsets-search-header, .beatmapsets__search-header, .beatmapsets__toolbar, .beatmapsets__content, .sticky-header__body, .beatmapset-header__info, .beatmapset-info__box, .page-extra, .medals-group, .user-home__content, .rankings-table, .footer')
            .forEach(el => add(el, 'surface'));
        // These layouts have independent panels outside .osu-page (download,
        // support, multiplayer and score pages). Artwork is checked before paint.
        document.querySelectorAll('.notification-popup, .nav2__menu-popup').forEach(el => add(el, 'popup-shell'));
        document.querySelectorAll('.forum-topic-reply').forEach(el => add(el, 'forum-reply'));
        document.querySelectorAll('.download-page__header, .download-page__guide, .support-page, .ranking-page, .notification-stacks, .chat-console, .multiplayer-room, .score-info, .score-details, .team-info, .team-members, .team-leaderboard')
            .forEach(el => add(el, 'surface'));
        if (eventTheme === 'new-year') {
            // The score header, map and stats share one rounded Glass surface.
            // Nested rows must not restart the frost texture at their own edges.
            add(document.querySelector('html.vip-glass-enabled .js-react[data-react="scores-show"]'), 'page-shell');
            document.querySelectorAll('.profile-badges, .profile-tournament-banner, .vip-lobby-finder')
                .forEach(el => add(el, 'surface'));
        }
        // On map details the enclosing box owns the status and statistics
        // background. Standalone stats remain a fallback for older layouts.
        document.querySelectorAll('.beatmapset-header__box--stats, .beatmapset-stats').forEach(el => {
            if (el.matches('.beatmapset-stats') && visible(el.closest('.beatmapset-header__box--stats'))) return;
            add(el, 'surface');
        });
        // The details panel already paints behind its adjacent filter toolbar.
        document.querySelectorAll('.beatmapset-discussions-toolbar').forEach(el => {
            if (!el.matches('html.vip-glass-enabled .osu-page--small:has(> .beatmap-discussions-header-bottom) + .osu-page--full > .beatmapset-discussions-toolbar')) add(el, 'surface');
        });
        document.querySelectorAll('.beatmap-discussions-header-bottom, .sticky-toolbar, .beatmap-discussion-new-float, .beatmap-discussions > .page-title, .beatmap-discussions__toolbar, .beatmap-discussion')
            .forEach(el => add(el, 'surface'));
        document.querySelectorAll('form[action*="/users/"][action*="/posts"] .search-header, form[action*="/users/"][action*="/posts"] .search')
            .forEach(el => add(el, 'search-shell'));
        // Root pages without their own panel children (rankings, store, forum,
        // etc.) also receive the palette. Skip navigation and grid containers:
        // native map/product artwork and user widgets remain untouched.
        document.querySelectorAll('.osu-page').forEach(el => {
            // The site's empty global banner is layout only, not a colour panel.
            if (el.matches('.osu-page--notification-banners') && !el.childElementCount) return;
            if (el.closest('.nav2-header, .sticky-header, form[action*="/users/"][action*="/posts"]') ||
                el.querySelector('.profile-info, .user-profile-pages, .beatmapsets, .beatmapset-header, .beatmapset-info, .page-extra, .beatmap-discussions-header-top, .beatmap-discussions-header-bottom, .beatmapset-discussions-toolbar, .beatmap-discussions, .beatmap-discussion-new-float')) return;
            const winterGlass = eventTheme === 'new-year' && document.documentElement.classList.contains('vip-glass-enabled');
            // The artist grid includes empty space below the sidebar. Frost only its cards.
            if (winterGlass && el.matches('.osu-page--artist')) {
                el.querySelectorAll('.artist__description, .artist-album, .artist__links-area')
                    .forEach(card => add(card, 'surface'));
                return;
            }
            // The checkout notice paints its own rounded gradient inside a transparent wrapper.
            if (winterGlass && el.matches('.no-print:has(> .store-notice)')) return;
            // The transparent store wrapper extends below the rounded grid.
            const grid = winterGlass && el.querySelector(':scope > :is(.store-products, .store-orders)');
            add(grid || el, 'surface');
        });
        return panels;
    };
    // Keep literal extension URLs in a single rule. Chrome may discard and
    // reload all var()-backed images together on unrelated style changes.
    let frostStyle;
    const ensureFrostStyle = () => {
        if (frostStyle?.isConnected) return;
        frostStyle = document.createElement('style');
        frostStyle.id = 'vip-new-year-frost';
        frostStyle.textContent = `
            @layer vip-new-year {
                html[data-vip-new-year] body [data-vip-halloween-paint="self"]:not([data-vip-halloween-panel="artwork"]),
                html[data-vip-new-year] body [data-vip-halloween-paint="before"]:not([data-vip-halloween-panel="artwork"])::before,
                html[data-vip-new-year] body [data-vip-halloween-paint="after"]:not([data-vip-halloween-panel="artwork"])::after {
                    background-image: url("${winterUrl('frost-top')}"), url("${winterUrl('frost-bottom')}") !important;
                    background-size: min(58%, 350px) auto !important;
                    background-position: top left, bottom right !important;
                    background-repeat: no-repeat !important;
                }
            }`;
        document.documentElement.appendChild(frostStyle);
    };
    const ensureTopWeb = () => {
        if (topWeb?.isConnected && topWeb.dataset.season === eventTheme) return;
        topWeb?.remove();
        topWeb = document.createElement('div');
        topWeb.id = TOP_WEB;
        topWeb.className = 'vip-halloween-top-web';
        topWeb.dataset.season = eventTheme;
        topWeb.setAttribute('aria-hidden', 'true');
        topWeb.inert = true;
        // Injected CSS resolves relative URLs against osu!, so bind the bundled asset once.
        topWeb.style.backgroundImage = eventTheme === 'new-year'
            ? `url("${winterUrl('garland')}")`
            : `image-set(url("${url('web-top-fringe-v4')}") 1x, url("${url('web-top-fringe-v4@2x')}") 2x, url("${url('web-top-fringe-v4@3x')}") 3x)`;
        // Turbo replaces body. The fixed web belongs to the document and stays
        // decoded and visible while both fresh and cached bodies are swapped.
        document.documentElement.appendChild(topWeb);
    };
    const pauseSnowWhenHidden = () => snow?.toggleAttribute('data-paused', document.hidden);
    const syncSnow = () => {
        if (eventTheme !== 'new-year') {
            snow?.remove();
            snow = null;
            return;
        }
        if (snow?.isConnected) return;
        snow = document.createElement('div');
        snow.id = 'vip-new-year-snow';
        snow.setAttribute('aria-hidden', 'true');
        snow.inert = true;
        pauseSnowWhenHidden();
        document.documentElement.appendChild(snow);
    };
    const mount = (element, slot, names) => {
        if (!element) return;
        const old = mounts.get(element);
        if (slot !== 'switch' && getComputedStyle(element).position === 'static') element.setAttribute(STATIC, '');
        // Keep image nodes and their CSS anchors stable through unrelated React
        // updates, widget edits and background/style changes.
        if (old?.isConnected && element.getAttribute(ANCHOR) === slot && old.dataset.season === eventTheme) {
            const button = old.querySelector('.vip-halloween-toggle');
            if (button) bindToggle(button);
            if ((slot !== 'switch' && slot !== 'title') || button?.querySelector('img')) return;
        }
        if (old) unmount(element, old);
        element.setAttribute(ANCHOR, slot);
        const layer = document.createElement('span');
        layer.className = 'vip-halloween-decoration-layer';
        layer.dataset.season = eventTheme;
        const isToggle = slot === 'title' || slot === 'switch';
        if (!isToggle) {
            layer.setAttribute('aria-hidden', 'true');
            layer.inert = true;
        }
        let button;
        if (isToggle) {
            button = document.createElement('button');
            button.type = 'button';
            button.className = 'vip-halloween-toggle';
            bindToggle(button);
            layer.appendChild(button);
        }
        for (const name of names) {
            const image = document.createElement('img');
            image.className = `vip-halloween-art vip-halloween-art--${name}`;
            if (name === 'snowman') {
                image.src = winterUrl(name);
            } else {
                image.srcset = `${url(name)} 1x, ${url(name + '@2x')} 2x, ${url(name + '@3x')} 3x`;
                image.src = url(name);
            }
            image.alt = '';
            image.draggable = false;
            image.decoding = 'async';
            (button || layer).appendChild(image);
        }
        // The pumpkin has its own flex slot beside the heading. Never float
        // it over mode selectors, the store notice or profile gear widgets.
        const heading = slot === 'title' && element.querySelector(':scope > .header-v4__title');
        if (heading) heading.after(layer);
        else element.appendChild(layer);
        mounts.set(element, layer);
    };
    const sync = () => {
        scanTimer = 0;
        if (!document.body) return;
        if (lastBody !== document.body) {
            lastBody = document.body;
            // Keep snapshot paint intact until the replacement is connected.
            // Register restored markers/layers so OFF can also clean a cached
            // ON page, and ON can reuse all its already-loaded images.
            document.body.querySelectorAll(`[${MARKER}], [${PAINT}]`).forEach(el => marked.add(el));
            const hosts = [document.body, ...document.body.querySelectorAll(`[${ANCHOR}]`)];
            for (const host of hosts) {
                const layer = host.querySelector(':scope > .vip-halloween-decoration-layer');
                if (layer) mounts.set(host, layer);
            }
        }
        if (!themeActive) { clear(false); return; }
        const title = [...document.querySelectorAll('.header-v4__row--title')].find(visible);
        const toggleHost = title || document.body;
        const toggleArt = eventTheme === 'new-year' ? 'snowman' : 'pumpkin-corner';
        for (const [element, layer] of mounts) {
            if (layer.querySelector('.vip-halloween-toggle') && element !== toggleHost) unmount(element, layer);
        }
        mount(toggleHost, title ? 'title' : 'switch', [toggleArt]);
        if (!enabled) { clear(true); return; }
        ensureTopWeb();
        syncSnow();
        // Uncover only surfaces whose underlying CSS changed. Clearing all
        // panels before a layout read can evict unrelated background images.
        for (const element of marked) {
            if (repaint.delete(element)) element.removeAttribute(PAINT);
        }
        const panels = collect();
        for (const panel of panels) {
            panel.layer = paintLayer(panel.element);
            panel.finish = surface(panel.element, panel.role, panel.layer);
        }
        const current = new Set(panels.map(panel => panel.element));
        for (const element of marked) {
            if (current.has(element)) continue;
            element.removeAttribute(MARKER);
            element.removeAttribute(PAINT);
            marked.delete(element);
        }
        for (const {element, finish} of panels) {
            setIfChanged(element, MARKER, finish);
            marked.add(element);
        }
        for (const {element, layer} of panels) {
            const owner = element.parentElement?.closest(SHARED + ', #profile-unified-stack, #vip-modding-detail-stack, .page-extra, .sticky-toolbar');
            setIfChanged(element, PAINT, owner && marked.has(owner) && !element.closest('.sticky-header') ? 'none' : layer);
        }
        const targets = new Map();
        const mobile = window.matchMedia('(max-width: 767px)').matches;
        const target = (element, slot, names) => {
            if (!mobile && visible(element) && !targets.has(element)) targets.set(element, {slot, names});
        };
        targets.set(toggleHost, {slot: title ? 'title' : 'switch', names: [toggleArt]});
        if (eventTheme === 'halloween') {
            const cover = document.querySelector('.profile-info__bg');
            target(cover, 'cover', ['bat-flight', 'web-side-trail']);
            const search = document.querySelector('.osu-page--beatmapsets-search-header, .beatmapsets__search-header');
            target(search, 'search', ['web-side-trail', 'web-round']);
            // Keep the small webs on the main sections and off interactive rows.
            document.querySelectorAll('.page-extra, .user-home__content').forEach((el, index) =>
                target(el, 'content', [index % 2 ? 'web-corner' : 'web-round']));
            document.querySelectorAll('.beatmapset-header__box--stats, .beatmapset-info__box').forEach(el =>
                target(el, 'detail', ['web-corner']));
            document.querySelectorAll('.beatmap-discussions-header-bottom, .beatmap-discussion-new-float, .beatmap-discussions').forEach((el, index) =>
                target(el, 'content', [index % 2 ? 'web-round' : 'web-corner']));
            target(document.querySelector('.footer'), 'footer', ['web-corner']);
            if (!cover && !search && !title) {
                target(panels.find(p => p.role === 'hero' || p.role === 'surface')?.element,
                    'fallback', ['web-corner']);
            }
        }
        for (const [element, layer] of mounts) {
            if (!element.isConnected || !targets.has(element)) unmount(element, layer);
        }
        for (const [element, {slot, names}] of targets) mount(element, slot, names);
    };
    const schedule = () => {
        if (!themeActive || scanTimer) return;
        scanTimer = requestAnimationFrame(sync);
    };
    const scheduleAfterGeometry = () => {
        clearTimeout(geometryTimer);
        // One trailing scan discovers panels that became visible at the end of
        // an accordion. Do not force whole-page style recalculation mid-slide.
        geometryTimer = setTimeout(() => { geometryTimer = 0; schedule(); }, 120);
    };
    const syncNow = () => {
        clearTimeout(geometryTimer); geometryTimer = 0;
        cancelAnimationFrame(scanTimer);
        sync();
    };
    let appliedTheme = null;
    const apply = () => {
        const root = document.documentElement;
        const preview = root.getAttribute('data-vip-new-year-preview');
        previewMode = preview === 'on' || preview === 'off' ? preview : null;
        const winterFallback = !serverEventActive && localWinter();
        eventTheme = previewMode || winterFallback ? 'new-year' : serverTheme;
        themeActive = Boolean(previewMode || (preferencesReady && (serverEventActive || winterFallback)));
        const displayTheme = themeActive ? eventTheme : null;
        if (displayTheme !== appliedTheme) {
            document.getElementById('vip-halloween-reward')?.remove();
            appliedTheme = displayTheme;
        }
        const winter = eventTheme === 'new-year';
        const preference = preferences.get(winter ? NEW_YEAR_KEY : KEY);
        enabled = previewMode ? previewMode === 'on' : themeActive && (preference == null || flag(preference));
        observeSeasonalChanges();
        root.toggleAttribute('data-vip-halloween', enabled && !winter);
        root.toggleAttribute('data-vip-new-year', enabled && winter);
        if (enabled && winter) ensureFrostStyle();
        syncNow();
    };
    const transient = '.qtip, .js-user-card-tooltip, .beatmaps-popup, .oep-map-alternate, '
        + '.line-chart__hover-area, .changelog-chart, .audio-player, .vip-pp-calc-overlay, '
        + 'img.vip-listing-cover, img.vip-nav-image, img.vip-playcount-cover';
    const withoutNavState = classes => (classes || '')
        .replace(/(?:^|\s)(?:js-header-is-pinned|js-animate-nav|vip-overlap-blur|vip-sticky-toolbar--stuck)(?=\s|$)/g, '').trim();
    const observer = new MutationObserver(records => {
        // A native body replacement must be decorated in this microtask, before
        // the browser can paint it. Ordinary React changes are batched per frame.
        if (document.body && document.body !== lastBody) { syncNow(); return; }
        if (!themeActive) return;
        let geometryChanged = false, needsSync = false;
        const styleTargets = new Set();
        for (const record of records) {
            // Pinning animates the existing shell. Its artwork follows the
            // shell in CSS, so there is no need to measure every panel again.
            if (record.attributeName === 'class') {
                const current = record.target.getAttribute('class');
                if (record.oldValue === current) continue;
                if ((record.target === document.body || record.target.matches('.sticky-toolbar, .page-mode--profile-page-extra'))
                    && withoutNavState(record.oldValue) === withoutNavState(current)) continue;
                if (record.target.matches('.nav2__menu-link-main--search, .page-mode-link--profile-page')) continue;
            }
            if (globalThis.VipUiLayout?.isQuickSearchMutation?.(record)) continue;
            // Inline input styling never changes a seasonal paint surface.
            if (record.attributeName === 'style' && record.target.matches('input, textarea, .avatar')) continue;
            // Score rows, their badges and floating widgets never own seasonal
            // panels. Lazy cover loads and widget movement happen during scroll.
            // Keep observing the enclosing section and insertion of the list.
            if (record.target.nodeType === 1 && record.target.closest(
                transient + ', .play-detail-list, .oep-top-score-time-panel, .vpc-widget, #vip-site-controls, '
                + '.beatmapsets__items, .beatmapsets__paginator, .beatmapset-panel'
            )) continue;
            if (record.target.nodeType === 1 && record.target.closest('.vip-halloween-decoration-layer, .vip-halloween-top-web')) {
                if (record.removedNodes.length && record.target.closest('.vip-halloween-decoration-layer')) needsSync = true;
                continue;
            }
            // Menu hover changes the link, not its paint surface. Discover the
            // visible popup once hovering settles instead of scanning on every link.
            if (record.attributeName === 'class' && record.target.matches('.nav2__menu-link-main')) {
                geometryChanged = true;
                continue;
            }
            if (record.type === 'attributes') {
                const current = record.target.getAttribute(record.attributeName);
                if (record.oldValue === current) continue;
                if (record.attributeName === 'style') {
                    // Several jQuery property writes can share one delivery.
                    // Compare the first old value with the final inline style.
                    if (styleTargets.has(record.target)) continue;
                    styleTargets.add(record.target);
                    if (paintStyleSignature(record.oldValue) === paintStyleSignature(current)) {
                        geometryChanged = true;
                        continue;
                    }
                }
            }
            const nodes = [...record.addedNodes, ...record.removedNodes];
            // Portals are attached to the body, outside the hovered component.
            if (nodes.length && nodes.every(node => node.matches?.(transient))) continue;
            if (record.type === 'attributes' && marked.has(record.target)) repaint.add(record.target);
            if (record.target.matches?.('style#custom-osu-style, style#vip-theme-early-style')
                || (record.target === document.documentElement && record.attributeName === 'class'
                    && /(?:^|\s)vip-glass-enabled(?:\s|$)/.test(record.oldValue || '') !== record.target.classList.contains('vip-glass-enabled'))) {
                for (const el of marked) repaint.add(el);
            }
            if (!record.removedNodes.length && nodes.length && nodes.every(node => node.nodeType === 1 && (node.classList.contains('vip-halloween-decoration-layer') || node.classList.contains('vip-halloween-top-web')))) continue;
            needsSync = true;
        }
        if (geometryChanged) scheduleAfterGeometry();
        if (needsSync) schedule();
    });
    let observingEvent = null;
    const observeSeasonalChanges = () => {
        if (observingEvent === themeActive) return;
        observingEvent = themeActive;
        observer.disconnect();
        // Inactive events only need to clean restored Turbo bodies.
        observer.observe(document.documentElement, themeActive
            ? {childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden']}
            : {childList: true});
    };
    observeSeasonalChanges();
    // No scroll listeners, ResizeObserver, getBoundingClientRect or coordinate
    // rewrites: CSS places artwork. Resize only discovers responsive panels.
    window.addEventListener('resize', schedule, {passive: true});
    document.addEventListener('visibilitychange', pauseSnowWhenHidden);
    document.addEventListener('vip-new-year:preview-change', apply);
    document.addEventListener('DOMContentLoaded', syncNow, {once: true});
    document.addEventListener('turbo:before-visit', syncNow);
    document.addEventListener('turbo:render', syncNow);
    document.addEventListener('turbo:load', syncNow);
    document.addEventListener('turbo:load', () => refreshServerStatus());
    window.addEventListener('focus', () => refreshServerStatus(true));
    setInterval(() => { if (!document.hidden) refreshServerStatus(); }, 60_000);
    window.addEventListener('pageshow', event => {
        if (event.persisted) { syncNow(); refreshServerStatus(true); }
    });
    // Do not clear the visible page before Turbo caches it: a paused visit can
    // leave it on screen for multiple frames. Restored clones are adopted above.
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.osu_popup_lang) { language = changes.osu_popup_lang.newValue || 'en'; schedule(); }
        if (!changes[KEY] && !changes[NEW_YEAR_KEY]) return;
        for (const key of [KEY, NEW_YEAR_KEY]) if (changes[key]) preferences.set(key, changes[key].newValue);
        apply();
    });
    chrome.storage.local.get([KEY, NEW_YEAR_KEY, 'osu_popup_lang'], stored => {
        language = stored?.osu_popup_lang || language;
        for (const key of [KEY, NEW_YEAR_KEY]) if (!preferences.has(key)) preferences.set(key, stored?.[key]);
        preferencesReady = true;
        apply();
        refreshServerStatus(true);
    });
    apply();
    globalThis.VipHalloween = Object.freeze({
        refresh: schedule,
        refreshServerStatus,
        get frameRewardAvailable() { return Boolean(frameReward); },
        markFrameRewardClaimed,
    });
})();
