// One document-start theme lifecycle for native loads and Turbo body replacements.
// Persist only CSS and neutral visual settings, never account data or media.
(() => {
    if (globalThis.VipThemeRuntime) return;
    const VERSION = '3.2.23-beatmap-filters';
    const CACHE_KEY = 'vip-theme-runtime';
    const STYLE_ID = 'vip-theme-early-style';
    const ROUTE_ATTR = 'data-vip-theme-key';
    const FAMILY_ATTR = 'data-vip-route-family';
    const MAX_BYTES = 3 * 1024 * 1024;
    const MAX_ENTRIES = 24;
    const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
    const ownOrigin = location.origin;
    let renderer = null;
    let snapshotter = null;
    let pendingPath = null;
    let enabled = false;
    let settingsKnown = false;
    let neutralTheme = null;
    let earlyBgActive = false;
    let entries = [];
    let deferredCss = null;
    let syncing = false;
    let currentKey = '';
    let lastBody = document.body;
    let preparedBody = null;
    let renderPending = false;
    // Back/Forward updates location before Turbo has even fetched the next
    // page. During that gap the live body still owns its CSS and wallpaper.
    let historyBody = null;
    const historyPending = () => !!historyBody && historyBody === document.body;
    const isRenderPending = () => historyPending() || renderPending
        || document.documentElement?.getAttribute('data-vip-theme-native-render') === 'pending';
    let navbarScrolled = false;
    const syncNavbarScroll = () => {
        const scrolled = window.scrollY > 8;
        const root = document.documentElement;
        if (!root || scrolled === navbarScrolled) return;
        navbarScrolled = scrolled;
        root.toggleAttribute('data-vip-navbar-scrolled', scrolled);
    };
    const BACKGROUND_CANVAS_KEY = 'vip-background-canvas-v1';
    const BACKGROUND_STARTUP_KEY = 'vip-background-startup-v1';
    const backgroundStartupFields = [
        'enableBg', 'useMyBgEverywhere', 'useMyBgSettingsEverywhere',
        'vipLocalBackgroundEnabled', 'backgroundDarkness',
    ];
    let backgroundStartupSettings = null;
    let backgroundCanvasActive = false;
    const setBackgroundActive = active => {
        active = active === true;
        if (active) document.documentElement?.setAttribute('data-vip-background-active', '');
        else document.documentElement?.removeAttribute('data-vip-background-active');
        if (active === backgroundCanvasActive) return;
        backgroundCanvasActive = active;
        try {
            if (active) localStorage.setItem(BACKGROUND_CANVAS_KEY, '1');
            else localStorage.removeItem(BACKGROUND_CANVAS_KEY);
        } catch (_) {}
    };
    try { if (localStorage.getItem(BACKGROUND_CANVAS_KEY) === '1') setBackgroundActive(true); } catch (_) {}

    const normalizePath = value => {
        try {
            const url = new URL(String(value || location.href), location.href);
            if (url.origin !== ownOrigin) return null;
            return url.pathname.replace(/\/+$/, '') || '/';
        } catch (_) { return null; }
    };
    const classify = value => {
        const key = normalizePath(value) || '/';
        const parts = key.split('/').filter(Boolean);
        const top = parts[0] || '';
        let family = 'other';
        let profileId;
        if (top === 'users' && parts[1] && !['create','lookup','disabled'].includes(parts[1])) { family = 'profile'; profileId = parts[1]; }
        else if (top === 'users') family = 'account';
        else if (top === 'teams') family = 'team';
        else if (top === 'beatmapsets') family = /^\d+$/.test(parts[1] || '') ? 'beatmapset' : 'beatmapsets';
        else if (top === 'beatmaps' && parts[1] === 'packs') family = 'packs';
        else if (top === 'beatmaps' && parts[1] === 'artists') family = 'artists';
        else if (top === 'beatmaps' && /^\d+$/.test(parts[1] || '')) family = 'beatmapset';
        else if (top === 'beatmaps') family = 'beatmapsets';
        else if (top === 'community') {
            family = ({forums:'forum',chat:'chat',matches:'matches',tournaments:'tournaments',contests:'contests',livestreams:'livestreams',comments:'comments'})[parts[1]] || 'other';
        } else if (top === 'home') {
            family = ({account:'account',friends:'friends',follows:'follows',notifications:'notifications',support:'support',news:'news',changelog:'changelog',download:'download',search:'search','password-reset':'account','authenticator-app':'account','client-verifications':'account','legacy-api':'account'})[parts[1]] || 'home';
        } else {
            family = ({'':'home',artists:'artists',rankings:'rankings',seasons:'rankings',news:'news',changelog:'changelog',download:'download',search:'search',store:'store',comments:'comments',contests:'contests',wiki:'wiki',help:'wiki',legal:'wiki',groups:'groups',chat:'chat',matches:'matches',multiplayer:'matches',rooms:'matches',tournaments:'tournaments','authenticator-app':'account','client-verifications':'account',account:'account',friends:'friends',follows:'follows',support:'support',oauth:'oauth',notifications:'notifications',scores:'scores'})[top] || 'other';
        }
        return { family, key, ...(profileId ? { profileId } : {}) };
    };
    const sanitizeTheme = value => {
        if (!value || typeof value !== 'object') return null;
        const color = String(value.color ?? '');
        if (color.length > 120 || (color && !/^(?:#[a-f\d]{3,8}|[a-z]+|(?:rgba?|hsla?)\([\d\s.,%/+\-]+\))$/i.test(color))) return null;
        if (color && globalThis.CSS?.supports && !CSS.supports('color', color)) return null;
        const blur = Number(value.blur ?? 0);
        if (!Number.isFinite(blur)) return null;
        return { color, blur: Math.max(0, Math.min(100, blur)), panel_blur: value.panel_blur === true, hideDefaultBackground: false };
    };
    const safeCss = css => {
        if (typeof css !== 'string' || !css || css.length * 2 > MAX_BYTES || /@import\b/i.test(css)) return false;
        // Native public assets and bundled extension files are fine. Arbitrary
        // URLs may contain private/local/NSFW media and never enter this cache.
        for (const match of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
            const url = match[2].trim();
            if (!/^\/assets\//.test(url) && !/^(?:chrome|moz)-extension:\/\/[\w-]+\//.test(url)) return false;
        }
        return true;
    };
    const persist = () => {
        try {
            const sorted = entries.filter(entry => Date.now() - entry.updatedAt < MAX_AGE).sort((a,b) => b.updatedAt - a.updatedAt).slice(0, MAX_ENTRIES);
            const record = { version: VERSION, savedAt: Date.now(), enabled, theme: neutralTheme, entries: sorted };
            let json = JSON.stringify(record);
            // UTF-16 storage budget, independent of non-ASCII selector names.
            while (json.length * 2 > MAX_BYTES && record.entries.length) {
                record.entries.pop();
                json = JSON.stringify(record);
            }
            entries = record.entries;
            localStorage.setItem(CACHE_KEY, json);
        } catch (_) { /* Private mode, quota and disabled storage remain usable. */ }
    };
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw && raw.length * 2 <= MAX_BYTES) {
            const record = JSON.parse(raw);
            if (record?.version === VERSION && Date.now() - record.savedAt < MAX_AGE && record.enabled === true) {
                enabled = true;
                neutralTheme = sanitizeTheme(record.theme);
                entries = (Array.isArray(record.entries) ? record.entries : []).filter(entry => entry && normalizePath(entry.key) === entry.key && entry.family === classify(entry.key).family && Date.now() - entry.updatedAt < MAX_AGE && safeCss(entry.css) && (!entry.profileId || entry.profileId === classify(entry.key).profileId)).slice(0, MAX_ENTRIES);
            }
        }
    } catch (_) {}
    // Old per-page caches could contain background media and no longer apply.
    try { localStorage.removeItem('vip-profile-first-paint'); localStorage.removeItem('vip-packs-first-paint'); } catch (_) {}

    const selectorParts = text => {
        const result = []; let start = 0; let depth = 0; let quote = ''; let comment = false;
        for (let i=0; i<text.length; i++) {
            const c = text[i];
            if (comment) { if(c==='*' && text[i+1]==='/') {comment=false;i++;} continue; }
            if (!quote && c==='/' && text[i+1]==='*') {comment=true;i++;continue;}
            if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
            if (c === '"' || c === "'") { quote = c; continue; }
            if (c === '(' || c === '[') depth++;
            else if (c === ')' || c === ']') depth--;
            else if (c === ',' && !depth) { result.push(text.slice(start,i)); start=i+1; }
        }
        result.push(text.slice(start));
        return result;
    };
    const scopeCss = (css, key) => {
        const escaped = String(key).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const gate = ':where([' + ROUTE_ATTR + '="' + escaped + '"])';
        const htmlGate = ':where(html[' + ROUTE_ATTR + '="' + escaped + '"])';
        const selector = text => selectorParts(text).map(part => {
            const prefix = /^(\s*(?:\/\*[\s\S]*?\*\/\s*)*)/.exec(part)[0];
            const value = part.slice(prefix.length);
            if (!value || value.includes('[' + ROUTE_ATTR + '="' + escaped + '"]')) return part;
            if (/^html\b/.test(value)) return prefix + value.replace(/^html\b/, 'html' + gate);
            if (/^:root\b/.test(value)) return prefix + value.replace(/^:root\b/, ':root' + gate);
            if (/^body\b/.test(value)) return prefix + htmlGate + ' ' + value;
            return prefix + htmlGate + ' ' + value;
        }).join(',');
        const rules = text => {
            let output = ''; let start = 0; let quote = ''; let parens = 0; let comment = false;
            for (let i=0; i<text.length; i++) {
                const c=text[i], n=text[i+1];
                if (comment) { if(c==='*' && n==='/') { comment=false; i++; } continue; }
                if (quote) { if(c==='\\') i++; else if(c===quote) quote=''; continue; }
                if(c==='/' && n==='*') { comment=true; i++; continue; }
                if(c==='"' || c==="'") { quote=c; continue; }
                if(c==='(' || c==='[') { parens++; continue; }
                if(c===')' || c===']') { parens--; continue; }
                if(parens) continue;
                if(c===';') { output+=text.slice(start,i+1); start=i+1; continue; }
                if(c!=='{') continue;
                const header=text.slice(start,i); let end=i+1; let braces=1; let innerQuote=''; let innerComment=false;
                for(;end<text.length;end++) {
                    const a=text[end], b=text[end+1];
                    if(innerComment) { if(a==='*' && b==='/') {innerComment=false;end++;} continue; }
                    if(innerQuote) { if(a==='\\') end++; else if(a===innerQuote) innerQuote=''; continue; }
                    if(a==='/' && b==='*') {innerComment=true;end++;continue;}
                    if(a==='"' || a==="'") {innerQuote=a;continue;}
                    if(a==='{') braces++;
                    else if(a==='}' && --braces===0) break;
                }
                const inner=text.slice(i+1,end);
                const atHeader=header.replace(/\/\*[\s\S]*?\*\//g,'').trim();
                if (/^@(?:media|supports|container|layer|document|scope|starting-style)\b/i.test(atHeader)) output+=header+'{'+rules(inner)+'}';
                else if(atHeader.startsWith('@')) output+=header+'{'+inner+'}';
                else output+=selector(header)+'{'+inner+'}';
                i=end; start=end+1;
            }
            return output+text.slice(start);
        };
        return rules(String(css || ''));
    };
    const isSecondaryProfilePage = route => route?.family === 'profile' && /^\/users\/[^/]+\/(?:modding|playlists|realtime|multiplayer|ranked-play)(?:\/|$)/.test(route.key);
    const isProfileHeaderRoute = key => /^\/users\/(?!create(?:\/|$)|lookup(?:\/|$)|disabled(?:\/|$))[^/]+(?:\/(?:osu|taiko|fruits|mania|modding|playlists|realtime|multiplayer|ranked-play))?\/?$/.test(String(key || ''));
    const isDirectUrl = u => {
        if (typeof u !== 'string' || !u || /[\r\n\t\0<>'"()\\]/.test(u)) return false;
        let parsed;
        try {
            parsed = new URL(u.trim());
        } catch (_) {
            return false;
        }
        if (!/^https?:$/i.test(parsed.protocol)) return false;
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        if (/(?:^|\.)(?:x|twitter)\.com$/i.test(host)) return false;
        return /\.(?:avif|gif|jpe?g|png|webp|mp4|webm)(?:$|[?#])/i.test(parsed.pathname + parsed.search);
    };
    const isSafeTeamHref = href => {
        if (typeof href !== 'string') return false;
        const value = href.trim();
        if (!value || /[\r\n\t\0<>'"\\]/.test(value)) return false;
        return /^(?:https:\/\/osu\.ppy\.sh)?\/teams\/\d+(?:\/)?$/i.test(value);
    };
    const isSafeTeamBackgroundImage = bg => {
        if (typeof bg !== 'string') return false;
        const value = bg.trim();
        if (!value || value === 'none' || /[\r\n\0;{}<>]|javascript:|vbscript:/i.test(value)) return false;
        const m = /^url\(\s*(['"]?)(.*?)\1\s*\)$/i.exec(value);
        if (!m) return false;
        const inner = m[2].trim();
        if (!inner || /[\u0000-\u001f'"()\\]/.test(inner) || /^\/\//.test(inner)) return false;
        if (!/^(?:https:\/\/|\/(?!\/))/i.test(inner)) return false;
        try {
            const parsed = new URL(inner, 'https://osu.ppy.sh');
            return parsed.protocol === 'https:' && /(?:^|\.)ppy\.sh$/i.test(parsed.hostname);
        } catch (_) {
            return false;
        }
    };
    const DIFF_COLOR_STOPS = [
        [0.1, '#4290FB'], [1.25, '#4FC0FF'], [2.0, '#4FFFD5'], [2.5, '#7CFF4F'],
        [3.3, '#F6F05C'], [4.2, '#FF8068'], [4.9, '#FF4E6F'], [5.8, '#C645B8'],
        [6.7, '#6563DE'], [7.7, '#18158E'], [9.0, '#000000'],
    ];
    const DIFF_TEXT_STOPS = [
        [9.0, '#F6F05C'], [9.9, '#FF8068'], [10.6, '#FF4E6F'], [11.5, '#C645B8'], [12.4, '#6563DE'],
    ];
    const earlyHexToRgb = hex => {
        const s = String(hex || '').replace('#', '').trim();
        if (!/^[0-9a-f]{6}$/i.test(s)) return null;
        return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    };
    const earlyInterpolateRgb = (from, to, t) => {
        const mix = (a, b) => Math.round(Math.pow(Math.pow(a, 2.2) * (1 - t) + Math.pow(b, 2.2) * t, 1 / 2.2));
        return `rgb(${mix(from[0], to[0])}, ${mix(from[1], to[1])}, ${mix(from[2], to[2])})`;
    };
    const earlySupporterStars = days => {
        if (days <= 0) return 0.1;
        if (days <= 30) return 0.1 + (days / 30) * 2.9;
        if (days <= 90) return 3.0 + ((days - 30) / 60) * 1.5;
        if (days <= 180) return 4.5 + ((days - 90) / 90) * 1.5;
        if (days <= 365) return 6.0 + ((days - 180) / 185) * 2.0;
        return Math.min(11, 8.0 + ((days - 365) / 1095) * 3.0);
    };
    const earlyDifficultyColor = stars => {
        const sr = Number(stars) || 0;
        if (sr < 0.1) return '#AAAAAA';
        if (sr >= 9) return '#000000';
        for (let i = 1; i < DIFF_COLOR_STOPS.length; i++) {
            const [lSr, lHex] = DIFF_COLOR_STOPS[i - 1];
            const [rSr, rHex] = DIFF_COLOR_STOPS[i];
            if (sr > rSr) continue;
            const from = earlyHexToRgb(lHex), to = earlyHexToRgb(rHex);
            if (!from || !to) return rHex;
            return earlyInterpolateRgb(from, to, Math.max(0, Math.min(1, (sr - lSr) / (rSr - lSr))));
        }
        return '#000000';
    };
    const earlyDifficultyTextColor = stars => {
        const sr = Number(stars) || 0;
        if (sr < 6.5) return '#000000';
        if (sr < 9) return '#F6F05C';
        for (let i = 1; i < DIFF_TEXT_STOPS.length; i++) {
            const [lSr, lHex] = DIFF_TEXT_STOPS[i - 1];
            const [rSr, rHex] = DIFF_TEXT_STOPS[i];
            if (sr > rSr) continue;
            const from = earlyHexToRgb(lHex), to = earlyHexToRgb(rHex);
            if (!from || !to) return rHex;
            return earlyInterpolateRgb(from, to, Math.max(0, Math.min(1, (sr - lSr) / (rSr - lSr))));
        }
        return DIFF_TEXT_STOPS[DIFF_TEXT_STOPS.length - 1][1];
    };
    let earlyProfileHeaderObserver = null;
    const stopEarlyProfileHeaderObserver = () => {
        if (earlyProfileHeaderObserver) {
            try { earlyProfileHeaderObserver.disconnect(); } catch (_) {}
            earlyProfileHeaderObserver = null;
        }
    };
    const readEarlyCachedTeam = uid => {
        try {
            const raw = sessionStorage.getItem('vip_profile_team_' + uid);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || String(parsed.userId || '') !== uid) {
                sessionStorage.removeItem('vip_profile_team_' + uid);
                return null;
            }
            if (!isSafeTeamHref(parsed.href)) {
                sessionStorage.removeItem('vip_profile_team_' + uid);
                return null;
            }
            const rawBg = typeof parsed.backgroundImage === 'string' ? parsed.backgroundImage.trim() : '';
            if (rawBg && !isSafeTeamBackgroundImage(rawBg)) {
                sessionStorage.removeItem('vip_profile_team_' + uid);
                return null;
            }
            const title = String(parsed.title || '').replace(/[\r\n\0]+/g, ' ').trim().slice(0, 120);
            const text = String(parsed.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
            if (!text && !rawBg) return null;
            return { userId: uid, href: parsed.href.trim(), title, text, backgroundImage: rawBg };
        } catch (_) {
            try { sessionStorage.removeItem('vip_profile_team_' + uid); } catch (_) {}
            return null;
        }
    };
    const applyEarlyOwnProfileHeader = settings => {
        if (document.getElementById('custom-osu-style')) return true;
        const safe = settings && typeof settings === 'object' ? settings : {};
        const route = classify(location.pathname);
        const myUserId = safe.vipMyUserId ? String(safe.vipMyUserId).trim() : '';
        if (!myUserId || route.profileId !== myUserId || !isProfileHeaderRoute(route.key)) return true;
        const myBg = safe.vipMyBgData && typeof safe.vipMyBgData === 'object' ? safe.vipMyBgData : null;
        const needBadge = !!(myBg && myBg.is_supporter);
        const needBorder = !!(myBg && myBg.border);
        const cachedTeam = isSecondaryProfilePage(route) ? readEarlyCachedTeam(myUserId) : null;
        const needTeam = !!cachedTeam;

        if (needBadge) {
            const nameDiv = document.querySelector('.profile-info__name');
            if (nameDiv && !document.getElementById('osu-supporter-main-badge')) {
                const badge = document.createElement('span');
                badge.id = 'osu-supporter-main-badge';
                badge.className = 'supporter-badge';
                badge.textContent = 'Vip! supporter';
                let days = myBg.days || myBg.supporter_days;
                if (days === undefined && myBg.premium_until) {
                    days = Math.max(0, Math.floor((Number(myBg.premium_until) - Date.now() / 1000) / 86400));
                }
                if (days === undefined) days = 30;
                const stars = earlySupporterStars(days);
                const bgColor = earlyDifficultyColor(stars);
                const textColor = earlyDifficultyTextColor(stars);
                const rgb = earlyHexToRgb(bgColor) || [255, 75, 139];
                badge.style.setProperty('background', bgColor, 'important');
                badge.style.setProperty('background-color', bgColor, 'important');
                badge.style.setProperty('color', textColor, 'important');
                badge.style.setProperty('box-shadow', `0 2px 8px rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.4)`, 'important');
                badge.style.setProperty('--badge-shadow-color', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.4)`, 'important');
                badge.style.setProperty('--badge-shadow-color-pulse', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.8)`, 'important');
                nameDiv.appendChild(badge);
            }
        }
        if (needBorder) {
            const avatarContainer = document.querySelector('.profile-info__avatar');
            if (avatarContainer) {
                avatarContainer.classList.add('has-custom-border');
                if (!document.getElementById('osu-custom-avatar-border')) {
                    const borderClassKey = String(myBg.border).replace(/[^a-zA-Z0-9_-]/g, '');
                    const border = document.createElement('div');
                    border.id = 'osu-custom-avatar-border';
                    border.className = `supporter-border border-${borderClassKey}`;
                    border.dataset.borderKey = String(myBg.border);
                    if (isDirectUrl(myBg.border_url)) {
                        const cleanBorderUrl = myBg.border_url.trim();
                        border.dataset.borderUrl = cleanBorderUrl;
                        border.style.setProperty('background-image', `url("${cleanBorderUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`);
                    }
                    avatarContainer.appendChild(border);
                }
            }
        }
        if (needTeam) {
            const flags = document.querySelector('.profile-info__flags');
            if (flags && !flags.querySelector('.flag-team') && !flags.querySelector('a.profile-info__flag[data-vip-preserved-team]')) {
                const link = document.createElement('a');
                link.className = 'profile-info__flag';
                link.setAttribute('data-vip-preserved-team', '1');
                link.setAttribute('data-vip-team-uid', myUserId);
                link.setAttribute('href', cachedTeam.href);
                const flagSpan = document.createElement('span');
                flagSpan.className = 'flag-team';
                if (cachedTeam.title) flagSpan.setAttribute('title', cachedTeam.title);
                if (cachedTeam.backgroundImage) flagSpan.style.setProperty('background-image', cachedTeam.backgroundImage);
                link.appendChild(flagSpan);
                const textSpan = document.createElement('span');
                textSpan.className = 'profile-info__flag-text u-ellipsis-overflow';
                textSpan.textContent = cachedTeam.text;
                link.appendChild(textSpan);
                const countryLink = [...flags.querySelectorAll('.profile-info__flag')].find(el => !!el.querySelector('.flag-country'))
                    || [...flags.querySelectorAll('.profile-info__flag')].find(el => !el.querySelector('.flag-team') && !/\/teams\/\d+(?:\/|$)/i.test(String(el.getAttribute('href') || '')));
                const iconsEl = flags.querySelector('.profile-info__icons');
                if (countryLink && countryLink.parentElement === flags) countryLink.insertAdjacentElement('afterend', link);
                else if (iconsEl && iconsEl.parentElement === flags) flags.insertBefore(link, iconsEl);
                else flags.appendChild(link);
            }
        }
        return (!needBadge || !!document.getElementById('osu-supporter-main-badge'))
            && (!needBorder || !!document.getElementById('osu-custom-avatar-border'))
            && (!needTeam || !!document.querySelector('.profile-info__flags .flag-team'));
    };
    const scheduleEarlyOwnProfileHeader = settings => {
        stopEarlyProfileHeaderObserver();
        const safe = settings && typeof settings === 'object' ? settings : {};
        const route = classify(location.pathname);
        const myUserId = safe.vipMyUserId ? String(safe.vipMyUserId).trim() : '';
        if (!myUserId || route.profileId !== myUserId || !isProfileHeaderRoute(route.key)) return;
        if (applyEarlyOwnProfileHeader(safe)) return;
        if (document.readyState !== 'loading') return;
        if (!document.documentElement) return;
        earlyProfileHeaderObserver = new MutationObserver(() => {
            if (applyEarlyOwnProfileHeader(safe)) stopEarlyProfileHeaderObserver();
        });
        earlyProfileHeaderObserver.observe(document.documentElement, { childList: true, subtree: true });
        document.addEventListener('DOMContentLoaded', () => {
            applyEarlyOwnProfileHeader(safe);
            stopEarlyProfileHeaderObserver();
        }, { once: true, capture: true });
    };
    const isCustomBeatmapCardsEnabled = () => {
        try {
            const v = localStorage.getItem('oep-util-custom-beatmap-cards');
            return v === null ? true : v === '1';
        } catch (_) {
            return true;
        }
    };
    const stamp = (key, newBody) => {
        const route = classify(key);
        const customCards = isCustomBeatmapCardsEnabled();
        const html = document.documentElement;
        if (html) {
            html.setAttribute(ROUTE_ATTR,route.key);
            html.setAttribute(FAMILY_ATTR,route.family);
            html.classList.toggle('vip-glass-enabled', enabled);
            html.classList.toggle('oep-custom-beatmap-cards', customCards);
            html.classList.toggle('vip-score-page', route.family==='scores' && /^\/scores\/[^/]+/.test(route.key));
            html.classList.toggle('vip-notifications-page', route.family==='notifications');
            html.classList.toggle('vip-chat-page', route.family==='chat');
            html.classList.toggle('vip-chat-style-enabled', route.family==='chat' && enabled);
            html.classList.toggle('vip-oauth-page', route.family==='oauth');
            html.classList.toggle('vip-user-posts-page', route.family==='profile' && /^\/users\/[^/]+\/posts(?:\/|$)/.test(route.key));
            html.classList.toggle('vip-user-secondary-profile-page', enabled && isSecondaryProfilePage(route));
            const target=newBody || document.body;
            const unavailable=route.family==='profile' && /^\/users\/[^/]+$/.test(route.key) && !!target?.querySelector('.osu-layout__section--full > .osu-page.osu-page--generic') && !target?.querySelector('.js-react--user-profile, [data-react="user-profile"], .profile-info, .user-profile-pages');
            html.classList.toggle('vip-user-unavailable', unavailable);
        }
        const body = newBody || document.body;
        if (body) {
            body.setAttribute(ROUTE_ATTR,route.key);
            body.setAttribute(FAMILY_ATTR,route.family);
            body.classList.toggle('oep-custom-beatmap-cards', customCards);
        }
        globalThis.VipUiLayout?.adaptPage?.(body, route.key);
        currentKey = route.key;
        return route;
    };
    const install = (css, key) => {
        if (!document.documentElement) { deferredCss={css,key}; return; }
        let style = document.getElementById(STYLE_ID);
        if (!style) { style=document.createElement('style'); style.id=STYLE_ID; document.documentElement.appendChild(style); }
        const scoped=scopeCss(css,key);
        if (style.textContent !== scoped) style.textContent=scoped;
        style.setAttribute(ROUTE_ATTR,key);
        const profileId=classify(key).profileId;
        if(profileId) style.setAttribute('data-profile-id',profileId);
        else style.removeAttribute('data-profile-id');
        deferredCss=null;
    };
    const hasMatchingFullStyle = key => {
        const full = document.getElementById('custom-osu-style');
        return !!full && !!key && full.getAttribute(ROUTE_ATTR) === key;
    };
    const retireEarlyStyle = (options = {}) => {
        const force = options === true || options?.force === true;
        const expectedKey = typeof options === 'string'
            ? normalizePath(options)
            : (options?.key ? normalizePath(options.key) : (currentKey || normalizePath(location.pathname)));
        if (!force && enabled && !hasMatchingFullStyle(expectedKey)) return false;
        document.getElementById(STYLE_ID)?.remove();
        deferredCss=null;
        return true;
    };
    const commitFullStyle = (style, pathname) => {
        const key = normalizePath(pathname);
        if (!key || !style?.isConnected) return;
        style.setAttribute(ROUTE_ATTR, key);
        if (currentKey !== key || document.body?.getAttribute(ROUTE_ATTR) !== key) {
            stamp(key, document.body);
        }
        retireEarlyStyle({ key });
    };
    const clearEarlyBackground = () => {
        setBackgroundActive(false);
        document.getElementById('custom-osu-bg-layer')?.remove();
        document.getElementById('custom-osu-video')?.remove();
        document.getElementById('custom-osu-bg-dim')?.remove();
        document.getElementById('custom-osu-background-base')?.remove();
    };
    const paintEarlyOwnBackground = (settings, localBgData, { cached = false, route = classify(location.pathname) } = {}) => {
        if (document.getElementById('custom-osu-style')) return;
        const safe = settings && typeof settings === 'object' ? settings : {};
        if (safe.enableBg === false) {
            earlyBgActive = false;
            clearEarlyBackground();
            return;
        }
        const myUserId = safe.vipMyUserId ? String(safe.vipMyUserId) : '';
        const isForeignProfile = !!route.profileId && route.profileId !== myUserId;
        const localUrl = safe.vipLocalBackgroundEnabled === true
            && typeof localBgData?.dataUrl === 'string'
            && /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[a-z0-9+/=\s]+$/i.test(localBgData.dataUrl)
            ? localBgData.dataUrl
            : '';
        const myBg = safe.vipMyBgData && typeof safe.vipMyBgData === 'object' ? safe.vipMyBgData : null;
        const canUseOwnBg = !isForeignProfile || !!localUrl || safe.useMyBgEverywhere === true;
        const draft = safe.vipThemePreview;
        const preview = draft && draft.v === 1
            && (!draft.userId || !myUserId || String(draft.userId) === myUserId)
            && [draft.opacity, draft.blur, draft.background_darkness].every(Number.isFinite)
            ? {
                color: `rgba(20, 20, 20, ${Math.max(0, Math.min(100, draft.opacity)) / 100})`,
                blur: Math.max(0, Math.min(20, draft.blur)),
                background_darkness: Math.max(0, Math.min(100, draft.background_darkness)),
                panel_blur: draft.panel_blur === true,
            }
            : null;
        if (canUseOwnBg && !(cached && safe.vipLocalBackgroundEnabled === true)) {
            let url = localUrl || (isDirectUrl(myBg?.image_url) ? myBg.image_url.trim() : '');
            const isVideo = !!url && /\.(webm|mp4)(?:$|[?#])/i.test(url);
            if (isVideo && !localUrl && !myBg?.is_supporter) url = '';
            if (cached && (isVideo || /^(?:true|1|yes|on)$/i.test(String(myBg?.is_nsfw)))) url = '';
            const useMySettings = !isForeignProfile || safe.useMyBgSettingsEverywhere === true;
            const rawBlur = preview ? preview.blur : (useMySettings && myBg?.blur !== undefined ? myBg.blur : 0);
            const blur = Math.max(0, Math.min(100, Number(rawBlur) || 0));
            if (url && !/[\r\n\0]/.test(url) && document.documentElement) {
                const darkness = globalThis.VipSettings.resolveBackgroundDarkness({
                    ownMedia: true,
                    saved: myBg?.background_darkness,
                    local: safe.backgroundDarkness,
                    preview: preview?.background_darkness,
                }) / 100;
                earlyBgActive = true;
                setBackgroundActive(true);
                const bgSig = `${url}|${isVideo ? 1 : 0}|${blur}`;
                const escapedUrl = url.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"');
                const bgFilter = blur ? `blur(${blur}px)` : 'none';
                const bgImage = isVideo ? 'none' : `url('${escapedUrl}')`;
                let bgLayer = document.getElementById('custom-osu-bg-layer');
                if (!bgLayer) {
                    bgLayer = document.createElement('div');
                    bgLayer.id = 'custom-osu-bg-layer';
                    document.documentElement.appendChild(bgLayer);
                }
                if (bgLayer.dataset.vipBgSig !== bgSig) {
                    bgLayer.style.cssText = `position: fixed !important; top: -5% !important; left: -5% !important; width: 110vw !important; height: 110vh !important; background-color: #050505 !important; background-size: cover !important; background-position: center !important; z-index: -3 !important; pointer-events: none !important; filter: ${bgFilter} !important; opacity: 1 !important; `;
                    bgLayer.style.setProperty('background-image', bgImage, 'important');
                    bgLayer.dataset.vipBgSig = bgSig;
                }
                let v = document.getElementById('custom-osu-video');
                if (isVideo) {
                    if (!v) {
                        v = document.createElement('video');
                        v.id = 'custom-osu-video';
                        v.loop = v.muted = v.playsInline = true;
                        v.preload = 'none';
                        document.documentElement.appendChild(v);
                    }
                    v.style.cssText = `position:fixed; top:0; left:0; width:100vw; height:100vh; object-fit:cover; z-index:-2; pointer-events:none; transform:translateZ(0); filter:${bgFilter}; opacity:1;`;
                    v.autoplay = !document.hidden;
                    if (v.src !== url) v.src = url;
                    if (document.hidden && !v.paused) v.pause();
                } else if (v) { v.remove(); }
                let dim = document.getElementById('custom-osu-bg-dim');
                if (darkness > 0) {
                    if (!dim) {
                        dim = document.createElement('div');
                        dim.id = 'custom-osu-bg-dim';
                        document.documentElement.appendChild(dim);
                    }
                    dim.style.cssText = `position: fixed !important; inset: 0 !important; background-color: rgba(0,0,0,${darkness}) !important; z-index: -1 !important; pointer-events: none !important; will-change: background-color;`;
                } else if (dim) { dim.remove(); }
                let backgroundBase = document.getElementById('custom-osu-background-base');
                if (!backgroundBase) {
                    backgroundBase = document.createElement('style');
                    backgroundBase.id = 'custom-osu-background-base';
                    document.documentElement.appendChild(backgroundBase);
                }
                backgroundBase.textContent = `
            :root {background:#050505!important;}
            body {background:transparent!important;}
            .osu-layout__section--full, .osu-layout__content, .app-layout__content,
            .header-v4, .header-v4__bg-container {background:transparent!important;background-image:none!important;}
            .header-v4__bg {display:none!important;}
        `;
            } else {
                earlyBgActive = false;
            }
        } else {
            // Never paint foreign or unconsented profile media before content.js checks consent.
            earlyBgActive = false;
        }
        if (!earlyBgActive) {
            if (document.getElementById('custom-osu-bg-layer')) clearEarlyBackground();
            const pendingMedia = cached && (safe.vipLocalBackgroundEnabled === true
                || (canUseOwnBg && isDirectUrl(myBg?.image_url)));
            setBackgroundActive(Boolean(route.profileId || pendingMedia));
        }
        const nextTheme = sanitizeTheme({
            color: preview ? preview.color : (myBg?.color || neutralTheme?.color || ''),
            blur: preview ? preview.blur : (myBg?.blur !== undefined ? Number(myBg.blur) || 0 : (neutralTheme?.blur || 0)),
            panel_blur: preview ? preview.panel_blur : (myBg?.panel_blur !== undefined ? myBg.panel_blur === true : (neutralTheme?.panel_blur === true)),
        });
        if (nextTheme && JSON.stringify(neutralTheme) !== JSON.stringify(nextTheme)) {
            neutralTheme = nextTheme;
        }
    };
    // Reuse the owner's existing cache for the first frame. Keep only browser
    // preferences in the startup hint; foreign and private local media stay out.
    const rememberBackgroundStartupSettings = settings => {
        backgroundStartupSettings = Object.fromEntries(backgroundStartupFields.map(key => [key, settings[key]]));
        try { localStorage.setItem(BACKGROUND_STARTUP_KEY, JSON.stringify(backgroundStartupSettings)); } catch (_) {}
    };
    const restoreBackgroundOnStart = route => {
        if (!backgroundStartupSettings) return;
        try {
            paintEarlyOwnBackground({
                ...backgroundStartupSettings,
                vipMyUserId: localStorage.getItem('osu_my_user_id'),
                vipMyBgData: JSON.parse(localStorage.getItem('osu_my_bg_cache') || 'null'),
            }, null, { cached: true, route });
        } catch (_) {}
    };
    const fingerprint = value => {
        const text=String(value || ''); let hash=2166136261;
        for(let i=0;i<text.length;i++) hash=Math.imul(hash ^ text.charCodeAt(i),16777619);
        return (hash >>> 0).toString(16);
    };
    const publish = value => {
        if (!value || !enabled) return false;
        const key=normalizePath(value.key || value.pathname || value.url || location.href);
        if (!key) return false;
        const route=classify(key);
        if (value.profileId && value.profileId !== route.profileId) return false;
        const old=entries.find(entry=>entry.key===key);
        const signature=fingerprint(value.signature);
        if (old && old.css===value.css && old.signature===signature) return true;
        if (!safeCss(value.css)) return false;
        entries=entries.filter(entry=>entry.key!==key);
        entries.push({key,family:route.family,css:value.css,signature,...(route.profileId ? {profileId:route.profileId}:{}),updatedAt:Date.now()});
        persist();
        return true;
    };
    const sync = (pathname, newBody) => {
        const key=normalizePath(pathname);
        if (!key || syncing || historyPending()) return false;
        const changed = currentKey !== key;
        if (!renderer && currentKey && changed) restoreBackgroundOnStart(classify(key));
        stamp(key,newBody);
        // Rapid reversals can find the right stylesheet still mounted but
        // the wallpaper already changed by an intermediate render.
        const hasFullStyle = enabled && hasMatchingFullStyle(key);
        syncing=true;
        try {
            let snapshot;
            if (renderer && (changed || !hasFullStyle)) snapshot=renderer(key,newBody);
            if (hasFullStyle) { retireEarlyStyle({ key }); return true; }
            if (typeof snapshot==='string') snapshot={css:snapshot};
            // Background consent and route cleanup are independent of Glass.
            // The content renderer may prepare safe media while CSS stays off.
            if (!enabled) { retireEarlyStyle({ force: true }); return false; }
            const route = classify(key);
            const isProfileRoute = route.family === 'profile';
            // Personal profile CSS is isolated by exact identity. Public routes
            // use the shared factory when available so landing/error DOM variants
            // cannot inherit a snapshot from another structural state.
            if (!snapshot?.css && isProfileRoute && !earlyBgActive) snapshot=entries.find(entry=>entry.key===key);
            if (!snapshot?.css && typeof globalThis.VipGlassCss?.build==='function') {
                const baseTheme = neutralTheme || sanitizeTheme({});
                snapshot={css:VipGlassCss.build(key, { ...baseTheme, hideDefaultBackground: earlyBgActive }, newBody)};
            }
            if (!snapshot?.css) snapshot=entries.find(entry=>entry.key===key);
            if (!snapshot?.css) { retireEarlyStyle(); return false; }
            install(snapshot.css,key);
            return true;
        } catch (_) {
            // A failed destination renderer must never leave unrelated CSS active.
            retireEarlyStyle({ force: true });
            return false;
        } finally { syncing=false; }
    };
    const disable = (options = {}) => {
        if (options.style !== false) {
            enabled=false;
            retireEarlyStyle({ force: true });
            document.getElementById('custom-osu-style')?.remove();
            document.getElementById('vip-profile-early-style')?.remove();
            document.getElementById('vip-packs-early-style')?.remove();
            document.documentElement?.classList.remove('vip-glass-enabled');
            document.documentElement?.classList.remove('vip-chat-style-enabled');
            document.documentElement?.classList.remove('vip-user-secondary-profile-page');
            document.documentElement?.style.removeProperty?.('--vip-chat-surface-bg');
        }
        if (options.cache !== false) entries=[];
        persist();
    };
    const invalidate = () => { entries=[]; persist(); };
    const setTheme = value => {
        const next=sanitizeTheme(value);
        if (!next) return false;
        const old=JSON.stringify(neutralTheme);
        const previousEnabled=enabled;
        if (value.enabled !== undefined) enabled=value.enabled===true;
        else if (!settingsKnown) enabled=true;
        document.documentElement?.classList.toggle('vip-glass-enabled', enabled);
        document.documentElement?.classList.toggle('vip-user-secondary-profile-page', enabled && isSecondaryProfilePage(classify(currentKey || location.pathname)));
        const themeChanged=old!==JSON.stringify(next);
        neutralTheme=next;
        if (themeChanged) entries=[];
        if (!enabled) retireEarlyStyle({ force: true });
        if (themeChanged || previousEnabled!==enabled) persist();
        return true;
    };
    globalThis.VipThemeRuntime = {
        version:VERSION, classify, scopeCss, publish, sync, setTheme, disable, invalidate, commitFullStyle, retireEarlyStyle, setBackgroundActive, isRenderPending,
        register(callbacks = {}) { renderer=typeof callbacks.render==='function' ? callbacks.render : null; snapshotter=typeof callbacks.snapshot==='function' ? callbacks.snapshot : null; },
    };
    const destination = () => document.documentElement?.getAttribute('data-vip-theme-next-path') || pendingPath || location.pathname;
    const prepareIncomingBody = (path, body) => {
        // Even a native render callback can await unmounting. For history
        // visits commit in the body observer (before paint) or turbo:render
        // for an in-place morph, never against the outgoing DOM.
        if (historyPending()) return;
        preparedBody = body && body !== document.body ? body : null;
        sync(path, body);
    };
    const beginVisit = (url, restoring = false) => {
        stopEarlyProfileHeaderObserver();
        pendingPath=normalizePath(url);
        preparedBody=null;
        renderPending=false;
        historyBody=restoring && pendingPath !== currentKey ? document.body : null;
    };
    document.addEventListener('turbo:before-visit', event => beginVisit(event.detail?.url, historyPending()),true);
    document.addEventListener('vip-theme:commit', event => {
        renderPending=true;
        prepareIncomingBody(destination(), event.relatedTarget || document.body);
        renderPending=false;
    },true);
    document.addEventListener('turbo:before-render', event => {
        renderPending=true;
        // MAIN owns native Turbo render functions. Its native DOM event below
        // supplies the new body at actual commit, including deferred renders.
        if(document.documentElement?.getAttribute('data-vip-theme-native-render')==='pending') return;
        const detail=event.detail || {};
        const targetPath=destination();
        if(typeof detail.render==='function') {
            const nativeRender=detail.render;
            // Other page listeners may pause rendering while they unmount UI.
            // Keep the old body and its theme painted throughout that pause.
            detail.render=function(...args) {
                try {
                    prepareIncomingBody(targetPath, args[1] || detail.newBody);
                    return nativeRender.apply(this,args);
                } finally {
                    renderPending=false;
                }
            };
        } else {
            prepareIncomingBody(targetPath, detail.newBody);
            renderPending=false;
        }
    },true);
    const commitVisibleBody = () => {
        historyBody=null;
        renderPending=false;
        lastBody=document.body;
        const key=preparedBody && preparedBody === document.body ? currentKey : normalizePath(location.pathname);
        if (!key) return;
        // A body morph produces no childList mutation on <html>. Refresh
        // its wallpaper here even when the optional Glass CSS is disabled.
        if (currentKey !== key || (enabled && !hasMatchingFullStyle(key)
            && document.getElementById(STYLE_ID)?.getAttribute(ROUTE_ATTR) !== key)) {
            sync(key, document.body);
        } else {
            stamp(key, document.body);
        }
    };
    document.addEventListener('turbo:render', commitVisibleBody,true);
    document.addEventListener('turbo:before-cache', () => {
        try { const result=snapshotter?.(currentKey || location.pathname); if(result) publish({...result,key:currentKey || location.pathname}); } catch (_) {}
    },true);
    document.addEventListener('turbo:load', () => {
        syncNavbarScroll();
        pendingPath=null;
        preparedBody=null;
        commitVisibleBody();
    },true);
    // Reading history.state in the isolated world before popstate can leave
    // the page's event.state empty in Chromium. Only Turbo knows whether this
    // traversal actually starts a restore (as opposed to a hash/filter change).
    document.addEventListener('vip-theme:restore', () => beginVisit(location.href, true), true);
    document.addEventListener('turbo:fetch-request-error', () => {
        historyBody=null;
        renderPending=false;
    },true);
    window.addEventListener('pageshow', event => {
        syncNavbarScroll();
        if (!event.persisted) return;
        historyBody=null;
        try {
            chrome.storage.local.get('vipExtensionPaused', settings => {
                if (chrome.runtime.lastError) return;
                if (settings?.vipExtensionPaused === true) location.reload();
                else if (!hasMatchingFullStyle(normalizePath(location.pathname))) sync(location.pathname, document.body);
            });
        } catch (_) {}
    },true);
    window.addEventListener('scroll', syncNavbarScroll, {passive:true});
    syncNavbarScroll();
    // Handle unannounced body or URL changes. A prepared Turbo body already
    // has its destination theme even if history still reports the outgoing URL.
    const bodyObserver=new MutationObserver(() => {
        if(!document.documentElement || !document.body) return;
        const body=document.body;
        if (historyBody && historyBody !== body) historyBody=null;
        const actualPath=normalizePath(location.href);
        if (preparedBody && (body === preparedBody || body === lastBody)) {
            if (body === preparedBody) {
                lastBody=body;
                if (actualPath === currentKey) preparedBody=null;
            }
            return;
        }
        if (isRenderPending() || (body === lastBody && actualPath === currentKey)) return;
        lastBody=body;
        sync(actualPath,body);
        if(deferredCss) install(deferredCss.css,deferredCss.key);
    });
    bodyObserver.observe(document.documentElement,{childList:true});
    try {
        const saved = JSON.parse(localStorage.getItem(BACKGROUND_STARTUP_KEY) || 'null');
        if (typeof saved?.enableBg === 'boolean') backgroundStartupSettings = saved;
    } catch (_) {}
    restoreBackgroundOnStart(classify(location.pathname));
    sync(location.pathname,document.body);
    try {
        chrome.storage.local.get([
            'enableStyle', 'enableBg', 'useMyBgEverywhere', 'useMyBgSettingsEverywhere',
            'vipLocalBackgroundEnabled', 'backgroundDarkness', 'vipMyUserId',
            'vipMyBgData', 'vipThemePreview'
        ], settings => {
            if(chrome.runtime.lastError) return;
            const safe = settings && typeof settings === 'object' ? settings : {};
            rememberBackgroundStartupSettings({ ...safe, enableBg: safe.enableBg !== false });
            settingsKnown=true;
            const finishInit = localBgData => {
                scheduleEarlyOwnProfileHeader(safe);
                if(safe.enableStyle===false) {
                    disable();
                    paintEarlyOwnBackground(safe, localBgData);
                    return;
                }
                enabled=true;
                if(!neutralTheme) neutralTheme=sanitizeTheme({});
                paintEarlyOwnBackground(safe, localBgData);
                persist();
                const actualKey=normalizePath(location.pathname);
                if(!hasMatchingFullStyle(actualKey)) sync(location.pathname,document.body);
            };
            if(safe.vipLocalBackgroundEnabled===true) {
                chrome.storage.local.get(['vipLocalBackground'], localRes => {
                    finishInit(chrome.runtime.lastError ? null : (localRes?.vipLocalBackground || null));
                });
            } else {
                finishInit(null);
            }
        });
        chrome.storage.onChanged?.addListener((changes,area) => {
            if(area!=='local') return;
            if (backgroundStartupSettings && backgroundStartupFields.some(key => key in changes)) {
                const next = { ...backgroundStartupSettings };
                for (const key of backgroundStartupFields) if (key in changes) next[key] = changes[key].newValue;
                if (next.enableBg === undefined) next.enableBg = true;
                rememberBackgroundStartupSettings(next);
            }
            if(changes.enableStyle) {
                settingsKnown=true;
                if(changes.enableStyle.newValue===false) disable();
                else { enabled=true; if(!neutralTheme) neutralTheme=sanitizeTheme({}); persist(); sync(location.pathname,document.body); }
            }
            if(changes.enableBg && changes.enableBg.newValue===false) {
                earlyBgActive=false;
                clearEarlyBackground();
                invalidate();
                if(enabled && !document.getElementById('custom-osu-style')) sync(location.pathname,document.body);
                return;
            }
            if(Object.keys(changes).some(key=>['useMyBgEverywhere','useMyBgSettingsEverywhere','vipLocalBackgroundEnabled','backgroundDarkness','vipMyBgData','enableBg'].includes(key))) invalidate();
        });
    } catch (_) {}
})();
