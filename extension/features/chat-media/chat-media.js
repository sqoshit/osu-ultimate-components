(() => {
    if (globalThis.VipChatMedia) return;
    const policy = globalThis.VipChatMediaPolicy;
    const contentSelector = '.chat-message-item__entry > .osu-md';
    const composerSelector = '.chat-input textarea.chat-input__box';
    const ownedSelector = '.vip-chat-media-preview, .vip-chat-media-tools';
    const messages = new Set();
    let previews = new WeakMap();
    let observer = null;
    let intersection = null;
    let body = null;
    let frame = 0;
    let composer = null;
    let channel = null;
    let channelEpoch = 0;
    let uploading = false;
    let pendingUrl = '';
    let statusKey = '';
    let readyStatusTimer = 0;

    const setStatus = key => {
        clearTimeout(readyStatusTimer);
        readyStatusTimer = 0;
        statusKey = key;
        if (key === 'ready') {
            readyStatusTimer = setTimeout(() => {
                setStatus('');
                syncComposerControls();
            }, 3000);
        }
    };

    const labels = {
        en: {
            attach: 'Upload image to Catbox (public link)', uploading: 'Uploading to Catbox…',
            ready: 'Link added to your draft.', failed: 'Catbox upload failed. Try again.',
            unconfirmed: 'Catbox returned a link to a missing file. No link was added.',
            connection: 'Could not connect to Catbox. Try again.',
            invalid: 'Choose a PNG, JPEG, GIF or WebP image up to 8 MB and 4096 px.',
            busy: 'An upload is in progress. Try again in a moment.',
            pending: 'Link ready. Choose where to add it.',
            full: 'Make room in the draft to add the link.',
            insert: 'Add uploaded link', preview: 'Show image from', loading: 'Loading image…',
            unavailable: 'Image unavailable', image: 'Image from',
        },
        ua: {
            attach: 'Завантажити зображення на Catbox (публічне посилання)', uploading: 'Завантаження на Catbox…',
            ready: 'Посилання додано до чернетки.', failed: 'Не вдалося завантажити на Catbox. Спробуй ще раз.',
            unconfirmed: 'Catbox видав посилання на відсутній файл. Чернетку не змінено.',
            connection: 'Не вдалося підключитися до Catbox. Спробуй ще раз.',
            invalid: 'Обери PNG, JPEG, GIF або WebP до 8 МБ і 4096 пікселів.',
            busy: 'Завантаження вже триває. Спробуй за мить.',
            pending: 'Посилання готове. Обери, куди його додати.',
            full: 'Звільни місце в чернетці для посилання.',
            insert: 'Додати завантажене посилання', preview: 'Показати зображення з', loading: 'Завантаження зображення…',
            unavailable: 'Зображення недоступне', image: 'Зображення з',
        },
    };
    const label = key => {
        let lang;
        try { lang = globalThis.VipSettings?.normalizeLanguage(localStorage.getItem('osu_custom_bg_lang')); } catch (_) {}
        return (labels[lang] || labels.en)[key];
    };

    const channelIdentity = () => ({
        url: location.href,
        selected: document.querySelector('.chat-conversation-list-item--selected'),
    });
    const refreshChannel = () => {
        const next = channelIdentity();
        if (next.url === channel?.url && next.selected === channel.selected) return;
        channel = next;
        channelEpoch++;
        if (!uploading && !pendingUrl) setStatus('');
    };

    const createButton = (text, className) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.textContent = text;
        return button;
    };

    const syncComposerControls = () => {
        if (!composer) return;
        if (statusKey === 'ready' && !composer.field.value.trim()) setStatus('');
        const disabled = uploading || composer.field.disabled;
        composer.attach.disabled = disabled;
        composer.insert.disabled = disabled;
        composer.insert.hidden = !pendingUrl;
        const text = statusKey ? label(statusKey) : '';
        if (composer.status.textContent !== text) composer.status.textContent = text;
    };

    const insertPending = () => {
        const field = composer?.field;
        if (!field?.isConnected || field.disabled || !pendingUrl || !policy.route.test(location.pathname)) return;
        const separator = field.value && !/\s$/.test(field.value) ? ' ' : '';
        const value = field.value + separator + pendingUrl;
        if (field.maxLength >= 0 && value.length > field.maxLength) {
            setStatus('full');
        } else {
            const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
            setter.call(field, value);
            field.dispatchEvent(new Event('input', { bubbles: true }));
            pendingUrl = '';
            setStatus('ready');
        }
        syncComposerControls();
    };

    const encodeFile = file => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
        reader.onerror = reject;
        reader.onabort = reject;
        reader.readAsDataURL(file);
    });

    const upload = async (file, origin, chooserEpoch) => {
        if (uploading || !file || composer !== origin || origin.field.disabled) return;
        if (!file.size || file.size > policy.maxBytes) {
            setStatus('invalid');
            syncComposerControls();
            return;
        }
        refreshChannel();
        const epoch = chooserEpoch ?? channelEpoch;
        uploading = true;
        setStatus('uploading');
        syncComposerControls();
        try {
            const base64 = await encodeFile(file);
            // If the user left the chat while reading the local file, do not
            // transfer it. A file already uploading may finish in the background.
            if (!policy.route.test(location.pathname) || !body?.isConnected) {
                setStatus('');
                return;
            }
            const response = await new Promise((resolve, reject) => {
                chrome.runtime.sendMessage({ action: 'uploadChatImage', base64 }, result => {
                    const error = chrome.runtime.lastError;
                    if (error) reject(new Error(error.message));
                    else resolve(result);
                });
            });
            const url = response?.success && policy.imageUrl(response.url);
            if (policy.isCatboxImage(url)) {
                pendingUrl = url.href;
                refreshChannel();
                setStatus('pending');
                if (composer === origin && channelEpoch === epoch) insertPending();
            } else {
                const failureLabels = { file: 'invalid', busy: 'busy', unconfirmed: 'unconfirmed', connection: 'connection' };
                setStatus(Object.hasOwn(failureLabels, response?.error) ? failureLabels[response.error] : 'failed');
            }
        } catch (_) {
            setStatus('failed');
        } finally {
            uploading = false;
            syncComposerControls();
        }
    };

    const mountComposer = () => {
        const field = body?.querySelector(composerSelector);
        if (field === composer?.field && composer?.container.isConnected) {
            syncComposerControls();
            return;
        }
        composer?.container.remove();
        composer = null;
        channelEpoch++;
        if (!field) return;

        const container = document.createElement('div');
        container.className = 'vip-chat-media-tools';
        const attach = createButton('', 'vip-chat-media-attach');
        const icon = document.createElement('span');
        icon.className = 'vip-chat-media-plus';
        icon.setAttribute('aria-hidden', 'true');
        attach.append(icon);
        attach.title = label('attach');
        attach.setAttribute('aria-label', attach.title);
        // Keep the picker out of the page DOM so website scripts cannot
        // inspect the selected File or fire events on the picker.
        const file = document.createElement('input');
        file.type = 'file';
        file.accept = Object.values(policy.types).join(',');
        const status = document.createElement('span');
        status.className = 'vip-chat-media-status';
        status.setAttribute('role', 'status');
        const insert = createButton(label('insert'), 'vip-chat-media-insert');
        const state = { field, container, attach, status, insert };
        let chooserEpoch;
        attach.addEventListener('click', event => {
            if (!event.isTrusted) return;
            refreshChannel();
            chooserEpoch = channelEpoch;
            file.click();
        });
        file.addEventListener('change', event => {
            const selected = file.files?.[0];
            file.value = '';
            if (event.isTrusted) void upload(selected, state, chooserEpoch);
            chooserEpoch = undefined;
        });
        insert.addEventListener('click', event => { if (event.isTrusted) insertPending(); });
        container.append(attach, status, insert);
        field.closest('.chat-input__box-container')?.before(container);
        composer = state;
        syncComposerControls();
    };

    const findImageUrls = content => {
        const urls = new Map();
        const add = value => {
            const url = policy.imageUrl(value);
            if (url) urls.set(url.href, url);
        };
        for (const link of content.querySelectorAll('a[href]')) {
            add(link.getAttribute('href'));
            if (urls.size === 2) return [...urls.values()];
        }
        const textNodes = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        for (let node; (node = textNodes.nextNode());) {
            if (node.parentElement.closest('a, code, pre')) continue;
            for (const match of node.data.matchAll(/(?:^|[\s(<\[])(https:\/\/[^\s<>\x22\x27]+)/gi)) {
                // Native anchors carry exact URLs. Only trim conventional
                // sentence punctuation for the plain-text fallback.
                add(match[1].replace(/[.,!?;:\])}]+$/, ''));
                if (urls.size === 2) return [...urls.values()];
            }
        }
        return [...urls.values()];
    };

    const nearBottom = view => view && view.scrollHeight - view.clientHeight - view.scrollTop <= 24;
    const loadImage = (slot, url) => {
        if (!slot.isConnected || !slot.firstElementChild?.matches('button') || !policy.route.test(location.pathname)) return;
        intersection?.unobserve(slot);
        slot.textContent = label('loading');
        const image = new Image();
        image.alt = label('image') + ' ' + url.hostname;
        image.referrerPolicy = 'no-referrer';
        image.decoding = 'async';
        image.addEventListener('load', () => {
            if (!slot.isConnected) return;
            const view = slot.closest('.chat-conversation');
            const follow = nearBottom(view);
            const link = document.createElement('a');
            link.href = url.href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.append(image);
            slot.replaceChildren(link);
            if (follow) view.scrollTop = view.scrollHeight;
        }, { once: true });
        image.addEventListener('error', () => { slot.textContent = label('unavailable'); }, { once: true });
        image.src = url.href;
    };

    const renderMessage = content => {
        if (!body.contains(content) || !content.closest('.chat-conversation')) return;
        const urls = findImageUrls(content);
        const key = urls.map(url => url.href).join('\n');
        const old = previews.get(content);
        if (old?.key === key && old.container.isConnected) return;
        if (old) {
            for (const slot of old.container.children) intersection?.unobserve(slot);
            old.container.remove();
            previews.delete(content);
        }
        if (!urls.length) return;

        const container = document.createElement('div');
        container.className = 'vip-chat-media-preview';
        const automatic = [];
        for (const url of urls) {
            const slot = document.createElement('div');
            slot.className = 'vip-chat-media-slot';
            const button = createButton(label('preview') + ' ' + url.hostname, 'vip-chat-media-reveal');
            button.addEventListener('click', event => { if (event.isTrusted) loadImage(slot, url); });
            slot.append(button);
            container.append(slot);
            if (policy.isCatboxImage(url) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                automatic.push([slot, url]);
            }
        }
        content.closest('.chat-message-item').append(container);
        previews.set(content, { key, container });
        for (const [slot, url] of automatic) if (intersection) {
            slotUrls.set(slot, url);
            intersection.observe(slot);
        }
    };

    const slotUrls = new WeakMap();
    const collect = node => {
        const element = node.nodeType === 1 ? node : node.parentElement;
        if (!element || element.closest(ownedSelector)) return;
        const content = element.closest(contentSelector);
        if (content) messages.add(content);
        if (element === node) {
            for (const match of element.querySelectorAll(contentSelector)) messages.add(match);
        }
    };

    const schedule = () => {
        if (frame || !body) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            if (!policy.route.test(location.pathname)) { stop(); return; }
            refreshChannel();
            mountComposer();
            const view = messages.size && body.querySelector('.chat-conversation');
            const follow = nearBottom(view);
            for (const content of messages) renderMessage(content);
            messages.clear();
            if (follow) view.scrollTop = view.scrollHeight;
        });
    };

    const mutationsChanged = mutations => {
        let relevant = false;
        for (const mutation of mutations) {
            const target = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
            if (!target || target.closest(ownedSelector)) continue;
            if (mutation.type === 'attributes' && !target.matches('.chat-conversation-list-item, ' + composerSelector + ', .chat-message-item__entry a')) continue;
            const content = target.closest(contentSelector);
            if (content) messages.add(content);
            for (const node of mutation.addedNodes) collect(node);
            for (const node of mutation.removedNodes) {
                if (node.nodeType !== 1) continue;
                const disposed = node.matches('.vip-chat-media-slot') ? [node] : node.querySelectorAll('.vip-chat-media-slot');
                for (const slot of disposed) if (!slot.isConnected) intersection?.unobserve(slot);
                if (node.matches(contentSelector)) {
                    const previous = previews.get(node);
                    previous?.container.remove();
                    previews.delete(node);
                }
            }
            relevant ||= !!content || target.matches('.chat-conversation-list-item, .chat-input, ' + composerSelector)
                || [...mutation.addedNodes, ...mutation.removedNodes].some(node => node.nodeType === 1 && !node.matches(ownedSelector));
        }
        if (relevant || messages.size) schedule();
    };

    const stop = () => {
        if (statusKey === 'ready') setStatus('');
        observer?.disconnect();
        intersection?.disconnect();
        observer = intersection = null;
        cancelAnimationFrame(frame);
        frame = 0;
        messages.clear();
        body?.querySelectorAll(ownedSelector).forEach(node => node.remove());
        body = composer = channel = null;
        channelEpoch++;
        previews = new WeakMap();
    };

    const sync = () => {
        if (!policy.route.test(location.pathname)) { if (body) stop(); return; }
        if (document.body === body) { refreshChannel(); schedule(); return; }
        stop();
        body = document.body;
        if (!body) return;
        intersection = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (entry.isIntersecting && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    const url = slotUrls.get(entry.target);
                    if (url) loadImage(entry.target, url);
                }
            }
        }) : null;
        observer = new MutationObserver(mutationsChanged);
        observer.observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled', 'href'] });
        collect(body);
        schedule();
    };

    document.addEventListener('turbo:before-cache', stop);
    document.addEventListener('turbo:load', sync);
    document.addEventListener('input', event => {
        if (statusKey === 'ready' && event.target === composer?.field) syncComposerControls();
    });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    window.addEventListener('popstate', sync);
    window.navigation?.addEventListener('currententrychange', sync);
    globalThis.VipChatMedia = Object.freeze({ sync });
})();
