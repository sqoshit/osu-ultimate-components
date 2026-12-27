import { translations } from './strings.js';
const UTILS_SECTIONS = globalThis.VipSettings.utilitySections();
const normalizeUtilFlag = globalThis.VipSettings.utilityFlag;

const readUtilFlagFromOsu = (key, defaultOn) => new Promise((resolve) => {
    // chrome.storage.local is the canonical store, so reopening the popup or
    // reloading osu! cannot silently restore a switch to its default value.
    chrome.storage.local.get([key], (stored) => {
        if (stored && stored[key] !== undefined) {
            resolve(normalizeUtilFlag(stored[key], defaultOn));
            return;
        }

        // Migrate settings from older builds that only wrote page localStorage.
        chrome.tabs.query({ url: 'https://osu.ppy.sh/*' }, (tabs) => {
            if (!tabs || !tabs.length) {
                resolve(!!defaultOn);
                return;
            }
            chrome.scripting.executeScript({
                target: { tabId: tabs[0].id },
                func: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
                args: [key],
            }).then((arr) => {
                const legacy = arr && arr[0] ? arr[0].result : null;
                const value = normalizeUtilFlag(legacy, defaultOn);
                // Opening Utilities must not pin October's automatic default forever.
                if (legacy !== null || key !== 'oep-util-halloween') {
                    chrome.storage.local.set({ [key]: value });
                }
                resolve(value);
            }).catch(() => resolve(!!defaultOn));
        });
    });
});

const writeUtilFlagToOsu = (key, on) => {
    const value = !!on;
    chrome.storage.local.set({ [key]: value });
    chrome.tabs.query({ url: 'https://osu.ppy.sh/*' }, (tabs) => {
        if (!tabs || !tabs.length) return;
        tabs.forEach((tab) => {
            chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: (k, v) => {
                    try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) {}
                    if (k !== 'oep-util-top-bg') return;

                    const disabledClass = 'oep-top-bg-disabled';
                    const rowMarker = 'data-vipos-popup-top-bg-suppressed';
                    const layerMarker = 'data-vipos-popup-top-bg-layer-suppressed';
                    document.documentElement?.classList.toggle(disabledClass, !v);

                    document.querySelectorAll('.play-detail-list .play-detail').forEach((row) => {
                        if (!v) {
                            row.setAttribute(rowMarker, '1');
                            row.style.setProperty('background-image', 'none', 'important');
                        } else if (row.hasAttribute(rowMarker)) {
                            row.style.removeProperty('background-image');
                            row.removeAttribute(rowMarker);
                        }

                        row.querySelectorAll(
                            '.oep-score-cover-bg-layer, .oep-card-bg-img, .osu-expert-score-card__img, [class*="card-bg-img"]'
                        ).forEach((layer) => {
                            if (!v) {
                                layer.setAttribute(layerMarker, '1');
                                layer.style.setProperty('display', 'none', 'important');
                                layer.style.setProperty('opacity', '0', 'important');
                                layer.style.setProperty('visibility', 'hidden', 'important');
                            } else if (layer.hasAttribute(layerMarker)) {
                                layer.style.removeProperty('display');
                                layer.style.removeProperty('opacity');
                                layer.style.removeProperty('visibility');
                                layer.removeAttribute(layerMarker);
                            }
                        });
                    });
                },
                args: [key, value],
            }).catch(() => {});
        });
    });
};

const PP_SYSTEM_STORAGE_KEY = 'oep-pp-system';
const PP_SYSTEM_LEGACY = 'legacy';
const PP_SYSTEM_LIVE_V19 = 'live-v19';
const normalizePpSystem = (value) => value === PP_SYSTEM_LEGACY ? PP_SYSTEM_LEGACY : PP_SYSTEM_LIVE_V19;
const readPpSystemFromOsu = () => new Promise((resolve) => {
    chrome.tabs.query({ url: 'https://osu.ppy.sh/*' }, (tabs) => {
        if (!tabs || !tabs.length) {
            chrome.storage.local.get([PP_SYSTEM_STORAGE_KEY], (res) => resolve(normalizePpSystem(res[PP_SYSTEM_STORAGE_KEY])));
            return;
        }
        chrome.scripting.executeScript({
            target: { tabId: tabs[0].id },
            func: (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } },
            args: [PP_SYSTEM_STORAGE_KEY],
        }).then((result) => {
            const value = result?.[0]?.result;
            if (value != null) resolve(normalizePpSystem(value));
            else chrome.storage.local.get([PP_SYSTEM_STORAGE_KEY], (res) => resolve(normalizePpSystem(res[PP_SYSTEM_STORAGE_KEY])));
        }).catch(() => chrome.storage.local.get([PP_SYSTEM_STORAGE_KEY], (res) => resolve(normalizePpSystem(res[PP_SYSTEM_STORAGE_KEY]))));
    });
});
const writePpSystemToOsu = (system) => {
    const next = normalizePpSystem(system);
    chrome.storage.local.set({ [PP_SYSTEM_STORAGE_KEY]: next });
    chrome.tabs.query({ url: 'https://osu.ppy.sh/*' }, (tabs) => {
        (tabs || []).forEach((tab) => {
            chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} },
                args: [PP_SYSTEM_STORAGE_KEY, next],
            }).catch(() => {});
        });
    });
};

