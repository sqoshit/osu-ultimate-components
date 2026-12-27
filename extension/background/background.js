if (typeof importScripts === 'function') importScripts('../shared/feature-catalog.js', '../shared/chat-media-policy.js');

const EXTENSION_POWER_KEY = 'vipExtensionPaused';
let extensionPaused;
let powerQueue = Promise.resolve();
const powerStateReady = Promise.resolve(chrome.storage?.local?.get(EXTENSION_POWER_KEY)).then(
    stored => { extensionPaused = stored?.[EXTENSION_POWER_KEY] === true; },
    () => { extensionPaused = false; },
);

function queuePowerChange(task) {
    const next = powerQueue.then(() => powerStateReady).then(task);
    powerQueue = next.catch(() => {});
    return next;
}

async function syncSiteScripts(paused, refresh = false) {
    const scripts = globalThis.VipContentScripts;
    const ids = scripts.map(script => script.id);
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids });
    if (paused) {
        if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: registered.map(script => script.id) });
        return;
    }

    const installed = new Set(registered.map(script => script.id));
    if (refresh && installed.size) {
        await chrome.scripting.updateContentScripts(scripts.filter(script => installed.has(script.id)));
    }
    const missing = scripts.filter(script => !installed.has(script.id));
    if (missing.length) await chrome.scripting.registerContentScripts(missing);
}

async function updatePowerBadge() {
    try {
        await chrome.action.setBadgeBackgroundColor({ color: '#804456' });
        await chrome.action.setBadgeText({ text: extensionPaused ? 'OFF' : '' });
    } catch (error) {
        console.warn('[VIP power badge]', error);
    }
}

function restoreExtensionPower(refresh = false) {
    void queuePowerChange(async () => {
        await syncSiteScripts(extensionPaused, refresh);
        await updatePowerBadge();
    }).catch(error => console.error('[VIP content registration]', error));
}

chrome.runtime.onInstalled?.addListener(() => restoreExtensionPower(true));
chrome.runtime.onStartup?.addListener(() => restoreExtensionPower());

// One-shot instructions for the launcher survive document and worker reloads.
const launcherKey = id => 'vipLauncher:' + id;
async function rememberLauncher(id, action) {
    await chrome.storage.session.set({[launcherKey(id)]: {action, expires:Date.now()+60000}});
}
async function takeLauncher(id) {
    const key = launcherKey(id);
    const entry = (await chrome.storage.session.get(key))[key];
    if (!entry) return null;
    await chrome.storage.session.remove(key);
    return entry.expires > Date.now() ? entry.action : null;
}
async function openLauncherGuide() {
    const tab = await chrome.tabs.create({url:'about:blank', active:false});
    await rememberLauncher(tab.id, 'hint');
    await chrome.tabs.update(tab.id, {url:'https://osu.ppy.sh/', active:true});
}

function setExtensionPaused(paused, menuTabId) {
    return queuePowerChange(async () => {
        if (extensionPaused === paused) return { success: true, paused };
        const previous = extensionPaused;
        await syncSiteScripts(paused);
        extensionPaused = paused;
        try {
            await chrome.storage.local.set({ [EXTENSION_POWER_KEY]: paused });
        } catch (error) {
            extensionPaused = previous;
            await syncSiteScripts(previous);
            throw error;
        }
        await updatePowerBadge();
        try {
            const tabs = await chrome.tabs.query({ url: 'https://osu.ppy.sh/*' });
            const openSiteTabs = tabs.filter(tab => !tab.discarded && (tab.pendingUrl || tab.url || '').startsWith('https://osu.ppy.sh/'));
            const reloads = await Promise.allSettled(openSiteTabs.map(async tab => {
                if (tab.id === menuTabId) await rememberLauncher(tab.id, 'open');
                await chrome.tabs.reload(tab.id);
            }));
            return { success: true, paused, reloadFailed: reloads.some(result => result.status === 'rejected') };
        } catch (_) {
            return { success: true, paused, reloadFailed: true };
        }
    });
}

const VIP_API_ORIGIN = "https://viptob.pp.ua";
const MUTUALIFY_ORIGIN = "https://mutualify.stanr.info";
const OSUCK_BEATMAPS_URL = 'https://stats.osuck.net/beatmaps';
// The official changelog returns every stream even when older build entries are excluded.
const HOME_CLIENT_STATS_URL = 'https://osu.ppy.sh/home/changelog?max_id=1';
const HOME_CLIENT_STATS_TTL = 5 * 60 * 1000;
let homeClientStatsRequest = null;
const HOME_STATS_MAX_AGE = 60 * 60 * 1000;
const homeStatsInflight = new Map();
let homeStatsQueue = Promise.resolve();
let nextHomeStatsRequest = 0;
const OSEKAI_MEDALS_URL = "https://inex.osekai.net/medals/";
const MYMEMORY_TRANSLATE_URL = "https://api.mymemory.translated.net/get";
const OSEKAI_MEDALS_MEMORY_TTL = 6 * 60 * 60 * 1000;
let osekaiMedalsMemoryCache = null;
let osekaiMedalsMemoryCachedAt = 0;
let osekaiMedalsRequest = null;
const osekaiTranslationMemoryCache = new Map();

function isFriendsMessageSender(sender) {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab) return false;
    const url = new URL(sender.url || 'about:blank');
    return url.origin === 'https://osu.ppy.sh' && /^\/home\/friends(?:\/|$)/.test(url.pathname);
}

// Runs in the signed-in tab so Firefox containers and first-party cookies are respected.
async function readMutualifyFollowers(userId) {
    if (location.origin !== 'https://mutualify.stanr.info') return { error: 'open' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const read = async (path) => {
        const response = await fetch(`https://mutualify.stanr.info${path}`, {
            credentials: 'same-origin', redirect: 'error', cache: 'no-store',
            headers: { Accept: 'application/json' }, signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) return null;
        if (!response.ok) throw new Error('Mutualify unavailable');
        return response.json();
    };

    try {
        const me = await read('/api/me');
        if (!me) return { error: 'login' };
        if (me.id !== userId) return { error: 'account' };
        const followers = await read('/api/followers');
        if (!followers) return { error: 'login' };
        if (!Array.isArray(followers)) return { error: 'unavailable' };
        const confirmed = await read('/api/me');
        if (confirmed?.id !== userId) return { error: confirmed ? 'account' : 'login' };
        const unique = new Map();
        for (const person of followers) {
            if (!Number.isSafeInteger(person?.id) || person.id <= 0 || typeof person.username !== 'string') continue;
            unique.set(person.id, { id: person.id, username: person.username.slice(0, 64) });
        }
        return { followers: Array.from(unique.values()) };
    } catch (_) {
        return { error: 'unavailable' };
    } finally {
        clearTimeout(timer);
    }
}

async function loadMutualifyFollowers(sender, userId) {
    const tabs = await chrome.tabs.query({ url: `${MUTUALIFY_ORIGIN}/*` });
    const matchingTabs = tabs.filter((candidate) => candidate.cookieStoreId === sender.tab.cookieStoreId
        && candidate.incognito === sender.tab.incognito && !candidate.discarded);
    const tab = matchingTabs.find((candidate) => candidate.windowId === sender.tab.windowId) ?? matchingTabs[0];
    if (!tab) return { error: 'open' };
    const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: readMutualifyFollowers, args: [userId],
    });
    return result?.result || { error: 'unavailable' };
}

