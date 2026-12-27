// Based on osu! Kai by SayamaKaede (MIT License)
(() => {
    'use strict';

    if (globalThis.VipOsuKai || !globalThis.VipOsuKaiCore) return;

    const core = globalThis.VipOsuKaiCore;

    const FLAG_KEYS = Object.freeze({
        friendsTracker: 'oep-util-friends-tracker',
        bmPlaycount: 'oep-util-bm-playcount',
    });

    const STORAGE_KEYS = Object.freeze({
        snapshots: 'vipOsuKaiSnapshots',
        dateFormat: 'vipOsuKaiDateFormat',
        legacyMigrated: 'vipOsuKaiLegacyMigrated',
        legacyLocalKey: 'osu-friends:snapshot',
    });

    const FRIEND_SERVICE_WORDS = {
        en: {
            cloud: 'Online friend history', enable: 'Enable sync', retry: 'Sync now', pause: 'Pause sync on this device',
            disclosure: 'Save your osu! friend list and the last 200 detected changes to your Osu! ultimate account. Changes are checked when you open Friends.',
            synced: 'History synced', busy: 'Syncing…', empty: 'No changes recorded yet.',
            login: 'Sign in to Osu! ultimate with this osu! account', account: 'The Osu! ultimate session is for another osu! account.',
            offline: 'Online history unavailable. Local tracking is still available.', conflict: 'Your list changed on another device. Reload Friends to sync again.',
            loadFollowers: 'Load followers', openMutualify: 'Open Mutualify',
            followersInfo: 'Shows followers known to Mutualify. Open it and sign in with this osu! account, then load the list here.',
            following: 'Also on your friends list', incoming: 'Added you only', mutualifyAccount: 'Mutualify is signed in with another osu! account.',
            mutualifyLogin: 'Sign in on the open Mutualify tab, then try again.', mutualifyOpen: 'Open Mutualify in this browser container first.',
            mutualifyUnavailable: 'Could not load Mutualify followers. Check the Mutualify tab and try again.',
        },
        ua: {
            cloud: 'Онлайн-історія друзів', enable: 'Увімкнути синхронізацію', retry: 'Синхронізувати', pause: 'Призупинити на цьому пристрої',
            disclosure: 'Список друзів osu! і останні 200 виявлених змін зберігатимуться в акаунті Osu! ultimate. Зміни перевіряються, коли ви відкриваєте сторінку друзів.',
            synced: 'Історію синхронізовано', busy: 'Синхронізація…', empty: 'Змін поки немає.',
            login: 'Увійдіть в Osu! ultimate через цей акаунт osu!', account: 'В Osu! ultimate відкрито інший акаунт osu!.',
            offline: 'Онлайн-історія недоступна. Локальний трекер працює.', conflict: 'Список змінився на іншому пристрої. Оновіть сторінку друзів для синхронізації.',
            loadFollowers: 'Завантажити підписників', openMutualify: 'Відкрити Mutualify',
            followersInfo: 'Тут видно підписників, відомих Mutualify. Відкрийте сервіс, увійдіть через цей акаунт osu! і завантажте список.',
            following: 'Є й у вашому списку друзів', incoming: 'Додали вас без взаємності', mutualifyAccount: 'У Mutualify відкрито інший акаунт osu!.',
            mutualifyLogin: 'Увійдіть у відкритій вкладці Mutualify й повторіть спробу.', mutualifyOpen: 'Спочатку відкрийте Mutualify в цьому контейнері браузера.',
            mutualifyUnavailable: 'Підписники Mutualify недоступні. Перевірте вкладку Mutualify й повторіть спробу.',
        },
    };

    const WORDS = Object.freeze({
        en: {
            all: 'All',
            mutual: 'Mutual',
            oneWay: 'Non-mutual',
            becameMutual: 'Became mutual',
            lostMutual: 'No longer mutual',
            added: 'Added',
            renamed: 'Renamed',
            removed: 'Removed',
            record: 'Mark as read',
            dateFormat: 'Date format',
            people: (label, count) => `${label}: ${count}`,
            separator: ', ',
            more: (rest) => ` and ${rest} more`,
            sinceTip: (when) => `Since ${when}`,
            firstTime: 'No previous record yet. Changes will appear from your next visit.',
            notLoggedIn: 'You are not logged in, so the friend list cannot be read.',
            missing: (what) => `The page has no ${what}. The osu! website may have changed.`,
            noCards: 'The friend cards on the page were not found, so filtering does not work. The osu! website may have changed.',
            emptyFilter: 'No one here matches. Check the search box and the official filters (Relationship and Online/Offline) too.',
            playcount: 'Personal Plays',
            playcountMissing: (reason) => `Personal Plays unavailable: ${reason}`,
            alternateMissing: (reason) => `Alternate spelling unavailable: ${reason}`,
            search: 'Search by name',
        },
        ua: {
            all: 'Усі',
            mutual: 'Взаємні',
            oneWay: 'Невзаємні',
            becameMutual: 'Стали взаємними',
            lostMutual: 'Більше не взаємні',
            added: 'Додано',
            renamed: 'Змінили нік',
            removed: 'Видалено',
            record: 'Позначити прочитаним',
            dateFormat: 'Формат дати',
            people: (label, count) => `${label}: ${count}`,
            separator: ', ',
            more: (rest) => ` і ще ${rest}`,
            sinceTip: (when) => `З ${when}`,
            firstTime: 'Попереднього знімка ще немає. Зміни з’являться під час наступного візиту.',
            notLoggedIn: 'Ви не увійшли в акаунт, тому список друзів недоступний.',
            missing: (what) => `На сторінці відсутнє ${what}. Можливо, змінилася структура сайту osu!.`,
            noCards: 'Картки друзів на сторінці не знайдено, тому фільтрація не працює. Можливо, змінилася структура сайту osu!.',
            emptyFilter: 'Серед відображених карток нікого не знайдено. Перевірте поле пошуку та офіційні фільтри (Relationship і Online/Offline).',
            playcount: 'Ваші спроби',
            playcountMissing: (reason) => `Ваші спроби недоступні: ${reason}`,
            alternateMissing: (reason) => `Альтернативне написання недоступне: ${reason}`,
            search: 'Пошук за ніком',
        },
        ja: {
            all: '全員',
            mutual: '相互',
            oneWay: '片思い',
            becameMutual: '相互になった',
            lostMutual: '相互じゃなくなった',
            added: '追加した',
            renamed: '名前が変わった',
            removed: 'いなくなった',
            record: '既読にする',
            dateFormat: '日付の形式',
            people: (label, count) => `${label} ${count}人`,
            separator: '、',
            more: (rest) => ` ほか${rest}人`,
            sinceTip: (when) => `${when} 以降`,
            firstTime: '前回の記録がないので、変化は次回から表示されます。',
            notLoggedIn: 'ログインしていないので、フレンド一覧を取得できません。',
            missing: (what) => `ページに ${what} がありません。osu! 側の作りが変わった可能性があります。`,
            noCards: 'ページ側のカードが見つからなかったので、絞り込みは動作しません。osu! 側の作りが変わった可能性があります。',
            emptyFilter: '該当する人は、いま表示されているカードの中にいません。検索欄と、公式の絞り込み（Relationship や Online/Offline）も確認してください。',
            playcount: '自分のプレイ回数',
            playcountMissing: (reason) => `自分のプレイ回数を取得できません: ${reason}`,
            alternateMissing: (reason) => `別の表記を取得できません: ${reason}`,
            search: '名前で検索',
        },
        de: {
            all: 'Alle',
            mutual: 'Gegenseitig',
            oneWay: 'Einseitig',
            becameMutual: 'Jetzt gegenseitig',
            lostMutual: 'Nicht mehr gegenseitig',
            added: 'Hinzugefügt',
            renamed: 'Umbenannt',
            removed: 'Entfernt',
            record: 'Als gelesen markieren',
            dateFormat: 'Datumsformat',
            people: (label, count) => `${label}: ${count}`,
            separator: ', ',
            more: (rest) => ` und ${rest} weitere`,
            sinceTip: (when) => `Seit ${when}`,
            firstTime: 'Noch kein vorheriger Stand. Änderungen erscheinen beim nächsten Besuch.',
            notLoggedIn: 'Du bist nicht eingeloggt, daher kann die Freundesliste nicht gelesen werden.',
            missing: (what) => `Auf der Seite fehlt ${what}. Möglicherweise hat sich die osu!-Website geändert.`,
            noCards: 'Die Freundeskarten wurden nicht gefunden, daher funktioniert der Filter nicht. Möglicherweise hat sich die osu!-Website geändert.',
            emptyFilter: 'Niemand hier passt. Prüfe das Suchfeld und die offiziellen Filter (Relationship und Online/Offline).',
            playcount: 'Eigene Versuche',
            playcountMissing: (reason) => `Eigene Versuche nicht verfügbar: ${reason}`,
            alternateMissing: (reason) => `Alternative Schreibweise nicht verfügbar: ${reason}`,
            search: 'Nach Name suchen',
        },
        zh: {
            all: '全部',
            mutual: '互相关注',
            oneWay: '单向关注',
            becameMutual: '成为互关',
            lostMutual: '不再互关',
            added: '已添加',
            renamed: '已改名',
            removed: '已移除',
            record: '标为已读',
            dateFormat: '日期格式',
            people: (label, count) => `${label}: ${count}`,
            separator: '、',
            more: (rest) => ` 等另外 ${rest} 人`,
            sinceTip: (when) => `自 ${when} 起`,
            firstTime: '暂无上次记录，变动将在下次访问时显示。',
            notLoggedIn: '您尚未登录，无法读取好友列表。',
            missing: (what) => `页面缺少 ${what}，osu! 网站结构可能已更改。`,
            noCards: '未找到好友卡片，筛选无法工作。osu! 网站结构可能已更改。',
            emptyFilter: '当前显示的卡片中没有匹配项。请检查搜索框和官方筛选条件（Relationship 与 Online/Offline）。',
            playcount: '个人游玩次数',
            playcountMissing: (reason) => `无法获取个人游玩次数: ${reason}`,
            alternateMissing: (reason) => `无法获取另一种语言标题: ${reason}`,
            search: '按用户名搜索',
        },
        pl: {
            all: 'Wszyscy',
            mutual: 'Wzajemni',
            oneWay: 'Jednostronni',
            becameMutual: 'Nowi wzajemni',
            lostMutual: 'Już niewzajemni',
            added: 'Dodani',
            renamed: 'Zmienili nick',
            removed: 'Usunięci',
            record: 'Oznacz jako przeczytane',
            dateFormat: 'Format daty',
            people: (label, count) => `${label}: ${count}`,
            separator: ', ',
            more: (rest) => ` i jeszcze ${rest}`,
            sinceTip: (when) => `Od ${when}`,
            firstTime: 'Brak poprzedniego zapisu. Zmiany pojawią się przy kolejnej wizycie.',
            notLoggedIn: 'Nie jesteś zalogowany, więc nie można odczytać listy znajomych.',
            missing: (what) => `Na stronie brakuje ${what}. Strona osu! mogła ulec zmianie.`,
            noCards: 'Nie znaleziono kart znajomych, więc filtrowanie nie działa. Strona osu! mogła ulec zmianie.',
            emptyFilter: 'Nikt tutaj nie pasuje. Sprawdź pole wyszukiwania oraz oficjalne filtry (Relationship i Online/Offline).',
            playcount: 'Własne próby',
            playcountMissing: (reason) => `Własne próby niedostępne: ${reason}`,
            alternateMissing: (reason) => `Alternatywna pisownia niedostępna: ${reason}`,
            search: 'Szukaj po nicku',
        },
    });

    let lastBridgeLocale = null;
    let currentDateFormat = core.DATE_FORMATS[0];
    let bridgeSeq = 0;

    let friendsState = null;
    let friendsRunToken = 0;
    let cachedUser = null;
    const cachedSnapshots = new Map();
    let warmFriendsPromise = null;

    let playcountState = null;
    let playcountRunToken = 0;
    let playcountHover = null;
    let beatmapsetCache = null;

    function isFlagEnabled(key, defaultOn = true) {
        try {
            const value = localStorage.getItem(key);
            if (value === null) return defaultOn;
            return value === '1';
        } catch (_) {
            return defaultOn;
        }
    }

    function getLanguage() {
        let stored = null;
        try {
            stored = localStorage.getItem('osu_custom_bg_lang');
        } catch (_) {}
        const raw = stored || lastBridgeLocale || document.documentElement.lang || 'en';
        const lower = String(raw || 'en').toLowerCase();
        if (lower.startsWith('ja')) return 'ja';
        if (globalThis.VipSettings?.normalizeLanguage) {
            return globalThis.VipSettings.normalizeLanguage(raw);
        }
        if (lower === 'uk' || lower.startsWith('uk-') || lower === 'ua') return 'ua';
        for (const prefix of ['de', 'zh', 'pl']) {
            if (lower.startsWith(prefix)) return prefix;
        }
        return 'en';
    }

    function words() {
        return WORDS[getLanguage()] || WORDS.en;
    }

    function isFriendsRoute() {
        return /^\/home\/friends(?:\/|$)/.test(location.pathname);
    }

    function getBeatmapsetRouteId() {
        return location.pathname.match(/^\/beatmapsets\/(\d+)(?:\/|$)/)?.[1] ?? null;
    }

    function readJsonCurrentUserFallback(root = document) {
        const scope = root && typeof root.querySelector === 'function' ? root : document;
        const el = scope === document
            ? document.getElementById('json-current-user')
            : scope.querySelector('#json-current-user');
        if (!el) return null;
        try {
            const cu = JSON.parse(el.textContent || 'null');
            if (!cu || typeof cu !== 'object') return null;
            const rawId = cu.id;
            const id = rawId != null && Number.isSafeInteger(Number(rawId)) && Number(rawId) > 0 ? Number(rawId) : null;
            let friends = null;
            if (id !== null && Array.isArray(cu.friends)) {
                friends = [];
                for (const rel of cu.friends) {
                    if (!rel || typeof rel !== 'object') continue;
                    const targetId = Number(rel.target_id);
                    if (!Number.isSafeInteger(targetId) || targetId <= 0) continue;
                    const entry = {
                        target_id: targetId,
                        relation_type: typeof rel.relation_type === 'string' ? rel.relation_type : null,
                    };
                    if ('mutual' in rel) entry.mutual = Boolean(rel.mutual);
                    friends.push(entry);
                }
            }
            return {
                id,
                locale: document.documentElement.lang || null,
                friends,
            };
        } catch (_) {
            return null;
        }
    }

    function _rememberCachedUser(user) {
        if (!user || user.id == null) return;
        const friends = Array.isArray(user.friends)
            ? user.friends
            : (cachedUser && cachedUser.id === user.id && Array.isArray(cachedUser.friends) ? cachedUser.friends : null);
        cachedUser = {
            id: user.id,
            locale: user.locale || cachedUser?.locale || lastBridgeLocale || document.documentElement.lang || null,
            friends,
        };
    }

    function requestUserFromBridge(timeoutMs = 400) {
        return new Promise((resolve) => {
            const reqId = `kai_${Date.now()}_${++bridgeSeq}`;
            let settled = false;

            const finish = (user) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                window.removeEventListener('message', onMessage);
                resolve(user);
            };

            const onMessage = (event) => {
                if (event.source !== window || event.origin !== location.origin) return;
                if (event.data?.type !== 'VIP_KAI_USER_DATA' || event.data?.reqId !== reqId) return;
                finish(event.data.user || null);
            };

            const timer = setTimeout(() => finish(null), timeoutMs);
            window.addEventListener('message', onMessage);
            try {
                window.postMessage({ type: 'VIP_KAI_GET_USER', reqId }, location.origin);
            } catch (_) {
                finish(null);
            }
        });
    }

    async function getCurrentUserData() {
        const fromBridge = await requestUserFromBridge(400);
        if (fromBridge?.locale) lastBridgeLocale = fromBridge.locale;
        if (fromBridge && fromBridge.id != null) {
            _rememberCachedUser(fromBridge);
            return fromBridge;
        }

        const fallback = readJsonCurrentUserFallback();
        if (fallback?.locale && !lastBridgeLocale) lastBridgeLocale = fallback.locale;
        if (fallback && fallback.id != null) {
            _rememberCachedUser(fallback);
            return fallback;
        }

        return fromBridge || fallback || { id: null, locale: lastBridgeLocale, friends: null };
    }

    function warmFriendsCache() {
        if (warmFriendsPromise) return warmFriendsPromise;
        warmFriendsPromise = (async () => {
            try {
                const user = await getCurrentUserData();
                if (user && user.id != null) {
                    await loadFriendsStorage(String(user.id));
                }
            } catch (_) {
            } finally {
                warmFriendsPromise = null;
            }
        })();
        return warmFriendsPromise;
    }

    function storageGet(keys) {
        return new Promise((resolve) => {
            try {
                if (typeof chrome === 'undefined' || !chrome.storage?.local) return resolve({});
                chrome.storage.local.get(keys, (res) => {
                    if (chrome.runtime?.lastError) return resolve({});
                    resolve(res || {});
                });
            } catch (_) {
                resolve({});
            }
        });
    }

    function storageSet(payload) {
        return new Promise((resolve) => {
            try {
                if (typeof chrome === 'undefined' || !chrome.storage?.local) return resolve();
                chrome.storage.local.set(payload, () => {
                    void chrome.runtime?.lastError;
                    resolve();
                });
            } catch (_) {
                resolve();
            }
        });
    }

    function sanitizeLegacySnapshot(raw) {
        if (!raw || typeof raw !== 'object') return null;
        if (typeof raw.taken_at !== 'string' || !Array.isArray(raw.friends)) return null;
        if (Number.isNaN(new Date(raw.taken_at).getTime())) return null;
        const friends = [];
        for (const person of raw.friends) {
            if (!person || typeof person !== 'object') continue;
            const id = Number(person.id);
            if (!Number.isSafeInteger(id) || id <= 0) continue;
            friends.push({
                id,
                mutual: Boolean(person.mutual),
                username: typeof person.username === 'string' && person.username.length > 0 ? person.username : String(id),
                country_code: typeof person.country_code === 'string' && person.country_code.length > 0 ? person.country_code : null,
            });
        }
        return { taken_at: raw.taken_at, friends };
    }

    async function loadFriendsStorage(userKey) {
        const stored = await storageGet([
            STORAGE_KEYS.snapshots,
            STORAGE_KEYS.dateFormat,
            STORAGE_KEYS.legacyMigrated,
        ]);

        const savedFormat = stored[STORAGE_KEYS.dateFormat];
        if (core.DATE_FORMATS.includes(savedFormat)) {
            currentDateFormat = savedFormat;
        }

        const snapshots = stored[STORAGE_KEYS.snapshots] && typeof stored[STORAGE_KEYS.snapshots] === 'object'
            ? { ...stored[STORAGE_KEYS.snapshots] }
            : {};

        let previous = snapshots[userKey] ?? null;

        if (!previous && !stored[STORAGE_KEYS.legacyMigrated]) {
            let legacyRaw = null;
            try {
                legacyRaw = localStorage.getItem(STORAGE_KEYS.legacyLocalKey);
            } catch (_) {}
            if (legacyRaw) {
                try {
                    const parsed = sanitizeLegacySnapshot(JSON.parse(legacyRaw));
                    if (parsed) {
                        previous = parsed;
                        snapshots[userKey] = parsed;
                        await storageSet({
                            [STORAGE_KEYS.snapshots]: snapshots,
                            [STORAGE_KEYS.legacyMigrated]: true,
                        });
                    }
                } catch (_) {}
            }
        }

        cachedSnapshots.set(userKey, previous);
        return { snapshots, previous };
    }

    async function saveUserSnapshot(userKey, people) {
        const snapshot = { taken_at: new Date().toISOString(), friends: people };
        await persistSnapshot(userKey, snapshot);
        return snapshot;
    }

    async function persistSnapshot(userKey, snapshot) {
        cachedSnapshots.set(userKey, snapshot);
        const stored = await storageGet([STORAGE_KEYS.snapshots]);
        const snapshots = stored[STORAGE_KEYS.snapshots] && typeof stored[STORAGE_KEYS.snapshots] === 'object'
            ? { ...stored[STORAGE_KEYS.snapshots] }
            : {};
        snapshots[userKey] = snapshot;
        await storageSet({ [STORAGE_KEYS.snapshots]: snapshots });
    }

    function createEl(tag, className, textContent) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (textContent !== undefined) el.textContent = textContent;
        return el;
    }

    function makeRow(...children) {
        const el = createEl('div', 'vip-kai-row');
        el.append(...children);
        return el;
    }

    function makeIconButton(icon, label, count, onClick) {
        const btn = createEl('button', 'vip-kai-icon');
        btn.type = 'button';
        btn.title = label;
        btn.setAttribute('aria-label', count == null ? label : words().people(label, count));
        btn.addEventListener('click', onClick);

        const glyph = createEl('span', `fas ${icon}`);
        glyph.setAttribute('aria-hidden', 'true');
        btn.append(glyph);

        if (count != null) {
            btn.append(createEl('span', 'vip-kai-num', String(count)));
        }
        return btn;
    }

    function makeServiceButton(text) {
        const button = createEl('button', 'vip-kai-icon', text);
        button.type = 'button';
        return button;
    }

    function makeServiceLink(text, url) {
        const link = createEl('a', 'vip-kai-name-link', text);
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        return link;
    }

    function sendFriendsMessage(action, payload) {
        return new Promise((resolve) => {
            try {
                chrome.runtime.sendMessage({ action, payload }, (result) => {
                    resolve(chrome.runtime.lastError ? null : result);
                });
            } catch (_) {
                resolve(null);
            }
        });
    }

    async function startFriendsServices(state, previous, takenAt) {
        const userId = Number(state.userKey);
        const key = `vipFriendsCloudEnabled:${userId}`;
        const settings = await storageGet([key]);
        const isCurrent = () => friendsState === state && state.host.isConnected && isFriendsRoute();
        if (!isCurrent() || !Number.isSafeInteger(userId) || userId <= 0) return;

        const w = FRIEND_SERVICE_WORDS[getLanguage()] || FRIEND_SERVICE_WORDS.en;
        const snapshot = (date, people) => ({
            taken_at: date, friends: people.map(({ id, username, mutual }) => ({ id, username, mutual })),
        });
        const observation = snapshot(takenAt, state.people);
        const seed = previous && snapshot(previous.taken_at, previous.friends);
        const section = createEl('div', 'vip-kai-services');
        const cloud = createEl('details', 'vip-kai-service');
        cloud.append(createEl('summary', '', w.cloud), createEl('p', 'vip-kai-note', w.disclosure));
        const syncButton = makeServiceButton(w.enable);
        const pause = makeServiceButton(w.pause);
        const cloudStatus = createEl('div', 'vip-kai-note');
        cloudStatus.setAttribute('role', 'status');
        const events = createEl('ol', 'vip-kai-service-events');
        events.hidden = true;
        cloud.append(makeRow(syncButton, pause), cloudStatus, events);

        let enabled = settings[key] === true;
        let busy = false;
        let revision = null;
        const updateControls = () => {
            syncButton.textContent = enabled ? w.retry : w.enable;
            syncButton.disabled = busy;
            pause.disabled = busy;
            pause.hidden = !enabled;
        };
        const requestHistory = async (action) => {
            if (busy || !isCurrent()) return false;
            busy = true;
            updateControls();
            cloudStatus.textContent = w.busy;
            try {
                const reply = await sendFriendsMessage('vipFriendsHistory', action === 'sync'
                    ? { action, user_id: userId, snapshot: observation, seed }
                    : { action, user_id: userId, revision });
                if (!isCurrent()) return false;
                const result = reply?.data;
                const baseline = sanitizeLegacySnapshot(result?.baseline);
                if (!baseline || !Array.isArray(result.events) || typeof result.revision !== 'string') {
                    revision = null;
                    if (reply?.status === 401 || reply?.status === 403) {
                        cloudStatus.replaceChildren(makeServiceLink(w.login, 'https://viptob.pp.ua/login'));
                        if (reply.status === 403) cloudStatus.prepend(`${w.account} `);
                    } else {
                        cloudStatus.textContent = reply?.status === 409 ? w.conflict : w.offline;
                    }
                    if (action === 'mark') cloud.open = true;
                    return false;
                }
                revision = result.current ? result.revision : null;
                const nextChanges = core.compareSnapshots(baseline, state.people);
                if (_friendsSignature(state.userKey, state.people, nextChanges) !== state.signature) {
                    if (action === 'mark') {
                        state.filterView = null;
                        state.search = '';
                    }
                    state.changes = nextChanges;
                    state.signature = _friendsSignature(state.userKey, state.people, nextChanges);
                    renderFriendsPanel(state);
                }
                void persistSnapshot(state.userKey, baseline);
                cloudStatus.textContent = revision ? (result.events.length ? w.synced : w.empty) : w.conflict;
                const labels = words();
                events.replaceChildren(...result.events.slice().reverse().map((event) => {
                    const when = core.formatDate(event.taken_at, currentDateFormat);
                    const name = event.kind === 'renamed' ? `${event.previous_username} → ${event.username}` : event.username;
                    const item = createEl('li');
                    const time = createEl('time', '', when);
                    time.dateTime = event.taken_at;
                    item.append(time, ` · ${labels[event.kind]} · `);
                    if (Number.isSafeInteger(event.id) && event.id > 0) {
                        item.append(makeServiceLink(name, `https://osu.ppy.sh/users/${event.id}`));
                    }
                    return item;
                }));
                events.hidden = !events.childElementCount;
                return Boolean(revision);
            } finally {
                busy = false;
                updateControls();
            }
        };

        syncButton.addEventListener('click', () => {
            enabled = true;
            void storageSet({ [key]: true });
            void requestHistory('sync');
        });
        pause.addEventListener('click', () => {
            enabled = false;
            revision = null;
            cloudStatus.textContent = '';
            events.replaceChildren();
            events.hidden = true;
            void storageSet({ [key]: false });
            updateControls();
        });

        const mutualify = createEl('details', 'vip-kai-service');
        mutualify.append(createEl('summary', '', 'Mutualify'), createEl('p', 'vip-kai-note', w.followersInfo));
        const load = makeServiceButton(w.loadFollowers);
        const followersStatus = createEl('div', 'vip-kai-note');
        followersStatus.setAttribute('role', 'status');
        mutualify.append(makeRow(makeServiceLink(w.openMutualify, 'https://mutualify.stanr.info/'), load), followersStatus);
        load.addEventListener('click', async () => {
            load.disabled = true;
            followersStatus.textContent = w.busy;
            try {
                const result = await sendFriendsMessage('vipMutualifyFollowers', { user_id: userId });
                if (!isCurrent()) return;
                if (!Array.isArray(result?.followers)) {
                    const errors = { open: w.mutualifyOpen, login: w.mutualifyLogin, account: w.mutualifyAccount };
                    followersStatus.textContent = errors[result?.error] || w.mutualifyUnavailable;
                    return;
                }
                const friends = new Set(state.people.map(({ id }) => id));
                const groups = [
                    [w.incoming, result.followers.filter(({ id }) => !friends.has(id))],
                    [w.following, result.followers.filter(({ id }) => friends.has(id))],
                ];
                followersStatus.replaceChildren(...groups.map(([label, people]) => {
                    const group = createEl('details', 'vip-kai-service');
                    group.open = Boolean(people.length);
                    group.append(createEl('summary', '', `${label} (${people.length})`));
                    const names = createEl('div', 'vip-kai-service-names');
                    for (const { id, username } of people) {
                        names.append(makeServiceLink(username, `https://osu.ppy.sh/users/${id}`));
                    }
                    group.append(names);
                    return group;
                }));
            } finally {
                load.disabled = false;
            }
        });

        section.append(cloud, mutualify);
        state.services = {
            section,
            isEnabled: () => enabled,
            async markRead() {
                if (!revision && !await requestHistory('sync')) {
                    cloud.open = true;
                    return;
                }
                await requestHistory('mark');
            },
        };
        state.host.append(section);
        updateControls();
        if (enabled) void requestHistory('sync');
    }

    function buildNameNodes(people, formatName, since, limit = 10) {
        const w = words();
        const nodes = [];
        const tip = w.sinceTip(core.formatDate(since, currentDateFormat));

        people.slice(0, limit).forEach((person, index) => {
            if (index > 0) nodes.push(document.createTextNode(w.separator));

            let node;
            if (Number.isSafeInteger(person.id) && person.id > 0) {
                node = createEl('a', 'vip-kai-name vip-kai-name-link', formatName(person));
                node.setAttribute('href', `/users/${person.id}`);
            } else {
                node = createEl('span', 'vip-kai-name', formatName(person));
            }
            node.dataset.since = since;
            node.title = tip;
            nodes.push(node);
        });

        if (people.length > limit) {
            nodes.push(document.createTextNode(w.more(people.length - limit)));
        }

        return nodes;
    }

    function refreshAllDateTooltips(host) {
        const w = words();
        const scope = host || document;
        for (const el of scope.querySelectorAll('.vip-kai-name[data-since]')) {
            el.title = w.sinceTip(core.formatDate(el.dataset.since, currentDateFormat));
        }
    }

    function findFriendCards(root = document) {
        const scope = root && typeof root.querySelector === 'function' ? root : document;
        const container = scope.querySelector('.user-cards');
        const cards = new Map();
        if (!container) return { container: null, cards };

        for (const card of container.children) {
            const link = card.querySelector('a[href*="/users/"]');
            const found = link?.getAttribute('href')?.match(/\/users\/(\d+)/);
            if (found) cards.set(Number(found[1]), card);
        }
        return { container, cards };
    }

    function createCardFilter(people, root = document) {
        let found = findFriendCards(root);
        let showing = null;
        let query = '';
        let cardObserver = null;
        let onMatchUpdate = null;

        let usernames = new Map(people.map((person) => [person.id, person.username.toLowerCase()]));
        const notice = createEl('div', 'vip-kai-note', words().emptyFilter);
        notice.hidden = true;
        const noCardsNotice = createEl('div', 'vip-kai-note vip-kai-warn', words().noCards);
        noCardsNotice.hidden = Boolean(found.container);

        const paint = () => {
            let visible = 0;
            const matching = new Set();
            for (const [id, card] of found.cards) {
                const matchGroup = showing === null || showing.has(id);
                const matchQuery = query === '' || (usernames.get(id) ?? '').includes(query);
                if (matchQuery) matching.add(id);
                const show = matchGroup && matchQuery;
                const display = show ? '' : 'none';
                if (card.style.display !== display) card.style.display = display;
                if (show) visible += 1;
            }
            notice.hidden = (showing === null && query === '') || visible > 0;
            noCardsNotice.hidden = Boolean(found.container);
            onMatchUpdate?.(matching);
        };

        const bindContainer = (targetRoot = document) => {
            cardObserver?.disconnect();
            cardObserver = null;
            found = findFriendCards(targetRoot);
            noCardsNotice.hidden = Boolean(found.container);
            if (found.container) {
                cardObserver = new MutationObserver(() => {
                    found = findFriendCards(found.container?.isConnected ? document : targetRoot);
                    paint();
                });
                cardObserver.observe(found.container, { childList: true });
            }
        };

        bindContainer(root);

        return {
            get container() { return found.container; },
            notice,
            noCardsNotice,
            onMatchUpdate(callback) {
                onMatchUpdate = callback;
            },
            updatePeople(nextPeople) {
                usernames = new Map(nextPeople.map((person) => [person.id, person.username.toLowerCase()]));
                paint();
            },
            apply(members) {
                showing = members === null ? null : new Set(members.map((person) => person.id));
                paint();
            },
            search(text) {
                query = String(text || '').trim().toLowerCase();
                paint();
            },
            rebindIfNeeded() {
                const currentContainer = document.querySelector('.user-cards');
                if (currentContainer !== found.container) {
                    bindContainer(document);
                    paint();
                } else if (found.container && !cardObserver) {
                    bindContainer(document);
                    paint();
                }
            },
            disconnectObserver() {
                cardObserver?.disconnect();
                cardObserver = null;
            },
            resetAndDisconnect() {
                cardObserver?.disconnect();
                cardObserver = null;
                for (const card of document.querySelector('.user-cards')?.children ?? []) {
                    card.style.display = '';
                }
            },
        };
    }

    function mountFriendsPanel(root = document) {
        const scope = root && typeof root.querySelector === 'function' ? root : document;
        const existing = scope.querySelector('.vip-kai-panel');
        if (existing) return existing;

        const toolbar = scope.querySelector('.user-list__toolbar');
        const list = scope.querySelector('.user-list');
        if (!toolbar && !list) return null;

        const panel = createEl('div', 'vip-kai-panel');
        if (toolbar) toolbar.before(panel);
        else list.prepend(panel);
        return panel;
    }

    function renderFriendsPanel(state, { allowDetached = false } = {}) {
        const { host, userKey, people, changes, cards } = state;
        if (!host || (!allowDetached && !host.isConnected)) return;

        const searchWasFocused = document.activeElement?.matches('.vip-kai-search input')
            && host.contains(document.activeElement);
        host.replaceChildren();
        const w = words();
        const mutual = people.filter((p) => p.mutual);
        const oneWay = people.filter((p) => !p.mutual);

        const views = [
            [
                ['fa-users', w.all, people],
                ['fa-user-friends', w.mutual, mutual],
                ['fa-user', w.oneWay, oneWay],
            ],
            [
                ['fa-user-check', w.becameMutual, changes.becameMutual],
                ['fa-user-times', w.lostMutual, changes.lostMutual],
                ['fa-user-plus', w.added, changes.added],
                ['fa-user-edit', w.renamed, changes.renamed],
            ],
        ];

        const bar = makeRow();
        const filterButtons = [];
        let everyoneBtn = null;
        let activeBtn = null;

        const select = (button, group) => {
            activeBtn?.setAttribute('aria-pressed', 'false');
            activeBtn = button;
            button.setAttribute('aria-pressed', 'true');
            state.filterView = filterButtons.find(({ btn }) => btn === button)?.icon;
            cards.apply(button === everyoneBtn ? null : group);
        };

        views.forEach((set, setIndex) => {
            if (setIndex > 0) bar.append(createEl('span', 'vip-kai-sep'));
            const groupEl = createEl('div', 'vip-kai-group');

            for (const [icon, label, members] of set) {
                const isEveryone = members === people;
                const btn = makeIconButton(icon, label, members.length, () => {
                    if (btn.getAttribute('aria-pressed') === 'true' && btn !== everyoneBtn) {
                        select(everyoneBtn, people);
                    } else {
                        select(btn, members);
                    }
                });
                if (isEveryone) everyoneBtn = btn;
                btn.setAttribute('aria-pressed', 'false');
                filterButtons.push({ btn, label, members, icon, countEl: btn.lastElementChild });
                groupEl.append(btn);
            }

            if (setIndex === views.length - 1) {
                const markReadBtn = makeIconButton('fa-save', w.record, null, async () => {
                    markReadBtn.disabled = true;
                    try {
                        if (state.services?.isEnabled()) {
                            await state.services.markRead();
                            return;
                        }
                        const savedSnapshot = await saveUserSnapshot(userKey, people);
                        if (friendsState !== state || !host.isConnected) return;
                        state.changes = core.compareSnapshots(savedSnapshot, people);
                        state.signature = _friendsSignature(userKey, people, state.changes);
                        state.filterView = null;
                        state.search = '';
                        renderFriendsPanel(state);
                    } finally {
                        if (markReadBtn.isConnected) markReadBtn.disabled = false;
                    }
                });
                groupEl.append(markReadBtn);

                const dateLabel = createEl('span', 'vip-kai-date-label', currentDateFormat);
                const dateBtn = makeIconButton('fa-calendar-alt', `${w.dateFormat}: ${currentDateFormat}`, null, () => {
                    const idx = core.DATE_FORMATS.indexOf(currentDateFormat);
                    currentDateFormat = core.DATE_FORMATS[(idx + 1) % core.DATE_FORMATS.length];
                    dateLabel.textContent = currentDateFormat;
                    const tip = `${w.dateFormat}: ${currentDateFormat}`;
                    dateBtn.title = tip;
                    dateBtn.setAttribute('aria-label', tip);
                    refreshAllDateTooltips(host);
                    for (const time of host.querySelectorAll('.vip-kai-service-events time')) {
                        time.textContent = core.formatDate(time.dateTime, currentDateFormat);
                    }
                    storageSet({ [STORAGE_KEYS.dateFormat]: currentDateFormat });
                });
                dateBtn.append(dateLabel);
                groupEl.append(dateBtn);
            }

            bar.append(groupEl);
        });

        const searchLabel = createEl('label', 'vip-kai-search');
        const searchIcon = createEl('span', 'fas fa-search');
        searchIcon.setAttribute('aria-hidden', 'true');
        const searchInput = document.createElement('input');
        searchInput.type = 'search';
        searchInput.placeholder = w.search;
        searchInput.setAttribute('aria-label', w.search);
        searchInput.value = state.search || '';
        searchInput.addEventListener('input', () => {
            state.search = searchInput.value;
            cards.search(state.search);
        });
        searchInput.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            searchInput.value = '';
            state.search = '';
            cards.search(state.search);
        });
        searchLabel.append(searchIcon, searchInput);

        bar.append(createEl('span', 'vip-kai-spacer'), searchLabel);
        host.append(bar);

        if (changes.taken_at === null) {
            host.append(createEl('div', 'vip-kai-note', w.firstTime));
        } else if (core.changeCount(changes) > 0) {
            const line = createEl('div', 'vip-kai-note vip-kai-changes');
            const groups = [
                ['fa-user-check', w.becameMutual, changes.becameMutual],
                ['fa-user-times', w.lostMutual, changes.lostMutual],
                ['fa-user-plus', w.added, changes.added],
                ['fa-user-edit', w.renamed, changes.renamed, (p) => `${p.previous_username} → ${p.username}`],
                ['fa-user-minus', w.removed, changes.removed],
            ];

            for (const [icon, label, members, nameFn = (p) => p.username] of groups) {
                if (!members.length) continue;
                const item = createEl('span', 'vip-kai-change');
                const glyph = createEl('span', `fas ${icon}`);
                glyph.title = label;
                glyph.setAttribute('aria-label', label);
                item.append(glyph, ...buildNameNodes(members, nameFn, changes.taken_at));
                line.append(item);
            }
            host.append(line);
        }

        host.append(cards.notice, cards.noCardsNotice);
        if (state.services) host.append(state.services.section);

        cards.onMatchUpdate((matching) => {
            for (const { btn, label, members, countEl } of filterButtons) {
                const count = btn === everyoneBtn ? matching.size : members.reduce(
                    (total, person) => total + Number(matching.has(person.id)), 0,
                );
                if (countEl.textContent !== String(count)) countEl.textContent = String(count);
                const tip = w.people(label, count);
                if (btn.getAttribute('aria-label') !== tip) btn.setAttribute('aria-label', tip);
                btn.disabled = count === 0 && btn !== everyoneBtn && btn !== activeBtn;
            }
        });
        const active = filterButtons.find(({ icon }) => icon === state.filterView);
        select(active?.btn || everyoneBtn, active?.members || people);
        cards.search(state.search);
        if (searchWasFocused) searchInput.focus({ preventScroll: true });
    }

    function _resolveCachedFriendsInput(root = document) {
        const scope = root && typeof root.querySelector === 'function' ? root : document;
        const jsonUsersEl = scope === document
            ? document.getElementById('json-users')
            : scope.querySelector('#json-users');
        if (!jsonUsersEl) return null;

        let usersList;
        try {
            usersList = JSON.parse(jsonUsersEl.textContent || '[]');
        } catch (_) {
            return null;
        }

        const hasCurrentUserEl = Boolean(scope === document
            ? document.getElementById('json-current-user')
            : scope.querySelector('#json-current-user'));
        const fallback = readJsonCurrentUserFallback(scope);
        let user = null;
        if (fallback && fallback.id != null) {
            const friends = Array.isArray(fallback.friends)
                ? fallback.friends
                : (cachedUser && cachedUser.id === fallback.id && Array.isArray(cachedUser.friends) ? cachedUser.friends : null);
            user = { ...fallback, friends };
        } else if (hasCurrentUserEl) {
            return null;
        } else if (cachedUser && cachedUser.id != null) {
            user = cachedUser;
        }
        if (!user || user.id == null || !Array.isArray(user.friends)) return null;

        const userKey = String(user.id);
        if (!cachedSnapshots.has(userKey)) return null;

        let people;
        try {
            people = core.normalizeFriends(user.friends, usersList, user.locale || getLanguage());
        } catch (_) {
            return null;
        }

        const previous = cachedSnapshots.get(userKey);
        const changes = core.compareSnapshots(previous, people);
        return { user, userKey, people, previous, changes };
    }

    function _friendsSignature(userKey, people, changes) {
        try {
            return JSON.stringify({ userKey, people, changes });
        } catch (_) {
            return '';
        }
    }

    function preRenderFriends(targetBody) {
        if (!targetBody || !isFlagEnabled(FLAG_KEYS.friendsTracker, true)) return false;
        const anchor = targetBody.querySelector('.user-list__toolbar') || targetBody.querySelector('.user-list');
        if (!anchor) return false;

        const resolved = _resolveCachedFriendsInput(targetBody);
        if (!resolved) return false;

        friendsRunToken += 1;
        friendsState?.cards?.disconnectObserver?.();

        const host = mountFriendsPanel(targetBody);
        if (!host) return false;

        const cards = createCardFilter(resolved.people, targetBody);
        host.dataset.vipKaiPrerendered = '1';
        const state = {
            host,
            userKey: resolved.userKey,
            people: resolved.people,
            changes: resolved.changes,
            cards,
            loading: false,
            prerendered: true,
            verifying: false,
            signature: _friendsSignature(resolved.userKey, resolved.people, resolved.changes),
        };
        friendsState = state;
        renderFriendsPanel(state, { allowDetached: true });
        return true;
    }

    async function reconcileFriendsState(state, token) {
        try {
            const user = await getCurrentUserData();
            if (token !== friendsRunToken || friendsState !== state || !state.host?.isConnected) return;
            if (!isFriendsRoute() || !isFlagEnabled(FLAG_KEYS.friendsTracker, true)) {
                stopFriends();
                return;
            }

            const w = words();
            if (user.id == null) {
                state.cards?.resetAndDisconnect?.();
                state.cards = null;
                state.prerendered = false;
                state.verifying = false;
                delete state.host.dataset.vipKaiPrerendered;
                state.host.replaceChildren(createEl('div', 'vip-kai-note vip-kai-warn', w.notLoggedIn));
                return;
            }

            const jsonUsersEl = document.getElementById('json-users');
            if (!jsonUsersEl) return;
            let usersList;
            try {
                usersList = JSON.parse(jsonUsersEl.textContent || '[]');
            } catch (_) {
                return;
            }

            let people;
            try {
                people = core.normalizeFriends(user.friends, usersList, user.locale || getLanguage());
            } catch (_) {
                return;
            }

            const userKey = String(user.id);
            const takenAt = new Date().toISOString();
            const { previous } = await loadFriendsStorage(userKey);
            if (token !== friendsRunToken || friendsState !== state || !state.host?.isConnected) return;
            if (!isFriendsRoute() || !isFlagEnabled(FLAG_KEYS.friendsTracker, true)) {
                stopFriends();
                return;
            }

            const changes = core.compareSnapshots(previous, people);
            const nextSignature = _friendsSignature(userKey, people, changes);

            state.prerendered = false;
            state.verifying = false;
            delete state.host.dataset.vipKaiPrerendered;

            if (nextSignature !== state.signature) {
                state.userKey = userKey;
                state.people = people;
                state.changes = changes;
                state.signature = nextSignature;
                if (state.cards) {
                    state.cards.updatePeople(people);
                    state.cards.rebindIfNeeded();
                } else {
                    state.cards = createCardFilter(people, document);
                }
                renderFriendsPanel(state);
            } else {
                state.cards?.rebindIfNeeded();
            }

            if (previous === null || core.changeCount(changes) === 0) {
                void saveUserSnapshot(userKey, people).catch(() => {});
            }
            void startFriendsServices(state, previous, takenAt);
        } catch (_) {
            if (friendsState === state) {
                state.prerendered = false;
                state.verifying = false;
                if (state.host) delete state.host.dataset.vipKaiPrerendered;
            }
        }
    }

    // React can insert or replace the toolbar after the navigation hook runs.
    let friendsObserver = null;
    function watchFriendsMount() {
        if (friendsObserver) return;
        const sources = '#json-users, #json-current-user';
        const targets = sources + ', .user-list, .user-list__toolbar, .user-cards';
        friendsObserver = new MutationObserver(records => {
            if (!isFriendsRoute()) return;
            const host = friendsState?.host;
            let changed = host && !host.isConnected;
            let dataReady = false;
            for (const record of records) {
                if (record.target.matches?.(sources)) dataReady = true;
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1 || host?.contains(node)) continue;
                    if (!node.matches(targets) && !node.querySelector(targets)) continue;
                    changed = true;
                    if (node.matches(sources) || node.querySelector(sources)) dataReady = true;
                }
            }
            if (!changed && !dataReady) return;
            if (dataReady && !friendsState?.cards) {
                ++friendsRunToken;
                host?.remove();
                friendsState = null;
            }
            void syncFriends();
        });
        friendsObserver.observe(document, { childList: true, subtree: true });
    }

    function stopFriends() {
        friendsObserver?.disconnect();
        friendsObserver = null;
        friendsRunToken += 1;
        if (friendsState) {
            friendsState.cards?.resetAndDisconnect();
            friendsState.host?.remove();
            friendsState = null;
        }
        document.querySelectorAll('.vip-kai-panel').forEach((el) => el.remove());
    }

    async function syncFriends() {
        if (!isFriendsRoute() || !isFlagEnabled(FLAG_KEYS.friendsTracker, true)) {
            stopFriends();
            return;
        }

        watchFriendsMount();
        const toolbar = document.querySelector('.user-list__toolbar');
        if (friendsState?.host?.isConnected) {
            if (toolbar && toolbar.previousElementSibling !== friendsState.host) {
                toolbar.before(friendsState.host);
            }
            friendsState.cards?.rebindIfNeeded();
            if (friendsState.prerendered && !friendsState.verifying) {
                friendsState.verifying = true;
                const token = ++friendsRunToken;
                void reconcileFriendsState(friendsState, token);
            }
            return;
        }

        if (!toolbar && !document.querySelector('.user-list')) return;

        if (friendsState?.loading) return;

        // Release any stale card observer from a detached previous host before creating a new state.
        friendsState?.cards?.disconnectObserver?.();

        // Fast synchronous path when cache is already warm (e.g. React mounted
        // .user-list__toolbar asynchronously after turbo:render).
        const cached = _resolveCachedFriendsInput(document);
        if (cached) {
            const host = mountFriendsPanel(document);
            if (host && host.isConnected) {
                const cards = createCardFilter(cached.people, document);
                const state = {
                    host,
                    userKey: cached.userKey,
                    people: cached.people,
                    changes: cached.changes,
                    cards,
                    loading: false,
                    prerendered: true,
                    verifying: true,
                    signature: _friendsSignature(cached.userKey, cached.people, cached.changes),
                };
                friendsState = state;
                renderFriendsPanel(state);
                const token = ++friendsRunToken;
                void reconcileFriendsState(state, token);
                return;
            }
        }

        const token = ++friendsRunToken;
        friendsState = { loading: true, host: null, cards: null };

        try {
            const user = await getCurrentUserData();
            if (token !== friendsRunToken) return;
            if (!isFriendsRoute() || !isFlagEnabled(FLAG_KEYS.friendsTracker, true)) {
                friendsState = null;
                return;
            }

            const w = words();
            if (user.id == null) {
                const host = mountFriendsPanel(document);
                if (host?.isConnected) {
                    host.replaceChildren(createEl('div', 'vip-kai-note vip-kai-warn', w.notLoggedIn));
                    friendsState = { host, cards: null, loading: false };
                } else {
                    friendsState = null;
                }
                return;
            }

            const jsonUsersEl = document.getElementById('json-users');
            if (!jsonUsersEl) {
                const host = mountFriendsPanel(document);
                if (host?.isConnected) {
                    host.replaceChildren(createEl('div', 'vip-kai-note vip-kai-warn', w.missing('#json-users')));
                    friendsState = { host, cards: null, loading: false };
                } else {
                    friendsState = null;
                }
                return;
            }

            let usersList;
            try {
                usersList = JSON.parse(jsonUsersEl.textContent || '[]');
            } catch (_) {
                const host = mountFriendsPanel(document);
                if (host?.isConnected) {
                    host.replaceChildren(createEl('div', 'vip-kai-note vip-kai-warn', w.missing('#json-users')));
                    friendsState = { host, cards: null, loading: false };
                } else {
                    friendsState = null;
                }
                return;
            }

            let people;
            try {
                people = core.normalizeFriends(user.friends, usersList, user.locale || getLanguage());
            } catch (err) {
                const host = mountFriendsPanel(document);
                if (host?.isConnected) {
                    host.replaceChildren(createEl('div', 'vip-kai-note vip-kai-warn', w.missing(String(err?.message || err))));
                    friendsState = { host, cards: null, loading: false };
                } else {
                    friendsState = null;
                }
                return;
            }

            const userKey = String(user.id);
            const takenAt = new Date().toISOString();
            const { previous } = await loadFriendsStorage(userKey);
            if (token !== friendsRunToken) return;
            if (!isFriendsRoute() || !isFlagEnabled(FLAG_KEYS.friendsTracker, true)) {
                friendsState = null;
                return;
            }

            const changes = core.compareSnapshots(previous, people);
            const host = mountFriendsPanel(document);
            if (!host || !host.isConnected) {
                friendsState = null;
                return;
            }

            const cards = createCardFilter(people, document);
            const state = {
                host,
                userKey,
                people,
                changes,
                cards,
                loading: false,
                prerendered: false,
                verifying: false,
                signature: _friendsSignature(userKey, people, changes),
            };
            friendsState = state;
            renderFriendsPanel(state);

            if (previous === null || core.changeCount(changes) === 0) {
                void saveUserSnapshot(userKey, people).catch(() => {});
            }
            void startFriendsServices(state, previous, takenAt);
        } catch (err) {
            if (token !== friendsRunToken) return;
            const host = mountFriendsPanel(document);
            if (host?.isConnected) {
                host.replaceChildren(createEl('div', 'vip-kai-note vip-kai-warn', String(err?.message || err)));
                friendsState = { host, cards: null, loading: false };
            } else {
                friendsState = null;
            }
        }
    }

    function readBeatmapsetJson() {
        const element = document.getElementById('json-beatmapset');
        if (!element) throw new Error('#json-beatmapset');
        if (beatmapsetCache?.element !== element) {
            beatmapsetCache = { element, data: JSON.parse(element.textContent || '{}') };
        }
        return beatmapsetCache.data;
    }

    function pickerBeatmapId(link) {
        const found = link?.getAttribute('href')?.match(/#\w+\/(\d+)/);
        return found ? Number(found[1]) : null;
    }

    function stopPlaycount() {
        playcountRunToken += 1;
        if (playcountState) {
            playcountState.observer?.disconnect();
            playcountState.node?.remove();
            playcountState = null;
        }
        playcountHover = null;
        document.querySelectorAll('.vip-kai-playcount').forEach((el) => el.remove());
    }

    async function syncPlaycount() {
        const beatmapsetId = getBeatmapsetRouteId();
        if (!beatmapsetId || !isFlagEnabled(FLAG_KEYS.bmPlaycount, true)) {
            stopPlaycount();
            return;
        }

        const anchor = document.querySelector('.beatmapset-header__beatmap-picker-box .beatmapset-header__value:not(.vip-kai-playcount)');
        const jsonEl = document.getElementById('json-beatmapset');
        if (!anchor || !jsonEl) return;

        if (playcountState && playcountState.beatmapsetId === beatmapsetId && playcountState.jsonEl === jsonEl) {
            if (!playcountState.loading) playcountState.paint?.();
            return;
        }

        stopPlaycount();
        const token = ++playcountRunToken;
        playcountState = { loading: true, beatmapsetId, jsonEl, observer: null, node: null, paint: null };

        const user = await getCurrentUserData();
        if (token !== playcountRunToken) return;
        if (getBeatmapsetRouteId() !== beatmapsetId || !isFlagEnabled(FLAG_KEYS.bmPlaycount, true)) {
            playcountState = null;
            return;
        }

        if (user.id == null) {
            playcountState = null;
            return;
        }

        const currentAnchor = document.querySelector('.beatmapset-header__beatmap-picker-box .beatmapset-header__value:not(.vip-kai-playcount)');
        if (!currentAnchor) {
            playcountState = null;
            return;
        }

        const valueEl = createEl('span', 'beatmapset-header__value vip-kai-playcount');
        const iconWrap = createEl('span', 'beatmapset-header__value-icon');
        const iconGlyph = createEl('span', 'fas fa-user');
        iconGlyph.setAttribute('aria-hidden', 'true');
        iconWrap.append(iconGlyph);
        const numberEl = createEl('span', 'beatmapset-header__value-name');
        valueEl.append(iconWrap, numberEl);

        const w = words();
        let counts;
        try {
            counts = core.extractBeatmapPlaycounts(readBeatmapsetJson());
        } catch (err) {
            numberEl.textContent = '?';
            valueEl.title = w.playcountMissing(w.missing(String(err?.message || err)));
            currentAnchor.after(valueEl);
            playcountState = { loading: false, beatmapsetId, jsonEl, observer: null, node: valueEl, paint: null };
            return;
        }

        const paint = () => {
            const active = document.querySelector('.beatmapset-beatmap-picker__beatmap--active');
            const id = playcountHover ?? pickerBeatmapId(active);
            const count = id == null ? null : counts.get(id);
            const label = count == null ? '-' : count.toLocaleString();

            if (numberEl.textContent !== label) numberEl.textContent = label;
            valueEl.title = w.playcount;

            if (!valueEl.isConnected) {
                const liveAnchor = document.querySelector('.beatmapset-header__beatmap-picker-box .beatmapset-header__value:not(.vip-kai-playcount)');
                liveAnchor?.after(valueEl);
            }
        };

        paint();

        const headerRoot = document.querySelector('.beatmapset-header') || document.body;
        const observer = new MutationObserver(() => {
            if (!isFlagEnabled(FLAG_KEYS.bmPlaycount, true)) {
                stopPlaycount();
                return;
            }
            paint();
        });
        observer.observe(headerRoot, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['class'],
        });

        playcountState = {
            loading: false,
            beatmapsetId,
            jsonEl,
            observer,
            node: valueEl,
            paint,
        };
    }

    document.addEventListener('mouseover', (event) => {
        if (!playcountState?.paint) return;
        const link = event.target?.closest?.('.beatmapset-beatmap-picker__beatmap');
        const id = link ? pickerBeatmapId(link) : null;
        if (id === playcountHover) return;
        playcountHover = id;
        playcountState.paint();
    });

    document.addEventListener('mouseout', (event) => {
        if (!playcountState?.paint || playcountHover === null) return;
        if (!event.target?.closest?.('.beatmapset-beatmap-picker__beatmap')) return;
        if (event.relatedTarget?.closest?.('.beatmapset-beatmap-picker__beatmap')) return;
        playcountHover = null;
        playcountState.paint();
    });

    function sync() {
        if (isFriendsRoute() && isFlagEnabled(FLAG_KEYS.friendsTracker, true)) {
            void syncFriends();
        } else {
            stopFriends();
        }

        if (getBeatmapsetRouteId() && isFlagEnabled(FLAG_KEYS.bmPlaycount, true)) {
            void syncPlaycount();
        } else {
            stopPlaycount();
        }

    }

    function cleanup() {
        stopFriends();
        stopPlaycount();
        beatmapsetCache = null;
    }

    globalThis.VipOsuKai = Object.freeze({ sync, cleanup, preRenderFriends, warmFriendsCache });
})();
