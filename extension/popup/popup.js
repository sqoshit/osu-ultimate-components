import { currentLang, translations } from '../shared/settings/strings.js';
import { mountAccountControls } from '../shared/settings/account-controls.js';
import { mountProfileForm } from '../shared/settings/profile-form.js';
import { mountMessages } from '../shared/settings/messages.js';
import { mountPresetBackgroundGallery } from '../shared/settings/gallery.js';
import { powerReady } from '../shared/settings/session.js';
import { mountBackgroundFiles, _bgUploadEls } from '../shared/settings/background-files.js';
import { mountUtilities } from './utilities.js';
const popupParams = new URLSearchParams(location.search);
const isEmbeddedPopup = window.parent !== window || popupParams.get('embedded') === '1';
const requestedBackgroundEditor = popupParams.get('background-editor');
const backgroundEditor = ['local', 'online'].includes(requestedBackgroundEditor)
    ? requestedBackgroundEditor : '';
const isLocalBackgroundEditor = backgroundEditor === 'local';
const isOnlineBackgroundEditor = backgroundEditor === 'online';
const isInlineBackgroundEditor = isEmbeddedPopup && Boolean(backgroundEditor);
const useInlineBackgroundEditor = location.protocol === 'moz-extension:' && !isEmbeddedPopup && !backgroundEditor;
if (backgroundEditor) document.body.classList.add('background-editor');
if (isLocalBackgroundEditor) document.body.classList.add('local-bg-editor');
if (isOnlineBackgroundEditor) document.body.classList.add('online-bg-editor');
if (isEmbeddedPopup) {
    document.body.classList.add('embedded-popup');
}
try {
    chrome.storage.local.remove(['osuApiClientId', 'osuApiClientSecret', 'osuApiAccessToken', 'osuApiTokenExpiresAt']);
} catch (_) {}
function notifyBackgroundEditor(type, options = {}) {
    if (isInlineBackgroundEditor) {
        window.parent.postMessage({ source: 'VIP_OSU_POPUP', type, ...options }, 'https://osu.ppy.sh');
    }
}

