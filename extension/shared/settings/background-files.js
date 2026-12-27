import { account } from './session.js';
import { translations, currentLang, localizeMessage } from './strings.js';
import { CATBOX_MAX_BYTES, LOCAL_IMAGE_MAX_BYTES, uploadImageBySize, uploadToCatbox } from './uploads.js';
const LOCAL_BG_STORAGE_KEY = "vipLocalBackground";
const LOCAL_BG_ENABLED_STORAGE_KEY = "vipLocalBackgroundEnabled";
const _bgUploadEls = () => ({
    btn: document.getElementById('btn-bg-upload'),
    file: document.getElementById('bg-file-input'),
    drop: document.getElementById('bg-url-wrap'),
    status: document.getElementById('bg-upload-status'),
    url: document.getElementById('input-url'),
});

const setBgUploadStatus = (text, kind /* 'progress'|'success'|'error'|null */) => {
    const { status } = _bgUploadEls();
    if (!status) return;
    status.classList.remove('is-progress', 'is-success', 'is-error');
    if (!text) { status.hidden = true; status.textContent = ''; return; }
    status.hidden = false;
    status.textContent = localizeMessage(text);
    if (kind) status.classList.add(`is-${kind}`);
};
const _formatTpl = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? String(vars[k]) : ''));

const isDirectBgUrl = (url) => {
    if (!url) return false;
    let parsed;
    try {
        parsed = new URL(String(url));
    } catch (_) {
        return false;
    }

    if (!/^https?:$/i.test(parsed.protocol)) return false;

    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (
        host === 'x.com'
        || host === 'twitter.com'
        || host === 'mobile.twitter.com'
        || host.endsWith('.twitter.com')
    ) {
        return false;
    }

    return /\.(?:avif|gif|jpe?g|png|webp|mp4|webm)(?:$|[?#])/i.test(parsed.pathname + parsed.search);
};

const isVideoBgUrl = (url) => /\.(?:mp4|webm)(?:$|[?#])/i.test(url || '');

const getBgUrlValidationMessage = (url) => {
    const t = translations[currentLang] || translations.en;
    const trimmed = String(url || '').trim();
    if (!trimmed) return '';
    if (!isDirectBgUrl(trimmed)) return t.bgUrlInvalid || translations.en.bgUrlInvalid;
    if (isVideoBgUrl(trimmed) && !account.supporter) {
        return t.bgUploadErrVipOnly || translations.en.bgUploadErrVipOnly;
    }
    return '';
};

const validateBgUrlField = (showOk = false) => {
    const { url } = _bgUploadEls();
    if (!url) return true;
    const message = getBgUrlValidationMessage(url.value);
    if (message) {
        setBgUploadStatus(message, 'error');
        return false;
    }
    if (showOk) setBgUploadStatus(null, null);
    return true;
};

function pickFile(mode, picker) {
    picker.value = '';
    picker.click();
}

export function mountBackgroundFiles({ openBackgroundFilePicker = pickFile, notifyBackgroundEditor = () => {}, uploadHint }) {
    let localBackgroundState = null;
    let localBackgroundEnabled = false;
    const LOCAL_BG_MAX_SOURCE_BYTES = 32 * 1024 * 1024;
    const LOCAL_BG_MAX_WIDTH = 2560;
    const LOCAL_BG_MAX_HEIGHT = 1440;

    const getLocalBackgroundEls = () => ({
        card: document.getElementById('local-bg-card'),
        toggle: document.getElementById('toggle-local-bg'),
        picker: document.getElementById('local-bg-file-input'),
        choose: document.getElementById('btn-local-bg'),
        chooseLabel: document.getElementById('lbl-local-bg-choose'),
        clear: document.getElementById('btn-local-bg-clear'),
        preview: document.getElementById('local-bg-preview'),
        status: document.getElementById('local-bg-status'),
    });

    const formatLocalBgSize = (bytes) => {
        const value = Number(bytes) || 0;
        if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
        return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    };

    const setLocalBackgroundStatus = (text, kind = '') => {
        const { status } = getLocalBackgroundEls();
        if (!status) return;
        status.textContent = localizeMessage(text || '');
        status.classList.toggle('is-success', kind === 'success');
        status.classList.toggle('is-error', kind === 'error');
    };

    function updateLocalBackgroundUi(statusOverride = '', statusKind = '') {
        const t = translations[currentLang] || translations.en;
        const { card, toggle, chooseLabel, clear, preview, status } = getLocalBackgroundEls();
        const hasImage = !!(localBackgroundState && /^data:image\//i.test(localBackgroundState.dataUrl || ''));
        if (status) status.removeAttribute('title');
        if (toggle) {
            toggle.disabled = !hasImage;
            toggle.checked = hasImage && localBackgroundEnabled;
            toggle.title = t.localBgToggleTitle || translations.en.localBgToggleTitle;
            toggle.closest('label')?.setAttribute('title', toggle.title);
        }
        if (clear) {
            clear.disabled = !hasImage;
            clear.title = t.localBgClearTitle || translations.en.localBgClearTitle;
            clear.setAttribute('aria-label', clear.title);
        }
        if (chooseLabel) {
            chooseLabel.textContent = hasImage
                ? (t.localBgReplace || translations.en.localBgReplace)
                : (t.localBgChoose || translations.en.localBgChoose);
        }
        if (card) card.classList.toggle('is-active', hasImage && localBackgroundEnabled);
        if (preview) {
            preview.style.backgroundImage = hasImage ? `url("${localBackgroundState.dataUrl}")` : '';
            preview.textContent = hasImage ? '' : '▧';
        }
        if (statusOverride) {
            setLocalBackgroundStatus(statusOverride, statusKind);
        } else if (hasImage) {
            const name = String(localBackgroundState.name || 'background');
            const size = formatLocalBgSize(localBackgroundState.storedSize || localBackgroundState.size);
            setLocalBackgroundStatus(t.localBgSaved || translations.en.localBgSaved, 'success');
            if (status) status.title = `${name} · ${size}`;
        } else {
            setLocalBackgroundStatus(t.localBgEmpty || translations.en.localBgEmpty);
        }
    }

    const readBlobAsDataUrl = (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('file-read'));
        reader.readAsDataURL(blob);
    });

    const loadLocalBgImage = (file) => new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(image);
        };
        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('image-decode'));
        };
        image.src = objectUrl;
    });

    const validateLocalBackgroundFile = (file) => {
        const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
        if (!file || !allowedTypes.has(String(file.type || '').toLowerCase())) {
            const error = new Error('type');
            error.code = 'type';
            throw error;
        }
        if (file.size > LOCAL_BG_MAX_SOURCE_BYTES) {
            const error = new Error('size');
            error.code = 'size';
            throw error;
        }
    };

    const prepareLocalBackground = async (file) => {
        let storedBlob = file;
        // Preserve animated GIFs. Static images are resized and converted to WEBP
        // so the local-only background remains quick to load.
        if (file.type !== 'image/gif') {
            const image = await loadLocalBgImage(file);
            const scale = Math.min(
                1,
                LOCAL_BG_MAX_WIDTH / Math.max(1, image.naturalWidth),
                LOCAL_BG_MAX_HEIGHT / Math.max(1, image.naturalHeight)
            );
            const width = Math.max(1, Math.round(image.naturalWidth * scale));
            const height = Math.max(1, Math.round(image.naturalHeight * scale));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d', { alpha: false });
            if (!context) throw new Error('canvas');
            context.drawImage(image, 0, 0, width, height);
            const converted = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
            if (converted) storedBlob = converted;
        }

        return {
            dataUrl: await readBlobAsDataUrl(storedBlob),
            name: file.name || 'background',
            type: storedBlob.type || file.type,
            size: file.size,
            storedSize: storedBlob.size,
            updatedAt: Date.now(),
        };
    };

    const saveLocalBackgroundToStorage = (record) => new Promise((resolve, reject) => {
        chrome.storage.local.set({
            [LOCAL_BG_STORAGE_KEY]: record,
            [LOCAL_BG_ENABLED_STORAGE_KEY]: true,
        }, () => {
            const error = chrome.runtime.lastError;
            if (error) reject(new Error(error.message));
            else resolve();
        });
    });

    const initLocalBackgroundControls = () => {
        const { toggle, picker, choose, clear } = getLocalBackgroundEls();
        if (!toggle || !picker || !choose || !clear) return;

        chrome.storage.local.get([LOCAL_BG_STORAGE_KEY, LOCAL_BG_ENABLED_STORAGE_KEY], (stored) => {
            const safe = stored && typeof stored === 'object' ? stored : {};
            localBackgroundState = safe[LOCAL_BG_STORAGE_KEY] || null;
            localBackgroundEnabled = safe[LOCAL_BG_ENABLED_STORAGE_KEY] === true;
            updateLocalBackgroundUi();
        });

        choose.addEventListener('click', () => openBackgroundFilePicker('local', picker, choose, setLocalBackgroundStatus));
        picker.addEventListener('change', async () => {
            const t = translations[currentLang] || translations.en;
            const file = picker.files && picker.files[0];
            if (!file) return;
            choose.disabled = true;
            setLocalBackgroundStatus(t.localBgPreparing || translations.en.localBgPreparing);
            try {
                validateLocalBackgroundFile(file);
                const croppedFile = await openBgImageCropper(file, { mode: 'local' });
                if (!croppedFile) {
                    updateLocalBackgroundUi();
                    return;
                }
                const record = await prepareLocalBackground(croppedFile);
                await saveLocalBackgroundToStorage(record);
                localBackgroundState = record;
                localBackgroundEnabled = true;
                updateLocalBackgroundUi();
                notifyBackgroundEditor('background-editor-close');
            } catch (error) {
                const key = ({type:'localBgErrorType', size:'localBgErrorSize', decode:'bgCropErr'})[error?.code] || 'localBgErrorSave';
                setLocalBackgroundStatus(t[key] || translations.en[key], 'error');
            } finally {
                choose.disabled = false;
            }
        });
        toggle.addEventListener('change', () => {
            localBackgroundEnabled = toggle.checked && !!localBackgroundState;
            chrome.storage.local.set({ [LOCAL_BG_ENABLED_STORAGE_KEY]: localBackgroundEnabled });
            updateLocalBackgroundUi();
        });
        clear.addEventListener('click', () => {
            const t = translations[currentLang] || translations.en;
            localBackgroundState = null;
            localBackgroundEnabled = false;
            chrome.storage.local.remove([LOCAL_BG_STORAGE_KEY, LOCAL_BG_ENABLED_STORAGE_KEY], () => {
                updateLocalBackgroundUi(t.localBgRemoved || translations.en.localBgRemoved, 'success');
            });
        });
    };

    initLocalBackgroundControls();
    const BG_CROP_ASPECT = 16 / 9;
    const BG_CROP_MAX_WIDTH = 2560;
    const BG_CROP_MIN_WIDTH = 1920;
    const BG_CROP_JPEG_QUALITY = 0.95;

    const _bgCropEls = () => ({
        modal: document.getElementById('bg-crop-modal'),
        stage: document.getElementById('bg-crop-stage'),
        img: document.getElementById('bg-crop-image'),
        box: document.getElementById('bg-crop-box'),
        title: document.getElementById('lbl-bg-crop-title'),
        subtitle: document.getElementById('lbl-bg-crop-sub'),
        close: document.getElementById('btn-bg-crop-close'),
        cancel: document.getElementById('btn-bg-crop-cancel'),
        reset: document.getElementById('btn-bg-crop-reset'),
        apply: document.getElementById('btn-bg-crop-apply'),
    });

    const clampNumber = (value, min, max) => Math.max(min, Math.min(max, value));

    // Pick the output mime/extension. PNG-сорс лишаємо PNG (lossless — без JPEG-
    // артефактів на лініях/тексті), WebP лишаємо WebP, решту жмемо в JPEG.
    const pickCropOutput = (file) => {
        const mime = String(file?.type || '').toLowerCase();
        if (mime === 'image/png') return { mime: 'image/png', ext: 'png', quality: undefined };
        if (mime === 'image/webp') return { mime: 'image/webp', ext: 'webp', quality: BG_CROP_JPEG_QUALITY };
        return { mime: 'image/jpeg', ext: 'jpg', quality: BG_CROP_JPEG_QUALITY };
    };

    const makeCroppedFileName = (name, ext = 'jpg') => {
        const base = String(name || 'osu_bg')
            .replace(/\.[^.]+$/, '')
            .replace(/[^\w.-]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'osu_bg';
        return `${base}_cropped.${ext}`;
    };

    const buildCroppedBgFile = (file, img, imageRect, crop) => new Promise((resolve, reject) => {
        try {
            const out = pickCropOutput(file);
            const scaleX = img.naturalWidth / imageRect.w;
            const scaleY = img.naturalHeight / imageRect.h;
            const sx = clampNumber((crop.x - imageRect.x) * scaleX, 0, img.naturalWidth);
            const sy = clampNumber((crop.y - imageRect.y) * scaleY, 0, img.naturalHeight);
            const sw = clampNumber(crop.w * scaleX, 1, img.naturalWidth - sx);
            const sh = clampNumber(crop.h * scaleY, 1, img.naturalHeight - sy);
            // Output width: never below BG_CROP_MIN_WIDTH (so a small crop of a high-res
            // source still produces a usable HD-ish background instead of a tiny image
            // that the OS/osu! upscale with cheap GL filters), capped at BG_CROP_MAX_WIDTH.
            const targetW = Math.max(1, Math.round(clampNumber(sw, BG_CROP_MIN_WIDTH, BG_CROP_MAX_WIDTH)));
            const targetH = Math.max(1, Math.round(targetW / BG_CROP_ASPECT));
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const supportsAlpha = out.mime === 'image/png' || out.mime === 'image/webp';
            const ctx = canvas.getContext('2d', { alpha: supportsAlpha });
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            if (!supportsAlpha) {
                ctx.fillStyle = '#080812';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            // Multi-step downscale produces noticeably sharper results than a single
            // bilinear shrink when the source is much larger than the target. We halve
            // the dimensions repeatedly until we are within 2x of the target, then do
            // the final draw with high-quality smoothing.
            let drawSource = img;
            let curSx = sx;
            let curSy = sy;
            let curSw = sw;
            let curSh = sh;
            while (curSw > targetW * 2) {
                const nextW = Math.max(targetW, Math.floor(curSw / 2));
                const nextH = Math.max(targetH, Math.floor(curSh / 2));
                const tmp = document.createElement('canvas');
                tmp.width = nextW;
                tmp.height = nextH;
                const tctx = tmp.getContext('2d', { alpha: supportsAlpha });
                tctx.imageSmoothingEnabled = true;
                tctx.imageSmoothingQuality = 'high';
                tctx.drawImage(drawSource, curSx, curSy, curSw, curSh, 0, 0, nextW, nextH);
                drawSource = tmp;
                curSx = 0;
                curSy = 0;
                curSw = nextW;
                curSh = nextH;
            }
            ctx.drawImage(drawSource, curSx, curSy, curSw, curSh, 0, 0, canvas.width, canvas.height);
            const onBlob = (blob) => {
                if (!blob) {
                    reject(new Error('canvas export failed'));
                    return;
                }
                resolve(new File([blob], makeCroppedFileName(file.name, out.ext), {
                    type: out.mime,
                    lastModified: Date.now(),
                }));
            };
            if (out.quality === undefined) {
                canvas.toBlob(onBlob, out.mime);
            } else {
                canvas.toBlob(onBlob, out.mime, out.quality);
            }
        } catch (e) {
            reject(e);
        }
    });

    const openBgImageCropper = (file, options = {}) => new Promise((resolve, reject) => {
        const t = translations[currentLang] || translations.en;
        const isLocalMode = options.mode === 'local';
        const els = _bgCropEls();
        if (!els.modal || !els.stage || !els.img || !els.box || !els.apply) {
            resolve(null);
            return;
        }

        const objectUrl = URL.createObjectURL(file);
        const controller = new AbortController();
        const add = (el, type, fn, options = {}) => el && el.addEventListener(type, fn, { ...options, signal: controller.signal });
        let imageRect = null;
        let crop = null;
        let drag = null;
        let finished = false;
        const applyText = isLocalMode
            ? (t.localBgCropApply || translations.en.localBgCropApply)
            : t.bgCropApply;

        if (els.title) {
            els.title.textContent = isLocalMode
                ? (t.localBgCropTitle || translations.en.localBgCropTitle)
                : t.bgCropTitle;
        }
        if (els.subtitle) {
            els.subtitle.textContent = isLocalMode
                ? (t.localBgCropSub || translations.en.localBgCropSub)
                : t.bgCropSub;
        }
        els.apply.textContent = applyText;

        const finish = (result, error) => {
            if (finished) return;
            finished = true;
            controller.abort();
            URL.revokeObjectURL(objectUrl);
            els.img.onload = null;
            els.img.onerror = null;
            els.img.removeAttribute('src');
            els.modal.hidden = true;
            els.modal.setAttribute('aria-hidden', 'true');
            document.body.classList.remove('bg-crop-open');
            notifyBackgroundEditor('background-editor-crop', { active: false });
            if (error) reject(error);
            else resolve(result);
        };

        const measureImageRect = () => {
            const stageBox = els.stage.getBoundingClientRect();
            const imgBox = els.img.getBoundingClientRect();
            return {
                x: imgBox.left - stageBox.left,
                y: imgBox.top - stageBox.top,
                w: imgBox.width,
                h: imgBox.height,
                right: imgBox.left - stageBox.left + imgBox.width,
                bottom: imgBox.top - stageBox.top + imgBox.height,
            };
        };

        const renderCrop = () => {
            if (!crop) return;
            els.box.style.left = `${crop.x}px`;
            els.box.style.top = `${crop.y}px`;
            els.box.style.width = `${crop.w}px`;
            els.box.style.height = `${crop.h}px`;
        };

        const resetCrop = () => {
            imageRect = measureImageRect();
            if (!imageRect.w || !imageRect.h) return;
            // Start with the largest 16:9 crop that fits the image. A fixed 86% of
            // the image width over-zoomed portrait and unusually wide sources.
            const w = Math.min(imageRect.w, imageRect.h * BG_CROP_ASPECT) * 0.97;
            const h = w / BG_CROP_ASPECT;
            crop = {
                x: imageRect.x + (imageRect.w - w) / 2,
                y: imageRect.y + (imageRect.h - h) / 2,
                w,
                h,
            };
            renderCrop();
        };

        const pointFromEvent = (ev) => {
            const stageBox = els.stage.getBoundingClientRect();
            return {
                x: ev.clientX - stageBox.left,
                y: ev.clientY - stageBox.top,
            };
        };

        const sizeFromWidth = (width, maxW, maxH, minW) => {
            let w = clampNumber(width, minW, maxW);
            let h = w / BG_CROP_ASPECT;
            if (h > maxH) {
                h = maxH;
                w = h * BG_CROP_ASPECT;
            }
            w = clampNumber(w, Math.min(minW, maxW), maxW);
            h = w / BG_CROP_ASPECT;
            return { w, h };
        };

        const resizeCrop = (handle, point) => {
            const start = drag.startCrop;
            const minW = Math.min(140, imageRect.w * 0.55);
            let next = { ...start };
            if (handle === 'se') {
                const desiredW = Math.max(point.x - start.x, (point.y - start.y) * BG_CROP_ASPECT);
                const size = sizeFromWidth(desiredW, imageRect.right - start.x, imageRect.bottom - start.y, minW);
                next = { x: start.x, y: start.y, ...size };
            } else if (handle === 'sw') {
                const right = start.x + start.w;
                const desiredW = Math.max(right - point.x, (point.y - start.y) * BG_CROP_ASPECT);
                const size = sizeFromWidth(desiredW, right - imageRect.x, imageRect.bottom - start.y, minW);
                next = { x: right - size.w, y: start.y, ...size };
            } else if (handle === 'ne') {
                const bottom = start.y + start.h;
                const desiredW = Math.max(point.x - start.x, (bottom - point.y) * BG_CROP_ASPECT);
                const size = sizeFromWidth(desiredW, imageRect.right - start.x, bottom - imageRect.y, minW);
                next = { x: start.x, y: bottom - size.h, ...size };
            } else if (handle === 'nw') {
                const right = start.x + start.w;
                const bottom = start.y + start.h;
                const desiredW = Math.max(right - point.x, (bottom - point.y) * BG_CROP_ASPECT);
                const size = sizeFromWidth(desiredW, right - imageRect.x, bottom - imageRect.y, minW);
                next = { x: right - size.w, y: bottom - size.h, ...size };
            }
            next.x = clampNumber(next.x, imageRect.x, imageRect.right - next.w);
            next.y = clampNumber(next.y, imageRect.y, imageRect.bottom - next.h);
            crop = next;
            renderCrop();
        };

        const onPointerDown = (ev) => {
            if (!crop || !imageRect) return;
            ev.preventDefault();
            const handle = ev.target && ev.target.dataset ? ev.target.dataset.handle : '';
            const point = pointFromEvent(ev);
            drag = {
                handle: handle || 'move',
                startPoint: point,
                startCrop: { ...crop },
            };
            els.box.setPointerCapture?.(ev.pointerId);
        };

        const onPointerMove = (ev) => {
            if (!drag || !crop || !imageRect) return;
            ev.preventDefault();
            const point = pointFromEvent(ev);
            if (drag.handle === 'move') {
                const dx = point.x - drag.startPoint.x;
                const dy = point.y - drag.startPoint.y;
                crop = {
                    ...drag.startCrop,
                    x: clampNumber(drag.startCrop.x + dx, imageRect.x, imageRect.right - drag.startCrop.w),
                    y: clampNumber(drag.startCrop.y + dy, imageRect.y, imageRect.bottom - drag.startCrop.h),
                };
                renderCrop();
                return;
            }
            resizeCrop(drag.handle, point);
        };

        const onPointerUp = () => { drag = null; };

        add(els.box, 'pointerdown', onPointerDown);
        add(window, 'pointermove', onPointerMove);
        add(window, 'pointerup', onPointerUp);
        add(els.reset, 'click', resetCrop);
        add(els.cancel, 'click', () => finish(null));
        add(els.close, 'click', () => finish(null));
        add(document, 'keydown', (ev) => {
            if (ev.key === 'Escape') finish(null);
        });
        add(window, 'resize', resetCrop);
        add(els.apply, 'click', async () => {
            if (!crop || !imageRect) return;
            els.apply.disabled = true;
            els.apply.textContent = isLocalMode
                ? (t.localBgCropPreparing || translations.en.localBgCropPreparing)
                : t.bgCropLoading;
            if (!isLocalMode) setBgUploadStatus(t.bgCropLoading, 'progress');
            try {
                const croppedFile = await buildCroppedBgFile(file, els.img, imageRect, crop);
                finish(croppedFile);
            } catch (_) {
                els.apply.disabled = false;
                els.apply.textContent = applyText;
                if (isLocalMode) {
                    setLocalBackgroundStatus(t.bgCropErr || translations.en.bgCropErr, 'error');
                } else {
                    setBgUploadStatus(t.bgCropErr, 'error');
                }
            }
        });

        els.apply.disabled = true;
        els.modal.hidden = false;
        els.modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('bg-crop-open');
        notifyBackgroundEditor('background-editor-crop', { active: true });
        els.img.onload = () => {
            requestAnimationFrame(() => {
                resetCrop();
                els.apply.disabled = false;
            });
        };
        els.img.onerror = () => {
            if (isLocalMode) {
                const error = new Error('image-decode');
                error.code = 'decode';
                finish(null, error);
                return;
            }
            setBgUploadStatus(t.bgCropErr, 'error');
            finish(null);
        };
        els.img.src = objectUrl;
    });

    const handleBgFileUpload = async (file, options = {}) => {
        const t = translations[currentLang] || translations.en;
        const { btn, url } = _bgUploadEls();
        if (!file) return;

        const mime = (file.type || '').toLowerCase();
        const isImage = mime.startsWith('image/');
        const isVideo = mime.startsWith('video/');
        if (!isImage && !isVideo) {
            setBgUploadStatus(t.bgUploadErrType, 'error');
            return;
        }

        if (isVideo && !account.supporter) {
            setBgUploadStatus(t.bgUploadErrVipOnly || "❌ Video backgrounds are VIP-only!", 'error');
            return;
        }

        if (isImage && !options.skipCrop) {
            setBgUploadStatus(null, null);
            const croppedFile = await openBgImageCropper(file);
            if (!croppedFile) return;
            return handleBgFileUpload(croppedFile, { skipCrop: true });
        }

        if (file.size > CATBOX_MAX_BYTES) {
            setBgUploadStatus(t.bgUploadErrTooLarge, 'error');
            return;
        }

        if (btn) btn.disabled = true;
        setBgUploadStatus(_formatTpl(t.bgUploadingTpl, { pct: 0 }), 'progress');
        const onProgress = (frac) => {
            const pct = Math.max(0, Math.min(99, Math.round(frac * 100)));
            setBgUploadStatus(_formatTpl(t.bgUploadingTpl, { pct }), 'progress');
        };

        try {
            const finalUrl = isImage
                ? await uploadImageBySize(file, onProgress)
                : await uploadToCatbox(file, onProgress);
            url.value = finalUrl;
            url.dispatchEvent(new Event('input', { bubbles: true }));
            url.dispatchEvent(new Event('change', { bubbles: true }));
            setBgUploadStatus(uploadHint(), 'success');
        } catch (e) {
            const msg = (e && e.message) || 'unknown';
            if (msg === 'network' || msg === 'timeout') {
                setBgUploadStatus(t.bgUploadErrNet, 'error');
            } else if (isImage && file.size <= LOCAL_IMAGE_MAX_BYTES) {
                setBgUploadStatus(`Upload error: ${msg}`, 'error');
            } else {
                setBgUploadStatus(_formatTpl(t.bgUploadErrCatbox, { msg }), 'error');
            }
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    (() => {
        const { btn, file, drop, url } = _bgUploadEls();
        if (!file) return;
        const uploadPickedFile = (pickedFile) => {
            if (pickedFile) handleBgFileUpload(pickedFile);
        };
        if (url) {
            url.addEventListener('input', () => validateBgUrlField(true));
            url.addEventListener('change', () => validateBgUrlField(true));
            url.addEventListener('blur', () => validateBgUrlField(true));
        }
        if (btn) btn.addEventListener('click', () => openBackgroundFilePicker('online', file, btn, setBgUploadStatus));
        file.addEventListener('change', () => {
            const f = file.files && file.files[0];
            uploadPickedFile(f);
        });
        if (!drop) return;
        ['dragenter', 'dragover'].forEach(eventName => {
            drop.addEventListener(eventName, (ev) => {
                ev.preventDefault();
                drop.classList.add('is-dragover');
            });
        });
        ['dragleave', 'drop'].forEach(eventName => {
            drop.addEventListener(eventName, () => {
                drop.classList.remove('is-dragover');
            });
        });
        drop.addEventListener('drop', (ev) => {
            ev.preventDefault();
            const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
            uploadPickedFile(f);
        });
    })();
    return { updateLocalBackgroundUi, getLocalBackgroundEls };
}
export { isDirectBgUrl, isVideoBgUrl, validateBgUrlField, _bgUploadEls, setBgUploadStatus, _formatTpl };
