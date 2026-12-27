import { currentLang } from './strings.js';
import { power } from './session.js';
/* Gallery cards load small previews. Saving a preset only sends its URL. */
export const mountPresetBackgroundGallery = (() => {
    const galleries = new WeakMap();
    const translations = {
        en: ['Preset backgrounds', 'Click any background to apply it immediately.', 'Close', 'Loading backgrounds…', 'Applying background…', 'Could not load the background. Try again.', 'Could not apply the background. Try again.'],
        ua: ['Галерея фонів', 'Натисни на фон, щоб одразу встановити його.', 'Закрити', 'Завантаження галереї…', 'Встановлення фону…', 'Не вдалося завантажити фон. Спробуй ще раз.', 'Не вдалося встановити фон. Спробуй ще раз.'],
        ja: ['背景ギャラリー', '背景をクリックするとすぐに設定されます。', '閉じる', '背景を読み込み中…', '背景を設定中…', '背景を読み込めませんでした。もう一度お試しください。', '背景を設定できませんでした。もう一度お試しください。'],
        de: ['Hintergrundgalerie', 'Klicke auf einen Hintergrund, um ihn direkt anzuwenden.', 'Schließen', 'Galerie wird geladen…', 'Hintergrund wird angewendet…', 'Hintergrund konnte nicht geladen werden. Erneut versuchen.', 'Hintergrund konnte nicht angewendet werden. Erneut versuchen.'],
        zh: ['背景图库', '点击背景即可直接设置。', '关闭', '正在加载图库…', '正在设置背景…', '无法加载背景，请重试。', '无法设置背景，请重试。'],
        pl: ['Galeria teł', 'Kliknij tło, aby od razu je ustawić.', 'Zamknij', 'Wczytywanie galerii…', 'Ustawianie tła…', 'Nie udało się wczytać tła. Spróbuj ponownie.', 'Nie udało się ustawić tła. Spróbuj ponownie.'],
    };
    return function mount(launcher, container, { apply, setLabel = true, canSave, page }) {
        if (galleries.has(launcher)) return galleries.get(launcher);
        const upload = document.getElementById('btn-bg-upload');
        const t = i => (translations[currentLang] || translations.en)[i];
        const make = (tag, cls, parent) => {
            const node = document.createElement(tag);
            node.className = cls;
            parent?.append(node);
            return node;
        };
        const root = page?.element ?? make('dialog','preset-gallery',container);
        const dialog = page ? null : root;
        let heading, close;
        if (dialog) {
            const header = make('div','preset-gallery-header',dialog);
            heading = make('h2','preset-gallery-title',header);
            heading.id = 'preset-gallery-title';
            dialog.setAttribute('aria-labelledby',heading.id);
            close = make('button','preset-gallery-close',header);
            close.type = 'button'; close.textContent = '×';
            close.addEventListener('click',() => { if (!busy) dialog.close(); });
            dialog.addEventListener('cancel',event => { if (busy) event.preventDefault(); });
        }
        const intro = make('p','preset-gallery-intro',root);
        const status = make('p','preset-gallery-status',root);
        status.setAttribute('role','status');
        status.hidden = true;
        const grid = make('div','preset-gallery-grid',root);
        let loaded = false, loading = false, busy = false, message = null;
        const setStatus = index => {
            message = index;
            status.hidden = index === null;
            status.textContent = index === null ? '' : t(index);
        };
        function updateLabels() {
            if (setLabel) launcher.textContent = t(0);
            intro.textContent = t(1);
            if (dialog) {
                heading.textContent = t(0);
                close.setAttribute('aria-label',t(2)); close.title = t(2);
            }
            setStatus(message);
        }
        function canChoose() { return !busy && !upload.disabled && canSave() && !power.paused; }
        async function choose(url) {
            if (!canChoose()) return;
            busy = true;
            if (close) close.disabled = true;
            setStatus(4);
            root.setAttribute('aria-busy','true');
            try {
                if (await apply(url)) {
                    setStatus(null);
                    if (page) page.onApplied();
                    else dialog.close();
                } else {
                    setStatus(6);
                }
            } catch (error) {
                console.warn('[Preset backgrounds]',error);
                setStatus(5);
            } finally {
                busy = false;
                if (close) close.disabled = false;
                root.removeAttribute('aria-busy');
                syncDisabled();
            }
        }
        function addCard(name, preview, url) {
            const card = make('button','preset-gallery-card',grid);
            card.type = 'button';
            card.setAttribute('aria-label',name);
            card.append(preview);
            card.addEventListener('click',() => void choose(url));
        }
        async function loadCatalog() {
            if (loading || loaded) return;
            loading = true;
            setStatus(3);
            try {
                const entries = await globalThis.VipSettings.loadBackgroundCatalog();
                grid.replaceChildren();
                for (const entry of entries) {
                    const img = make('img','preset-gallery-preview');
                    img.alt = '';
                    img.width = 512; img.height = 288;
                    img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
                    img.addEventListener('error', () => { img.src = entry.url; }, { once: true });
                    img.src = entry.thumbnail;
                    addCard(entry.name,img,entry.url);
                }
                loaded = true;
                setStatus(null);
            } catch (error) {
                console.warn('[Preset backgrounds]',error);
                setStatus(5);
            } finally { loading = false; }
        }
        function show() {
            if (!canChoose() || dialog?.open) return;
            if (page) return page.open();
            dialog.showModal();
            void loadCatalog();
        }
        launcher.addEventListener('click',show);
        const syncDisabled = () => { launcher.disabled = busy || upload.disabled || !canSave() || power.paused; };
        const disabledObserver = new MutationObserver(syncDisabled);
        disabledObserver.observe(upload,{attributes:true,attributeFilter:['disabled']});
        document.addEventListener('vip-saving-changed', syncDisabled);
        new MutationObserver(() => { syncDisabled(); updateLabels(); }).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
        new MutationObserver(syncDisabled).observe(document.body,{attributes:true,attributeFilter:['class']});
        syncDisabled(); updateLabels();
        const controller = {dialog,show,updateLabels,loadCatalog,get busy(){return busy;}};
        galleries.set(launcher,controller);
        return controller;
    };
})();