// This function runs in the osu! tab's isolated extension context.
function showBackgroundEditor(url, mode, title, closeLabel) {
    if (location.origin !== 'https://osu.ppy.sh') return false;
    const id = 'vip-background-file-editor';
    const previous = document.getElementById(id);
    if (previous?.dataset.mode === mode && previous.shadowRoot?.querySelector('dialog')?.open) return true;
    if (previous) {
        previous.shadowRoot?.querySelector('dialog')?.close();
        previous.remove();
    }

    const host = document.createElement('div');
    host.id = id;
    host.dataset.mode = mode;
    host.setAttribute('data-turbo-temporary', '');
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
        dialog { position: fixed; inset: 0; margin: auto; padding: 0; overflow: hidden;
            width: min(460px, calc(100vw - 24px)); height: min(var(--editor-height), calc(100vh - 24px));
            border: 1px solid #ffffff28; border-radius: 14px; background: #12121f; color: #fff;
            box-shadow: 0 20px 55px #0009; }
        dialog::backdrop { background: #05050bb8; }
        dialog.is-cropping { width: min(760px, calc(100vw - 24px)); height: min(560px, calc(100vh - 24px)); }
        iframe { display: block; border: 0; width: 100%; height: 100%; }
        button { position: absolute; top: 9px; right: 12px; width: 30px; height: 30px;
            background: #f5e5f31a; color: white; border: 0; border-radius: 7px; font: 18px system-ui; cursor: pointer; }
        button:focus-visible { outline: 2px solid #ff71ab; outline-offset: 1px; }
        dialog.is-cropping button { display: none; }
    `;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', title);
    dialog.style.setProperty('--editor-height', mode === 'local' ? '173px' : '282px');
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.src = url;
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', closeLabel);
    dialog.append(frame, close);
    root.append(style, dialog);
    const extensionUrl = new URL(url);
    const extensionOrigin = extensionUrl.protocol + '//' + extensionUrl.host;

    return new Promise(resolve => {
        const controller = new AbortController();
        const options = { signal: controller.signal };
        const dispose = () => {
            clearTimeout(timer);
            controller.abort();
            host.remove();
            resolve(false);
        };
        const timer = setTimeout(dispose, 5000);
        close.addEventListener('click', () => dialog.close(), options);
        dialog.addEventListener('close', dispose, options);
        dialog.addEventListener('click', event => {
            if (event.target === dialog) dialog.close();
        }, options);
        document.addEventListener('turbo:before-cache', dispose, options);
        window.addEventListener('message', event => {
            if (event.origin !== extensionOrigin || event.source !== frame.contentWindow
                || event.data?.source !== 'VIP_OSU_POPUP') return;
            if (event.data.type === 'background-editor-ready') {
                clearTimeout(timer);
                dialog.showModal();
                resolve(true);
            } else if (event.data.type === 'background-editor-crop') {
                dialog.classList.toggle('is-cropping', event.data.active === true);
            } else if (event.data.type === 'background-editor-close') {
                dialog.close();
            }
        }, options);
        document.body.append(host);
    });
}

async function openBackgroundFilePicker(mode, picker, button, showStatus) {
    if (!useInlineBackgroundEditor) {
        picker.value = '';
        picker.click();
        return;
    }
    button.disabled = true;
    const t = { ...translations.en, ...translations[currentLang] };
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id == null || !tab.url?.startsWith('https://osu.ppy.sh/')) {
            showStatus(t.bgEditorOsuPage, 'error');
            return;
        }
        const editorUrl = chrome.runtime.getURL('popup/popup.html') + `?background-editor=${mode}`;
        const [response] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: showBackgroundEditor,
            args: [editorUrl, mode, mode === 'local' ? t.localBgTitle : t.urlLbl, t.bgEditorClose],
        });
        if (response?.result !== true) throw new Error('background editor unavailable');
        window.close();
    } catch (_) {
        showStatus(t.bgEditorError, 'error');
    } finally {
        button.disabled = false;
    }
}

const save = document.getElementById('btn-save');
const warning = document.getElementById('unsaved-warning');
const form = mountProfileForm({
    draftOwner: 'toolbar',
    onDirtyChange(dirty) { warning.style.display = dirty ? 'block' : 'none'; },
    onSaving(busy) { save.disabled = busy; },
});
const files = mountBackgroundFiles({
    openBackgroundFilePicker, notifyBackgroundEditor,
    uploadHint: () => currentLang === 'ua'
        ? 'Файл завантажено. Перевірте NSFW і натисніть «Зберегти все».'
        : 'File uploaded. Check the NSFW label, then choose Save All.',
});
const messages = mountMessages({
    bugButton: document.getElementById('btn-bug'),
    newsButton: document.getElementById('btn-news'),
    notificationsButton: document.getElementById('btn-notifications'),
});
const refreshUtilities = mountUtilities();
const { checkStatus } = mountAccountControls({
    files, form, messages, polling: !backgroundEditor,
    canRefresh: () => !isLocalBackgroundEditor,
    onLanguageChange: refreshUtilities,
    onPause() {
        document.querySelectorAll('.settings-modal').forEach(modal => { modal.style.display = 'none'; });
    },
    onLabels(t) {
        const label = (id, value) => { document.getElementById(id).innerText = value; };
        label('lbl-url', t.urlLbl);
        label('url-tooltip', t.urlTooltip);
        label('btn-save', t.saveBtn);
        label('unsaved-warning', t.unsavedWarning);
        label('btn-bug', t.btnBug);
        label('btn-utils', t.btnUtils);
        label('lbl-utils-title', t.utilsTitle);
        label('hint-glass', t.glass);
        label('hint-dark', t.dark);
        label('hint-off', t.off);
        label('hint-max', t.max);
        const news = document.getElementById('btn-news');
        news.title = t.newsTitle || t.btnNews || 'News & Updates';
        news.setAttribute('aria-label', news.title);
    },
});

let feedbackTimer;
save.addEventListener('click', async () => {
    const outcome = await form.save();
    if (!['saved', 'error', 'invalid'].includes(outcome)) return;
    const t = translations[currentLang] || translations.en;
    clearTimeout(feedbackTimer);
    if (outcome === 'saved') {
        save.innerText = t.saveBtn;
        save.style.removeProperty('background');
        return;
    }
    save.innerText = t.saveError;
    save.style.background = '#ff4444';
    feedbackTimer = setTimeout(() => {
        save.innerText = translations[currentLang]?.saveBtn || translations.en.saveBtn;
        save.style.removeProperty('background');
    }, 2000);
});

if (!backgroundEditor) {
    mountPresetBackgroundGallery(document.getElementById('gallery-button'), document.querySelector('.glass-container'), {
        apply: form.applyPresetBackground, canSave: () => !form.saving,
    });
}

if (isLocalBackgroundEditor) {
    document.title = (translations[currentLang]?.localBgTitle || translations.en.localBgTitle) + ' · Osu! ultimate';
    files.getLocalBackgroundEls().choose?.focus();
} else if (backgroundEditor === 'online') {
    const { btn } = _bgUploadEls();
    btn.disabled = save.disabled = true;
    void powerReady.then(checkStatus).finally(() => {
        btn.disabled = save.disabled = false;
        btn.focus();
    });
}
if (isInlineBackgroundEditor) {
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !document.body.classList.contains('bg-crop-open')) {
            notifyBackgroundEditor('background-editor-close');
        }
    });
    notifyBackgroundEditor('background-editor-ready');
}
