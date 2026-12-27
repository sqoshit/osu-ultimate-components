(() => {
    'use strict';

    if (globalThis.VipInventory) return;
    const copy = {
        en: {
            title: 'My inventory', frames: 'Avatar frames', close: 'Close',
            loading: 'Loading your inventory…', retry: 'Retry',
            signIn: 'Sign in with osu!', signedOut: 'Sign in to Osu! ultimate to open your inventory.',
            failed: 'Could not load your inventory.', saveFailed: 'Could not save your frame.',
            empty: 'You don’t own any avatar frames yet.',
            offer: 'Choose one frame to keep. Your choice is permanent.',
            confirm: 'Keep forever and equip', saving: 'Saving…',
            equip: 'Equip', equipped: 'Equipped', remove: 'Remove frame', unavailable: 'Unavailable',
            kept: 'Frame saved to your inventory and equipped.', applied: 'Frame equipped.', removed: 'Frame removed.',
        },
        ua: {
            title: 'Мій інвентар', frames: 'Рамки аватара', close: 'Закрити',
            loading: 'Завантажуємо інвентар…', retry: 'Повторити',
            signIn: 'Увійти через osu!', signedOut: 'Увійди в Osu! ultimate, щоб відкрити інвентар.',
            failed: 'Не вдалося завантажити інвентар.', saveFailed: 'Не вдалося зберегти рамку.',
            empty: 'У тебе ще немає рамок аватара.',
            offer: 'Обери одну рамку. Вона залишиться в інвентарі назавжди.',
            confirm: 'Забрати назавжди й застосувати', saving: 'Зберігаємо…',
            equip: 'Застосувати', equipped: 'Застосовано', remove: 'Зняти рамку', unavailable: 'Недоступна',
            kept: 'Рамку збережено в інвентарі й застосовано.', applied: 'Рамку застосовано.', removed: 'Рамку знято.',
        },
    };
    let current;

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function button(label, action, modifier = '') {
        const node = element('button', `vip-inventory__button ${modifier}`, label);
        node.type = 'button';
        node.addEventListener('click', action);
        return node;
    }

    function request(server, path, body) {
        const options = { credentials: 'include', cache: 'no-store' };
        if (body) Object.assign(options, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        return new Promise(resolve => {
            chrome.runtime.sendMessage({ action: 'proxyFetchJSON', url: server + path, options }, response => {
                resolve(chrome.runtime.lastError ? null : response);
            });
        }).catch(() => null);
    }

    function close() {
        current?.close();
        current?.remove();
        current = null;
    }

    function open({ lang, server, launcher, fitAvatar, onEquipped, onRewardClaimed }) {
        close();
        const t = copy[lang] || copy.en;
        const dialog = element('dialog', 'vip-inventory');
        dialog.id = 'vip-inventory-dialog';
        current = dialog;
        const header = element('header', 'vip-inventory__header');
        const title = element('h2', '', t.title);
        title.id = 'vip-inventory-title';
        dialog.setAttribute('aria-labelledby', title.id);
        const dismiss = button('×', () => dialog.close(), 'vip-inventory__close');
        dismiss.setAttribute('aria-label', t.close);
        dismiss.autofocus = true;
        header.append(title, dismiss);
        const offer = element('section', 'vip-inventory__offer');
        const owned = element('section', 'vip-inventory__owned');
        const status = element('p', 'vip-inventory__status');
        status.setAttribute('role', 'status');
        dialog.append(header, offer, owned, status);
        document.body.append(dialog);
        dialog.addEventListener('close', () => {
            dialog.remove();
            if (current !== dialog) return;
            current = null;
            if (launcher.isConnected) launcher.focus();
        });
        dialog.showModal();

        let inventory, catalog, choice, busy = false;
        const isOpen = () => current === dialog && dialog.open;
        const asset = value => {
            if (!value) return '';
            try {
                const url = new URL(value, server);
                return url.protocol === 'https:' ? url.href : '';
            } catch (_) {
                return '';
            }
        };

        function preview(frame) {
            const wrap = element('span', 'vip-inventory__preview');
            const avatar = element('img', 'vip-inventory__avatar');
            avatar.src = `https://a.ppy.sh/${encodeURIComponent(inventory.user_id)}`;
            avatar.alt = '';
            wrap.append(avatar);
            const frameUrl = asset(frame.image_url);
            if (frameUrl) {
                const overlay = element('img', 'vip-inventory__overlay');
                overlay.alt = '';
                fitAvatar(avatar, frameUrl, 100);
                overlay.addEventListener('error', () => {
                    fitAvatar(avatar, '');
                    overlay.remove();
                }, { once: true });
                overlay.src = frameUrl;
                wrap.append(overlay);
            }
            return wrap;
        }

        function render() {
            const frames = new Map(catalog.data.map(frame => [frame.key, frame]));
            const event = catalog.events.find(entry => entry.active && !entry.claimed_key);
            const options = (event?.frame_keys || []).filter(key => key !== 'new_year2027_snowfall').map(key => frames.get(key))
                .filter(frame => frame && !frame.placeholder && frame.can_use).slice(0, 3);
            offer.replaceChildren();
            offer.hidden = !options.length;
            if (options.length) {
                const choices = element('div', 'vip-inventory__grid');
                const confirm = button(busy ? t.saving : t.confirm, () => void save(choice, true), 'vip-inventory__confirm');
                confirm.disabled = busy || !options.includes(choice);
                for (const frame of options) {
                    const tile = button('', () => {
                        choice = frame;
                        confirm.disabled = false;
                        for (const control of choices.children) control.setAttribute('aria-pressed', String(control === tile));
                    }, 'vip-inventory__tile');
                    tile.setAttribute('aria-pressed', String(choice === frame));
                    tile.disabled = busy;
                    tile.append(preview(frame), element('span', '', frame.name));
                    choices.append(tile);
                }
                offer.append(element('h3', '', event.title), element('p', '', t.offer), choices, confirm);
            }

            const ownedFrames = new Map();
            for (const item of inventory.items) {
                if (item.category === 'avatar_frame') {
                    ownedFrames.set(item.item_id, frames.get(item.item_id) || {
                        key: item.item_id, name: item.name, image_url: item.preview_url || item.asset_url,
                    });
                }
            }
            for (const frame of frames.values()) {
                if (frame.owned && !ownedFrames.has(frame.key)) ownedFrames.set(frame.key, frame);
            }
            owned.replaceChildren(element('h3', '', t.frames));
            if (!ownedFrames.size) owned.append(element('p', 'vip-inventory__empty', t.empty));
            const equipped = inventory.equipped?.avatar_frame?.item_id;
            if (ownedFrames.size) {
                const grid = element('div', 'vip-inventory__grid');
                for (const frame of ownedFrames.values()) {
                    const card = element('div', 'vip-inventory__card');
                    const label = frame.key === equipped ? t.equipped : frame.can_use ? t.equip : t.unavailable;
                    const equip = button(label, () => void save(frame, false));
                    equip.disabled = busy || frame.key === equipped || !frame.can_use;
                    card.append(preview(frame), element('span', '', frame.name), equip);
                    grid.append(card);
                }
                owned.append(grid);
            }
            if (equipped) {
                const remove = button(t.remove, () => void save(null, false), 'vip-inventory__remove');
                remove.disabled = busy;
                owned.append(remove);
            }
        }

        async function load({ refresh = false } = {}) {
            if (!refresh) {
                owned.replaceChildren();
                status.textContent = t.loading;
            }
            const [items, frames] = await Promise.all([request(server, '/api/inventory'), request(server, '/api/frames')]);
            if (!isOpen()) return false;
            if (items?.httpOk && items.data.status === 'success' && Array.isArray(items.data.items)
                && frames?.httpOk && Array.isArray(frames.data.data) && Array.isArray(frames.data.events)) {
                inventory = items.data;
                const selectedKey = choice?.key;
                catalog = frames.data;
                const claimedEvent = catalog.events.find(event => event.active && event.claimed_key);
                if (claimedEvent) onRewardClaimed?.(String(inventory.user_id), claimedEvent.event_id);
                choice = catalog.data.find(frame => frame.key === selectedKey) || null;
                if (!refresh) status.textContent = '';
                render();
                return true;
            }
            if (refresh) return false;
            if (items?.httpStatus === 401) {
                const login = element('a', 'vip-inventory__button', t.signIn);
                login.href = server + '/login';
                login.target = '_blank';
                login.rel = 'noopener';
                status.textContent = t.signedOut;
                owned.append(login, button(t.retry, () => void load()));
            } else {
                status.textContent = t.failed;
                owned.append(button(t.retry, () => void load()));
            }
            return false;
        }

        async function save(frame, claim) {
            if (busy || (claim && !frame)) return;
            busy = true;
            render();
            status.textContent = t.saving;
            const userId = String(inventory.user_id);
            const response = await request(server, '/set_bg', { border: frame?.key || '', event_choice: claim });
            const saved = response?.httpOk && response.data.status === 'ok';
            if (saved) {
                if (claim) onRewardClaimed?.(userId, frame.event_id);
                onEquipped(userId, frame);
            }
            if (!isOpen()) return;
            if (saved) {
                inventory.equipped ||= {};
                if (frame) inventory.equipped.avatar_frame = { item_id: frame.key };
                else delete inventory.equipped.avatar_frame;
                if (claim) {
                    frame.owned = true;
                    const event = catalog.events.find(entry => entry.event_id === frame.event_id);
                    if (event) event.claimed_key = frame.key;
                }
            }
            // Reconcile if another tab claimed the offer or the response was lost.
            const refreshed = !saved && await load({ refresh: true });
            if (!isOpen()) return;
            const recovered = refreshed && String(inventory.user_id) === userId && (claim
                ? catalog.events.some(event => event.event_id === frame.event_id && event.claimed_key === frame.key)
                : (inventory.equipped?.avatar_frame?.item_id || '') === (frame?.key || ''));
            if (recovered && (inventory.equipped?.avatar_frame?.item_id || '') === (frame?.key || '')) {
                onEquipped(userId, frame);
            }
            busy = false;
            render();
            status.textContent = saved || recovered
                ? (claim ? t.kept : frame ? t.applied : t.removed) : t.saveFailed;
            if (document.activeElement === document.body) dismiss.focus();
        }

        offer.hidden = true;
        void load();
    }

    globalThis.VipInventory = Object.freeze({ open, close });
})();
