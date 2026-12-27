import { API_URL } from './session.js';
const LOCAL_IMAGE_MAX_BYTES = 10 * 1024 * 1024; // Images up to 10 MB go to our server.
const CATBOX_MAX_BYTES = 200 * 1024 * 1024;     // 200 MB (catbox anonymous limit)
// XHR-аплоад з прогрес-баром (fetch не дає progress events для request body).
const xhrUpload = (url, formData, onProgress) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    try {
        if (new URL(url).origin === new URL(API_URL).origin) xhr.withCredentials = true;
    } catch (_) {}
    if (xhr.upload && typeof onProgress === 'function') {
        xhr.upload.addEventListener('progress', (ev) => {
            if (ev.lengthComputable) onProgress(ev.loaded / ev.total);
        });
    }
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(new Error('timeout'));
    xhr.send(formData);
});

// Catbox.moe не повертає CORS-хедерів, але Chrome MV3 розширення з
// host_permissions=["https://catbox.moe/*"] обходить CORS-перевірку.
// Тому шлемо НАПРЯМУ з розширення — це швидше і не їсть нашу серверну ширину.
// (Бекендний проксі не працює бо catbox блокує всі data-center IP'шки 412 'Invalid uploader'.)
const uploadToCatbox = async (file, onProgress) => {
    const fd = new FormData();
    fd.append('reqtype', 'fileupload');
    fd.append('fileToUpload', file);
    const r = await xhrUpload('https://catbox.moe/user/api.php', fd, onProgress);
    const text = String(r.body || '').trim();
    if (r.status >= 200 && r.status < 300 && /^https?:\/\/\S+$/.test(text)) return text;
    throw new Error(text || `HTTP ${r.status}`);
};

const uploadToServerImage = async (file, onProgress) => {
    const fd = new FormData();
    fd.append('file', file);
    const r = await xhrUpload(`${API_URL}/upload_image`, fd, onProgress);
    let data = null;
    try { data = JSON.parse(r.body || '{}'); } catch (_) {}
    if (r.status >= 200 && r.status < 300 && data && data.status === 'ok' && data.url) {
        return data.url;
    }
    const detail = data && (data.detail || data.message || data.error);
    const err = new Error(detail || `HTTP ${r.status}`);
    err.status = r.status;
    throw err;
};

const isRecoverableServerUploadError = (err) => {
    const status = Number(err && err.status);
    // 507 is our server's explicit local-image quota response. The user has
    // already chosen an online upload, so continue with the configured public
    // host instead of surfacing an error that tells them to do the same.
    return status === 404 || status === 405 || status === 429 || status === 502 || status === 503 || status === 504 || status === 507
        || (err && (err.message === 'network' || err.message === 'timeout'));
};

const uploadImageBySize = async (file, onProgress) => {
    if (file.size <= LOCAL_IMAGE_MAX_BYTES) {
        try {
            return await uploadToServerImage(file, onProgress);
        } catch (e) {
            if (isRecoverableServerUploadError(e)) {
                return await uploadToCatbox(file, onProgress);
            }
            throw e;
        }
    }
    return await uploadToCatbox(file, onProgress);
};
export { CATBOX_MAX_BYTES, LOCAL_IMAGE_MAX_BYTES, uploadImageBySize, uploadToCatbox };