// Requests to our backend use an HttpOnly SameSite=None session cookie.
// Preserve/include credentials only for that trusted origin; stripping them
// made /check_login and authenticated profile saves randomly appear logged out.
const prepareProxyFetchOptions = (url, options = {}) => {
    const fetchOptions = { ...(options || {}) };
    try {
        if (new URL(String(url || "")).origin === VIP_API_ORIGIN) {
            fetchOptions.credentials = "include";
        } else if (fetchOptions.credentials) {
            delete fetchOptions.credentials;
        }
    } catch (_) {
        if (fetchOptions.credentials) delete fetchOptions.credentials;
    }
    return fetchOptions;
};

const arrayBufferToBase64 = (data) => {
    const bytes = new Uint8Array(data);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
};

const base64ToBytes = (value) => {
    const binary = atob(String(value || ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
};

const uploadBodyFromRequest = (request) => {
    if (request.base64) return base64ToBytes(request.base64);
    if (request.buffer) return request.buffer;
    throw new Error("missing file data");
};

const fetchWithTimeout = async (url, options, timeoutMs = 60000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { ...(options || {}), signal: controller.signal });
        response._vipTimeoutCleanup = () => clearTimeout(timer);
        for (const method of ['json', 'text', 'blob', 'arrayBuffer']) {
            const read = response[method]?.bind(response);
            if (read) response[method] = async (...args) => {
                try { return await read(...args); } finally { clearTimeout(timer); }
            };
        }
        try {
            const bodyCancel = response.body?.cancel?.bind(response.body);
            if (bodyCancel) response.body.cancel = (...args) => {
                try {
                    const result = bodyCancel(...args);
                    if (result && typeof result.finally === 'function') return result.finally(() => clearTimeout(timer));
                    clearTimeout(timer);
                    return result;
                } catch (error) {
                    clearTimeout(timer);
                    throw error;
                }
            };
        } catch (_) {}
        return response;
    } catch (err) {
        clearTimeout(timer);
        if (err && err.name === 'AbortError') throw new Error('Request timeout');
        throw err;
    }
};

function isHomeStatsSender(sender) {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab) return false;
    const documentUrl = new URL(sender.url || 'about:blank');
    if (documentUrl.origin !== 'https://osu.ppy.sh') return false;
    // A Turbo visit keeps the original content script and its sender URL.
    const url = new URL(sender.tab.url || documentUrl.href);
    return url.origin === 'https://osu.ppy.sh' && /^\/(?:home\/?)?$/.test(url.pathname);
}

async function fetchLobbyJson(url) {
    const response = await fetchWithTimeout(url.href, {
        credentials: 'omit', redirect: 'error', headers: { Accept: 'application/json' },
    }, 9000);
    if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Lobby list HTTP ${response.status}`);
    }
    return response.json();
}

async function loadLobbyPage(profileId, cursor, query) {
    if (query) {
        const url = new URL('/api/lobbies/search', VIP_API_ORIGIN);
        url.searchParams.set('q', query);
        if (cursor) url.searchParams.set('before', cursor);
        return fetchLobbyJson(url);
    }
    const endpoint = new URL(profileId ? `/api/lobbies/users/${profileId}` : '/api/lobbies', VIP_API_ORIGIN);
    if (cursor) endpoint.searchParams.set('cursor', cursor);
    try {
        const page = await fetchLobbyJson(endpoint);
        if (!Array.isArray(page?.lobbies)) throw new Error('Invalid lobby list');
        return page;
    } catch (error) {
        if (!profileId) throw error;
    }

    // Both sources use the same osu! cursor for completed profile rooms.
    const loadProfileRooms = async (active) => {
        const url = new URL(`https://osu.ppy.sh/users/${profileId}/realtime`);
        url.searchParams.set('is_active', String(active));
        url.searchParams.set('limit', '25');
        if (cursor) url.searchParams.set('cursor_string', cursor);
        const page = await fetchLobbyJson(url);
        if (!Array.isArray(page?.rooms)) throw new Error('Invalid profile lobby list');
        return {
            lobbies: page.rooms.slice(0, 25).filter(room => room && typeof room.name === 'string').map(room => ({
                id: room.id, name: room.name.trim().slice(0, 256),
                starts_at: room.starts_at, active: room.active === true, client: 'lazer',
                teams: [{head_to_head: 'head-to-head', team_versus: 'team-vs'}[room.type]].filter(Boolean),
            })),
            cursor: page.cursor_string,
        };
    };
    if (cursor) return loadProfileRooms(false);
    const [active, ended] = await Promise.all([loadProfileRooms(true), loadProfileRooms(false)]);
    return { lobbies: active.lobbies.concat(ended.lobbies), cursor: ended.cursor };
}

function homeStatsDate(day) {
    // stats.osuck.net advances the daily snapshot at 08:21 UTC.
    const cutoff = (8 * 60 + 21) * 60_000;
    const offset = day === 'yesterday' ? 86_400_000 : 0;
    return new Date(Date.now() - cutoff - offset).toISOString().slice(0, 10);
}

function parseHomeStatsRows(section) {
    return section.split('|:|', 100).flatMap(row => {
        const [rawId, title, detail, rawPlays] = row.split('|.|');
        const id = Number(rawId);
        const plays = Number(rawPlays);
        if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id <= 0 || !title
            || !/^\d+$/.test(rawPlays) || !Number.isSafeInteger(plays)) return [];
        return [{ id, title: title.slice(0, 240), detail: detail?.slice(0, 120) || '', plays }];
    }).sort((a, b) => b.plays - a.plays).slice(0, 20);
}

async function requestHomeStats(url, options) {
    const wait = nextHomeStatsRequest - Date.now();
    if (wait > 5000) throw new Error('Stats provider is rate-limited');
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    nextHomeStatsRequest = Date.now() + 1200;
    const response = await fetchWithTimeout(url, {
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', ...options,
    }, 8000);
    if (response.status === 429) {
        const now = Date.now();
        const retryAfter = response.headers.get('Retry-After') || '';
        const retryAt = /^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter);
        nextHomeStatsRequest = Math.max(nextHomeStatsRequest, Number.isSafeInteger(retryAt) ? retryAt : now + 5000);
    }
    return response;
}

