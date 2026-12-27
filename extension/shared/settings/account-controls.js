import { API_URL, DISCORD_URL, EXTENSION_POWER_KEY, bgFetch, account, power, powerReady } from './session.js';
import { translations, currentLang, setLanguage, localizeMessage } from './strings.js';

export function mountAccountControls({
    form, files, messages, polling = true, canRefresh = () => true,
    onLabels = () => {}, onLanguageChange, onPause,
}) {
    let loginStatus = 'checking';
    let loginTabOpening = false;
    let loginTabOpened = false;
    let loginTabFailed = false;
    let pendingStatusCheck = null;
    let lastStatusCheckAt = 0;
    // The site menu stays available while page enhancements are paused.
    const powerButton = document.getElementById('btn-extension-power');
    const updateUI = () => {
        const t = { ...translations.en, ...(translations[currentLang] || {}) };
        document.documentElement.lang = currentLang === 'ua' ? 'uk' : currentLang;
        const powerMessage = document.getElementById('extension-power-message');
        document.body.classList.toggle('extension-paused', power.paused);
        for (const section of document.querySelectorAll('.site-dashboard, .site-top-nav')) {
            section.inert = power.paused;
        }
        if (powerButton) {
            powerButton.disabled = power.pending;
            powerButton.setAttribute('aria-label', t.powerLabel);
            powerButton.setAttribute('aria-checked', String(!power.paused));
            powerButton.title = `${power.paused ? t.powerResume : t.powerPause}. ${t.powerReloadHint}`;
        }
        powerMessage.textContent = t[power.notice] || (power.paused ? t.powerPausedHint : '');
        powerMessage.hidden = !powerMessage.textContent;
        for (const id of ['bg-upload-status', 'bug-msg', 'bug-attach-status', 'support-attach-status']) {
            const field = document.getElementById(id);
            if (field) field.textContent = localizeMessage(field.textContent);
        }
        document.querySelectorAll('.notification-empty').forEach(field => {
            field.textContent = localizeMessage(field.textContent);
        });
        document.querySelectorAll('.notification-item-hint').forEach(field => {
            field.textContent = t.notifClickHint;
        });
        const loginButton = document.getElementById('btn-login');
        loginButton.innerText = account.loggedIn ? t.loggedInBtn : t.loginBtn;
        loginButton.disabled = account.loggedIn || loginTabOpening;
        document.getElementById('lbl-opacity').innerText = t.opacityLbl;
        document.getElementById('lbl-blur').innerText = t.blurLbl;
        document.getElementById('lbl-toggle-bg').innerText = t.toggleBg;
        const myBgEverywhereLabel = document.getElementById('lbl-toggle-my-bg-everywhere');
        if (myBgEverywhereLabel) myBgEverywhereLabel.innerText = t.toggleMyBgEverywhere || translations.en.toggleMyBgEverywhere;
        const myBgAllSettingsLabel = document.getElementById('lbl-my-bg-all-settings');
        if (myBgAllSettingsLabel) myBgAllSettingsLabel.innerText = t.myBgAllSettings || translations.en.myBgAllSettings;
        if (myBgAllSettingsLabel) myBgAllSettingsLabel.closest('.toggle-row').title = t.myBgAllSettingsHint || translations.en.myBgAllSettingsHint;
        document.getElementById('lbl-toggle-style').innerText = t.toggleStyle;
        const randomProfileBgLabel = document.getElementById('lbl-toggle-random-profile-bg');
        randomProfileBgLabel.innerText = t.toggleRandomProfileBg || translations.en.toggleRandomProfileBg;
        randomProfileBgLabel.closest('.toggle-row').title = t.randomProfileBgHint || translations.en.randomProfileBgHint;
        document.getElementById('lbl-toggle-panel-blur').innerText = t.togglePanelBlur || 'PANEL BLUR';
        document.getElementById('lbl-bg-opacity').innerText = t.bgOpacityLbl || 'BG DARKNESS';
        document.getElementById('lbl-total').innerText = t.totalLbl;
        const lblDev = document.getElementById('lbl-dev');
        if (lblDev) lblDev.innerText = t.devLbl || "Dev:";
        {
            const _lblSite = document.getElementById('lbl-link-site');
            const _lblDiscord = document.getElementById('lbl-link-discord');
            const _linkSite = document.getElementById('link-site');
            const _linkDiscord = document.getElementById('link-discord');
            if (_lblSite && t.linkSite) _lblSite.innerText = t.linkSite;
            if (_lblDiscord && t.linkDiscord) _lblDiscord.innerText = t.linkDiscord;
            if (_linkSite && t.linkSiteTitle) _linkSite.title = t.linkSiteTitle;
            if (_linkDiscord && t.linkDiscordTitle) _linkDiscord.title = t.linkDiscordTitle;
        }
        document.getElementById('lbl-bug-title').innerText = t.bugTitle;
        document.getElementById('bug-text').placeholder = t.bugPlaceholder;
        document.getElementById('btn-submit-bug').innerText = t.bugSubmit;
        document.getElementById('lbl-notifications-title').innerText = t.notificationsTitle;
        document.getElementById('btn-mark-notifications').innerText = t.markRead;

        const _set = (id, key, html) => {
            const el = document.getElementById(id);
            if (!el || t[key] == null) return;
            if (html) el.innerHTML = t[key]; else el.innerText = t[key];
        };

        _set('lbl-bg-upload', 'bgUploadBtn');
        _set('lbl-online-bg-visibility', 'onlineBgVisibility');
        _set('lbl-bg-nsfw', 'bgNsfwLabel');
        _set('lbl-bg-nsfw-hint', 'bgNsfwHint');
        globalThis.VipBackgroundRules?.setLanguage(currentLang);
        _set('lbl-local-bg-title', 'localBgTitle');
        const _bgNsfwOptionEl = document.querySelector('.bg-nsfw-option');
        if (_bgNsfwOptionEl && t.bgNsfwHint) _bgNsfwOptionEl.title = t.bgNsfwHint;
        _set('lbl-bg-crop-title', 'bgCropTitle');
        _set('lbl-bg-crop-sub', 'bgCropSub');
        _set('btn-bg-crop-reset', 'bgCropReset');
        _set('btn-bg-crop-cancel', 'bgCropCancel');
        _set('btn-bg-crop-apply', 'bgCropApply');
        const _bgUploadBtnEl = document.getElementById('btn-bg-upload');
        if (_bgUploadBtnEl && t.bgUploadBtn) {
            _bgUploadBtnEl.title = t.bgUploadBtn;
            _bgUploadBtnEl.setAttribute('aria-label', t.bgUploadBtn);
        }
        files.updateLocalBackgroundUi();

        _set('lbl-utils-desc', 'utilsDesc');
        _set('lbl-utils-help', 'utilsHelp', true);
        _set('lbl-vip-btn', 'btnVip');
        _set('lbl-support-chat-btn', 'supportChatBtn');
        // Support modal
        _set('lbl-support-title', 'supportTitle');
        _set('support-info-banner', 'supportInfo', true);
        _set('support-status-label', 'supportStatusLabel');
        _set('support-login-required', 'supportLoginRequired', true);
        _set('support-empty-text', 'supportEmpty');
        _set('btn-support-send', 'supportSendBtn');
        _set('lbl-support-attach', 'attachPhoto');
        _set('lbl-bug-attach', 'bugAttach');
        const _supportTextEl = document.getElementById('support-text');
        if (_supportTextEl && t.supportPlaceholder) _supportTextEl.placeholder = t.supportPlaceholder;
        document.getElementById('lang-select').value = currentLang;
        onLabels(t);

        const statusText = document.getElementById('status-text');
        const statusValue = document.createElement('span');
        statusText.textContent = t.statusBase;
        statusText.title = loginTabFailed ? t.loginOpenFailed : loginStatus === 'unavailable' ? t.statusUnavailable : '';
        statusText.appendChild(statusValue);
        const statusDot = document.querySelector('.status-dot');
        if (power.paused) {
            statusText.title = '';
            statusValue.textContent = t.powerPaused;
            statusValue.style.color = '#d4cede';
            statusDot.style.background = '#8a809a';
            statusDot.style.boxShadow = 'none';
        } else if (account.loggedIn) {
            statusValue.textContent = account.username || t.loggedInBtn;
            statusValue.style.cssText = 'color:#ffd700;font-weight:800;';
            statusDot.style.background = '#00c882';
            statusDot.style.boxShadow = '0 0 10px #00c882, 0 0 20px rgba(0, 200, 130, 0.5)';
        } else if (loginStatus === 'offline' && !loginTabFailed) {
            statusValue.textContent = t.offline;
            statusValue.style.color = '#ff4444';
            statusDot.style.background = '#ff4444';
            statusDot.style.boxShadow = '0 0 10px #ff4444, 0 0 20px rgba(255, 68, 68, 0.5)';
        } else {
            statusValue.textContent = loginTabFailed ? t.loginOpenFailed : loginStatus === 'checking' ? t.statusChecking : t.statusUnavailable;
            statusValue.style.color = '#f4cc7a';
            statusDot.style.background = '#f4cc7a';
            statusDot.style.boxShadow = 'none';
        }
    };
    document.getElementById('lang-select').addEventListener('change', (e) => {
        setLanguage(e.target.value);
        if (!power.paused) chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
            if(tabs[0] && tabs[0].url && tabs[0].url.includes("osu.ppy.sh")) {
                chrome.scripting.executeScript({
                    target: {tabId: tabs[0].id},
                    func: (lang) => { localStorage.setItem('osu_custom_bg_lang', lang); window.dispatchEvent(new Event('vip-language-changed')); },
                    args: [currentLang]
                }).catch(err => console.log(err));
            }
        });
        updateUI();
        onLanguageChange(currentLang);
        messages.refreshLanguage();
    });
    function checkStatus() {
        if (power.paused) return Promise.resolve();
        if (!pendingStatusCheck) {
            lastStatusCheckAt = Date.now();
            pendingStatusCheck = refreshProfile().finally(() => { pendingStatusCheck = null; });
        }
        return pendingStatusCheck;
    }

    async function refreshProfile() {
        let authChecked = false;
        try {
            let res = await bgFetch(`${API_URL}/check_login`, { cache: 'no-store', redirect: 'error' });
            let data = await res.json();
            if (!res.ok || typeof data.logged_in !== 'boolean') throw new Error('Login status unavailable');
            authChecked = true;
            loginStatus = data.logged_in ? 'online' : 'offline';
            if (data.logged_in) loginTabFailed = false;
            account.loggedIn = data.logged_in;

            if (data.logged_in) {
                account.username = data.username || null;
                account.userId = data.user_id ? String(data.user_id) : null;
                account.supporter = !!data.is_supporter;
                updateUI();
            } else {
                account.loggedIn = false;
                account.username = null;
                account.userId = null;
                account.supporter = false;
            }
            await form.loadProfile(account.loggedIn ? data : null);
        } catch (e) {
            if (!authChecked) loginStatus = 'unavailable';
        }
        await messages.loadNotifications();
        updateUI();
        await form.restoreThemePreview();
    }
    document.getElementById('btn-login').addEventListener('click', async () => {
        if (account.loggedIn || loginTabOpening) return;
        loginTabOpening = true;
        loginTabFailed = false;
        updateUI();
        try {
            const result = await chrome.runtime.sendMessage({action: 'vipOpenLogin'});
            if (!result?.success) throw new Error('Login tab unavailable');
            loginTabOpened = true;
        } catch (_) {
            loginTabFailed = true;
        } finally {
            loginTabOpening = false;
            updateUI();
        }
    });
    {
        const _linkSite = document.getElementById('link-site');
        if (_linkSite) {
            _linkSite.addEventListener('click', (e) => {
                e.preventDefault();
                chrome.tabs.create({ url: `${API_URL}/` });
            });
        }
        const _linkDiscord = document.getElementById('link-discord');
        if (_linkDiscord) {
            _linkDiscord.addEventListener('click', (e) => {
                e.preventDefault();
                chrome.tabs.create({ url: DISCORD_URL });
            });
        }
        const _linkDev = document.getElementById('link-dev');
        if (_linkDev) {
            _linkDev.addEventListener('click', (e) => {
                e.preventDefault();
                chrome.tabs.create({ url: "https://osu.ppy.sh/users/16086158" });
            });
        }
    }
    async function loadStats() {
        if (power.paused) return;
        try {
            let res = await bgFetch(`${API_URL}/api/stats`);
            let data = await res.json();
            if (data.status === 'success' && Number.isSafeInteger(data.total) && data.total >= 0) {
                document.getElementById('stat-total').innerText = data.total;
            }
        } catch (e) {
            console.log("Stats load error", e);
        }
    }

    const refreshStatusOnReturn = () => {
        if (document.hidden || power.paused || !canRefresh()) return;
        if (loginTabOpened) {
            loginTabOpened = false;
            void (pendingStatusCheck || Promise.resolve()).then(checkStatus);
        } else if (Date.now() - lastStatusCheckAt >= 1000) {
            void checkStatus();
        }
    };
    document.addEventListener('visibilitychange', refreshStatusOnReturn);
    window.addEventListener('focus', refreshStatusOnReturn);

    let statsPollTimer = null;
    const scheduleStatsPolling = () => {
        clearTimeout(statsPollTimer);
        if (polling && !power.paused) statsPollTimer = setTimeout(pollStats, 60000);
    };
    const pollStats = async () => {
        if (!document.hidden && !power.paused) await loadStats();
        scheduleStatsPolling();
    };

    function refreshPower(paused) {
        const changed = paused !== power.paused;
        power.paused = paused;
        if (paused) {
            onPause();
        } else if (changed && canRefresh()) {
            void checkStatus();
            if (polling) void loadStats();
        }
        updateUI();
        scheduleStatsPolling();
    }

    chrome.storage.onChanged?.addListener((changes, area) => {
        if (area === 'local' && Object.hasOwn(changes, EXTENSION_POWER_KEY)) {
            refreshPower(changes[EXTENSION_POWER_KEY].newValue === true);
        }
    });
    powerButton?.addEventListener('click', async () => {
        if (power.pending) return;
        power.pending = true;
        power.notice = '';
        updateUI();
        try {
            const result = await chrome.runtime.sendMessage({ action: 'vipSetExtensionPaused', paused: !power.paused });
            if (!result?.success) throw new Error('Extension state unavailable');
            power.notice = result.reloadFailed ? 'powerReloadFailed' : '';
            refreshPower(result.paused);
        } catch (_) {
            power.notice = 'powerFailed';
        } finally {
            power.pending = false;
            updateUI();
        }
    });
    void powerReady.then(() => {
        power.pending = false;
        refreshPower(power.paused);
        if (polling && !power.paused) {
            void checkStatus();
            void loadStats();
        }
    });
    // Read the installed manifest rather than duplicating a release number in UI.
    try {
        const version = chrome.runtime.getManifest().version;
        const label = document.getElementById('extension-version');
        if (label) label.textContent = 'v' + version;
    } catch (_) {}
    updateUI();
    return {
        updateUI, checkStatus,
        get lastStatusCheckAt() { return lastStatusCheckAt; },
        get loginStatus() { return loginStatus; },
    };
}
