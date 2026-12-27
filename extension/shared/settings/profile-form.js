import { API_URL, bgFetch, account, power } from './session.js';
import { currentLang, translations } from './strings.js';
import { validateBgUrlField, setBgUploadStatus, _bgUploadEls } from './background-files.js';

export function mountProfileForm({
    draftOwner, onDirtyChange, onProfileReady = () => {}, onSaving = () => {}, canEdit = () => true,
}) {
    let formDirty = false;
    let editRevision = 0;

    let snapshot = null;
    let snapshotAccount = null;
    let saving = false;
    function setSnapshot(data) {
        snapshot = data;
        snapshotAccount = data ? account.userId : null;
        onProfileReady();
    }
    function markDirty() {
        formDirty = true;
        editRevision++;
        onDirtyChange(true);
    }
    function markClean() {
        formDirty = false;
        onDirtyChange(false);
    }
    function setSaving(value) {
        saving = value;
        onSaving(value);
        document.dispatchEvent(new Event('vip-saving-changed'));
    }

    // The page displays the latest live preview. Each editor keeps its own draft
    // so editing in one window can't replace unsaved changes in the other.
    const THEME_PREVIEW_STORAGE_KEY = 'vipThemePreview';
    const draftKey = 'vipThemeDraft:' + draftOwner;
    const normalizeBackgroundDarkness = globalThis.VipSettings.normalizeBackgroundDarkness;
    document.getElementById('input-bg-opacity').max = globalThis.VipSettings.maxBackgroundDarkness;
    let themePreviewDraft = null;
    let themePreviewWrite = Promise.resolve();
    const themePreviewSession = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let themePreviewRevision = 0;
    const themePreviewReady = new Promise(resolve => {
        chrome.storage.local.get([draftKey, THEME_PREVIEW_STORAGE_KEY], stored => {
            // Older versions only persisted a preview and had no owner field.
            const draft = stored[draftKey] ?? stored[THEME_PREVIEW_STORAGE_KEY];
            if (!themePreviewDraft && (draft?.owner ?? 'toolbar') === draftOwner) themePreviewDraft = draft || null;
            resolve();
        });
    });
    function previewThemeControls() {
        themePreviewDraft = {
            v: 1, owner: draftOwner,
            userId: account.userId || null,
            revision: `${themePreviewSession}:${++themePreviewRevision}`,
            opacity: Number(document.getElementById('input-opacity').value),
            blur: Number(document.getElementById('input-blur').value),
            background_darkness: Number(document.getElementById('input-bg-opacity').value),
            panel_blur: document.getElementById('toggle-panel-blur').checked
        };
        const draft = themePreviewDraft;
        themePreviewWrite = themePreviewWrite.then(() => new Promise(resolve => {
            chrome.storage.local.set({ [draftKey]: draft, [THEME_PREVIEW_STORAGE_KEY]: draft }, resolve);
        }));
    }
    async function restoreThemePreview() {
        await themePreviewReady;
        const draft = themePreviewDraft;
        if (!draft || draft.v !== 1 || (draft.userId && account.userId && draft.userId !== account.userId)) return;
        for (const [inputId, labelId, field, suffix] of [
            ['input-opacity', 'opacity-value', 'opacity', '%'],
            ['input-blur', 'blur-value', 'blur', 'px'],
            ['input-bg-opacity', 'bg-opacity-value', 'background_darkness', '%']
        ]) {
            const input = document.getElementById(inputId);
            if (!Number.isFinite(draft[field])) continue;
            input.value = draft[field];
            document.getElementById(labelId).innerText = input.value + suffix;
        }
        document.getElementById('toggle-panel-blur').checked = draft.panel_blur === true;
        if (!formDirty) markDirty();
    }
    const inputElements = ['input-url', 'input-opacity', 'input-blur', 'input-bg-opacity', 'input-bg-nsfw', 'toggle-panel-blur'];
    inputElements.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', markDirty);
            el.addEventListener('change', markDirty);
        }
    });

    document.querySelectorAll('.toggles-group .toggle-row').forEach((row) => {
        row.addEventListener('click', (event) => {
            if (event.target.closest('.switch')) return;
            const input = row.querySelector('input[type="checkbox"]');
            if (input && !input.disabled) input.click();
        });
    });

    for (const id of ['input-opacity', 'input-blur', 'input-bg-opacity', 'toggle-panel-blur']) {
        document.getElementById(id).addEventListener('input', previewThemeControls);
    }

    document.getElementById('input-opacity').addEventListener('input', e => {
        document.getElementById('opacity-value').innerText = e.target.value + '%';
    });
    document.getElementById('input-blur').addEventListener('input', e => {
        document.getElementById('blur-value').innerText = e.target.value + 'px';
    });
    document.getElementById('input-bg-opacity').addEventListener('input', e => {
        document.getElementById('bg-opacity-value').innerText = e.target.value + '%';
    });

    const appearanceReady = new Promise(resolve => chrome.storage.local.get(['enableBg', 'enableStyle', 'useRandomProfileBackground', 'useMyBgEverywhere', 'useMyBgSettingsEverywhere', 'backgroundDarkness'], (res) => {
        try {
        if (res.enableBg !== undefined) document.getElementById('toggle-bg').checked = res.enableBg;
        if (res.enableStyle !== undefined) document.getElementById('toggle-style').checked = res.enableStyle;
        document.getElementById('toggle-random-profile-bg').checked = res.useRandomProfileBackground === true;
        const myBgEverywhereToggle = document.getElementById('toggle-my-bg-everywhere');
        if (myBgEverywhereToggle) myBgEverywhereToggle.checked = res.useMyBgEverywhere === true;
        const myBgAllSettingsToggle = document.getElementById('toggle-my-bg-all-settings');
        if (myBgAllSettingsToggle) myBgAllSettingsToggle.checked = res.useMyBgSettingsEverywhere === true;
        if (formDirty) return;
        if (res.backgroundDarkness !== undefined) {
            const val = normalizeBackgroundDarkness(res.backgroundDarkness);
            document.getElementById('input-bg-opacity').value = val;
            document.getElementById('bg-opacity-value').innerText = val + '%';
        } else {
            document.getElementById('input-bg-opacity').value = 0;
            document.getElementById('bg-opacity-value').innerText = '0%';
        }
        } finally { resolve(); }
    }));

    document.getElementById('toggle-bg').addEventListener('change', (e) => {
        chrome.storage.local.set({ enableBg: e.target.checked });
    });
    document.getElementById('toggle-my-bg-everywhere')?.addEventListener('change', (e) => {
        chrome.storage.local.set({ useMyBgEverywhere: e.target.checked });
    });
    document.getElementById('toggle-my-bg-all-settings')?.addEventListener('change', (e) => {
        chrome.storage.local.set({ useMyBgSettingsEverywhere: e.target.checked });
    });
    document.getElementById('toggle-style').addEventListener('change', (e) => {
        chrome.storage.local.set({ enableStyle: e.target.checked });
    });
    document.getElementById('toggle-random-profile-bg').addEventListener('change', (e) => {
        chrome.storage.local.set({ useRandomProfileBackground: e.target.checked });
    });
    function parseRgbaToOpacity(rgbaStr) {
        const rgbaMatch = rgbaStr.match(/rgba?\(\d+,\s*\d+,\s*\d+(?:,\s*([\d.]+))?\)/);
        if (rgbaMatch) {
            const a = rgbaMatch[1] !== undefined ? parseFloat(rgbaMatch[1]) : 1;
            const val = Math.round(a * 100);
            document.getElementById('input-opacity').value = val;
            document.getElementById('opacity-value').innerText = val + '%';
        }
    }

    async function loadProfile(data) {
        const badge = document.getElementById('supporter-badge');
        if (badge) badge.style.display = data?.is_supporter ? 'inline-flex' : 'none';
        if (!data) {
            setSnapshot(null);
            return;
        }
        let resBg = await bgFetch(`${API_URL}/get_bg/${data.user_id}`, {});
        let bgData = await resBg.json();
        const resolved = (bgData.status === 'success' || bgData.status === 'error') && (resBg.ok || resBg.status === 404);
        if (bgData.status === 'success') {
            const ownBgCache = {
                vipMyUserId: String(data.user_id),
                vipMyBgData: bgData
            };
            const serverDarkness = Number(bgData.background_darkness);
            if (bgData.background_darkness !== undefined && Number.isFinite(serverDarkness)) {
                ownBgCache.backgroundDarkness = Math.max(0, Math.min(100, serverDarkness));
            }
            chrome.storage.local.set(ownBgCache);
        }
        if (!formDirty) {
            const nsfwInput = document.getElementById('input-bg-nsfw');
            if (nsfwInput) nsfwInput.checked = bgData.status === 'success' && bgData.is_nsfw === true;

            if (bgData.status === 'success') {
                document.getElementById('input-url').value = bgData.image_url || "";

                const blurVal = bgData.blur !== undefined ? bgData.blur : 0;
                document.getElementById('input-blur').value = blurVal;
                document.getElementById('blur-value').innerText = blurVal + 'px';
                document.getElementById('toggle-panel-blur').checked = bgData.panel_blur === true;

                const serverDarkness = Number(bgData.background_darkness);
                if (bgData.background_darkness !== undefined && Number.isFinite(serverDarkness)) {
                    const darknessVal = normalizeBackgroundDarkness(serverDarkness);
                    document.getElementById('input-bg-opacity').value = darknessVal;
                    document.getElementById('bg-opacity-value').innerText = darknessVal + '%';
                }

                if (bgData.color) parseRgbaToOpacity(bgData.color);
            }
        }
        if (resolved && (!formDirty || !snapshot || snapshotAccount !== account.userId)) {
            setSnapshot(bgData.status === 'success' ? bgData : { image_url: '', is_nsfw: false });
        }
    }

    async function saveProfile({ automatic = false, galleryPreset = null } = {}) {
        if (saving) return 'busy';
        if (power.paused || !canEdit()) return 'not-ready';
        setSaving(true);
        try {
            return await submitProfile(automatic, galleryPreset);
        } finally {
            setSaving(false);
        }
    }
    async function submitProfile(automatic, galleryPreset) {
        const opacity = document.getElementById('input-opacity').value / 100;
        const rgbaColor = `rgba(20, 20, 20, ${opacity})`;
        const backgroundDarkness = normalizeBackgroundDarkness(document.getElementById('input-bg-opacity').value);

        const imageUrl = document.getElementById('input-url').value.trim();
        if (!validateBgUrlField(true)) return 'invalid';
        // Approval is scoped to the exact preset URL and account. It is
        // never reused for a manually uploaded image or a pasted URL.
        const approvedPreset = Boolean(galleryPreset && account.loggedIn && !power.paused &&
            galleryPreset.account === account.userId && galleryPreset.url === imageUrl &&
            !document.getElementById('input-bg-nsfw').checked);
        if (galleryPreset && !approvedPreset) return 'changed';
        if (imageUrl && !approvedPreset && globalThis.VipBackgroundRules && (!automatic || imageUrl !== String(snapshot?.image_url || '').trim())) {
            const isNsfw = document.getElementById('input-bg-nsfw').checked;
            const accepted = await VipBackgroundRules.review({ isNsfw, lang: currentLang });
            if (!accepted || document.getElementById('input-url').value.trim() !== imageUrl
                || document.getElementById('input-bg-nsfw').checked !== isNsfw) return accepted ? 'changed' : 'cancelled';
        }

        const payload = {
            image_url: imageUrl,
            color: automatic ? `rgba(20, 20, 20, ${document.getElementById('input-opacity').value / 100})` : rgbaColor,
            blur: parseInt(document.getElementById('input-blur').value),
            background_darkness: automatic ? normalizeBackgroundDarkness(document.getElementById('input-bg-opacity').value) : backgroundDarkness,
            panel_blur: document.getElementById('toggle-panel-blur').checked,
            is_nsfw: Boolean(imageUrl && document.getElementById('input-bg-nsfw').checked)
        };
        const savedRevision = editRevision;
        const savedDraft = themePreviewDraft;
        try {
            let res = await bgFetch(`${API_URL}/set_bg`, {
                method: "POST", headers: {"Content-Type": "application/json"},
                body: JSON.stringify(payload)
            });
            const saveResult = await res.json().catch(() => null);

            if (res.ok && saveResult && saveResult.status === 'ok') {
                await themePreviewWrite;
                await new Promise(resolve => {
                    chrome.storage.local.get(['vipMyBgData', draftKey, THEME_PREVIEW_STORAGE_KEY], stored => {
                        const previous = stored.vipMyBgData && typeof stored.vipMyBgData === 'object'
                            ? stored.vipMyBgData : {};
                        const savedCurrentDraft = savedDraft && themePreviewDraft?.revision === savedDraft.revision;
                        const canClear = key => savedCurrentDraft && stored[key]?.revision === savedDraft.revision;
                        chrome.storage.local.set({
                            ...(account.userId ? { vipMyUserId: String(account.userId) } : {}),
                            backgroundDarkness: payload.background_darkness,
                            vipMyBgData: { ...previous, ...payload, status: 'success', is_supporter: account.supporter },
                            ...(canClear(draftKey) ? { [draftKey]: null } : {}),
                            ...(canClear(THEME_PREVIEW_STORAGE_KEY) ? { [THEME_PREVIEW_STORAGE_KEY]: null } : {})
                        }, resolve);
                    });
                });
                if (themePreviewDraft?.revision === savedDraft?.revision) themePreviewDraft = null;
                if (editRevision === savedRevision) markClean();
                setSnapshot({ ...snapshot, ...payload, status: 'success' });
                return 'saved';
            }
        } catch (error) {
            console.warn('[Profile settings]', error);
        }
        return 'error';
    }

    // Only gallery cards pass a preset URL. Pasted links use the regular review flow.
    const applyPresetBackground = async finalUrl => {
        const t = translations[currentLang] || translations.en;
        const { btn, url } = _bgUploadEls();
        const nsfw = document.getElementById('input-bg-nsfw');
        if (btn.disabled || saving || power.paused || !account.loggedIn || !account.userId || !canEdit()) {
            setBgUploadStatus(t.saveError, 'error');
            return false;
        }
        const previous = { url: url.value, nsfw: nsfw.checked, dirty: formDirty };
        const galleryPreset = { url: finalUrl, account: account.userId };
        btn.disabled = true;
        url.value = finalUrl;
        nsfw.checked = false;
        markDirty();
        const revision = editRevision;
        try {
            const outcome = await saveProfile({ galleryPreset });
            if (outcome !== 'saved') throw new Error('Could not save preset: ' + outcome);
            setBgUploadStatus('');
            return true;
        } catch (error) {
            console.warn('[Preset backgrounds]', error);
            // A failed preset install must not leave a draft that autosave could
            // unexpectedly publish or ask the user to review later.
            if (account.userId === galleryPreset.account && editRevision === revision && url.value === finalUrl) {
                url.value = previous.url;
                nsfw.checked = previous.nsfw;
                if (previous.dirty) markDirty();
                else markClean();
                validateBgUrlField(false);
            }
            setBgUploadStatus(t.saveError, 'error');
            return false;
        } finally {
            btn.disabled = power.paused || !canEdit();
        }
    };
    return {
        loadProfile, restoreThemePreview, appearanceReady, save: saveProfile, applyPresetBackground,
        get dirty() { return formDirty; },
        get revision() { return editRevision; },
        get saving() { return saving; },
        get snapshot() { return snapshotAccount === account.userId ? snapshot : null; },
    };
}
