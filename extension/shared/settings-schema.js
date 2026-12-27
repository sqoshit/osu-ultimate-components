// Canonical utility keys/defaults and language normalization for page + popup.
(() => {
 if(globalThis.VipSettings)return;
 const seasonalDefault=(date=new Date())=>date.getMonth()===9||(date.getMonth()===10&&date.getDate()===1);
 // The profile dock and its settings controls share the exact same glyphs.
 const profileActionSvgs=Object.freeze({
    inventory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="5" rx="1"/><path d="M5 10v9h14v-9m-9 4h4"/></svg>',
    compare: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M7 6h10M5 9l-3 7h6zM19 9l-3 7h6zM2 16a3 3 0 0 0 6 0M16 16a3 3 0 0 0 6 0M9 21h6"/></svg>`,
    imagemap: `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3z"></path>
            <path d="M9 3v15"></path>
            <path d="M15 6v15"></path>
        </svg>
    `,
    report: `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 9v4"></path>
            <path d="M12 17h.01"></path>
            <path d="M10.3 3.9L2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z"></path>
        </svg>
    `,
    customize: `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle>
            <circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle>
            <circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle>
            <circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle>
            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path>
        </svg>
    `,
    player: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/></svg>',
    refsheet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 3h12l4 4v14H4zM16 3v5h4M8 12h8M8 16h8"/></svg>',
 });
 const profileActionColors=Object.freeze({inventory:'#74ebc2',compare:'#ffd86b',imagemap:'#18c3ff',report:'#ff66aa',customize:'#c084fc',player:'#a6b7ff',refsheet:'#ffa4af'});
 const profileActionIcons=Object.freeze(Object.fromEntries(Object.entries(profileActionSvgs)
    .map(([kind,svg])=>[kind,Object.freeze({svg,color:profileActionColors[kind]})])));
 const utilityIcons=Object.freeze({
    ...profileActionIcons,
    mapRandomizer:Object.freeze({glyph:'🔍',color:'#8b5cf6'}),
    ppCalculator:Object.freeze({color:'#ff79ad',svg:'<svg viewBox="0 0 24 32" width=".75em" height="1em" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M3 0h18q3 0 3 3v26q0 3-3 3H3q-3 0-3-3V3q0-3 3-3Zm1 4v6h16V4H4Zm0 10v4h4v-4H4Zm6 0v4h4v-4h-4Zm6 0v4h4v-4h-4ZM4 20v4h4v-4H4Zm6 0v4h4v-4h-4Zm6 0v9h4v-9h-4ZM4 26v3h10v-3H4Z"/></svg>'}),
    beatmapPreview:Object.freeze({color:'#ffb16c',svg:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/></svg>'})
 });
 // Page anchors are shared by the menu and its parent. These remain useful
 // when the feature is off, by falling back to the native containing section.
 const utilityPageTargets=Object.freeze({
    'oep-util-if-fc': {route:'profile',section:'best'},
    'oep-util-top-bg': {route:'profile',section:'best'},
    'oep-util-top-extra-info': {route:'profile',section:'best'},
    'oep-util-top-time-highlight': {route:'profile',selectors:['.oep-top-score-time-panel']},
    'oep-recent-show-fails': {route:'profile',section:'recent'},
    'oep-util-custom-beatmap-sorting': {route:'maps',selectors:['.beatmapsets-search__filter-grid','.beatmapsets__toolbar','.beatmapsets-search']},
    'oep-util-remember-beatmap-mode': {route:'maps',selectors:['.beatmapsets-search-filter:has(a[data-filter-value="0"]):has(a[data-filter-value="1"]):has(a[data-filter-value="2"]):has(a[data-filter-value="3"])']},
    'oep-util-bm-button-style': {route:'beatmap',selectors:['.beatmapset-header__buttons']},
    'oep-util-bm-mirror': {route:'beatmap',selectors:['[data-vip-extra="mirror"]','.beatmapset-header__buttons']},
    'oep-util-bm-bg': {route:'beatmap',selectors:['[data-vip-extra="bg"]','.beatmapset-header__buttons']},
    'oep-util-bm-track': {route:'beatmap',selectors:['[data-vip-extra="track"]','.beatmapset-header__buttons']},
    'oep-util-bm-calc': {route:'beatmap',selectors:['[data-vip-extra="calc"]','.beatmapset-header__buttons']},
    'oep-util-bm-preview': {route:'beatmap',selectors:['[data-vip-extra="preview"]','.beatmapset-header__buttons']},
    'oep-util-standard-mod-select': {route:'beatmap',selectors:['.beatmapset-scoreboard__mods','.beatmapset-scoreboard']},
    'oep-util-sort-leaderboard': {route:'beatmap',selectors:['.beatmapset-scoreboard']},
    'oep-util-bm-playcount': {route:'beatmap',selectors:['.vip-kai-playcount','.beatmapset-header__beatmap-picker-box']},
    'oep-util-bm-alt-title': {route:'beatmap',selectors:['.beatmapset-header__details-text--title','.beatmapset-header__details']},
    'oep-util-custom-beatmap-cards': {route:'maps',selectors:['.beatmapsets__item','.beatmapset-panel']},
    'oep-util-bm-card-stats': {route:'maps',selectors:['.beatmapset-panel__stats','.beatmapsets__item','.beatmapset-panel']},
    'oep-util-bm-card-meta': {route:'maps',selectors:['.vip-bmcard-meta-row','.beatmapset-panel__info-row--mapper','.beatmapsets__item']},
    'oep-util-bm-card-sr': {route:'maps',selectors:['.vip-bmcard-sr-badge','.beatmapset-panel__info-row--extra','.beatmapsets__item']},
    'oep-util-bm-card-fullnums': {route:'maps',selectors:['[data-vip-bmcard-fullnums]','.beatmapset-panel__stats','.beatmapsets__item']},
    'enableRandomizer': {route:'maps',selectors:['#randomizer-wrapper','.beatmapsets-search']},
    'oep-util-home-beatmap-stats': {
        route:'home',
        // The native wrapper uses display:contents, so it has no box to scroll to.
        selectors:['.js-popular-beatmapsets .user-home__beatmap-list-header', '.js-popular-beatmapsets .vip-home-stats',
            '.js-popular-beatmapsets .js-popular-beatmapsets-panel:not(.u-hidden)'],
    },
    'oep-util-home-ranking-days': {route:'home',selectors:['.vip-home-stats','.js-popular-beatmapsets .user-home__beatmap-list-header']},
    'oep-util-home-client-stats': {route:'home',selectors:['.vip-home-client-stats','.user-home__right-sidebar .user-home__status-box']},
    'oep-util-friends-tracker': {route:'friends',selectors:['.vip-kai-panel','.user-list__toolbar','.user-list']},
    ...Object.fromEntries(Object.entries({compare:'compare',refsheet:'refsheet',player:'player',imagemap:'imagemap','report-bg':'report',customize:'customize',inventory:'inventory'}).map(([key,kind])=>[
        'oep-util-profile-'+key,{route:'profile',selectors:[`.vip-profile-action-btn.is-${kind}`,'#vip-profile-action-stack','.profile-info']}
    ])),
 });
 const utilitySections=()=>[
    {
        titleKey: 'utilSectionAppearance',
        titleFallback: 'SITE APPEARANCE',
        items: [
            { id: 'oep-util-halloween', nameKey: 'utilHalloweenName', descKey: 'utilHalloweenDesc', defaultOn: seasonalDefault() },
        ],
    },
    {
        titleKey: 'utilSectionScores',
        titleFallback: 'SCORE SETTINGS',
        items: [
            { id: 'oep-util-if-fc', nameKey: 'utilIfFcName', descKey: 'utilIfFcDesc', defaultOn: true },
            { id: 'oep-util-top-bg', nameKey: 'utilTopBgName', descKey: 'utilTopBgDesc', defaultOn: true },
            { id: 'oep-util-top-extra-info', nameKey: 'utilTopExtraInfoName', descKey: 'utilTopExtraInfoDesc', defaultOn: true },
            { id: 'oep-util-top-time-highlight', nameKey: 'utilTopTimeHighlightName', descKey: 'utilTopTimeHighlightDesc', defaultOn: true },
            { id: 'oep-recent-show-fails', nameKey: 'utilShowFailsName', descKey: 'utilShowFailsDesc', defaultOn: false },
        ],
    },
    {
        titleKey: 'utilSectionBeatmap',
        titleFallback: 'BEATMAP BUTTONS',
        items: [
            { id: 'oep-util-custom-beatmap-sorting', nameKey: 'utilCustomBeatmapSortingName', descKey: 'utilCustomBeatmapSortingDesc', defaultOn: true },
            { id: 'oep-util-remember-beatmap-mode', nameKey: 'utilRememberModeName', descKey: 'utilRememberModeDesc', defaultOn: true },
            { id: 'oep-util-bm-button-style', nameKey: 'utilBmButtonStyleName', descKey: 'utilBmButtonStyleDesc', defaultOn: true },
            { id: 'oep-util-bm-mirror', nameKey: 'utilBmMirrorName', descKey: 'utilBmMirrorDesc', defaultOn: true },
            { id: 'oep-util-bm-bg',     nameKey: 'utilBmBgName',     descKey: 'utilBmBgDesc',     defaultOn: true },
            { id: 'oep-util-bm-track',  nameKey: 'utilBmTrackName',  descKey: 'utilBmTrackDesc',  defaultOn: true },
            { id: 'oep-util-standard-mod-select', nameKey: 'utilStandardModSelectName', descKey: 'utilStandardModSelectDesc', defaultOn: false },
            { id: 'oep-util-sort-leaderboard', nameKey: 'utilSortLeaderboardName', descKey: 'utilSortLeaderboardDesc', defaultOn: true },
            { id: 'oep-util-bm-playcount', nameKey: 'utilBmPlaycountName', descKey: 'utilBmPlaycountDesc', defaultOn: true },
            { id: 'oep-util-bm-alt-title', nameKey: 'utilBmAltTitleName', descKey: 'utilBmAltTitleDesc', defaultOn: true },
        ],
    },
    {
        titleKey: 'utilSectionTools',
        titleFallback: 'UTILITIES',
        items: [
            { id: 'oep-util-bm-calc', nameKey: 'utilBmCalcName', descKey: 'utilBmCalcDesc', defaultOn: true, iconKey: 'ppCalculator' },
            { id: 'oep-util-bm-preview', nameKey: 'utilBmPreviewName', descKey: 'utilBmPreviewDesc', defaultOn: true, iconKey: 'beatmapPreview' },
            { id: 'enableRandomizer', nameKey: 'utilMapRandomizerName', descKey: 'utilMapRandomizerDesc', defaultOn: true, iconKey: 'mapRandomizer' },
        ],
    },
    {
        titleKey: 'utilSectionHome',
        titleFallback: 'HOME PAGE',
        items: [
            { id: 'oep-util-home-beatmap-stats', nameKey: 'utilHomeBeatmapStatsName', descKey: 'utilHomeBeatmapStatsDesc', defaultOn: true },
            { id: 'oep-util-home-ranking-days', nameKey: 'utilRankingDaysName', descKey: 'utilRankingDaysDesc', defaultOn: true },
            { id: 'oep-util-home-client-stats', nameKey: 'utilHomeClientStatsName', descKey: 'utilHomeClientStatsDesc', defaultOn: true },
        ],
    },
    {
        titleKey: 'utilSectionFriends',
        titleFallback: 'FRIENDS PAGE',
        items: [
            { id: 'oep-util-friends-tracker', nameKey: 'utilFriendsTrackerName', descKey: 'utilFriendsTrackerDesc', defaultOn: true },
        ],
    },
    {
        titleKey: 'utilSectionBeatmapCard',
        titleFallback: 'BEATMAP CARD',
        items: [
            { id: 'oep-util-custom-beatmap-cards', nameKey: 'utilCustomBeatmapCardsName', descKey: 'utilCustomBeatmapCardsDesc', defaultOn: true },
            { id: 'oep-util-bm-card-stats', nameKey: 'utilBmCardStatsName', descKey: 'utilBmCardStatsDesc', defaultOn: true, siteOnly: true },
            { id: 'oep-util-bm-card-meta', nameKey: 'utilBmCardMetaName', descKey: 'utilBmCardMetaDesc', defaultOn: true, siteOnly: true },
            { id: 'oep-util-bm-card-sr', nameKey: 'utilBmCardSrName', descKey: 'utilBmCardSrDesc', defaultOn: true, siteOnly: true },
            { id: 'oep-util-bm-card-fullnums', nameKey: 'utilBmCardFullNumsName', descKey: 'utilBmCardFullNumsDesc', defaultOn: true, siteOnly: true },
        ],
    },
    {
        titleKey: 'utilSectionProfileButtons',
        titleFallback: 'PROFILE BUTTONS',
        items: [
            { id: 'oep-util-profile-compare', nameKey: 'utilProfileCompareName', descKey: 'utilProfileCompareDesc', defaultOn: true, iconKey: 'compare' },
            { id: 'oep-util-profile-refsheet', nameKey: 'utilProfileRefsheetName', descKey: 'utilProfileRefsheetDesc', defaultOn: true, iconKey: 'refsheet' },
            { id: 'oep-util-profile-player', nameKey: 'utilProfilePlayerName', descKey: 'utilProfilePlayerDesc', defaultOn: true, iconKey: 'player' },
            { id: 'oep-util-profile-imagemap', nameKey: 'utilProfileImageMapName', descKey: 'utilProfileImageMapDesc', defaultOn: true, iconKey: 'imagemap' },
            { id: 'oep-util-profile-report-bg', nameKey: 'utilProfileReportName', descKey: 'utilProfileReportDesc', defaultOn: true, iconKey: 'report' },
            { id: 'oep-util-profile-customize', nameKey: 'utilProfileCustomizeName', descKey: 'utilProfileCustomizeDesc', defaultOn: true, iconKey: 'customize' },
            { id: 'oep-util-profile-inventory', nameKey: 'utilProfileInventoryName', descKey: 'utilProfileInventoryDesc', defaultOn: true, iconKey: 'inventory' },
        ],
    },
];
 const visibleUtilitySectionsForEvent=(halloweenActive,sections=utilitySections())=>sections
    .map(section=>({...section,items:(section.items||[]).flatMap(item=>
        item.id==='oep-util-halloween' ? (halloweenActive===true ? [{...item,defaultOn:true}] : []) : [item])}))
    .filter(section=>section.items.length>0);
 const normalizeLanguage=value=>{const key=String(value||'en').toLowerCase();if(key==='uk'||key.startsWith('uk-'))return 'ua';for(const prefix of ['zh','de','pl'])if(key.startsWith(prefix))return prefix;return ['en','ua','ja','de','zh','pl'].includes(key)?key:'en';};
 const utilityFlag=(value,defaultOn=false)=>value==null?!!defaultOn:value===true||value===1||value==='1';
 const utilityDefault=key=>utilitySections().flatMap(section=>section.items).find(item=>item.id===key)?.defaultOn;
 const maxBackgroundDarkness = 100;
 const randomProfileBackgroundDarkness = 30;
 const normalizeBackgroundDarkness = value => Math.max(0, Math.min(maxBackgroundDarkness, Number(value) || 0));
 const resolveBackgroundDarkness = ({ ownMedia, saved, local, preview }) => {
    const value = ownMedia ? (preview ?? saved) : saved;
    const percent = value == null ? NaN : Number(value);
    return normalizeBackgroundDarkness(Number.isFinite(percent) ? percent : (ownMedia ? local : 0));
 };
 // Only URLs in the packaged catalog can be applied without manual upload review.
 const loadBackgroundCatalog = async () => {
    const response = await fetch(chrome.runtime.getURL('assets/backgrounds/catalog.json'));
    if (!response.ok) throw new Error('Background catalog unavailable');
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error('Invalid background catalog');
    const valid = entries.filter(entry =>
        typeof entry?.name === 'string' && typeof entry.url === 'string' &&
        /^https:\/\/assets\.ppy\.sh\/contests\/\d+\/winners\/(?:[\w-]|%20)+\.(?:jpe?g|png|webp)$/i.test(entry.url) &&
        entry.thumbnail === entry.url.replace('https://assets.', 'https://mini-assets.'));
    if (!valid.length) throw new Error('No valid preset backgrounds');
    return valid;
 };
 const homeClockStorageKey = 'oep-home-clock-zone';
 const homeClockOffsets = Object.freeze(Array.from({ length: 27 }, (_, index) => (index - 12) * 60)
    .concat([-570, -210, -150, 210, 270, 330, 345, 390, 525, 570, 630, 765, 825]).sort((a, b) => a - b));
 const normalizeHomeClockZone = value => homeClockOffsets.some(offset => String(offset) === value) ? value : 'local';
 const homeClockOffsetLabel = offset => {
    const absolute = Math.abs(offset);
    const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
    const minutes = String(absolute % 60).padStart(2, '0');
    return `UTC${offset < 0 ? '-' : '+'}${hours}:${minutes}`;
 };
 const makeHomeClockFormatter = (locale, zone) => {
    const selected = normalizeHomeClockZone(zone);
    const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' };
    const language = locale.toLowerCase() === 'ua' ? 'uk' : locale;
    if (selected === 'local') {
        const formatter = new Intl.DateTimeFormat(language, options);
        return stamp => formatter.format(stamp);
    }
    const offset = Number(selected);
    const formatter = new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC', hourCycle: 'h23' });
    const label = homeClockOffsetLabel(offset);
    return stamp => `${formatter.format(stamp.getTime() + offset * 60_000)} ${label}`;
 };
 globalThis.VipSettings=Object.freeze({seasonalDefault,profileActionIcons,utilityIcons,utilityPageTargets,utilitySections,visibleUtilitySectionsForEvent,normalizeLanguage,utilityFlag,utilityDefault,
    maxBackgroundDarkness,randomProfileBackgroundDarkness,normalizeBackgroundDarkness,resolveBackgroundDarkness,loadBackgroundCatalog,
    homeClockStorageKey,homeClockOffsets,normalizeHomeClockZone,homeClockOffsetLabel,makeHomeClockFormatter});
})();
