// Based on osu! Kai by SayamaKaede (MIT License)
(function (root) {
    'use strict';

    const DATE_FORMATS = Object.freeze(['yyyy/mm/dd', 'mm/dd/yyyy', 'dd/mm/yyyy', 'yyyy-mm-dd']);

    function formatDate(iso, format = DATE_FORMATS[0]) {
        if (iso == null || iso === '' || typeof iso === 'boolean') return '';
        const date = new Date(iso);
        if (Number.isNaN(date.getTime())) return '';
        const pad = (n) => String(n).padStart(2, '0');
        const parts = {
            yyyy: String(date.getFullYear()),
            mm: pad(date.getMonth() + 1),
            dd: pad(date.getDate()),
        };
        const pattern = DATE_FORMATS.includes(format) ? format : DATE_FORMATS[0];
        const day = pattern.replace(/yyyy|mm|dd/g, (token) => parts[token]);
        return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    }

    function buildUsersMap(usersListOrMap) {
        const map = new Map();
        if (usersListOrMap instanceof Map) {
            for (const [key, value] of usersListOrMap.entries()) {
                const numKey = Number(key);
                if (Number.isSafeInteger(numKey) && numKey > 0 && value && typeof value === 'object') {
                    map.set(numKey, value);
                }
            }
            return map;
        }
        if (Array.isArray(usersListOrMap)) {
            for (const user of usersListOrMap) {
                if (!user || typeof user !== 'object') continue;
                const numId = Number(user.id);
                if (Number.isSafeInteger(numId) && numId > 0) map.set(numId, user);
            }
            return map;
        }
        if (usersListOrMap && typeof usersListOrMap === 'object') {
            for (const [key, value] of Object.entries(usersListOrMap)) {
                const numKey = Number(key);
                if (Number.isSafeInteger(numKey) && numKey > 0 && value && typeof value === 'object') {
                    map.set(numKey, value);
                }
            }
        }
        return map;
    }

    function safeLocaleCompare(a, b, locale) {
        try {
            return a.localeCompare(b, locale || 'ja');
        } catch (_) {
            return a.localeCompare(b, 'en');
        }
    }

    function normalizeFriends(relations, usersListOrMap, locale = 'ja') {
        if (!Array.isArray(relations)) {
            throw new Error('currentUser.friends');
        }
        if (relations.length > 0 && (!relations[0] || typeof relations[0] !== 'object' || !('mutual' in relations[0]))) {
            throw new Error('currentUser.friends[].mutual');
        }

        const users = buildUsersMap(usersListOrMap);
        const seen = new Set();
        const result = [];

        for (const relation of relations) {
            if (!relation || typeof relation !== 'object') continue;
            if (relation.relation_type != null && relation.relation_type !== 'friend') continue;
            const id = Number(relation.target_id);
            if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
            seen.add(id);

            const user = users.get(id) ?? {};
            const username = typeof user.username === 'string' && user.username.length > 0
                ? user.username
                : String(id);
            const countryCode = typeof user.country_code === 'string' && user.country_code.length > 0
                ? user.country_code
                : null;

            result.push({
                id,
                mutual: Boolean(relation.mutual),
                username,
                country_code: countryCode,
            });
        }

        result.sort((a, b) => safeLocaleCompare(a.username, b.username, locale));
        return result;
    }

    function compareSnapshots(previous, current) {
        if (!previous || !Array.isArray(previous.friends)) {
            return {
                taken_at: null,
                becameMutual: [],
                lostMutual: [],
                added: [],
                renamed: [],
                removed: [],
            };
        }

        const prevFriends = previous.friends.filter((person) => person && typeof person === 'object');
        const people = Array.isArray(current) ? current.filter((person) => person && typeof person === 'object') : [];
        const before = new Map(prevFriends.map((person) => [person.id, person]));
        const now = new Set(people.map((person) => person.id));
        const isRealName = (person) => typeof person?.username === 'string' && person.username !== String(person.id);

        return {
            taken_at: previous.taken_at ?? null,
            becameMutual: people.filter((p) => before.has(p.id) && p.mutual && !before.get(p.id).mutual),
            lostMutual: people.filter((p) => before.has(p.id) && !p.mutual && before.get(p.id).mutual),
            added: people.filter((p) => !before.has(p.id)),
            renamed: people
                .filter((p) => before.has(p.id) && isRealName(p) && isRealName(before.get(p.id)) && p.username !== before.get(p.id).username)
                .map((p) => ({ ...p, previous_username: before.get(p.id).username })),
            removed: prevFriends.filter((p) => !now.has(p.id)),
        };
    }

    function changeCount(changes) {
        if (!changes) return 0;
        return (changes.becameMutual?.length || 0)
            + (changes.lostMutual?.length || 0)
            + (changes.added?.length || 0)
            + (changes.renamed?.length || 0)
            + (changes.removed?.length || 0);
    }

    function extractBeatmapPlaycounts(beatmapsetObj) {
        if (!beatmapsetObj || typeof beatmapsetObj !== 'object') {
            throw new Error('#json-beatmapset');
        }
        const beatmaps = Array.isArray(beatmapsetObj.beatmaps) ? beatmapsetObj.beatmaps : [];
        if (beatmaps.length > 0 && (!beatmaps[0] || typeof beatmaps[0] !== 'object' || !('current_user_playcount' in beatmaps[0]))) {
            throw new Error('#json-beatmapset .beatmaps[].current_user_playcount');
        }
        const counts = new Map();
        for (const beatmap of beatmaps) {
            if (!beatmap || typeof beatmap !== 'object') continue;
            const id = Number(beatmap.id);
            if (!Number.isSafeInteger(id) || id <= 0) continue;
            const rawCount = Number(beatmap.current_user_playcount ?? 0);
            counts.set(id, Number.isFinite(rawCount) && rawCount >= 0 ? Math.floor(rawCount) : 0);
        }
        return counts;
    }

    function resolveAlternateText(beatmapsetObj, shownText, romanizedKey, unicodeKey) {
        if (!beatmapsetObj || typeof beatmapsetObj !== 'object') {
            throw new Error('#json-beatmapset');
        }
        if (!(unicodeKey in beatmapsetObj)) {
            throw new Error(`#json-beatmapset .${unicodeKey}`);
        }

        const shown = String(shownText ?? '').trim();
        const romanized = beatmapsetObj[romanizedKey] == null ? '' : String(beatmapsetObj[romanizedKey]).trim();
        const unicode = beatmapsetObj[unicodeKey] == null ? '' : String(beatmapsetObj[unicodeKey]).trim();

        let tip = '';
        if (shown === romanized) tip = unicode;
        else if (shown === unicode) tip = romanized;

        if (tip === shown) tip = '';
        return tip;
    }

    const api = Object.freeze({
        DATE_FORMATS,
        formatDate,
        normalizeFriends,
        compareSnapshots,
        changeCount,
        extractBeatmapPlaycounts,
        resolveAlternateText,
    });

    root.VipOsuKaiCore = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
