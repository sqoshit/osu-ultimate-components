import { serverStatus } from './server-status.js';
import { currentLang, translations } from '../shared/settings/strings.js';
import { isHalloweenEventActive } from '../shared/settings/session.js';
import {
    UTILS_SECTIONS, normalizeUtilFlag, writeUtilFlagToOsu,
    renderHomeClockControl, createUtilityRow,
} from '../shared/settings/utilities.js';
const modalUtils = document.getElementById('modal-utils');
const utilsListEl = document.getElementById('utils-list');
const utilityLocationLabels = {
    en:['Show on page','Open any beatmap first.','This section is not available on the page.'],
    ua:['Показати на сторінці','Спочатку відкрий будь-яку мапу.','Цей елемент недоступний на сторінці.'],
    de:['Auf der Seite anzeigen','Öffne zuerst eine Beatmap.','Dieser Abschnitt ist auf der Seite nicht verfügbar.'],
    pl:['Pokaż na stronie','Najpierw otwórz dowolną mapę.','Ta sekcja jest niedostępna na stronie.'],
    ja:['ページ内の場所を表示','先にビートマップを開いてください。','このセクションは表示できません。'],
    zh:['在页面上显示','请先打开一张谱面。','此部分在页面上不可用。'],
};
window.addEventListener('message', event => {
    if (event.origin !== 'https://osu.ppy.sh' || event.source !== window.parent ||
        event.data?.source !== 'VIP_OSU_SITE' || event.data.type !== 'setting-location-result') return;
    const button = Array.from(document.querySelectorAll('[data-util-location]')).find(el => el.dataset.utilLocation === event.data.key);
    const status = button?.closest('.utils-setting-row')?.querySelector('.utils-location-status');
    if (!status) return;
    const words = utilityLocationLabels[currentLang] || utilityLocationLabels.en;
    status.textContent = event.data.result === 'ok' ? '' : words[event.data.result === 'need-map' ? 1 : 2];
    status.hidden = !status.textContent;
});
let utilsRenderGeneration = 0;
// Keep the current screen intact while the next category is assembled.
const siteUtilityItems = UTILS_SECTIONS.flatMap(section => section.items);
const siteUtilityKeys = siteUtilityItems.map(item=>item.id);
const siteUtilityState = {flags:new Map(),clock:'local',event:false};
let siteFlagsReady, siteEventReady;
const waitBounded = (promise,ms,fallback) => {
    let timer;
    return Promise.race([Promise.resolve(promise).catch(()=>fallback),new Promise(resolve=>{timer=setTimeout(()=>resolve(fallback),ms);})]).finally(()=>clearTimeout(timer));
};
const primeSiteUtilities = () => {
    if (!siteFlagsReady) siteFlagsReady = (async()=>{
        const clockKey = globalThis.VipSettings.homeClockStorageKey;
        const stored = await waitBounded(chrome.storage.local.get([...siteUtilityKeys,clockKey]),1000,{});
        siteUtilityState.clock = globalThis.VipSettings.normalizeHomeClockZone(stored?.[clockKey]);
        const missing = siteUtilityItems.filter(item=>stored?.[item.id] === undefined);
        let legacy={};
        if (missing.length) {
            try {
                const tabs=await waitBounded(chrome.tabs.query({url:'https://osu.ppy.sh/*'}),700,[]);
                if (tabs?.length) {
                    const results=await waitBounded(chrome.scripting.executeScript({
                        target:{tabId:tabs[0].id},
                        func:keys=>Object.fromEntries(keys.map(k=>{try{return [k,localStorage.getItem(k)];}catch(_){return [k,null];}})),
                        args:[missing.map(item=>item.id)]
                    }),700,[]);
                    legacy=results?.[0]?.result || {};
                }
            } catch (_) {}
        }
        const migrated={};
        for(const item of siteUtilityItems) {
            if(siteUtilityState.flags.has(item.id)) continue;
            const value=stored?.[item.id] ?? legacy[item.id];
            const on=normalizeUtilFlag(value,item.defaultOn);
            siteUtilityState.flags.set(item.id,on);
            if(stored?.[item.id]===undefined && legacy[item.id]!=null) migrated[item.id]=on;
        }
        if(Object.keys(migrated).length) void chrome.storage.local.set(migrated);
    })().catch(()=>{});
    if (!siteEventReady) siteEventReady=isHalloweenEventActive().then(value=>{siteUtilityState.event=value;});
    return siteFlagsReady;
};
chrome.storage.onChanged?.addListener((changes,area)=>{
    if(area!=='local')return;
    for(const item of siteUtilityItems) {
        if(!Object.hasOwn(changes,item.id))continue;
        const on=normalizeUtilFlag(changes[item.id].newValue,item.defaultOn);
        siteUtilityState.flags.set(item.id,on);
        for(const input of utilsListEl.querySelectorAll('[data-util-key]')) if(input.dataset.utilKey===item.id)input.checked=on;
    }
    const clockKey=globalThis.VipSettings.homeClockStorageKey;
    if(Object.hasOwn(changes,clockKey))siteUtilityState.clock=globalThis.VipSettings.normalizeHomeClockZone(changes[clockKey].newValue);
    const localToggles={enableBg:'toggle-bg',enableStyle:'toggle-style',useRandomProfileBackground:'toggle-random-profile-bg',useMyBgEverywhere:'toggle-my-bg-everywhere',useMyBgSettingsEverywhere:'toggle-my-bg-all-settings'};
    for(const [key,id] of Object.entries(localToggles))if(Object.hasOwn(changes,key)){
        const input=document.getElementById(id);if(input&&changes[key].newValue!==undefined)input.checked=changes[key].newValue===true;
    }
});
const sectionPaths = {
    status: 'M2 12h5l3-8 4 16 3-8h5',
    appearance: 'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    otherProfiles: 'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M17 4a4 4 0 0 1 0 8m1 3a5 5 0 0 1 3 5v1',
    utilSectionScores: 'M7 4h10v6a5 5 0 0 1-10 0zM7 6H3q0 6 5 6m9-6h4q0 6-5 6m-4 3v5m-4 0h8',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    utilSectionBeatmapCard: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zM6 9h4v6H6zM14 10h4m-4 4h3',
    details: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    utilSectionTools: 'M21 6a6 6 0 0 1-7.5 7.5l-7 7a2.1 2.1 0 0 1-3-3l7-7A6 6 0 0 1 18 3l-4 4 3 3z',
    utilSectionProfileButtons: 'M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20v-1a6 6 0 0 1 6-6h2m4-1 7 4-3 1 2 4-2 1-2-4-2 2z',
    utilSectionHome: 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
    utilSectionFriends: 'M12 21 3.8 12C-1 6 7 0 12 6c5-6 13 0 8.2 6z',
    utilSectionAppearance: 'M3 4h18v13H3zM12 17v4m-4 0h8M3 8h18',
};
const settingPaths = {
    'toggle-bg': 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h1',
    'toggle-style': sectionPaths.utilSectionAppearance,
    'toggle-panel-blur': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18v18M15 7v10M18 10v4',
    'toggle-my-bg-everywhere': 'M3 12h18M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18q-8 9 0 18 8-9 0-18',
    'toggle-my-bg-all-settings': sectionPaths.appearance,
    'toggle-random-profile-bg': 'M3 6h3c5 0 7 12 12 12h3l-3-3m3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3l-3-3m3 3-3 3',
    halloween: 'M4 21V10a8 8 0 0 1 16 0v11l-4-3-4 3-4-3zM9 10v2m6-2v2',
    'if-fc': sectionPaths.utilSectionScores,
    'top-bg': 'M3 5h18v14H3zM3 17l6-7 5 6 3-3 4 4',
    'top-extra-info': 'M4 20V10m8 10V4m8 16v-7',
    'top-time-highlight': 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
    'oep-recent-show-fails': 'M6 6l12 12M6 18 18 6',
    'custom-beatmap-sorting': 'M3 5h12M3 11h9M3 17h6M18 5v15m-4-4 4 4 4-4',
    'remember-beatmap-mode': 'M6 3h12v18l-6-4-6 4z',
    'bm-button-style': 'M4 5h16v10h-4M8 15H4zM10 10l10 5-4 1 2 4-2 1-2-4-3 3z',
    'bm-mirror': 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    'bm-bg': 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M6 16l5-6 3 4 2-2 2 4',
    'bm-track': 'M9 17V6l11-3v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    'standard-mod-select': sectionPaths.appearance,
    'sort-leaderboard': 'M6 4v16l-3-3m3 3 3-3M11 5h10m-10 6h7m-7 6h4',
    'bm-playcount': 'M4 10a8 8 0 1 1 1 7M4 5v5h5m2-1 5 3-5 3z',
    'bm-alt-title': 'M2 5h12M8 3v2m3 0Q10 13 3 16M5 8q2 4 6 6m1 6 5-12 5 12m-8-4h6',
    'bm-calc': 'M5 2h14v20H5zM8 6h8v3H8zM9 13h.5m5 0h.5M9 17h.5m5 0h.5',
    'bm-preview': 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 8l6 4-6 4z',
    enableRandomizer: 'M4 4h16v16H4zM8 8h.5M12 12h.5M16 16h.5',
    'home-beatmap-stats': sectionPaths.details,
    'home-ranking-days': 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 15h1m5 0h1',
    'home-client-stats': 'M3 4h18v13H3zM12 17v4m-4 0h8M6 11h3l2-4 3 7 2-3h2',
    'friends-tracker': sectionPaths.otherProfiles,
    'custom-beatmap-cards': sectionPaths.utilSectionBeatmapCard,
    'bm-card-stats': sectionPaths.utilSectionFriends,
    'bm-card-meta': 'M2 12h5l3-9 4 18 3-9h5',
    'bm-card-sr': 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
    'bm-card-fullnums': 'M10 3 6 21M18 3l-4 18M3 9h18M2 15h18',
    'profile-compare': 'M3 7h17l-4-4m5 14H4l4 4',
    'profile-refsheet': 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6',
    'profile-player': 'M4 14v-3a8 8 0 0 1 16 0v3M4 13h4v7H4zM16 13h4v7h-4z',
    'profile-imagemap': 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
    'profile-report-bg': 'M5 22V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0',
    'profile-customize': sectionPaths.utilSectionTools,
    'profile-inventory': 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
};

