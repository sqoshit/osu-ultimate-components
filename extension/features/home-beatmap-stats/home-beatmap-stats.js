(() => {
    'use strict';

    if (globalThis.VipHomeBeatmapStats) return;
    const modes = { osu: 'osu', taiko: 'taiko', fruits: 'catch', mania: 'mania' };
    const translations = {
        en: {
            title: 'Beatmaps & Mappers', favourites: 'Favourites', plays: 'Playcount', mappers: 'Mappers',
            today: 'Today', yesterday: 'Yesterday', loading: 'Loading rankings…', empty: 'No rankings for this day.',
            unavailable: 'Rankings unavailable', retry: 'Retry', more: 'Show more', less: 'Show less',
            full: 'Full rankings', cached: 'Cached results', difficulties: 'difficulties',
        },
        ua: {
            title: 'Бітмапи й мапери', favourites: 'Улюблені', plays: 'Кількість спроб', mappers: 'Мапери',
            today: 'Сьогодні', yesterday: 'Учора', loading: 'Завантаження рейтингу…', empty: 'За цей день рейтингів немає.',
            unavailable: 'Рейтинги недоступні', retry: 'Повторити', more: 'Показати більше', less: 'Показати менше',
            full: 'Повний рейтинг', cached: 'Збережені результати', difficulties: 'складностей',
        },
    };
    let board = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function button(label, handler) {
        const node = el('button', 'vip-home-stats__button', label);
        node.type = 'button';
        node.addEventListener('click', handler);
        return node;
    }

    function selectedMode(root) {
        const ruleset = root.querySelector('.js-popular-beatmapsets-ruleset.js-is-active')?.dataset.popularRuleset;
        return Object.hasOwn(modes, ruleset) ? modes[ruleset] : 'osu';
    }

    function rankingCard(state, row) {
        const isMapper = state.view === 'mappers';
        const link = el('a', 'user-home-beatmapset');
        link.title = row.title;
        link.href = isMapper ? `/users/${row.id}` : `/beatmapsets/${row.id}`;
        const image = el('img', 'vip-home-stats__image');
        image.src = isMapper ? `https://a.ppy.sh/${row.id}` : `https://assets.ppy.sh/beatmaps/${row.id}/covers/list.jpg`;
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.referrerPolicy = 'no-referrer';
        const meta = el('div', 'user-home-beatmapset__meta');
        meta.append(el('div', 'user-home-beatmapset__title u-ellipsis-overflow', row.title));
        const detail = isMapper ? `${state.number.format(Number(row.detail) || 0)} ${state.words.difficulties}` : row.detail;
        if (detail) meta.append(el('div', 'user-home-beatmapset__artist u-ellipsis-overflow', detail));
        const summary = el('div', 'user-home-beatmapset__creator vip-home-stats__summary');
        const playCount = el('span', 'user-home-beatmapset__playcount');
        playCount.setAttribute('aria-label', `${state.words.plays}: ${state.number.format(row.plays)}`);
        const icon = el('span', 'fas fa-play');
        icon.setAttribute('aria-hidden', 'true');
        playCount.append(icon, ` ${state.number.format(row.plays)}`);
        summary.append(playCount);
        meta.append(summary);
        const arrow = el('span', 'vip-home-stats__arrow fas fa-chevron-right');
        arrow.setAttribute('aria-hidden', 'true');
        link.append(image, meta, arrow);
        return link;
    }

    function render(state) {
        const { root, content, words, view, data } = state;
        const isNative = view === 'favourites';
        const pending = !isNative && Boolean(state.pending);
        for (const [key, control] of state.views) control.setAttribute('aria-pressed', String(key === view));
        for (const [key, control] of state.days) control.setAttribute('aria-pressed', String(key === state.day));
        root.classList.toggle('vip-home-stats-show', !isNative && (pending || Boolean(data)));
        if (state.title) state.title.data = isNative ? state.nativeTitle : ` ${words.title} `;
        state.dayBar.hidden = isNative || !state.showDays;
        content.hidden = isNative;
        content.setAttribute('aria-busy', String(pending));

        // Keep the existing cards and their images mounted during a day change.
        if (pending && state.renderedRanking?.view === view && state.renderedRanking.mode === state.mode) return;

        state.renderedRanking = !isNative && data ? { view, mode: state.mode } : null;
        content.replaceChildren();
        if (isNative) return;

        const status = el('div', 'vip-home-stats__status');
        status.setAttribute('role', 'status');
        if (pending) {
            status.textContent = words.loading;
            content.append(status);
            return;
        }
        if (!data) {
            status.append(words.unavailable, button(words.retry, () => update(state, true)));
            content.append(status);
            return;
        }

        const rows = data[view];
        if (rows.length) {
            const list = el('div', 'user-home__beatmapsets');
            const limit = state.expanded.has(view) ? 20 : 5;
            list.append(...rows.slice(0, limit).map(row => rankingCard(state, row)));
            content.append(list);
        } else {
            status.textContent = words.empty;
            content.append(status);
        }

        const footer = el('div', 'vip-home-stats__footer');
        if (rows.length > 5) {
            const toggle = el('a', 'vip-home-stats__more', state.expanded.has(view) ? words.less : words.more);
            toggle.href = '#';
            toggle.setAttribute('role', 'button');
            toggle.addEventListener('keydown', event => {
                if (event.key !== ' ') return;
                event.preventDefault();
                toggle.click();
            });
            toggle.addEventListener('click', event => {
                event.preventDefault();
                if (!state.expanded.delete(view)) state.expanded.add(view);
                render(state);
                content.querySelector('.vip-home-stats__more')?.focus({ preventScroll: true });
            });
            toggle.setAttribute('aria-expanded', String(state.expanded.has(view)));
            footer.append(toggle);
        }
        const site = new URL('https://stats.osuck.net/beatmaps');
        site.search = new URLSearchParams({ m: state.mode, d: data.date });
        site.hash = 'table';
        const link = el('a', 'vip-home-stats__source', words.full);
        link.href = site.href;
        link.title = 'stats.osuck.net';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        footer.append(link, el('span', 'vip-home-stats__credit', `${data.date} · stats.osuck.net`));
        if (data.stale) footer.append(el('span', 'vip-home-stats__credit', words.cached));
        content.append(footer);
    }

    function update(state, retry = false) {
        const mode = selectedMode(state.root);
        const key = `${mode}:${state.day}`;
        state.mode = mode;
        if (state.view !== 'favourites' && (key !== state.key || retry)) {
            const request = { action: 'vipHomeBeatmapStats', mode, day: state.day };
            state.key = key;
            state.data = null;
            state.pending = request;
            try {
                chrome.runtime.sendMessage(request, (reply) => {
                    const unavailable = chrome.runtime.lastError;
                    if (board !== state || state.pending !== request || !state.root.isConnected) return;
                    state.pending = null;
                    state.data = unavailable ? null : reply?.value ?? null;
                    render(state);
                });
            } catch (_) {
                state.pending = null;
            }
        }
        render(state);
    }

    function mount(root, header) {
        const local = globalThis.VipSettings?.normalizeLanguage(document.documentElement.lang);
        const words = translations[local] || translations.en;
        const title = Array.from(header.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.data.trim());
        // Turbo snapshots can contain a cloned panel without its event handlers.
        for (const stale of root.querySelectorAll('.vip-home-stats')) {
            if (title && stale.dataset.nativeTitle) title.data = stale.dataset.nativeTitle;
            stale.remove();
        }
        root.classList.remove('vip-home-stats-show');
        const shell = el('div', 'vip-home-stats');
        if (title) shell.dataset.nativeTitle = title.data;
        const tabs = el('div', 'vip-home-stats__controls');
        const dayBar = el('div', 'vip-home-stats__controls');
        const content = el('div', 'vip-home-stats__content');
        const state = { root, shell, content, dayBar, words, title, nativeTitle: title?.data,
            number: new Intl.NumberFormat(local === 'ua' ? 'uk-UA' : document.documentElement.lang || 'en'),
            view: 'plays', day: 'yesterday', expanded: new Set(), views: new Map(), days: new Map() };
        shell.append(tabs, dayBar, content);
        for (const name of ['favourites', 'plays', 'mappers']) {
            const control = button(words[name], () => {
                state.view = name;
                update(state);
            });
            state.views.set(name, control);
            tabs.append(control);
        }
        for (const day of ['yesterday', 'today']) {
            const control = button(words[day], () => {
                if (state.day === day) return;
                state.day = day;
                update(state);
            });
            state.days.set(day, control);
            dayBar.append(control);
        }
        state.rulesetObserver = new MutationObserver(() => {
            if (board === state && state.mode !== selectedMode(root)) update(state);
        });
        for (const mode of root.querySelectorAll('.js-popular-beatmapsets-ruleset')) {
            state.rulesetObserver.observe(mode, { attributes: true, attributeFilter: ['class'] });
        }
        header.after(shell);
        return state;
    }

    function sync(enabled, showDays = true) {
        const root = enabled ? document.querySelector('.js-popular-beatmapsets') : null;
        if (board?.root === root && root.contains(board.shell)) {
            if (board.showDays !== showDays) {
                board.showDays = showDays;
                board.dayBar.hidden = !showDays || board.view === 'favourites';
            }
            return;
        }
        if (board) {
            if (board.title) board.title.data = board.nativeTitle;
            board.rulesetObserver.disconnect();
            board.root.classList.remove('vip-home-stats-show');
            board.shell.remove();
            board = null;
        }
        const header = root?.querySelector('.user-home__beatmap-list-header');
        if (header) {
            board = mount(root, header);
            board.showDays = showDays;
            update(board);
        }
    }

    // Cache the native panel so navigation never restores a second set of tabs.
    document.addEventListener('turbo:before-cache', () => sync(false));
    globalThis.VipHomeBeatmapStats = Object.freeze({ sync });
})();