const renderPpSystemControl = async (t, preloaded) => {
    const active = preloaded ?? await readPpSystemFromOsu();
    const row = document.createElement('div');
    row.className = 'utils-pp-setting';
    const text = document.createElement('div');
    text.style.cssText = 'flex:1 1 auto;min-width:0;';
    const name = document.createElement('div');
    name.textContent = t.ppSystemName || translations.en.ppSystemName;
    name.className = 'utils-setting-name';
    const desc = document.createElement('div');
    desc.textContent = t.ppSystemDesc || translations.en.ppSystemDesc;
    desc.className = 'utils-setting-desc';
    text.append(name, desc);
    const controls = document.createElement('div');
    controls.className = 'utils-pp-options';
    const buttons = [];
    const paint = (selected) => buttons.forEach(({ system, button }) => {
        const isActive = system === selected;
        button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
    [
        { system: PP_SYSTEM_LEGACY, label: t.ppSystemLegacy || translations.en.ppSystemLegacy },
        { system: PP_SYSTEM_LIVE_V19, label: t.ppSystemLiveV19 || translations.en.ppSystemLiveV19 },
    ].forEach(({ system, label }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.title = system === PP_SYSTEM_LIVE_V19 ? 'osu! live rework v19 · 2026-07-19 12:09' : 'The extension calculation used before live v19.';
        button.addEventListener('click', () => {
            writePpSystemToOsu(system);
            paint(system);
        });
        buttons.push({ system, button });
        controls.appendChild(button);
    });
    paint(active);
    row.append(text, controls);
    return row;
};

const renderHomeClockControl = async (t, preloaded) => {
    const settings = globalThis.VipSettings;
    const key = settings.homeClockStorageKey;
    const stored = preloaded !== undefined ? {[key]:preloaded} : await chrome.storage.local.get(key).catch(() => ({}));
    const row = document.createElement('div');
    row.className = 'home-clock-setting';
    const text = document.createElement('div');
    const label = document.createElement('label');
    label.htmlFor = 'home-clock-zone';
    label.textContent = t.utilHomeClockName || translations.en.utilHomeClockName;
    const desc = document.createElement('div');
    desc.id = 'home-clock-zone-description';
    desc.textContent = t.utilHomeClockDesc || translations.en.utilHomeClockDesc;
    text.append(label, desc);
    const select = document.createElement('select');
    select.id = 'home-clock-zone';
    select.className = 'lang-select';
    select.setAttribute('aria-describedby', desc.id);
    select.append(new Option(t.utilHomeClockAuto || translations.en.utilHomeClockAuto, 'local'),
        ...settings.homeClockOffsets.map(offset => new Option(settings.homeClockOffsetLabel(offset), String(offset))));
    select.value = settings.normalizeHomeClockZone(stored[key]);
    select.addEventListener('change', () => {
        const value=settings.normalizeHomeClockZone(select.value);
        chrome.storage.local.set({[key]:value});
    });
    row.append(text, select);
    return row;
};

export { UTILS_SECTIONS, normalizeUtilFlag, readUtilFlagFromOsu, writeUtilFlagToOsu,
    PP_SYSTEM_STORAGE_KEY, PP_SYSTEM_LIVE_V19, normalizePpSystem, readPpSystemFromOsu,
    renderPpSystemControl, renderHomeClockControl };

function createUtilityRow(u, t, cur) {
    const row = document.createElement('div');
    row.className = 'utils-setting-row';
    const utilityIcon = globalThis.VipSettings.utilityIcons[u.iconKey];
    if (utilityIcon) {
        const glyph = document.createElement('span');
        glyph.className = 'utils-action-icon';
        glyph.setAttribute('aria-hidden','true');
        glyph.style.setProperty('--utility-icon-color',utilityIcon.color);
        if (utilityIcon.svg) glyph.innerHTML = utilityIcon.svg;
        else glyph.textContent = utilityIcon.glyph;
        row.appendChild(glyph);
    }
    const text = document.createElement('div');
    text.className = 'utils-setting-copy';
    const name = document.createElement('div');
    name.textContent = t[u.nameKey] || translations.en[u.nameKey] || u.nameKey;
    name.className = 'utils-setting-name';
    const desc = document.createElement('div');
    desc.textContent = t[u.descKey] || translations.en[u.descKey] || '';
    desc.className = 'utils-setting-desc';
    text.appendChild(name);
    text.appendChild(desc);

    const sw = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.utilKey = u.id;
    cb.setAttribute('aria-label', name.textContent);
    cb.checked = !!cur;
    const slider = document.createElement('span');
    sw.append(cb, slider);
    row.append(text);
    return { row, text, name, sw, cb, slider };
}
export { createUtilityRow };