export function settingIcon(id) {
    const svg = sectionIcon(id.replace(/^oep-util-/, ''), settingPaths);
    svg.classList.add('setting-icon');
    return svg;
}

export function sectionIcon(key, paths = sectionPaths) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',paths[key] || sectionPaths.appearance);
    svg.append(path);
    return svg;
}

const beatmapHeadings = {
    ua: ['Пошук бітмап', 'Картка бітмапи', 'Сторінка окремої бітмапи'],
    en: ['Beatmap search', 'Beatmap card', 'Individual beatmap'],
    de: ['Beatmap-Suche', 'Beatmap-Karte', 'Einzelne Beatmap'],
    pl: ['Wyszukiwanie beatmap', 'Karta beatmapy', 'Strona pojedynczej beatmapy'],
    ja: ['ビートマップ検索', 'ビートマップカード', '個別のビートマップ'],
    zh: ['谱面搜索', '谱面卡片', '单个谱面页面'],
};

function sectionsForCategory(category) {
    const sections = globalThis.VipSettings.visibleUtilitySectionsForEvent(siteUtilityState.event, UTILS_SECTIONS);
    const byKey = new Map(sections.map(s => [s.titleKey, s]));
    if (category === 'beatmap') {
        const [search, card, details] = beatmapHeadings[currentLang] || beatmapHeadings.en;
        const buttons = byKey.get('utilSectionBeatmap').items;
        const onSearch = item => globalThis.VipSettings.utilityPageTargets[item.id]?.route === 'maps';
        return [
            {iconKey:"search", heading:search, items:buttons.filter(onSearch)},
            {...byKey.get('utilSectionBeatmapCard'), heading:card},
            {iconKey:"details", heading:details, items:buttons.filter(item => !onSearch(item))},
        ];
    }
    const groups = {
        profile:['utilSectionScores'],
        addons:['utilSectionTools','utilSectionProfileButtons'],
        other:['utilSectionHome','utilSectionFriends','utilSectionAppearance'],
    };
    return (groups[category] || []).map(key=>byKey.get(key)).filter(Boolean);
}