function parseHomeStats(date, status, plays, mappers) {
    if (status !== '0' || plays === undefined || mappers === undefined) throw new Error('Unexpected stats format');
    return { date, plays: parseHomeStatsRows(plays), mappers: parseHomeStatsRows(mappers) };
}

async function fetchHomeStats(mode, date) {
    const query = new URLSearchParams({ m: mode, d: date });
    try {
        const response = await requestHomeStats(OSUCK_BEATMAPS_URL, {
            method: 'POST', headers: { 'X-Request-Location': `/beatmaps?${query}`, 'X-Request-From': '482d375' },
        });
        if (response.status === 405) {
            await response.body?.cancel();
            return { date, plays: [], mappers: [] };
        }
        const data = await response.text();
        if (!response.ok || data.length > 262144) throw new Error('Stats request failed');
        const [status, plays, mappers] = data.split('|;|', 4);
        return parseHomeStats(date, status, plays, mappers);
    } catch (_) {}

    // The public chart embeds the same daily rankings as a data literal.
    const response = await requestHomeStats(`${OSUCK_BEATMAPS_URL}?${query}`, { method: 'GET' });
    const data = await response.text();
    if (!response.ok || data.length > 524288) throw new Error('Stats chart request failed');
    const literal = data.match(/<script\s+d\s*>\s*var\s+ddd\s*=\s*`([\s\S]*?)`\s*;?\s*<\/script>/i)?.[1];
    const chart = literal?.replace(/\\([\\`$])/g, '$1').split('|;|', 9);
    return parseHomeStats(date, chart?.[0], chart?.[6], chart?.[7]);
}

function loadHomeStats(mode, day) {
    const key = `vip:home-stats:v1:${mode}:${day}`;
    const date = homeStatsDate(day);
    const requestKey = `${key}:${date}`;
    if (homeStatsInflight.has(requestKey)) return homeStatsInflight.get(requestKey);
    const task = (async () => {
        const { [key]: cached } = await chrome.storage.local.get(key).catch(() => ({}));
        const previous = cached?.value?.date === date && Array.isArray(cached.value.plays)
            && Array.isArray(cached.value.mappers) ? cached : null;
        if (previous && Date.now() - previous.savedAt < HOME_STATS_MAX_AGE) return previous.value;
        const fetchTask = homeStatsQueue.then(() => fetchHomeStats(mode, date));
        homeStatsQueue = fetchTask.catch(() => {});
        try {
            const value = await fetchTask;
            await chrome.storage.local.set({ [key]: { savedAt: Date.now(), value } }).catch(() => {});
            return value;
        } catch (error) {
            if (previous) return { ...previous.value, stale: true };
            throw error;
        }
    })().finally(() => homeStatsInflight.delete(requestKey));
    homeStatsInflight.set(requestKey, task);
    return task;
}

function parseHomeClientStats(payload) {
    if (!Array.isArray(payload?.streams)) throw new Error('Unexpected client statistics');
    const counts = new Map(payload.streams.map(stream => [stream?.name, stream?.user_count]));
    const stableRelease = counts.get('stable40');
    const stablePreview = counts.get('cuttingedge') ?? 0;
    const lazerRelease = counts.get('lazer');
    const lazerPreview = counts.get('tachyon') ?? 0;
    const validCounts = [stableRelease, stablePreview, lazerRelease, lazerPreview]
        .every(count => Number.isSafeInteger(count) && count >= 0);
    if (!validCounts) throw new Error('Unexpected client statistics');
    const stable = stableRelease + stablePreview;
    const lazer = lazerRelease + lazerPreview;
    if (!Number.isSafeInteger(stable + lazer) || stable + lazer === 0) throw new Error('Unexpected client totals');
    return { stable, lazer, timestamp: Math.floor(Date.now() / 1000) };
}

function loadHomeClientStats() {
    if (homeClientStatsRequest) return homeClientStatsRequest;
    const key = 'vip:home-client-stats:v2';
    homeClientStatsRequest = (async () => {
        const { [key]: cached } = await chrome.storage.local.get(key).catch(() => ({}));
        if (cached?.value && Date.now() - cached.savedAt < HOME_CLIENT_STATS_TTL) return cached.value;
        try {
            const response = await fetchWithTimeout(HOME_CLIENT_STATS_URL, {
                credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
                headers: { Accept: 'application/json' },
            }, 8000);
            const data = await response.text();
            if (!response.ok || data.length > 524288) throw new Error('Client statistics unavailable');
            const value = parseHomeClientStats(JSON.parse(data));
            await chrome.storage.local.set({ [key]: { savedAt: Date.now(), value } }).catch(() => {});
            return value;
        } catch (_) {
            return cached?.value ?? null;
        }
    })().finally(() => { homeClientStatsRequest = null; });
    return homeClientStatsRequest;
}

const verifyCatboxUpload = async (url, expectedBytes) => {
    if (!Number.isSafeInteger(expectedBytes) || expectedBytes <= 0) {
        return { ok: false, error: "The selected image file is empty." };
    }
    try {
        const target = new URL(String(url || ""));
        if (target.origin !== "https://files.catbox.moe" || target.username || target.password) {
            return { ok: false, error: "Catbox returned an unexpected image URL." };
        }
    } catch (_) {
        return { ok: false, error: "Catbox returned an invalid image URL." };
    }

    let lastIssue = "Catbox did not confirm the uploaded file size.";
    let missingAttempts = 0;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            const response = await fetchWithTimeout(url, {
                method: "GET",
                headers: { Range: "bytes=0-0" },
                cache: "no-store",
                credentials: "omit",
                redirect: "error",
            }, 12000);
            const contentRange = response.headers.get("content-range") || "";
            const rangedSize = /^bytes\s+0-0\/(\d+)$/i.exec(contentRange);
            const contentLength = response.headers.get("content-length");
            const remoteBytes = response.status === 206 ? (rangedSize ? Number(rangedSize[1]) : NaN)
                : response.status === 200 && contentLength !== null ? Number(contentLength) : NaN;
            await response.body?.cancel().catch(() => {});
            if (response.ok && Number.isSafeInteger(remoteBytes) && remoteBytes === expectedBytes && remoteBytes > 0) {
                return { ok: true };
            }
            if (response.status === 404) missingAttempts += 1;
            if (remoteBytes === 0) lastIssue = "Catbox returned an empty image (0 bytes).";
            else if (Number.isSafeInteger(remoteBytes) && remoteBytes > 0) lastIssue = "Catbox saved an incomplete image.";
            else if (!response.ok) lastIssue = `Catbox image check failed (HTTP ${response.status}).`;
        } catch (error) {
            lastIssue = String(error && error.message || error || lastIssue);
        }
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
    return { ok: false, missing: missingAttempts === 3, error: `${lastIssue} Please choose the image again and retry.` };
};

const uploadFileDirectToCatbox = async (body, name, type) => {
    const fd = new FormData();
    fd.append("reqtype", "fileupload");
    fd.append("fileToUpload", new Blob([body], { type }), name);
    const response = await fetchWithTimeout("https://catbox.moe/user/api.php", {
        method: "POST",
        body: fd,
        credentials: "omit",
        redirect: "error",
    }, 60000);
    const url = (await response.text()).trim();
    if (!response.ok || !/^https?:\/\/\S+$/.test(url)) {
        return { success: false, status: response.status, error: url || `Catbox HTTP ${response.status}` };
    }
    const verification = await verifyCatboxUpload(url, body.byteLength);
    if (!verification.ok) return { success: false, status: 502, error: verification.error, missingUrl: verification.missing ? url : null };
    return { success: true, url };
};

const uploadFileThroughCatboxProxy = async (proxyUrl, body, name, type) => {
    const fd = new FormData();
    fd.append("file", new Blob([body], { type }), name);
    const response = await fetchWithTimeout(proxyUrl, {
        method: "POST",
        body: fd,
        credentials: "omit",
    }, 120000);
    const responseText = await response.text();
    let data = null;
    try { data = JSON.parse(responseText); } catch (_) {}

    if (response.ok && data && data.status === "ok" && data.url) {
        const verification = await verifyCatboxUpload(data.url, body.byteLength);
        if (!verification.ok) return { success: false, status: 502, error: verification.error };
        return { success: true, url: data.url };
    }

    const proxyDetail = String(data && (data.detail || data.error || data.message) || "").trim();
    const safeToRetryDirect = !data || ["Catbox upload failed", "Catbox rejected upload", "Bad Gateway"].includes(proxyDetail);
    if (response.status === 502 && safeToRetryDirect) {
        // A gateway or upstream relay can fail before returning a Catbox URL.
        // Retry only those cases; a failed size check may already have created
        // a remote file, so don't upload it again and leave an orphan behind.
        const direct = await uploadFileDirectToCatbox(body, name, type);
        if (direct.success) return direct;
        const gatewayText = (proxyDetail || responseText.trim()).replace(/\s+/g, " ").slice(0, 160);
        return {
            success: false,
            status: direct.status || response.status,
            error: `Upload server returned HTTP 502${gatewayText ? ` (${gatewayText})` : ""}; direct Catbox retry failed: ${direct.error}`,
        };
    }

    return {
        success: false,
        status: response.status,
        error: (data && (data.detail || data.error || data.message)) || responseText.trim().slice(0, 200) || `HTTP ${response.status}`,
    };
};

const readLimitedArrayBuffer = async (response, limit = 64 * 1024 * 1024) => {
    if (Number(response.headers.get('content-length')) > limit) throw new Error('Download exceeds size limit');
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) { await reader.cancel(); throw new Error('Download exceeds size limit'); }
            chunks.push(value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        return bytes.buffer;
    } finally { reader.releaseLock(); response._vipTimeoutCleanup?.(); }
};

const extractAssignedJsonObject = (source, assignments) => {
    const text = String(source || "");
    let objectStart = -1;
    for (const assignment of assignments) {
        const assignmentIndex = text.indexOf(assignment);
        if (assignmentIndex < 0) continue;
        const candidateStart = text.indexOf("{", assignmentIndex + assignment.length);
        if (candidateStart >= 0) {
            objectStart = candidateStart;
            break;
        }
    }
    if (objectStart < 0) throw new Error("Osekai medals payload was not found");

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = objectStart; index < text.length; index += 1) {
        const char = text[index];
        if (inString) {
            if (escaped) escaped = false;
            else if (char === "\\") escaped = true;
            else if (char === '"') inString = false;
            continue;
        }
        if (char === '"') {
            inString = true;
            continue;
        }
        if (char === "{") depth += 1;
        else if (char === "}") {
            depth -= 1;
            if (depth === 0) return JSON.parse(text.slice(objectStart, index + 1));
        }
    }
    throw new Error("Osekai medals payload is incomplete");
};

const normalizeOsekaiMedalMods = (value) => {
    const source = Array.isArray(value) ? value : value == null ? [] : [value];
    const normalized = source
        .flatMap((mod) => {
            const raw = typeof mod === "object" && mod
                ? (mod.Acronym || mod.ID || mod.Name || mod.acronym || mod.id || mod.name || "")
                : mod;
            return String(raw || "").split(",");
        })
        .map((mod) => mod.trim().toUpperCase())
        .filter(Boolean);
    return [...new Set(normalized)];
};

const loadOsekaiMedals = async () => {
    const response = await fetchWithTimeout(OSEKAI_MEDALS_URL, {
        credentials: "omit",
        headers: { Accept: "text/html,application/xhtml+xml" },
    }, 20000);
    if (!response.ok) throw new Error(`Osekai medals HTTP ${response.status}`);

    const payload = extractAssignedJsonObject(await response.text(), [
        "const medals =",
        "let medals =",
        "var medals =",
        "const medals_preload =",
    ]);
    if (!payload || !Array.isArray(payload.content)) {
        throw new Error("Osekai medals payload has an invalid format");
    }

    const medals = payload.content
        .filter((medal) => medal && medal.Name)
        .map((medal) => ({
            name: String(medal.Name || ""),
            description: String(medal.Description || ""),
            instructions: String(medal.Instructions || ""),
            solution: String(medal.Solution || ""),
            grouping: String(medal.Grouping || ""),
            gamemode: medal.Gamemode == null ? "all" : String(medal.Gamemode || ""),
            supportsStable: Number(medal.Supports_Stable) === 1,
            supportsLazer: Number(medal.Supports_Lazer) === 1,
            // Osekai serializes this as "SD" or "DT,NC", not an array.
            mods: normalizeOsekaiMedalMods(medal.Mods),
        }));

    if (!medals.length) throw new Error("Osekai returned an empty medal list");
    osekaiMedalsMemoryCache = medals;
    osekaiMedalsMemoryCachedAt = Date.now();
    return medals;
};

const fetchOsekaiMedals = async () => {
    if (osekaiMedalsMemoryCache && Date.now() - osekaiMedalsMemoryCachedAt < OSEKAI_MEDALS_MEMORY_TTL) {
        return osekaiMedalsMemoryCache;
    }
    osekaiMedalsRequest ||= loadOsekaiMedals().finally(() => { osekaiMedalsRequest = null; });
    return osekaiMedalsRequest;
};

const utf8Length = (value) => new TextEncoder().encode(String(value || "")).length;

const splitTranslationText = (value, maxBytes = 450) => {
    const text = String(value || "").trim();
    if (!text) return [];
    if (utf8Length(text) <= maxBytes) return [text];

    const chunks = [];
    let remaining = text;
    while (remaining) {
        if (utf8Length(remaining) <= maxBytes) {
            chunks.push(remaining.trim());
            break;
        }

        let end = Math.min(remaining.length, maxBytes);
        while (end > 1 && utf8Length(remaining.slice(0, end)) > maxBytes) end -= 1;
        const sentenceBreak = Math.max(
            remaining.lastIndexOf(". ", end),
            remaining.lastIndexOf("! ", end),
            remaining.lastIndexOf("? ", end),
            remaining.lastIndexOf("\n", end),
        );
        const wordBreak = remaining.lastIndexOf(" ", end);
        const preferredBreak = sentenceBreak > 80 ? sentenceBreak + 1 : wordBreak > 80 ? wordBreak : end;
        chunks.push(remaining.slice(0, preferredBreak).trim());
        remaining = remaining.slice(preferredBreak).trim();
    }
    return chunks.filter(Boolean);
};

const translateEnglishTextToUkrainian = async (value) => {
    const source = String(value || "").trim();
    if (!source) return "";
    const cached = osekaiTranslationMemoryCache.get(source);
    if (cached) return cached;

    const translatedChunks = [];
    for (const chunk of splitTranslationText(source)) {
        const url = new URL(MYMEMORY_TRANSLATE_URL);
        url.searchParams.set("q", chunk);
        url.searchParams.set("langpair", "en|uk");
        url.searchParams.set("mt", "1");
        const response = await fetchWithTimeout(url.toString(), {
            credentials: "omit",
            headers: { Accept: "application/json" },
        }, 15000);
        if (!response.ok) throw new Error(`Translation HTTP ${response.status}`);
        const payload = await response.json();
        const translated = String(payload?.responseData?.translatedText || "").trim();
        if (!translated) throw new Error("Translation service returned an empty result");
        translatedChunks.push(translated);
    }

    const translated = translatedChunks.join("\n\n").trim();
    osekaiTranslationMemoryCache.set(source, translated);
    while (osekaiTranslationMemoryCache.size > 256) osekaiTranslationMemoryCache.delete(osekaiTranslationMemoryCache.keys().next().value);
    return translated;
};

// One cache owner prevents tabs from overwriting each other's storage snapshots.
const API_CACHE_KEY = 'vipos_osu_api_cache_v2';
const apiCache = new Map();
// Cache entries are immutable after insertion. Reuse their measured size rather
// than serializing every cached response whenever another response arrives.
const apiCacheEntrySizes = new WeakMap();
const apiInflight = new Map();
let apiPersistTimer;
let apiWriteChain = Promise.resolve();
const apiReady = chrome.storage.local.get(API_CACHE_KEY).then(saved => {
    for (const [key, entry] of Object.entries(saved[API_CACHE_KEY] || {})) {
        if (entry && entry.e > Date.now()) apiCache.set(key, entry);
    }
    trimApiCache();
}).catch(() => {});
const trimApiCache = () => {
    let bytes = 0;
    for (const [key, entry] of [...apiCache].reverse()) {
        if (entry.e <= Date.now()) { apiCache.delete(key); continue; }
        let entrySize = apiCacheEntrySizes.get(entry);
        if (entrySize === undefined) {
            entrySize = JSON.stringify(entry).length * 2;
            apiCacheEntrySizes.set(entry, entrySize);
        }
        const size = entrySize + key.length * 2;
        if (bytes + size > 3 * 1024 * 1024) apiCache.delete(key);
        else bytes += size;
    }
    while (apiCache.size > 512) apiCache.delete(apiCache.keys().next().value);
};
const persistApiCache = () => {
    clearTimeout(apiPersistTimer);
    apiPersistTimer = setTimeout(() => {
        trimApiCache();
        const snapshot = Object.fromEntries(apiCache);
        apiWriteChain = apiWriteChain.catch(() => {}).then(() => chrome.storage.local.set({ [API_CACHE_KEY]: snapshot }));
        apiWriteChain.catch(() => {});
    }, 500);
};
const apiTTL = (method, path) => {
    if (/^\/beatmaps\/\d+(\/attributes)?$/.test(path)) return 3600000;
    if (method === 'GET' && /^\/users\/[^/]+\/scores\//.test(path)) return 120000;
    if (method === 'GET' && /^\/users\/[^/]+(\/(osu|taiko|fruits|mania))?$/.test(path)) return 180000;
    return 0;
};
let activeApiRequests = 0;
const apiWaiters = [];
const acquireApiSlot = async () => {
    if (activeApiRequests < 6) { activeApiRequests += 1; return; }
    if (apiWaiters.length >= 64) throw new Error('osu API queue is full');
    await new Promise(resolve => apiWaiters.push(resolve));
};
const releaseApiSlot = () => {
    const next = apiWaiters.shift();
    if (next) next(); else activeApiRequests -= 1;
};
const sharedOsuApiRequest = async request => {
    await apiReady;
    const method = String(request.method || 'GET').toUpperCase();
    const path = String(request.path || '');
    if (!((method === 'GET' && /^\/users\/[^/?#]+(?:\/(?:osu|taiko|fruits|mania)|\/scores\/(?:best|recent))?$/.test(path))
        || (method === 'GET' && /^\/beatmaps\/\d+$/.test(path))
        || (method === 'POST' && /^\/beatmaps\/\d+\/attributes$/.test(path)))) throw new Error('Unsupported osu API request');
    const url = new URL(`${VIP_API_ORIGIN}/api/osu${path}`);
    for (const [key, value] of Object.entries(request.params || {}).sort(([a], [b]) => a.localeCompare(b))) {
        if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    const body = request.body === undefined ? undefined : JSON.stringify(request.body);
    const key = `${method}|${url.href}|${body || ''}`;
    const cached = apiCache.get(key);
    if (cached && cached.e > Date.now()) {
        apiCache.delete(key); apiCache.set(key, cached);
        return cached.d;
    }
    if (apiInflight.has(key)) return apiInflight.get(key);
    const task = (async () => {
        await acquireApiSlot();
        try {
            const res = await fetchWithTimeout(url.href, { method, body, credentials: 'include',
                headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, 35000);
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || `osu API HTTP ${res.status}`);
            const ttl = apiTTL(method, path);
            if (ttl) { apiCache.set(key, { e: Date.now() + ttl, d: data }); trimApiCache(); persistApiCache(); }
            return data;
        } finally { releaseApiSlot(); }
    })();
    apiInflight.set(key, task);
    try { return await task; } finally { apiInflight.delete(key); }
};
const profileSessionMemory = new Map();
let profileSessionWrites = Promise.resolve();
const profileSessionPrefix = 'vipos_profile_score_session_v1:';
const profileSessionAction = async request => {
    const area = chrome.storage.session;
    if (request.action === 'profileSessionGet') {
        const key = String(request.key || '');
        if (!key.startsWith(profileSessionPrefix)) return {};
        await profileSessionWrites.catch(() => {});
        return area ? area.get(key) : { [key]: profileSessionMemory.get(key) };
    }
    const write = async () => {
        if (request.action === 'profileSessionRemove') {
            const keys = (Array.isArray(request.keys) ? request.keys : [request.keys]).filter(k => typeof k === 'string' && k.startsWith(profileSessionPrefix));
            if (area) await area.remove(keys); else keys.forEach(k => profileSessionMemory.delete(k));
        } else {
            const values = Object.fromEntries(Object.entries(request.value || {}).filter(([k, v]) => k.startsWith(profileSessionPrefix) && JSON.stringify(v).length < 1024 * 1024));
            if (area) {
                await area.set(values);
                const all = await area.get(null);
                const keys = Object.keys(all).filter(k => k.startsWith(profileSessionPrefix));
                let bytes = keys.reduce((n, k) => n + JSON.stringify(all[k]).length * 2, 0);
                const remove = [];
                for (const key of keys) {
                    if (keys.length - remove.length <= 128 && bytes <= 6 * 1024 * 1024) break;
                    if (Object.hasOwn(values, key)) continue;
                    remove.push(key); bytes -= JSON.stringify(all[key]).length * 2;
                }
                if (remove.length) await area.remove(remove);
            } else {
                for (const [k,v] of Object.entries(values)) { profileSessionMemory.delete(k); profileSessionMemory.set(k,v); }
                while (profileSessionMemory.size > 128) profileSessionMemory.delete(profileSessionMemory.keys().next().value);
            }
        }
        return {};
    };
    profileSessionWrites = profileSessionWrites.catch(() => {}).then(write);
    return profileSessionWrites;
};

let chatUploadRunning = false;
let chatNextUploadAt = 0;
const addGifRecoveryComment = (bytes, maxBytes) => {
    const comment = new TextEncoder().encode(crypto.randomUUID());
    const retryLength = bytes.length + comment.length + 4;
    if (retryLength > maxBytes) return null;

    const trailer = bytes.length - 1;
    const retry = new Uint8Array(retryLength);
    retry.set(bytes.subarray(0, trailer));
    retry.set([0x21, 0xfe, comment.length], trailer);
    retry.set(comment, trailer + 3);
    retry.set([0, 0x3b], trailer + 3 + comment.length);
    return retry;
};

const uploadChatImage = async (request, sender) => {
    const policy = globalThis.VipChatMediaPolicy;
    let source;
    try { source = new URL(sender.url); } catch (_) {}
    if (!policy || sender.id !== chrome.runtime.id || !sender.tab?.id || sender.frameId !== 0
        || source?.origin !== 'https://osu.ppy.sh' || !policy.route.test(source.pathname)) {
        return { success: false, error: 'sender' };
    }
    if (typeof request.base64 !== 'string' || !request.base64.length
        || request.base64.length > 4 * Math.ceil(policy.maxBytes / 3)) {
        return { success: false, error: 'file' };
    }
    if (chatUploadRunning || Date.now() < chatNextUploadAt) return { success: false, error: 'busy' };
    let bytes;
    try { bytes = base64ToBytes(request.base64); } catch (_) { return { success: false, error: 'file' }; }
    const image = policy.inspectImage(bytes);
    if (!image) return { success: false, error: 'file' };
    chatUploadRunning = true;
    chatNextUploadAt = Date.now() + 3000;
    try {
        // Decode before sending the original file. This preserves animation
        // while rejecting truncated or mislabeled image data.
        try {
            const bitmap = await createImageBitmap(new Blob([bytes], { type: image.mime }));
            bitmap.close();
        } catch (_) {
            return { success: false, error: 'file' };
        }
        const filename = `chat-image.${image.extension}`;
        let result = await uploadFileDirectToCatbox(bytes, filename, image.mime);
        // Catbox can acknowledge a GIF with an old, extensionless URL that
        // consistently returns 404. A GIF comment changes the stored bytes
        // without re-encoding frames, changing timing, or removing metadata.
        if (image.extension === 'gif' && /^https:\/\/files\.catbox\.moe\/[a-z0-9]{6}$/i.test(result.missingUrl || '')) {
            const retry = addGifRecoveryComment(bytes, policy.maxBytes);
            if (retry) result = await uploadFileDirectToCatbox(retry, filename, image.mime);
            if (!result.success) return { success: false, error: 'unconfirmed' };
        }
        if (result.missingUrl) return { success: false, error: 'unconfirmed' };
        if (result.status === 429) return { success: false, error: 'busy' };
        const url = result.success && policy.imageUrl(result.url);
        const returnedExtension = url && url.pathname.split('.').pop().toLowerCase().replace(/^jpeg$/, 'jpg');
        if (!policy.isCatboxImage(url) || returnedExtension !== image.extension) {
            return { success: false, error: 'upload' };
        }
        return { success: true, url: url.href };
    } catch (_) {
        return { success: false, error: 'connection' };
    } finally {
        chatUploadRunning = false;
    }
};

// The toolbar popup closes as soon as the login tab opens. Keep the
// originating tab ID across worker suspension, without sending its URL.
const loginReturnKey = id => 'vipLoginReturn:' + id;
const openLoginTab = async sender => {
    const source = sender.tab ?? (await chrome.tabs.query({active: true, currentWindow: true}))[0];
    if (!Number.isInteger(source?.id)) throw new Error('Missing source tab');
    const login = await chrome.tabs.create({
        url: VIP_API_ORIGIN + '/login?next=home',
        windowId: source.windowId, openerTabId: source.id,
    });
    const key = loginReturnKey(login.id);
    await chrome.storage.session.set({[key]: {sourceId: source.id, expires: Date.now() + 15 * 60_000}});
    // A cached sign-in can finish before the storage write.
    const tab = await chrome.tabs.get(login.id);
    if (tab.status === 'complete') void finishLogin(tab).catch(() => {});
};

const loginChecks = new Set();
async function finishLogin(tab) {
    if (!tab.url?.startsWith(VIP_API_ORIGIN + '/') || loginChecks.has(tab.id)) return;
    const url = new URL(tab.url);
    if (/^\/(login|callback|oauth|logout)(\/|$)/.test(url.pathname) || url.searchParams.has('error')) return;
    const key = loginReturnKey(tab.id);
    loginChecks.add(tab.id);
    try {
        const flow = (await chrome.storage.session.get(key))[key];
        if (!flow) return;
        if (Date.now() >= flow.expires) return chrome.storage.session.remove(key);
        const response = await fetchWithTimeout(VIP_API_ORIGIN + '/check_login', {
            credentials: 'include', cache: 'no-store', redirect: 'error',
        }, 10000);
        if (!response.ok || (await response.json()).logged_in !== true) return;
        const current = await chrome.tabs.get(tab.id);
        if (current.url !== tab.url || current.pendingUrl) return;
        await chrome.storage.session.remove(key);
        const source = await chrome.tabs.get(flow.sourceId);
        if (current.active) await chrome.tabs.update(source.id, {active: true});
        await chrome.tabs.remove(tab.id);
    } finally {
        loginChecks.delete(tab.id);
    }
}
chrome.tabs.onUpdated.addListener((id, change, tab) => {
    if (change.status === 'complete') void finishLogin(tab).catch(() => {});
});
chrome.tabs.onRemoved.addListener(id => {
    chrome.storage.session.remove([loginReturnKey(id), launcherKey(id)]).catch(() => {});
});

function handleExtensionRequest(request, sender, sendResponse) {
    if (request.action === 'vipOpenLogin') {
        const page = sender.url?.split(/[?#]/, 1)[0];
        if (sender.id !== chrome.runtime.id || (page !== chrome.runtime.getURL('popup/popup.html')
            && page !== chrome.runtime.getURL('site-menu/site-menu.html'))) return false;
        openLoginTab(sender).then(() => sendResponse({success:true}), () => sendResponse({success:false}));
        return true;
    }
    if (request?.action === 'uploadChatImage') {
        uploadChatImage(request, sender).then(sendResponse, () => sendResponse({ success: false, error: 'upload' }));
        return true;
    }
    if (request.action === 'loadFeature') {
        const bundles = globalThis.VipFeatureCatalog;
        const bundle = Object.hasOwn(bundles,request.feature) && bundles[request.feature];
        if (!bundle || sender.id !== chrome.runtime.id || !sender.tab?.id || !/^https:\/\/osu\.ppy\.sh\//.test(sender.url || '')) {
            sendResponse({success:false,error:'Feature or sender not allowed'}); return;
        }
        const target = {tabId:sender.tab.id,frameIds:[sender.frameId || 0]};
        (async () => {
            if (bundle.css) await chrome.scripting.insertCSS({target,files:bundle.css});
            await chrome.scripting.executeScript({target,world:'ISOLATED',files:bundle.files});
        })().then(()=>sendResponse({success:true}),error=>sendResponse({success:false,error:String(error.message || error)}));
        return true;
    }
    if (request.action === 'osuApiRequest') {
        sharedOsuApiRequest(request).then(data => sendResponse({ success: true, data }), error => sendResponse({ success: false, error: String(error.message || error) }));
        return true;
    }
    if (['profileSessionGet', 'profileSessionSet', 'profileSessionRemove'].includes(request.action)) {
        profileSessionAction(request).then(sendResponse, () => sendResponse({}));
        return true;
    }
    if (request.action === "translateOsekaiMedalToUkrainian") {
        Promise.all([
            translateEnglishTextToUkrainian(request.solution),
            translateEnglishTextToUkrainian(request.instructions),
        ])
            .then(([solution, instructions]) => sendResponse({
                success: true,
                solution,
                instructions,
            }))
            .catch((error) => sendResponse({
                success: false,
                error: String(error && error.message || error),
            }));
        return true;
    }

    if (request.action === "fetchOsekaiMedals") {
        fetchOsekaiMedals()
            .then((medals) => sendResponse({ success: true, medals }))
            .catch((error) => sendResponse({
                success: false,
                error: String(error && error.message || error),
            }));
        return true;
    }

    if (request.action === 'vipHomeBeatmapStats') {
        const { mode, day } = request;
        if (!isHomeStatsSender(sender) || !['osu', 'taiko', 'catch', 'mania'].includes(mode)
            || !['today', 'yesterday'].includes(day)) return false;
        loadHomeStats(mode, day).then(value => sendResponse({ value }), () => sendResponse({ value: null }));
        return true;
    }

    if (request.action === 'vipHomeClientStats') {
        if (!isHomeStatsSender(sender)) return false;
        loadHomeClientStats().then(value => sendResponse({ value }), () => sendResponse({ value: null }));
        return true;
    }

    if (['vipLobbyPage', 'vipLobbyHistory', 'vipLobbyPlayer', 'vipLobbyStats'].includes(request.action)) {
        if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab
            || new URL(sender.url || 'about:blank').origin !== 'https://osu.ppy.sh') return false;
        if (request.action === 'vipLobbyStats') {
            const url = new URL('/api/lobbies/stats', VIP_API_ORIGIN);
            fetchLobbyJson(url).then(stats => sendResponse({ stats }), () => sendResponse({ stats: null }));
            return true;
        }
        if (request.action === 'vipLobbyPlayer') {
            const { username } = request;
            if (typeof username !== 'string' || !/^[A-Za-z0-9_\-.\[\] ]{1,64}$/.test(username)) return false;
            const url = new URL(`/api/osu/users/${encodeURIComponent(username)}`, VIP_API_ORIGIN);
            fetchLobbyJson(url).then(user => sendResponse({ id: user?.id }), () => sendResponse({ id: null }));
            return true;
        }
        if (request.action === 'vipLobbyHistory') {
            const { query, player, client, team, scoring, mod, cursor } = request;
            if (typeof query !== 'string' || query.length > 120 || query.includes('\0')
                || (player !== null && (!Number.isSafeInteger(player) || player <= 0))
                || !['', 'stable', 'lazer'].includes(client)
                || !['', 'head-to-head', 'tag-coop', 'team-vs', 'tag-team-vs'].includes(team)
                || !['', 'score', 'accuracy', 'combo', 'scorev2'].includes(scoring)
                || (mod !== '' && (typeof mod !== 'string' || !/^[A-Z0-9]{2,4}$/.test(mod)))
                || (cursor !== null && (typeof cursor !== 'string' || !/^\d{1,11}-\d{1,17}$/.test(cursor)))) return false;
            const url = new URL('/api/lobbies/history', VIP_API_ORIGIN);
            for (const [key, value] of Object.entries({ q: query, player, client, team, scoring, mod, cursor })) {
                if (value) url.searchParams.set(key, value);
            }
            fetchLobbyJson(url).then(page => sendResponse({ page }), () => sendResponse({ page: null }));
            return true;
        }
        // The sender URL can still point to the original document after a Turbo navigation.
        const { profileId, scope, cursor, query } = request;
        if (!Number.isSafeInteger(profileId) || profileId <= 0 || !['user', 'all'].includes(scope)
            || (cursor !== null && (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(cursor)))) return false;
        if (query !== undefined && (scope !== 'all' || typeof query !== 'string' || query.length > 120
            || Array.from(query.trim()).length < 3 || query.includes('\0') || (cursor !== null && !/^\d{1,16}$/.test(cursor)))) return false;
        loadLobbyPage(scope === 'user' ? profileId : null, cursor, query)
            .then(page => sendResponse({ page }), () => sendResponse({ page: null }));
        return true;
    }

    if (request.action === 'vipFriendsHistory' || request.action === 'vipMutualifyFollowers') {
        const userId = request.payload?.user_id;
        if (!isFriendsMessageSender(sender) || !Number.isSafeInteger(userId) || userId <= 0) return false;
        if (request.action === 'vipMutualifyFollowers') {
            loadMutualifyFollowers(sender, userId).then(sendResponse).catch(() => sendResponse({ error: 'unavailable' }));
        } else {
            fetchWithTimeout(`${VIP_API_ORIGIN}/api/friends/history`, {
                method: 'POST', credentials: 'include', redirect: 'error', cache: 'no-store',
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.payload),
            }, 12000).then(async (response) => {
                const data = await response.json().catch(() => null);
                sendResponse({ status: response.status, data: response.ok ? data : null });
            }).catch(() => sendResponse({ status: 0 }));
        }
        return true;
    }

    if (request.action === "proxyFetchJSON") {
        const fetchOptions = prepareProxyFetchOptions(request.url, request.options);
        fetchWithTimeout(request.url, fetchOptions, 35000)
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                sendResponse({ httpOk: res.ok, httpStatus: res.status, data });
            })
            .catch(err => sendResponse({ httpOk: false, httpStatus: 0, data: {}, error: err.toString() }));
        return true;
    }

    if (request.action === "proxyFetch") {
        const fetchOptions = prepareProxyFetchOptions(request.url, request.options);
        fetchWithTimeout(request.url, fetchOptions, 35000)
            .then(res => res.json())
            .then(data => sendResponse({ success: true, data }))
            .catch(err => sendResponse({ success: false, error: err.toString() }));
        return true;
    }

    if (request.action === "proxyFetchArrayBuffer") {
        const fetchOptions = prepareProxyFetchOptions(request.url, request.options);
        fetchWithTimeout(request.url, fetchOptions, 35000)
            .then(async (res) => {
                const data = await readLimitedArrayBuffer(res);
                sendResponse({
                    success: res.ok,
                    status: res.status,
                    contentType: res.headers.get("content-type") || "",
                    base64: arrayBufferToBase64(data),
                });
            })
            .catch(err => sendResponse({ success: false, error: err.toString() }));
        return true;
    }

    if (request.action === "uploadCatboxFile") {
        (async () => {
            const name = String(request.name || "upload.bin");
            const type = String(request.type || "application/octet-stream");
            const url = String(request.url || "");
            const body = uploadBodyFromRequest(request);
            if (url) {
                sendResponse(await uploadFileThroughCatboxProxy(url, body, name, type));
            } else {
                const direct = await uploadFileDirectToCatbox(body, name, type);
                sendResponse(direct);
            }
        })().catch(err => sendResponse({ success: false, error: err.toString() }));
        return true;
    }

    if (request.action === "uploadImgbbFile") {
        (async () => {
            const name = String(request.name || "upload.bin");
            const type = String(request.type || "application/octet-stream");
            const body = uploadBodyFromRequest(request);
            const url = String(request.url || "https://viptob.pp.ua/upload_imgbb");
            const fd = new FormData();
            fd.append("file", new Blob([body], { type }), name);
            const res = await fetchWithTimeout(url, {
                method: "POST",
                body: fd,
                credentials: "omit",
            }, 90000);
            const data = await res.json().catch(() => null);
            if (res.ok && data && data.status === "ok" && data.url) {
                sendResponse({ success: true, url: data.url });
            } else {
                sendResponse({
                    success: false,
                    status: res.status,
                    error: (data && (data.detail || data.error || data.message)) || `HTTP ${res.status}`,
                });
            }
        })().catch(err => sendResponse({ success: false, error: err.toString() }));
        return true;
    }

    if (request.action === "captureCalculatorImage") {
        const windowId = sender && sender.tab && Number.isInteger(sender.tab.windowId)
            ? sender.tab.windowId
            : chrome.windows.WINDOW_ID_CURRENT;
        chrome.tabs.captureVisibleTab(windowId, { format: "png" })
            .then((dataUrl) => sendResponse({ success: true, dataUrl }))
            .catch((error) => sendResponse({ success: false, error: String(error && error.message || error) }));
        return true;
    }

}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (typeof request?.action !== 'string') return false;
    if (request.action === 'vipTakeLauncher' && sender.id === chrome.runtime.id
        && sender.tab?.id != null && sender.frameId === 0 && sender.url?.startsWith('https://osu.ppy.sh/')) {
        takeLauncher(sender.tab.id).then(sendResponse, () => sendResponse(null));
        return true;
    }
    if (request.action === 'vipOpenLauncherGuide' && sender.id === chrome.runtime.id
        && sender.url === chrome.runtime.getURL('popup/launcher.html')) {
        openLauncherGuide().then(() => sendResponse(true), () => sendResponse(false));
        return true;
    }
    if (request.action === 'vipSetExtensionPaused') {
        const page = sender.url?.split(/[?#]/, 1)[0];
        const fromToolbar = page === chrome.runtime.getURL('popup/popup.html');
        const fromSiteMenu = page === chrome.runtime.getURL('site-menu/site-menu.html')
            && sender.tab?.url?.startsWith('https://osu.ppy.sh/');
        if (sender.id !== chrome.runtime.id || (!fromToolbar && !fromSiteMenu)
            || typeof request.paused !== 'boolean') return false;
        setExtensionPaused(request.paused, fromSiteMenu ? sender.tab.id : null).then(sendResponse, () => sendResponse({ success: false }));
        return true;
    }
    const respond = (reply) => {
        if (extensionPaused) {
            reply({ success: false, paused: true, httpOk: false, httpStatus: 0, data: {} });
            return false;
        }
        return handleExtensionRequest(request, sender, reply);
    };
    if (extensionPaused !== undefined) return respond(sendResponse);
    powerStateReady.then(() => {
        let answered = false;
        const pending = respond(result => { answered = true; sendResponse(result); });
        if (!answered && pending !== true) sendResponse();
    });
    return true;
});
