// Manual seasonal preview is independent of the settings menu.
(() => {
    if (window.top !== window || window.__vipNewYearPreviewReady) return;
    window.__vipNewYearPreviewReady = true;
    const previewKey = 'vip-new-year-preview';
    const previewAttribute = 'data-vip-new-year-preview';
    let preview = null;
    const publishPreview = () => {
        const root = document.documentElement;
        if (!root) return;
        if (preview) root.setAttribute(previewAttribute, preview);
        else root.removeAttribute(previewAttribute);
        document.dispatchEvent(new Event('vip-new-year:preview-change'));
    };
    const setPreview = value => {
        preview = value;
        try {
            if (preview) sessionStorage.setItem(previewKey, preview);
            else sessionStorage.removeItem(previewKey);
        } catch (_) {}
        publishPreview();
    };
    const restorePreview = () => {
        try {
            const value = sessionStorage.getItem(previewKey);
            preview = value === 'on' || value === 'off' ? value : null;
        } catch (_) {}
        publishPreview();
    };
    Object.defineProperty(window, 'vipNewYear', {
        configurable: true,
        value(show = true) {
            setPreview(show === false ? null : 'on');
            return preview ? 'New Year preview enabled in this tab.' : 'New Year preview ended. Showing the server season.';
        },
    });
    document.addEventListener('vip-new-year:preview-toggle', () => {
        if (preview) setPreview(preview === 'on' ? 'off' : 'on');
    });
    document.addEventListener('DOMContentLoaded', publishPreview, { once: true });
    window.addEventListener('pageshow', restorePreview);
    restorePreview();
})();