async function renderUtilsList() {
    const generation = ++utilsRenderGeneration;
    const t = translations[currentLang] || translations.en;
    const category = document.body.dataset.siteCategory;
    const fragment=document.createDocumentFragment();
    await primeSiteUtilities();
    if(category==='other')await waitBounded(siteEventReady,600);
    if (generation !== utilsRenderGeneration) return false;
    for (const section of sectionsForCategory(category)) {
        if (!section.items || !section.items.length) continue;

        const sectionCard = document.createElement('section');
        sectionCard.className = 'utils-section';
        if (section.titleKey === 'utilSectionTools') sectionCard.classList.add('site-tools');
        const header = document.createElement('h4');
        header.className = 'site-detail-heading';
        const headingText = section.heading || t[section.titleKey] || translations.en[section.titleKey] || section.titleFallback;
        const title = headingText === headingText.toUpperCase()
            ? headingText.charAt(0) + headingText.slice(1).toLowerCase() : headingText;
        header.append(sectionIcon(section.iconKey || section.titleKey), title);
        sectionCard.appendChild(header);

        const sectionBody = document.createElement('div');
        sectionBody.className = 'utils-section-body';
        sectionCard.appendChild(sectionBody);
        fragment.append(sectionCard);

        for (const u of section.items) {
            if (u.id === 'oep-recent-show-fails') continue;
            const cur = siteUtilityState.flags.get(u.id) ?? u.defaultOn;
            const { row, text, name, sw, cb, slider } = createUtilityRow(u, t, cur);
            if (category !== 'addons') row.prepend(settingIcon(u.id));
            sw.className = 'switch utils-setting-switch';
            slider.className = 'slider';
            cb.addEventListener('change', () => {
                const on = cb.checked;
                siteUtilityState.flags.set(u.id,on);
                writeUtilFlagToOsu(u.id, on);
            });

            if (Object.hasOwn(globalThis.VipSettings.utilityPageTargets, u.id)) {
                const locationButton = document.createElement('button');
                locationButton.type = 'button';
                locationButton.className = 'utils-location-button';
                locationButton.dataset.utilLocation = u.id;
                const label = (utilityLocationLabels[currentLang] || utilityLocationLabels.en)[0];
                locationButton.title = label;
                locationButton.setAttribute('aria-label', label + ': ' + name.textContent);
                locationButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 18 18 6M8 6h10v10"/></svg>';
                const status = document.createElement('div');
                status.className = 'utils-location-status';
                status.setAttribute('role','status');
                status.hidden = true;
                text.appendChild(status);
                locationButton.addEventListener('click', () => {
                    status.hidden = true;
                    document.dispatchEvent(new CustomEvent('vip-site-show-setting',{detail:{key:u.id}}));
                });
                row.appendChild(locationButton);
            }
            row.appendChild(sw);
            sectionBody.appendChild(row);
        }
        if (section.titleKey === 'utilSectionHome') {
            const clockControl = await renderHomeClockControl(t,siteUtilityState.clock);
            if (generation !== utilsRenderGeneration) return false;
            sectionBody.append(clockControl);
        }
    }
    if (generation !== utilsRenderGeneration || category !== document.body.dataset.siteCategory) return false;
    if (category === 'other') fragment.append(serverStatus(currentLang, sectionIcon('status')));
    utilsListEl.replaceChildren(fragment);
    return true;
};

// Swap only the body of the open window. No iframe resize or paint handshake.
const cancelRender = () => { utilsRenderGeneration++; };
async function openUtilsModal() {
    const category = document.body.dataset.siteCategory;
    if (category !== 'gallery' && !await renderUtilsList()) return false;
    modalUtils.style.display = 'flex';
    document.body.classList.add('utils-native-scroll');
    modalUtils.scrollTop = 0;
    window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'utils-open',category},'https://osu.ppy.sh');
    return true;
}
function closeUtilsModal() {
    cancelRender();
    modalUtils.style.display = 'none';
    document.body.classList.remove('utils-native-scroll');
    window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'utils-close'},'https://osu.ppy.sh');
}
export { primeSiteUtilities, waitBounded, renderUtilsList, openUtilsModal, closeUtilsModal, cancelRender };
