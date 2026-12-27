/*!
 * Based on osu!GD v0.0.8 by Sayama Kaede (MIT License)
 * https://github.com/SayamaKaede/osu-gd
 *
 * Copyright (c) 2026 SayamaKaede
 * Licensed under the MIT License.
 */
(() => {
    'use strict';

    if (globalThis.VipOsuGd) return;

    const PREFIX = 'lk-gd';
    const INITIAL = 6;
    const PER_EXPANSION = 50;
    const SANITY_TOTAL = 5000;
    const DOTS_LIMIT = 12;
    const MODES = Object.freeze(['osu', 'taiko', 'fruits', 'mania']);
    const ALLOWED_STATUSES = Object.freeze(['pending', 'wip', 'graveyard']);
    const STATUS_LABEL = Object.freeze({ pending: 'Pending', wip: 'WIP', graveyard: 'Graveyard' });
    const CHART_COLOUR = Object.freeze({
        pending: 'hsl(var(--hsl-blue-1))',
        graveyard: 'hsl(var(--hsl-pink-2))',
    });
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const DONUT = Object.freeze({ size: 200, inner: 50, outer: 100, corner: 5, pad: 0.02 });
    const TAU = 2 * Math.PI;
    const DIFFICULTY_STOPS = Object.freeze([
        [0.1, '#4290FB'], [1.25, '#4FC0FF'], [2, '#4FFFD5'], [2.5, '#7CFF4F'], [3.3, '#F6F05C'],
        [4.2, '#FF8068'], [4.9, '#FF4E6F'], [5.8, '#C645B8'], [6.7, '#6563DE'], [7.7, '#18158E'], [9, '#000000'],
    ]);
    const GAMMA = 2.2;

    const isJapanese = () => String(document.documentElement.lang || '').toLowerCase().startsWith('ja');

    const sectionTitles = {
        en: { pending: 'Pending Guest Beatmaps', graveyard: 'Graveyarded Guest Beatmaps' },
        ar: { pending: 'خرائط بمستويات صعوبة من ضيوف قيد الانتظار', graveyard: 'خرائط مهجورة بمستويات صعوبة من ضيوف' },
        be: { pending: 'Мапы з гасцявымі складанасцямі на разглядзе', graveyard: 'Закінутыя мапы з гасцявымі складанасцямі' },
        bg: { pending: 'Чакащи карти с гостуващи трудности', graveyard: 'Изоставени карти с гостуващи трудности' },
        ca: { pending: 'Mapes pendents amb dificultats de convidats', graveyard: 'Mapes abandonats amb dificultats de convidats' },
        cs: { pending: 'Čekající beatmapy s hostujícími obtížnostmi', graveyard: 'Opuštěné beatmapy s hostujícími obtížnostmi' },
        da: { pending: 'Afventende beatmaps med gæstesværhedsgrader', graveyard: 'Forladte beatmaps med gæstesværhedsgrader' },
        de: { pending: 'Ausstehende Beatmaps mit Gastschwierigkeiten', graveyard: 'Aufgegebene Beatmaps mit Gastschwierigkeiten' },
        el: { pending: 'Χάρτες με δυσκολίες από επισκέπτες σε αναμονή', graveyard: 'Εγκαταλελειμμένοι χάρτες με δυσκολίες από επισκέπτες' },
        es: { pending: 'Mapas pendientes con dificultades de invitados', graveyard: 'Mapas abandonados con dificultades de invitados' },
        'es-419': { pending: 'Mapas en espera con dificultades de invitados', graveyard: 'Mapas abandonados con dificultades de invitados' },
        fi: { pending: 'Odottavat beatmapit, joissa on vierasvaikeustasoja', graveyard: 'Hylätyt beatmapit, joissa on vierasvaikeustasoja' },
        fil: { pending: 'Mga nakabinbing beatmap na may guest difficulty', graveyard: 'Mga inabandonang beatmap na may guest difficulty' },
        fr: { pending: 'Beatmaps en attente avec des difficultés invitées', graveyard: 'Beatmaps abandonnées avec des difficultés invitées' },
        he: { pending: 'מפות בהמתנה עם רמות קושי של יוצרים אורחים', graveyard: 'מפות נטושות עם רמות קושי של יוצרים אורחים' },
        hu: { pending: 'Függőben lévő pályák vendégnehézségekkel', graveyard: 'Elhagyott pályák vendégnehézségekkel' },
        id: { pending: 'Beatmap tertunda dengan tingkat kesulitan tamu', graveyard: 'Beatmap terbengkalai dengan tingkat kesulitan tamu' },
        it: { pending: 'Beatmap in attesa con difficoltà ospiti', graveyard: 'Beatmap abbandonate con difficoltà ospiti' },
        ja: { pending: 'ゲスト難易度のある保留中のビートマップ', graveyard: 'ゲスト難易度のある放棄されたビートマップ' },
        ko: { pending: '게스트 난이도가 있는 대기 중인 비트맵', graveyard: '게스트 난이도가 있는 버려진 비트맵' },
        lt: { pending: 'Laukiantys žemėlapiai su svečių kurtais sunkumo lygiais', graveyard: 'Apleisti žemėlapiai su svečių kurtais sunkumo lygiais' },
        lv: { pending: 'Kartes ar viesu veidotām grūtības pakāpēm gaidīšanas sarakstā', graveyard: 'Pamestas kartes ar viesu veidotām grūtības pakāpēm' },
        ms: { pending: 'Beatmap tertunda dengan tahap kesukaran tetamu', graveyard: 'Beatmap terbiar dengan tahap kesukaran tetamu' },
        nl: { pending: 'Beatmaps in afwachting met gastmoeilijkheidsgraden', graveyard: 'Verlaten beatmaps met gastmoeilijkheidsgraden' },
        no: { pending: 'Ventende beatmaps med gjestevanskelighetsgrader', graveyard: 'Forlatte beatmaps med gjestevanskelighetsgrader' },
        pl: { pending: 'Oczekujące beatmapy z gościnnymi poziomami trudności', graveyard: 'Porzucone beatmapy z gościnnymi poziomami trudności' },
        pt: { pending: 'Beatmaps pendentes com dificuldades de convidados', graveyard: 'Beatmaps abandonados com dificuldades de convidados' },
        'pt-br': { pending: 'Beatmaps pendentes com dificuldades de convidados', graveyard: 'Beatmaps abandonados com dificuldades de convidados' },
        ro: { pending: 'Hărți în așteptare cu dificultăți create de invitați', graveyard: 'Hărți abandonate cu dificultăți create de invitați' },
        ru: { pending: 'Карты с гостевыми сложностями на рассмотрении', graveyard: 'Заброшенные карты с гостевыми сложностями' },
        sk: { pending: 'Čakajúce beatmapy s hosťujúcimi obťažnosťami', graveyard: 'Opustené beatmapy s hosťujúcimi obťažnosťami' },
        sl: { pending: 'Čakajoče mape s težavnostmi gostujočih avtorjev', graveyard: 'Opuščene mape s težavnostmi gostujočih avtorjev' },
        sr: { pending: 'Мапе на чекању са тежинама гостујућих аутора', graveyard: 'Напуштене мапе са тежинама гостујућих аутора' },
        sv: { pending: 'Väntande beatmaps med gästsvårighetsgrader', graveyard: 'Övergivna beatmaps med gästsvårighetsgrader' },
        th: { pending: 'บีทแมพที่รอการจัดอันดับพร้อมระดับความยากจากผู้สร้างรับเชิญ', graveyard: 'บีทแมพที่ถูกทิ้งพร้อมระดับความยากจากผู้สร้างรับเชิญ' },
        tr: { pending: 'Konuk zorlukları içeren beklemedeki beatmapler', graveyard: 'Konuk zorlukları içeren terk edilmiş beatmapler' },
        uk: {
            pending: 'Мапи з гостьовими складностями на розгляді',
            graveyard: 'Закинуті мапи з гостьовими складностями',
        },
        vi: { pending: 'Beatmap đang chờ có độ khó do khách tạo', graveyard: 'Beatmap bị bỏ hoang có độ khó do khách tạo' },
        zh: { pending: '含客串难度的待定谱面', graveyard: '含客串难度的坟场谱面' },
        'zh-tw': { pending: '含客串難度的待定圖譜', graveyard: '含客串難度的墳場圖譜' },
    };
    const sectionTitle = (id) => {
        const lang = document.documentElement.lang.toLowerCase().replaceAll('_', '-');
        return sectionTitles[lang]?.[id] ?? sectionTitles[lang.split('-')[0]]?.[id] ?? sectionTitles.en[id];
    };
    const sectionDefs = [
        { id: 'pending', states: ['pending', 'wip'] },
        { id: 'graveyard', states: ['graveyard'] },
    ];

    const getLabels = () => {
        const ja = isJapanese();
        const uk = document.documentElement.lang.startsWith('uk');
        return {
            favourite: uk ? 'Додати до вподобаних' : ja ? 'お気に入りに追加' : 'Add to favourites',
            unfavourite: uk ? 'Прибрати з вподобаних' : ja ? 'お気に入りから削除' : 'Remove from favourites',
            login: uk ? 'Увійдіть, щоб додати до вподобаних' : ja ? 'ログインが必要です' : 'Sign in to add to favourites',
            retry: uk ? 'Не вдалося зберегти. Спробуйте ще раз' : ja ? '保存できませんでした。再試行してください' : 'Could not save. Try again',
            signedOut: ja ? 'osu!にログインすると表示されます' : 'Sign in to osu! to see these',
            showMore: ja ? 'もっと見る' : 'show more',
            loading: ja ? '読み込み中…' : 'loading…',
            badges: {
                nsfw: ja ? '過激表現を含む' : 'Explicit',
                spotlight: ja ? 'スポットライト' : 'Spotlight',
                featured_artist: ja ? '注目アーティスト' : 'Featured Artist',
            },
        };
    };

    const _safePositiveId = (value) => {
        const n = Number(value);
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
    };

    const _safeMode = (mode) => (MODES.includes(mode) ? mode : 'osu');

    const _safeStatus = (status) => (ALLOWED_STATUSES.includes(status) ? status : 'graveyard');

    const _isSafeCoverUrl = (url) => typeof url === 'string' && /^https:\/\/[^\s"'()<>\\]+$/i.test(url);

    const _isSafePreviewUrl = (url) => typeof url === 'string' && /^(?:https?:)?\/\/[^\s"'<>]+$/i.test(url);

    const _safeSliceColour = (colour) => {
        const value = String(colour || '').trim();
        if (!value || /url\(|expression\(|javascript:/i.test(value)) return '#888888';
        return /^[#a-zA-Z0-9(),.%\s_-]+$/.test(value) ? value : '#888888';
    };

    const _isProfileInfoRoute = (pathname = location.pathname) => {
        const cleanPath = String(pathname || '').replace(/\/+$/, '');
        return /^\/users\/(?!create(?:\/|$)|lookup(?:\/|$)|disabled(?:\/|$))[^/]+(?:\/(?:osu|taiko|fruits|mania))?$/.test(cleanPath);
    };

    const _isModdingRoute = (pathname = location.pathname) => {
        const cleanPath = String(pathname || '').replace(/\/+$/, '');
        return /^\/users\/(?!create(?:\/|$)|lookup(?:\/|$)|disabled(?:\/|$))[^/]+\/modding$/.test(cleanPath);
    };

    let active = false;
    let profileId = null;
    let sections = null;
    let chartCounts = null;
    let visit = 0;
    let started = false;
    let chartStarted = false;
    let address = '';
    let popup = null;
    let popupPanel = null;
    let observer = null;
    let observedBody = null;
    let tickTimer = 0;
    let listenersBound = false;

    const _STORAGE_PREFIX = 'vip_osu_gd_counts_';
    const _guestBeatmapsCache = new Map();

    function _isValidCounts(counts) {
        return Array.isArray(counts) && counts.every((item) =>
            item && typeof item === 'object'
            && typeof item.key === 'string'
            && typeof item.colour === 'string'
            && typeof item.label === 'string'
            && Number.isFinite(item.value)
        );
    }

    function _cloneCounts(counts) {
        return counts.map((item) => ({
            ...item, label: sectionTitle(item.key.slice(PREFIX.length + 1)) ?? item.label,
        }));
    }

    function _getCachedCounts(userId) {
        const safeId = _safePositiveId(userId);
        if (!safeId) return null;

        if (_guestBeatmapsCache.has(safeId)) {
            const val = _guestBeatmapsCache.get(safeId);
            if (_isValidCounts(val)) return _cloneCounts(val);
        }

        try {
            const stored = sessionStorage.getItem(`${_STORAGE_PREFIX}${safeId}`);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (_isValidCounts(parsed)) {
                    _guestBeatmapsCache.set(safeId, parsed);
                    return _cloneCounts(parsed);
                }
            }
        } catch (_) {}

        return null;
    }

    function _setCachedCounts(userId, counts) {
        const safeId = _safePositiveId(userId);
        if (!safeId || !_isValidCounts(counts)) return;

        const cloned = _cloneCounts(counts);
        _guestBeatmapsCache.set(safeId, cloned);
        try {
            sessionStorage.setItem(`${_STORAGE_PREFIX}${safeId}`, JSON.stringify(cloned));
        } catch (_) {}
    }

    async function search(state, cursor, userId) {
        const safeUid = _safePositiveId(userId);
        if (!safeUid) throw new Error('invalid user id');
        const safeState = _safeStatus(state);
        const params = new URLSearchParams({
            q: `creator=${safeUid}`,
            s: safeState,
            sort: 'updated_desc',
            nsfw: 'true',
        });
        if (cursor) params.set('cursor_string', String(cursor));

        const response = await fetch(`/beatmapsets/search?${params}`, {
            headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'same-origin',
        });

        if (!response.ok) throw new Error(`search answered ${response.status}`);
        return response.json();
    }

    function honoured(json) {
        return json?.search?.sort === 'updated_desc' && (json.total ?? 0) < SANITY_TOTAL;
    }

    function keep(sets, states, userId) {
        return (sets ?? []).filter((set) =>
            set && _safePositiveId(set.id) != null
            && Number(set.user_id) !== Number(userId)
            && states.includes(set.status));
    }

    async function readMore(section) {
        const left = () => !active || section.visit !== visit;

        if (left()) {
            section.abandoned = true;
            section.streams.forEach((s) => { s.done = true; });
            return;
        }

        const unfinished = section.streams.filter((s) => !s.done);
        if (unfinished.length === 0) return;

        const answers = await Promise.all(unfinished.map(async (stream) => {
            try {
                const json = await search(stream.state, stream.cursor, section.userId);

                if (!honoured(json)) return { stream, refused: true };

                stream.cursor = json.cursor_string ?? null;
                stream.done = !stream.cursor;

                return { stream, sets: keep(json.beatmapsets, section.states, section.userId) };
            } catch (error) {
                console.warn('[VIP osu!GD]', stream.state, error);
                stream.done = true;
                section.failed = true;
                return { stream, sets: [] };
            }
        }));

        if (left()) {
            section.abandoned = true;
            section.streams.forEach((s) => { s.done = true; });
            return;
        }

        if (answers.some((a) => a.refused)) {
            section.refused = true;
            section.streams.forEach((s) => { s.done = true; });
            return;
        }

        for (const answer of answers) section.sets.push(...answer.sets);

        const seen = new Set();
        section.sets = section.sets
            .filter((set) => !seen.has(set.id) && seen.add(set.id))
            .sort((a, b) => Date.parse(b.last_updated ?? 0) - Date.parse(a.last_updated ?? 0));
    }

    function channels(hex) {
        return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    }

    function difficultyColour(rating) {
        if (!(rating >= 0.1)) return '#AAAAAA';
        if (rating >= 9) return '#000000';

        let index = 0;
        while (index < DIFFICULTY_STOPS.length - 2 && rating > DIFFICULTY_STOPS[index + 1][0]) index++;

        const [low, from] = DIFFICULTY_STOPS[index];
        const [high, to] = DIFFICULTY_STOPS[index + 1];
        const t = (rating - low) / (high - low);

        const mixed = channels(from).map((a, i) => {
            const b = channels(to)[i];
            const value = Math.pow(Math.pow(a, GAMMA) + t * (Math.pow(b, GAMMA) - Math.pow(a, GAMMA)), 1 / GAMMA);
            return Math.max(0, Math.min(255, Math.round(value)));
        });

        return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    }

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function statsItem(kind, icon, text) {
        const item = element('div', `beatmapset-panel__stats-item beatmapset-panel__stats-item--${kind}`);
        const wrap = element('span', 'beatmapset-panel__stats-item-icon');
        wrap.append(element('i', `fa-fw ${icon}`));
        item.append(wrap, element('span', null, text));
        return item;
    }

    function dots(set) {
        const holder = element('div', 'beatmapset-panel__extra-item beatmapset-panel__extra-item--dots');

        for (const mode of MODES) {
            const inMode = (set.beatmaps ?? []).filter((b) => b && b.mode === mode)
                .sort((a, b) => (a.difficulty_rating ?? 0) - (b.difficulty_rating ?? 0));

            if (inMode.length === 0) continue;

            const icon = element('div', 'beatmapset-panel__beatmap-icon');
            icon.append(element('i', `fal fa-extra-mode-${mode}`));
            holder.append(icon);

            if (inMode.length > DOTS_LIMIT) {
                holder.append(element('div', 'beatmapset-panel__beatmap-count', String(inMode.length)));
                continue;
            }

            for (const beatmap of inMode) {
                const dot = element('div', 'beatmapset-panel__beatmap-dot');
                dot.style.setProperty('--bg', difficultyColour(Number(beatmap.difficulty_rating) || 0));
                holder.append(dot);
            }
        }

        return holder;
    }

    function portal() {
        return document.querySelector('.js-portal') ?? document.body;
    }

    function cardSize() {
        const MARK = 'beatmapset-panel--size-';

        for (const panel of document.querySelectorAll(`.beatmapset-panel:not(.${PREFIX}__panel)`)) {
            const found = [...panel.classList].find((name) => name.startsWith(MARK));
            if (found) return found.slice(MARK.length);
        }

        return 'extra';
    }

    function popupItem(beatmap) {
        const item = element('a', 'beatmaps-popup-item');
        const bmId = _safePositiveId(beatmap?.id);
        if (bmId) item.href = `/beatmaps/${bmId}`;

        const row = element('div', 'beatmap-list-item');

        const iconCol = element('div', 'beatmap-list-item__col beatmap-list-item__col--icon');
        iconCol.append(element('span', `fal fa-extra-mode-${_safeMode(beatmap?.mode)}`));

        const badgeCol = element('div', 'beatmap-list-item__col');
        badgeCol.append(globalThis.VipStarBadge(Number(beatmap?.difficulty_rating) || 0));

        const mainCol = element('div', 'beatmap-list-item__col beatmap-list-item__col--main');
        const version = element('div', 'beatmap-list-item__version u-ellipsis-overflow', `${beatmap?.version ?? ''} `);
        version.append(element('span', 'beatmap-list-item__mapper'));
        mainCol.append(version);

        row.append(iconCol, badgeCol, mainCol);
        item.append(row);

        return item;
    }

    function buildPopup(set) {
        const node = element('div', `beatmaps-popup beatmaps-popup--size-${cardSize()} ${PREFIX}__popup`);
        const content = element('div', 'beatmaps-popup__content');

        for (const mode of MODES) {
            const inMode = (set.beatmaps ?? []).filter((b) => b && b.mode === mode)
                .sort((a, b) => (a.difficulty_rating ?? 0) - (b.difficulty_rating ?? 0));

            if (inMode.length === 0) continue;

            const group = element('div', 'beatmaps-popup__group');
            for (const beatmap of inMode) group.append(popupItem(beatmap));
            content.append(group);
        }

        node.append(content);
        return node;
    }

    function hidePopup() {
        if (popupPanel) popupPanel.classList.remove('beatmapset-panel--beatmaps-popup-visible');
        if (popup) popup.remove();
        popup = null;
        popupPanel = null;
    }

    function sweepPopups() {
        for (const node of document.querySelectorAll(`.${PREFIX}__popup`)) {
            if (node !== popup) node.remove();
        }
        for (const panel of document.querySelectorAll(`.${PREFIX}__panel.beatmapset-panel--beatmaps-popup-visible`)) {
            if (panel !== popupPanel) panel.classList.remove('beatmapset-panel--beatmaps-popup-visible');
        }
    }

    const preciseSets = new WeakMap();

    // A two-decimal search result has already lost the digits osu! truncates.
    // Only request the original ratings on hover, and match by difficulty ID.
    async function resolvePopupRatings(set, node) {
        const id = _safePositiveId(set.id);
        const maps = set.beatmaps;
        if (!id || !maps?.length || !globalThis.VipGetBeatmapset || preciseSets.has(set)
            || maps.some(b => Number(b?.difficulty_rating) !== Number(Number(b?.difficulty_rating).toFixed(2)))) return;

        const source = await globalThis.VipGetBeatmapset(String(id));
        if (Number(source?.id) !== id || !Array.isArray(source.beatmaps)) return;
        const ratings = new Map(source.beatmaps.map(b => [Number(b.id), b.difficulty_rating]));
        const exact = {...set, beatmaps: maps.map(b => {
            const rating = ratings.get(Number(b.id));
            return Number.isFinite(rating) ? {...b, difficulty_rating: rating} : b;
        })};
        preciseSets.set(set, exact);
        if (popup === node && node.isConnected) node.replaceChildren(...buildPopup(exact).childNodes);
    }

    function showPopup(root, set) {
        hidePopup();

        const box = root.getBoundingClientRect();

        popup = buildPopup(preciseSets.get(set) ?? set);
        void resolvePopupRatings(set, popup);
        popup.style.opacity = '0';
        popup.style.transitionDuration = '150ms';
        popup.style.width = `${box.width}px`;
        popup.style.setProperty('--panel-height', `${box.height}px`);
        popup.style.left = '0px';
        popup.style.top = '0px';

        portal().append(popup);

        const landed = popup.getBoundingClientRect();
        popup.style.left = `${box.left - landed.left}px`;
        popup.style.top = `${box.bottom - landed.top}px`;

        popup.addEventListener('mouseleave', (e) => {
            if (popupPanel && popupPanel.contains(e.relatedTarget)) return;
            hidePopup();
        });

        popupPanel = root;
        root.classList.add('beatmapset-panel--beatmaps-popup-visible');

        requestAnimationFrame(() => {
            if (popup) popup.style.opacity = '1';
        });
    }

    function cover(set, size) {
        const node = element('div', 'beatmapset-cover beatmapset-cover--full');
        const setId = _safePositiveId(set?.id) ?? 0;

        node.style.setProperty('--bg-default', `var(--bg-default-${setId % 6})`);

        const normal = set?.covers?.[size];
        const retina = set?.covers?.[`${size}@2x`];

        if (_isSafeCoverUrl(normal)) node.style.setProperty('--bg', `url("${normal}")`);
        if (_isSafeCoverUrl(retina)) node.style.setProperty('--bg-2x', `url("${retina}")`);

        return node;
    }

    function href(set) {
        const setId = _safePositiveId(set?.id);
        if (!setId) return '#';
        const mine = (set.beatmaps ?? [])
            .filter((b) => b && Number(b.user_id) === Number(profileId) && _safePositiveId(b.id) != null)
            .sort((a, b) => (a.difficulty_rating ?? 0) - (b.difficulty_rating ?? 0))[0];

        return mine
            ? `/beatmapsets/${setId}#${_safeMode(mine.mode)}/${_safePositiveId(mine.id)}`
            : `/beatmapsets/${setId}`;
    }

    function mappedBy() {
        const row = document.querySelector('.beatmapset-panel__info-row--mapper .u-ellipsis-overflow');
        const name = row?.querySelector('a')?.textContent ?? '';
        const whole = row?.textContent ?? '';
        const at = name === '' ? -1 : whole.indexOf(name);
        return at > 0 ? whole.slice(0, at) : 'mapped by ';
    }

    function number(value) {
        const num = Number(value);
        return (Number.isFinite(num) ? num : 0).toLocaleString(isJapanese() ? 'ja-JP' : 'en-GB');
    }

    function beatmapsetBadge(set, type, badgeLabels) {
        let url = null;

        switch (type) {
            case 'featured_artist': {
                const trackId = _safePositiveId(set?.track_id);
                if (!trackId) return null;
                url = `/beatmaps/artists/tracks/${trackId}`;
                break;
            }
            case 'nsfw':
                if (!set?.nsfw) return null;
                break;
            case 'spotlight':
                if (!set?.spotlight) return null;
                url = '/wiki/Beatmap_Spotlights';
                break;
            default:
                return null;
        }

        const mark = element(url == null ? 'span' : 'a', `beatmapset-badge beatmapset-badge--${type}`, badgeLabels[type]);
        if (url != null) mark.href = url;
        return mark;
    }

    function dateText(value) {
        if (!value) return '';
        const parsed = new Date(value);
        if (Number.isNaN(parsed.getTime())) return '';
        return parsed.toLocaleDateString(isJapanese() ? 'ja-JP' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function preferOriginal() {
        const shown = document.querySelector('.beatmapset-panel__info-row--artist .beatmapset-panel__main-link');
        if (!shown) return true;
        return /[^\x00-\x7f]/.test(shown.textContent ?? '');
    }

    function isSignedIn() {
        try {
            const user = JSON.parse(document.getElementById('json-current-user')?.textContent || 'null');
            if (user?.id || user?.user?.id) return true;
        } catch (_) {}
        return !!document.querySelector('a.js-user-header.u-current-user-avatar[href*="/users/"], a.simple-menu__header.u-current-user-cover[href*="/users/"]');
    }

    // Showing more can rebuild both lists during a request.
    const favouriteStates = new WeakMap();
    function favouriteButton(set, setId, count, labels, signedIn) {
        const button = element('button', 'beatmapset-panel__menu-item');
        button.type = 'button';
        const icon = element('span', '');
        button.append(icon);
        const state = favouriteStates.get(set) ?? { busy: false };
        favouriteStates.set(set, state);
        state.update = (failed = false) => {
            const liked = !!set.has_favourited;
            button.disabled = !signedIn || state.busy;
            button.classList.toggle('beatmapset-panel__menu-item--disabled', !signedIn);
            button.setAttribute('aria-pressed', String(liked));
            button.title = !signedIn ? labels.login : failed ? labels.retry : liked ? labels.unfavourite : labels.favourite;
            button.setAttribute('aria-label', button.title);
            icon.className = state.busy ? 'fas fa-spinner fa-spin' : liked ? 'fas fa-heart' : 'far fa-heart';
            const text = number(set.favourite_count);
            if (count.textContent !== text) count.textContent = text;
            if (count.hasAttribute('data-vip-bmcard-fullnums')) count.dataset.vipBmcardFullnumsOrig = text;
        };
        state.update();
        button.addEventListener('click', async () => {
            if (!signedIn || state.busy) return;
            const liked = !set.has_favourited;
            state.busy = true;
            state.update();
            let failed = false;
            try {
                const headers = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
                const token = document.querySelector('meta[name="csrf-token"]')?.content
                    || document.querySelector('input[name="_token"]')?.value;
                const cookie = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
                if (token) headers['X-CSRF-TOKEN'] = token;
                else if (cookie) headers['X-XSRF-TOKEN'] = decodeURIComponent(cookie[1]);
                const response = await fetch(`/beatmapsets/${setId}/favourites`, {
                    method: 'POST', credentials: 'same-origin', headers,
                    body: new URLSearchParams({ action: liked ? 'favourite' : 'unfavourite' }),
                });
                if (!response.ok) throw new Error('Favourite request failed');
                const data = await response.json();
                if (!Number.isInteger(data.favourite_count)) throw new Error('Missing favourite count');
                set.has_favourited = liked;
                set.favourite_count = data.favourite_count;
                globalThis.VipBeatmapCards?.store(set);
            } catch (_) {
                failed = true;
            } finally {
                state.busy = false;
                state.update(failed);
            }
        });
        return button;
    }

    function panel(set, signedIn) {
        const labels = getLabels();
        const link = href(set);
        const hyped = set.hype != null;
        const setId = _safePositiveId(set.id);
        const creatorId = _safePositiveId(set.user_id);
        const status = _safeStatus(set.status);

        const root = element('div', `beatmapset-panel beatmapset-panel--size-${cardSize()}${hyped ? ' beatmapset-panel--with-hype-counts' : ''} js-audio--player ${PREFIX}__panel`);
        if (_isSafePreviewUrl(set.preview_url)) root.dataset.audioUrl = set.preview_url;

        const covers = element('a', 'beatmapset-panel__cover-container');
        covers.href = link;

        for (const [col, size] of [['play', 'list'], ['info', 'card']]) {
            const column = element('div', `beatmapset-panel__cover-col beatmapset-panel__cover-col--${col}`);
            column.append(cover(set, size));
            covers.append(column);
        }

        const content = element('div', 'beatmapset-panel__content');

        const play = element('div', 'beatmapset-panel__play-container');
        const playButton = element('button', 'beatmapset-panel__play js-audio--play');
        playButton.type = 'button';
        playButton.append(element('span', 'play-button'));
        play.append(playButton);

        const info = element('div', 'beatmapset-panel__info');
        const original = preferOriginal();

        for (const [kind, text, marks] of [
            ['title', original ? (set.title_unicode || set.title) : (set.title || set.title_unicode), ['nsfw', 'spotlight']],
            ['artist', `by ${original ? (set.artist_unicode || set.artist) : (set.artist || set.artist_unicode)}`, ['featured_artist']],
        ]) {
            const row = element('div', `beatmapset-panel__info-row beatmapset-panel__info-row--${kind}`);
            const anchor = element('a', 'beatmapset-panel__main-link u-ellipsis-overflow', text ?? '');
            anchor.href = link;
            anchor.__oepMapNames = set;

            const badges = element('div', 'beatmapset-panel__badge-container');
            for (const type of marks) {
                const mark = beatmapsetBadge(set, type, labels.badges);
                if (mark != null) badges.append(mark);
            }

            row.append(anchor, badges);
            info.append(row);
        }

        const source = element('div', 'beatmapset-panel__info-row beatmapset-panel__info-row--source');
        source.append(element('div', 'u-ellipsis-overflow', set.source || ''));
        info.append(source);

        const mapper = element('div', 'beatmapset-panel__info-row beatmapset-panel__info-row--mapper');
        const mapperWrap = element('div', 'u-ellipsis-overflow', mappedBy());
        const mapperLink = element('a', 'js-usercard beatmapset-panel__mapper-link u-hover', set.creator ?? '');
        if (creatorId) {
            mapperLink.href = `/users/${creatorId}`;
            mapperLink.dataset.userId = String(creatorId);
        }
        mapperWrap.append(mapperLink);
        mapper.append(mapperWrap);
        info.append(mapper);

        const stats = element('div', 'beatmapset-panel__info-row beatmapset-panel__info-row--stats');

        if (hyped) {
            stats.append(statsItem('hype', 'fas fa-bullhorn', number(set.hype?.current)));
            stats.append(statsItem('nominations', 'fas fa-thumbs-up', number(set.nominations_summary?.current)));
        }

        stats.append(statsItem('play-count', 'fas fa-play-circle', number(set.play_count)));
        const favourites = statsItem('favourite-count', 'far fa-heart', number(set.favourite_count));
        stats.append(favourites);

        const dated = element('div', 'beatmapset-panel__stats-item beatmapset-panel__stats-item--date');
        const dateIcon = element('span', 'beatmapset-panel__stats-item-icon');
        dateIcon.append(element('i', 'fa-fw fas fa-check-circle'));
        const time = element('time', 'js-tooltip-time', dateText(set.last_updated));
        if (set.last_updated) time.dateTime = String(set.last_updated);
        dated.append(dateIcon, time);
        stats.append(dated);

        info.append(stats);

        const extra = element('a', 'beatmapset-panel__info-row beatmapset-panel__info-row--extra');
        extra.href = link;

        const badgeItem = element('div', 'beatmapset-panel__extra-item');
        const badge = element('div', 'beatmapset-status beatmapset-status--panel', STATUS_LABEL[status] ?? status);
        badge.style.setProperty('--bg-hsl', `var(--beatmapset-${status}-bg-hsl)`);
        badge.style.setProperty('--colour', `var(--beatmapset-${status}-colour)`);
        badgeItem.append(badge);

        extra.append(badgeItem, dots(set));
        info.append(extra);

        extra.addEventListener('mouseenter', () => showPopup(root, set));

        root.addEventListener('mouseleave', (e) => {
            if (popup && popup.contains(e.relatedTarget)) return;
            hidePopup();
        });

        root.addEventListener('mousemove', (e) => {
            if (popupPanel !== root) return;
            const box = root.getBoundingClientRect();
            if (e.clientY < box.top + box.height / 2) hidePopup();
        });

        const menuContainer = element('div', 'beatmapset-panel__menu-container');
        const menu = element('div', 'beatmapset-panel__menu');
        if (setId) {
            menu.append(favouriteButton(set, setId, favourites.lastElementChild, labels, signedIn));
            const download = element('a', 'beatmapset-panel__menu-item');
            download.href = `/beatmapsets/${setId}/download`;
            download.append(element('span', 'fas fa-file-download'));
            menu.append(download);
        }
        menuContainer.append(menu);

        content.append(play, info, menuContainer);
        root.append(covers, content);

        return root;
    }

    function showMoreButton(section) {
        const labels = getLabels();
        const button = element('button', `show-more-link show-more-link--profile-page ${PREFIX}__more`);
        button.type = 'button';
        button.disabled = section.loading;

        const spinner = element('span', 'show-more-link__spinner');
        spinner.append(element('span', 'la-ball-clip-rotate'));

        const label = element('span', 'show-more-link__label');

        for (const side of ['left', 'right']) {
            const icon = element('span', `show-more-link__label-icon show-more-link__label-icon--${side}`);
            icon.append(element('span', 'fas fa-angle-down'));

            if (side === 'left') {
                label.append(icon, element('span', 'show-more-link__label-text', section.loading ? labels.loading : labels.showMore));
            } else {
                label.append(icon);
            }
        }

        button.append(spinner, label);
        button.addEventListener('click', () => expand(section));

        return button;
    }

    function draw(section, signedIn) {
        const block = element('div', `${PREFIX}__section`);
        block.dataset.gdSection = section.id;

        const heading = element('div', `${PREFIX}__heading`);

        const title = element('h3', 'title title--page-extra-small', sectionTitle(section.id));
        const whole = section.streams.every((s) => s.done);
        title.append(element('span', 'title__count', whole ? String(section.sets.length) : `${section.sets.length}+`));

        heading.append(title);
        block.append(heading);

        const list = element('div', 'page-extra__beatmapsets js-audio--group');
        for (const set of section.sets.slice(0, section.shown)) list.append(panel(set, signedIn));
        block.append(list);

        if (section.sets.length > section.shown || section.streams.some((s) => !s.done)) {
            block.append(showMoreButton(section));
        }

        return block;
    }

    async function expand(section) {
        section.shown += PER_EXPANSION;
        section.loading = true;
        render();

        while (active && section.visit === visit && section.sets.length < section.shown && section.streams.some((s) => !s.done)) {
            await readMore(section);
        }

        section.loading = false;
        if (active && section.visit === visit) render();
    }

    function before(anchor) {
        const theirs = [...anchor.querySelectorAll('.page-extra__beatmapsets')]
            .filter((list) => !list.closest(`.${PREFIX}`));
        const heading = theirs[theirs.length - 1]?.previousElementSibling;
        return /nominat|ノミネート/i.test(heading?.textContent ?? '') ? heading : null;
    }

    function render() {
        hidePopup();
        if (!active || !sections) return;

        const anchor = document.querySelector('.page-extra__beatmapsets')?.closest('.page-extra');
        if (!anchor) return;

        const existing = anchor.querySelector(`.${PREFIX}`);
        const host = existing ?? element('div', PREFIX);
        host.textContent = '';

        const drawn = sections.filter((section) => section.sets.length > 0);
        const signedIn = isSignedIn();
        for (const section of drawn) host.append(draw(section, signedIn));

        if (sections.some((s) => s.refused)) {
            host.append(element('div', `${PREFIX}__notice`, getLabels().signedOut));
        } else if (drawn.length === 0) {
            if (existing) existing.remove();
            return;
        }

        const nominated = before(anchor);
        if (nominated) nominated.parentElement.insertBefore(host, nominated);
        else anchor.append(host);
    }

    function pieAngles(values, padAngle) {
        const n = values.length;
        const sum = values.reduce((total, v) => (v > 0 ? total + v : total), 0);
        const pad = Math.min(TAU / n, padAngle);
        const k = sum ? (TAU - n * pad) / sum : 0;

        let a0 = 0;

        return values.map((v) => {
            const a1 = a0 + (v > 0 ? v * k : 0) + pad;
            const angles = { start: a0, end: a1, pad };
            a0 = a1;
            return angles;
        });
    }

    function svgPath() {
        const EPSILON = 1e-6;
        const round = (n) => Math.round(n * 1000) / 1000;

        let text = '';
        let x0 = null;
        let y0 = null;
        let x1 = null;
        let y1 = null;

        return {
            moveTo(x, y) {
                x0 = x1 = x;
                y0 = y1 = y;
                text += `M${round(x)},${round(y)}`;
            },
            lineTo(x, y) {
                x1 = x;
                y1 = y;
                text += `L${round(x)},${round(y)}`;
            },
            arc(x, y, r, a0, a1, ccw) {
                const dx = r * Math.cos(a0);
                const dy = r * Math.sin(a0);
                const sx = x + dx;
                const sy = y + dy;
                const cw = ccw ? 0 : 1;
                let da = ccw ? a0 - a1 : a1 - a0;

                if (x1 === null) text += `M${round(sx)},${round(sy)}`;
                else if (Math.abs(x1 - sx) > EPSILON || Math.abs(y1 - sy) > EPSILON) text += `L${round(sx)},${round(sy)}`;

                if (!r) return;

                if (da < 0) da = da % TAU + TAU;

                if (da > TAU - EPSILON) {
                    x1 = sx;
                    y1 = sy;
                    text += `A${round(r)},${round(r)},0,1,${cw},${round(x - dx)},${round(y - dy)}`
                        + `A${round(r)},${round(r)},0,1,${cw},${round(sx)},${round(sy)}`;
                } else if (da > EPSILON) {
                    x1 = x + r * Math.cos(a1);
                    y1 = y + r * Math.sin(a1);
                    text += `A${round(r)},${round(r)},0,${+(da >= Math.PI)},${cw},${round(x1)},${round(y1)}`;
                }
            },
            closePath() {
                if (x1 !== null) {
                    x1 = x0;
                    y1 = y0;
                    text += 'Z';
                }
            },
            toString: () => text,
        };
    }

    function intersect(x0, y0, x1, y1, x2, y2, x3, y3) {
        const x10 = x1 - x0;
        const y10 = y1 - y0;
        const x32 = x3 - x2;
        const y32 = y3 - y2;
        let t = y32 * x10 - x32 * y10;
        if (t * t < 1e-12) return null;
        t = (x32 * (y0 - y2) - y32 * (x0 - x2)) / t;
        return [x0 + t * x10, y0 + t * y10];
    }

    function cornerTangents(x0, y0, x1, y1, r1, rc, cw) {
        const x01 = x0 - x1;
        const y01 = y0 - y1;
        const lo = (cw ? rc : -rc) / Math.sqrt(x01 * x01 + y01 * y01);
        const ox = lo * y01;
        const oy = -lo * x01;
        const x11 = x0 + ox;
        const y11 = y0 + oy;
        const x10 = x1 + ox;
        const y10 = y1 + oy;
        const x00 = (x11 + x10) / 2;
        const y00 = (y11 + y10) / 2;
        const dx = x10 - x11;
        const dy = y10 - y11;
        const d2 = dx * dx + dy * dy;
        const r = r1 - rc;
        const D = x11 * y10 - x10 * y11;
        const d = (dy < 0 ? -1 : 1) * Math.sqrt(Math.max(0, r * r * d2 - D * D));

        let cx = (D * dy - dx * d) / d2;
        let cy = (-D * dx - dy * d) / d2;
        const cx1 = (D * dy + dx * d) / d2;
        const cy1 = (-D * dx + dy * d) / d2;

        if ((cx - x00) ** 2 + (cy - y00) ** 2 > (cx1 - x00) ** 2 + (cy1 - y00) ** 2) {
            cx = cx1;
            cy = cy1;
        }

        return { cx, cy, x01: -ox, y01: -oy, x11: cx * (r1 / r - 1), y11: cy * (r1 / r - 1) };
    }

    function arcPath(angles) {
        const { start, end, pad } = angles;
        const EPSILON = 1e-12;
        const r0 = DONUT.inner;
        const r1 = DONUT.outer;
        const a0 = start - Math.PI / 2;
        const a1 = end - Math.PI / 2;
        const da = Math.abs(a1 - a0);
        const cw = a1 > a0;
        const path = svgPath();

        if (da > TAU - EPSILON) {
            path.moveTo(r1 * Math.cos(a0), r1 * Math.sin(a0));
            path.arc(0, 0, r1, a0, a1, !cw);
            path.moveTo(r0 * Math.cos(a1), r0 * Math.sin(a1));
            path.arc(0, 0, r0, a1, a0, cw);
            path.closePath();
            return String(path);
        }

        let a01 = a0;
        let a11 = a1;
        let a00 = a0;
        let a10 = a1;
        let da0 = da;
        let da1 = da;
        const ap = pad / 2;
        const rp = ap > EPSILON ? Math.sqrt(r0 * r0 + r1 * r1) : 0;
        const rc = Math.min(Math.abs(r1 - r0) / 2, DONUT.corner);
        let rc0 = rc;
        let rc1 = rc;

        if (rp > EPSILON) {
            let p0 = Math.asin(rp / r0 * Math.sin(ap));
            let p1 = Math.asin(rp / r1 * Math.sin(ap));

            if ((da0 -= p0 * 2) > EPSILON) {
                p0 *= cw ? 1 : -1;
                a00 += p0;
                a10 -= p0;
            } else {
                da0 = 0;
                a00 = a10 = (a0 + a1) / 2;
            }

            if ((da1 -= p1 * 2) > EPSILON) {
                p1 *= cw ? 1 : -1;
                a01 += p1;
                a11 -= p1;
            } else {
                da1 = 0;
                a01 = a11 = (a0 + a1) / 2;
            }
        }

        const x01 = r1 * Math.cos(a01);
        const y01 = r1 * Math.sin(a01);
        const x10 = r0 * Math.cos(a10);
        const y10 = r0 * Math.sin(a10);
        const x11 = r1 * Math.cos(a11);
        const y11 = r1 * Math.sin(a11);
        const x00 = r0 * Math.cos(a00);
        const y00 = r0 * Math.sin(a00);

        if (rc > EPSILON && da < Math.PI) {
            const oc = intersect(x01, y01, x00, y00, x11, y11, x10, y10);
            if (oc) {
                const ax = x01 - oc[0];
                const ay = y01 - oc[1];
                const bx = x11 - oc[0];
                const by = y11 - oc[1];
                const kc = 1 / Math.sin(Math.acos((ax * bx + ay * by) / (Math.sqrt(ax * ax + ay * ay) * Math.sqrt(bx * bx + by * by))) / 2);
                const lc = Math.sqrt(oc[0] * oc[0] + oc[1] * oc[1]);
                rc0 = Math.min(rc, (r0 - lc) / (kc - 1));
                rc1 = Math.min(rc, (r1 - lc) / (kc + 1));
            } else {
                rc0 = rc1 = 0;
            }
        }

        if (!(da1 > EPSILON)) {
            path.moveTo(x01, y01);
        } else if (rc1 > EPSILON) {
            const t0 = cornerTangents(x00, y00, x01, y01, r1, rc1, cw);
            const t1 = cornerTangents(x11, y11, x10, y10, r1, rc1, cw);

            path.moveTo(t0.cx + t0.x01, t0.cy + t0.y01);

            if (rc1 < rc) {
                path.arc(t0.cx, t0.cy, rc1, Math.atan2(t0.y01, t0.x01), Math.atan2(t1.y01, t1.x01), !cw);
            } else {
                path.arc(t0.cx, t0.cy, rc1, Math.atan2(t0.y01, t0.x01), Math.atan2(t0.y11, t0.x11), !cw);
                path.arc(0, 0, r1, Math.atan2(t0.cy + t0.y11, t0.cx + t0.x11), Math.atan2(t1.cy + t1.y11, t1.cx + t1.x11), !cw);
                path.arc(t1.cx, t1.cy, rc1, Math.atan2(t1.y11, t1.x11), Math.atan2(t1.y01, t1.x01), !cw);
            }
        } else {
            path.moveTo(x01, y01);
            path.arc(0, 0, r1, a01, a11, !cw);
        }

        if (!(da0 > EPSILON)) {
            path.lineTo(x10, y10);
        } else if (rc0 > EPSILON) {
            const t0 = cornerTangents(x10, y10, x11, y11, r0, -rc0, cw);
            const t1 = cornerTangents(x01, y01, x00, y00, r0, -rc0, cw);

            path.lineTo(t0.cx + t0.x01, t0.cy + t0.y01);

            if (rc0 < rc) {
                path.arc(t0.cx, t0.cy, rc0, Math.atan2(t0.y01, t0.x01), Math.atan2(t1.y01, t1.x01), !cw);
            } else {
                path.arc(t0.cx, t0.cy, rc0, Math.atan2(t0.y01, t0.x01), Math.atan2(t0.y11, t0.x11), !cw);
                path.arc(0, 0, r0, Math.atan2(t0.cy + t0.y11, t0.cx + t0.x11), Math.atan2(t1.cy + t1.y11, t1.cx + t1.x11), cw);
                path.arc(t1.cx, t1.cy, rc0, Math.atan2(t1.y11, t1.x11), Math.atan2(t1.y01, t1.x01), !cw);
            }
        } else {
            path.arc(0, 0, r0, a10, a00, cw);
        }

        path.closePath();
        return String(path);
    }

    function donutPaths(values) {
        return pieAngles(values, values.length > 1 ? DONUT.pad : 0).map(arcPath);
    }

    function theirSlices(chart) {
        return [...chart.querySelectorAll('.modding-profile-beatmapsets__legend-item')].map((item) => ({
            key: item.dataset.sliceKey ?? '',
            colour: _safeSliceColour(item.querySelector('.modding-profile-beatmapsets__swatch')?.style.getPropertyValue('--colour') ?? ''),
            label: item.querySelector('.modding-profile-beatmapsets__label')?.textContent ?? '',
            value: Number((item.querySelector('.modding-profile-beatmapsets__value')?.textContent ?? '').replace(/\D/g, '')),
        }));
    }

    function donut(slices) {
        const bn = 'modding-profile-beatmapsets';
        const root = element('div', `${bn} ${PREFIX}-chart`);

        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('class', 'donut-chart__svg');
        svg.setAttribute('viewBox', `0 0 ${DONUT.size} ${DONUT.size}`);

        const group = document.createElementNS(SVG_NS, 'g');
        group.setAttribute('transform', `translate(${DONUT.outer}, ${DONUT.outer})`);
        svg.append(group);

        const outlines = donutPaths(slices.map((slice) => slice.value));
        const paths = [];
        const items = [];
        let hovered = null;

        const paint = () => {
            for (const { node, key } of paths) {
                node.classList.toggle('donut-chart__slice--dimmed', hovered != null && hovered !== key);
            }
            for (const { node, key } of items) {
                node.classList.toggle(`${bn}__legend-item--dimmed`, hovered != null && hovered !== key);
                node.classList.toggle(`${bn}__legend-item--highlighted`, hovered === key);
            }
        };

        const enter = (key) => () => { hovered = key; paint(); };
        const leave = () => { hovered = null; paint(); };

        const legend = element('ul', `${bn}__legend`);
        legend.addEventListener('mouseleave', leave);

        slices.forEach((slice, i) => {
            const safeColour = _safeSliceColour(slice.colour);
            const node = document.createElementNS(SVG_NS, 'path');
            node.setAttribute('class', 'donut-chart__slice');
            node.setAttribute('d', outlines[i]);
            node.setAttribute('data-slice-key', slice.key);
            node.setAttribute('fill', safeColour);
            node.addEventListener('mouseenter', enter(slice.key));
            node.addEventListener('mouseleave', leave);
            group.append(node);
            paths.push({ node, key: slice.key });

            const item = element('li', `${bn}__legend-item`);
            item.dataset.sliceKey = slice.key;
            item.addEventListener('mouseenter', enter(slice.key));

            const label = element('span', `${bn}__label`);
            const swatch = element('span', `${bn}__swatch`);
            swatch.style.setProperty('--colour', safeColour);
            label.append(swatch, slice.label);

            item.append(label, element('span', `${bn}__value`, number(slice.value)));
            legend.append(item);
            items.push({ node: item, key: slice.key });
        });

        const box = element('div', 'donut-chart');
        box.append(svg);

        const holder = element('div', `${bn}__chart`);
        holder.append(box);

        root.append(holder, legend);
        return root;
    }

    async function countAll(userId) {
        const counted = freshSections(userId);

        for (const section of counted) {
            while (active && section.visit === visit && section.streams.some((s) => !s.done)) {
                await readMore(section);
            }
        }

        if (!active || counted.some((s) => s.refused || s.failed || s.abandoned)) return null;

        return counted
            .filter((s) => s.sets.length > 0)
            .map((s) => ({
                key: `${PREFIX}-${s.id}`,
                colour: CHART_COLOUR[s.id],
                label: sectionTitle(s.id),
                value: s.sets.length,
            }));
    }

    function renderChart() {
        if (!active || !chartCounts || chartCounts.length === 0) return;

        const top = document.querySelector('.profile-detail-stats-card--beatmapsets .profile-detail-stats-card__top');
        if (!top) return;

        const theirs = [...top.children].find((child) =>
            child.classList.contains('modding-profile-beatmapsets') && !child.classList.contains(`${PREFIX}-chart`));
        if (!theirs) return;

        const read = theirSlices(theirs);
        if (read.length === 0 && !theirs.classList.contains('modding-profile-beatmapsets--empty')) return;

        const slices = [...read, ...chartCounts];
        const signature = JSON.stringify(slices);
        const ours = top.querySelector(`.${PREFIX}-chart`);

        if (ours && ours.dataset.from === signature && theirs.classList.contains(`${PREFIX}-replaced`)) return;

        const drawn = donut(slices);
        drawn.dataset.from = signature;

        theirs.classList.add(`${PREFIX}-replaced`);

        if (ours) ours.replaceWith(drawn);
        else theirs.after(drawn);
    }

    function idFromPage() {
        const fromPath = location.pathname.match(/^\/users\/(\d+)/);
        if (fromPath) return _safePositiveId(fromPath[1]);

        const canonical = document.querySelector('link[rel="canonical"]')?.href ?? '';
        const fromCanonical = canonical.match(/\/users\/(\d+)/);
        if (fromCanonical) return _safePositiveId(fromCanonical[1]);

        try {
            const userScript = document.getElementById('json-user');
            if (userScript?.textContent) {
                const data = JSON.parse(userScript.textContent);
                const id = _safePositiveId(data?.id);
                if (id) return id;
            }
        } catch (_) {}

        return null;
    }

    function freshSections(userId) {
        return sectionDefs.map((section) => ({
            ...section,
            userId,
            visit,
            abandoned: false,
            sets: [],
            shown: INITIAL,
            loading: false,
            refused: false,
            failed: false,
            streams: section.states.map((state) => ({ state, cursor: null, done: false })),
        }));
    }

    async function start() {
        const currentProfileId = profileId;
        const currentVisit = visit;
        const mine = freshSections(currentProfileId);
        sections = mine;

        for (const section of mine) {
            await readMore(section);
        }

        if (active && visit === currentVisit && sections === mine && mine.every((s) => !s.abandoned)) {
            render();
            if (currentProfileId && mine.every((s) => !s.refused && !s.failed)) {
                const counts = mine
                    .filter((s) => s.sets.length > 0)
                    .map((s) => ({
                        key: `${PREFIX}-${s.id}`,
                        colour: CHART_COLOUR[s.id],
                        label: sectionTitle(s.id),
                        value: s.sets.length,
                    }));
                _setCachedCounts(currentProfileId, counts);
                if (profileId === currentProfileId) {
                    chartCounts = counts;
                }
            }
        }
    }

    function startChart() {
        if (!document.querySelector('.profile-detail-stats-card--beatmapsets')) return;

        const id = idFromPage();
        if (!id) return;

        chartStarted = true;
        profileId = id;

        if (!chartCounts) {
            const cached = _getCachedCounts(id);
            if (cached) chartCounts = cached;
        }

        if (chartCounts && chartCounts.length > 0) {
            renderChart();
        }

        const from = address;
        const myVisit = visit;

        countAll(id)
            .then((counts) => {
                if (!active || visit !== myVisit || address !== from || profileId !== id) return;
                if (counts) {
                    _setCachedCounts(id, counts);
                    chartCounts = counts;
                    renderChart();
                }
            })
            .catch((error) => console.error('[VIP osu!GD]', error));
    }

    function tick() {
        if (!active) return;
        sweepPopups();

        const path = location.pathname;
        if (path !== address) {
            const currentId = idFromPage();
            const isSameUser = profileId != null && currentId != null && profileId === currentId;

            address = path;
            visit++;
            started = false;
            chartStarted = false;

            if (!isSameUser) {
                chartCounts = null;
                sections = null;
                profileId = currentId;
            } else {
                profileId = currentId;
            }
        }

        if (_isModdingRoute(path)) {
            if (chartStarted) renderChart();
            else startChart();
            return;
        }

        if (!_isProfileInfoRoute(path)) return;

        if (started) {
            if (sections && sections.some((s) => s.sets.length > 0 || s.refused) && !document.querySelector(`.${PREFIX}`)) {
                render();
            }
            return;
        }

        if (!document.querySelector('.page-extra__beatmapsets')) return;

        profileId = idFromPage();
        if (!profileId) return;

        started = true;
        if (sections && sections.some((s) => s.sets.length > 0 || s.refused)) {
            render();
        }
        start().catch((error) => console.error('[VIP osu!GD]', error));
    }

    function scheduleTick() {
        if (!active || tickTimer) return;
        tickTimer = setTimeout(() => {
            tickTimer = 0;
            tick();
        }, 60);
    }

    function isOwnMutation(mutation) {
        const insideOwn = (node) => {
            const el = node?.nodeType === 1 ? node : node?.parentElement;
            return !!el && !!el.closest?.(`.${PREFIX}, .${PREFIX}-chart, .${PREFIX}__popup`);
        };
        // Score rows and the period slider cannot change the beatmap sections.
        if (mutation.target.closest?.('.play-detail-list, .oep-top-score-time-panel')) return true;
        if (insideOwn(mutation.target)) return true;
        const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
        return nodes.length > 0 && nodes.every(insideOwn);
    }

    function _isBeatmapsetsMutation(mutations) {
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            const target = m.target;
            if (target && target.nodeType === 1 && target.closest?.('.profile-detail-stats-card--beatmapsets')) {
                return true;
            }
            const added = m.addedNodes;
            for (let j = 0; j < added.length; j++) {
                const n = added[j];
                if (n.nodeType === 1) {
                    if (n.classList?.contains('profile-detail-stats-card--beatmapsets')
                        || n.classList?.contains('modding-profile-beatmapsets')
                        || n.querySelector?.('.profile-detail-stats-card--beatmapsets, .modding-profile-beatmapsets')) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    function ensureObserver() {
        const body = document.body;
        if (!body) return;
        if (observer && observedBody === body) return;
        if (observer) {
            try { observer.disconnect(); } catch (_) {}
        }
        observedBody = body;
        observer = new MutationObserver((mutations) => {
            if (!active) return;
            if (mutations.some(m => m.attributeName === 'lang')) {
                // Preserve the count, expanded cards and any in-flight favourite request.
                for (const section of document.querySelectorAll(`.${PREFIX}__section[data-gd-section]`)) {
                    const text = section.querySelector(`.${PREFIX}__heading h3`)?.firstChild;
                    if (text?.nodeType === Node.TEXT_NODE) text.data = sectionTitle(section.dataset.gdSection);
                }
                if (chartCounts) {
                    chartCounts = _cloneCounts(chartCounts);
                    renderChart();
                }
            }
            if (mutations.every(isOwnMutation)) return;

            if (_isModdingRoute()) {
                if (_isBeatmapsetsMutation(mutations)) {
                    const id = profileId || idFromPage();
                    if (id) {
                        profileId = id;
                        if (!chartCounts) {
                            const cached = _getCachedCounts(id);
                            if (cached) chartCounts = cached;
                        }
                        if (chartCounts && chartCounts.length > 0) {
                            renderChart();
                        }
                        if (!chartStarted) {
                            startChart();
                        }
                    }
                }
            }

            scheduleTick();
        });
        observer.observe(body, { childList: true, subtree: true });
        observer.observe(document.documentElement, { attributeFilter: ['lang'] });
    }

    function sync() {
        const path = location.pathname;
        if (!_isProfileInfoRoute(path) && !_isModdingRoute(path)) {
            cleanup();
            return;
        }

        active = true;
        if (!listenersBound) {
            window.addEventListener('pagehide', hidePopup);
            document.addEventListener('turbo:before-cache', hidePopup);
            listenersBound = true;
        }
        ensureObserver();

        if (_isModdingRoute(path)) {
            const id = idFromPage();
            if (id) {
                if (id !== profileId) {
                    profileId = id;
                    chartCounts = _getCachedCounts(id);
                } else if (!chartCounts) {
                    chartCounts = _getCachedCounts(id);
                }
                if (chartCounts && chartCounts.length > 0 && document.querySelector('.profile-detail-stats-card--beatmapsets')) {
                    renderChart();
                }
            }
        }

        tick();
    }

    function cleanup() {
        active = false;
        visit++;
        started = false;
        chartStarted = false;

        hidePopup();

        if (tickTimer) {
            clearTimeout(tickTimer);
            tickTimer = 0;
        }
        if (observer) {
            try { observer.disconnect(); } catch (_) {}
            observer = null;
            observedBody = null;
        }
        if (listenersBound) {
            window.removeEventListener('pagehide', hidePopup);
            document.removeEventListener('turbo:before-cache', hidePopup);
            listenersBound = false;
        }

        document.querySelectorAll(`.${PREFIX}, .${PREFIX}-chart, .${PREFIX}__popup`).forEach((el) => el.remove());
        document.querySelectorAll(`.${PREFIX}-replaced`).forEach((el) => el.classList.remove(`${PREFIX}-replaced`));
        document.querySelectorAll(`.${PREFIX}__panel.beatmapset-panel--beatmaps-popup-visible`).forEach((el) => {
            el.classList.remove('beatmapset-panel--beatmaps-popup-visible');
        });
    }

    globalThis.VipOsuGd = Object.freeze({
        sync,
        cleanup,
        hidePopup,
        getCounts: _getCachedCounts,
    });
})();
