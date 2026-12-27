import { currentLang, translations } from '../shared/settings/strings.js';

const hint = document.querySelector('button');
function renderHint(lang) {
    document.documentElement.lang = lang === 'ua' ? 'uk' : lang;
    hint.textContent = translations[lang]?.launcherHint || translations.en.launcherHint;
}
renderHint(currentLang);
window.addEventListener('storage', event => {
    if (event.storageArea === localStorage && (event.key === 'osu_popup_lang' || event.key === null)) {
        renderHint(VipSettings.normalizeLanguage(localStorage.getItem('osu_popup_lang')));
    }
});

hint.addEventListener('click', async () => {
    hint.disabled = true;
    try {
        const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
        if (tab?.url?.startsWith('https://osu.ppy.sh/')) {
            const show = () => chrome.tabs.sendMessage(tab.id, {action:'vipShowLauncher'}, {frameId:0});
            try {
                if (await show()) return window.close();
            } catch (_) { /* Already open before extension installation. */ }
            await chrome.scripting.executeScript({
                target: {tabId:tab.id},
                files: ['shared/settings-schema.js','shared/lifecycle.js','features/site-controls/site-controls.js'],
            });
            if (await show()) return window.close();
        } else {
            await chrome.runtime.sendMessage({action:'vipOpenLauncherGuide'});
            window.close();
        }
    } finally {
        hint.disabled = false;
    }
});
