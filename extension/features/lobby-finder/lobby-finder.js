(() => {
    'use strict';

    if (globalThis.VipLobbyFinder) return;

    const translations = {
        en: {
            title: 'lobby finder', user: 'User lobbies', all: 'All lobbies',
            matchId: 'Match ID', name: 'Lobby name', started: 'Created', state: 'Status',
            userHelp: 'Public osu!lazer rooms and matches with recorded participation by this player. osu!lazer history can include attempts without a leaderboard result.',
            allHelp: 'Search the archive of public classic multiplayer matches by name.',
            player: 'Player username or osu! ID', client: 'Client', team: 'Team format', score: 'Scoring', mod: 'Mod', any: 'Any',
            details: 'Match details', filters: 'Match filters',
            coverage: 'Player and advanced filters use matches with recorded details. The title archive has broader coverage.',
            source: 'Tournament data: o!TR', playerMissing: 'Player not found. Check the osu! username or ID.', badMod: 'Enter a mod abbreviation, such as HD or DT.',
            search: 'Search lobbies by name', active: 'Active', ended: 'Ended',
            loading: 'Loading lobbies…', empty: 'No lobbies in this list yet.', noMatches: 'No loaded lobbies match your search.',
            shortQuery: 'Enter at least 3 characters.', noArchiveMatches: 'No matches in the indexed archive.',
            indexing: 'Older matches are still being indexed.', oldest: 'Oldest indexed match', moreResults: 'Load more results',
            archiveCount: 'Stable lobbies in the archive', detailsCount: 'Matches indexed with details',
            unavailable: 'Could not load lobbies.', retry: 'Retry', more: 'Load older lobbies',
        },
        ua: {
            title: 'пошук лобі', user: 'Лобі користувача', all: 'Усі лобі',
            matchId: 'ID матчу', name: 'Назва лобі', started: 'Створено', state: 'Статус',
            userHelp: 'Публічні кімнати osu!lazer і матчі, де підтверджено участь цього гравця. Історія osu!lazer може містити спроби без результату в таблиці кімнати.',
            allHelp: 'Пошук за назвою в архіві публічних класичних MP-матчів.',
            player: 'Нікнейм або osu! ID гравця', client: 'Клієнт', team: 'Формат команд', score: 'Система очок', mod: 'Мод', any: 'Будь-який',
            details: 'Деталі матчу', filters: 'Фільтри матчів',
            coverage: 'Пошук за гравцем і розширені фільтри використовують матчі з відомими деталями. Архів назв має ширше покриття.',
            source: 'Турнірні дані від o!TR', playerMissing: 'Гравця не знайдено. Перевір нікнейм або osu! ID.', badMod: 'Введи скорочення мода, наприклад HD або DT.',
            search: 'Шукати лобі за назвою', active: 'Активне', ended: 'Завершене',
            loading: 'Завантаження лобі…', empty: 'У цьому списку ще немає лобі.', noMatches: 'Серед завантажених лобі збігів немає.',
            shortQuery: 'Введи щонайменше 3 символи.', noArchiveMatches: 'В індексованому архіві збігів немає.',
            indexing: 'Старіші матчі ще індексуються.', oldest: 'Найстаріший матч в індексі', moreResults: 'Завантажити ще результати',
            archiveCount: 'Лобі Stable в архіві', detailsCount: 'Матчі в індексі деталей',
            unavailable: 'Не вдалося завантажити лобі.', retry: 'Повторити', more: 'Завантажити старіші лобі',
        },
    };
    let current = null;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const button = (label, onClick) => {
        const node = el('button', '', label);
        node.type = 'button';
        node.addEventListener('click', onClick);
        return node;
    };
    const clientLabels = { stable: 'Stable', lazer: 'Lazer' };
    const teamLabels = { 'head-to-head': 'Head to Head', 'team-vs': 'Team VS', 'tag-coop': 'Tag Co-op', 'tag-team-vs': 'Tag Team VS' };
    const scoreLabels = { score: 'Score V1', scorev2: 'Score V2', accuracy: 'Accuracy', combo: 'Combo' };
    const modLabels = Object.fromEntries('NM NF EZ HD HR SD DT HT NC FL SO PF FI MR DA CL TC AC'.split(' ').map(code => [code, code]));
    const newSource = name => ({ name, rows: new Map(), cursor: null, loaded: false, error: false });

    function unmount() {
        if (!current) return;
        const { panel, searchTimer, statsTimer } = current;
        clearTimeout(searchTimer);
        clearInterval(statsTimer);
        current = null;
        panel.remove();
    }

    function mount(host, profileId, language) {
        const cached = host.querySelector(':scope > #vip-lobby-finder');
        if (cached && cached !== current?.panel) cached.remove();
        if (current?.profileId === profileId && current.language === language) {
            if (current.panel.parentElement !== host) host.prepend(current.panel);
            return;
        }
        unmount();
        const word = translations[language] || translations.en;
        const locale = document.documentElement.lang || 'en';
        const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
        const numberFormat = new Intl.NumberFormat(locale);
        const panel = el('section', 'vip-lobby-finder');
        panel.id = 'vip-lobby-finder';
        panel.setAttribute('aria-labelledby', 'vip-lobby-finder-title');
        const state = { panel, profileId, language, tab: 'user', lists: {} };
        current = state;

        const title = el('h2', '', word.title);
        title.id = 'vip-lobby-finder-title';
        const controls = el('div', 'vip-lobby-finder__controls');
        const tabs = el('div', 'vip-lobby-finder__tabs');
        const tabButtons = new Map();
        for (const tab of ['user', 'all']) {
            const control = button(word[tab], () => select(tab));
            tabs.append(control);
            tabButtons.set(tab, control);
        }
        const search = el('input', 'vip-lobby-finder__search');
        search.type = 'search';
        search.maxLength = 120;
        search.placeholder = word.search;
        search.setAttribute('aria-label', word.search);
        controls.append(tabs, search);
        const filterBar = el('form', 'vip-lobby-finder__filters');
        filterBar.setAttribute('aria-label', word.filters);
        const playerLabel = el('label', 'vip-lobby-finder__player', word.player);
        const player = el('input');
        player.type = 'search';
        player.maxLength = 64;
        playerLabel.append(player);
        filterBar.append(playerLabel);
        const selectFilter = (label, options) => {
            const field = el('label', '', label);
            const input = el('select');
            for (const [value, text] of Object.entries({ '': word.any, ...options })) {
                const option = el('option', '', text);
                option.value = value;
                input.append(option);
            }
            field.append(input);
            filterBar.append(field);
            return input;
        };
        const client = selectFilter(word.client, clientLabels);
        const team = selectFilter(word.team, teamLabels);
        const scoring = selectFilter(word.score, scoreLabels);
        const modLabel = el('label', 'vip-lobby-finder__mod', word.mod);
        const mod = el('input');
        mod.maxLength = 4;
        mod.setAttribute('list', 'vip-lobby-mods');
        mod.placeholder = word.any;
        const modList = el('datalist');
        modList.id = 'vip-lobby-mods';
        for (const code of Object.keys(modLabels)) {
            const option = el('option');
            option.value = code;
            modList.append(option);
        }
        modLabel.append(mod, modList);
        filterBar.append(modLabel);
        const submit = el('button', 'vip-lobby-finder__submit', language === 'ua' ? 'Знайти' : 'Search');
        submit.type = 'submit';
        filterBar.append(submit);
        const help = el('p', 'vip-lobby-finder__help');
        const table = el('table', 'vip-lobby-finder__table');
        table.setAttribute('aria-labelledby', title.id);
        const columns = el('tr');
        for (const column of ['matchId', 'name', 'details', 'state', 'started']) {
            const heading = el('th', `vip-lobby-finder__${column}`, word[column]);
            heading.scope = 'col';
            columns.append(heading);
        }
        const head = el('thead');
        head.append(columns);
        const list = el('tbody');
        table.append(head, list);
        const status = el('div', 'vip-lobby-finder__status');
        status.setAttribute('role', 'status');
        const more = button(word.more, () => void load(state.lists[state.tab]));
        more.className = 'vip-lobby-finder__more';
        const statsFooter = el('footer', 'vip-lobby-finder__stats');
        statsFooter.hidden = true;
        panel.append(title, controls, filterBar, help, table, status, more, statsFooter);
        search.addEventListener('input', () => refresh(true));
        player.addEventListener('input', () => refresh(true));
        filterBar.addEventListener('change', () => refresh(false));
        filterBar.addEventListener('submit', event => { event.preventDefault(); refresh(false); });

        function select(tab) {
            state.tab = tab;
            for (const [key, control] of tabButtons) control.setAttribute('aria-pressed', String(key === tab));
            playerLabel.hidden = tab === 'user';
            refresh(false);
        }

        function refresh(debounce) {
            if (client.value === 'lazer') scoring.value = '';
            scoring.disabled = client.value === 'lazer';
            const filters = {
                query: search.value.trim().normalize('NFKC').slice(0, 120),
                username: state.tab === 'all' ? player.value.trim() : '',
                client: client.value, team: team.value, scoring: scoring.value, mod: mod.value.trim().toUpperCase(),
            };
            const key = JSON.stringify(filters);
            let data = state.lists[state.tab];
            if (data?.key !== key) {
                const participation = state.tab === 'user' || !!filters.username;
                const indexed = participation || filters.client === 'lazer' || !!(filters.team || filters.scoring || filters.mod);
                const profile = participation && filters.client !== 'stable' && !filters.scoring && !filters.mod;
                const sources = profile ? [newSource('profile'), newSource('history')] : [newSource(indexed ? 'history' : 'archive')];
                const shortQuery = !indexed && !!filters.query && Array.from(filters.query).length < 3;
                const badMod = !!filters.mod && !/^[A-Z0-9]{2,4}$/.test(filters.mod);
                data = { key, filters, indexed, sources, shortQuery, badMod, pending: false, archive: null, missing: false };
                state.lists[state.tab] = data;
            }
            clearTimeout(state.searchTimer);
            render();
            if (data.shortQuery || data.badMod || data.pending || data.sources.some(source => source.loaded || source.error)) return;
            if (debounce) state.searchTimer = setTimeout(() => void load(data), 350);
            else void load(data);
        }

        function render() {
            const data = state.lists[state.tab];
            const { filters, sources } = data;
            help.textContent = data.indexed ? (state.tab === 'user' ? word.userHelp + ' ' : '') + word.coverage : word.allHelp;
            const rows = new Map();
            for (const source of sources) {
                for (const [key, row] of source.rows) rows.set(key, { ...rows.get(key), ...row });
            }
            if (data.indexed || Array.from(rows.values()).some(row => row.source === 'otr')) {
                const credit = el('a', 'vip-lobby-finder__credit', word.source);
                credit.href = 'https://otr.stagec.net/';
                credit.target = '_blank';
                credit.rel = 'noopener noreferrer';
                help.append(' ', credit);
            }
            if (!state.stats && data.archive && !data.archive.complete) {
                help.append(' ', word.indexing);
                const oldest = Date.parse(data.archive.oldest_at);
                if (Number.isFinite(oldest)) help.append(` ${word.oldest} — ${dateFormat.format(oldest)}.`);
            }
            const visible = Array.from(rows.values()).sort((a, b) => Number(b.active === true) - Number(a.active === true)
                || (Date.parse(b.starts_at) || 0) - (Date.parse(a.starts_at) || 0) || b.id - a.id);
            table.hidden = !visible.length;
            const showState = visible.some(row => typeof row.active === 'boolean');
            columns.children[3].hidden = !showState;
            list.replaceChildren(...visible.map(row => {
                const item = el('tr');
                const link = el('a', 'vip-lobby-finder__row', row.name);
                const path = row.client === 'lazer' ? 'multiplayer/rooms' : 'community/matches';
                link.href = `https://osu.ppy.sh/${path}/${row.id}`;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                const id = el('td', 'vip-lobby-finder__matchId', `#${row.id}`);
                const name = el('td', 'vip-lobby-finder__name');
                name.append(link, el('span', 'vip-lobby-finder__mobile-id', `#${row.id}`));
                const details = el('td', 'vip-lobby-finder__details');
                const badges = el('div', 'vip-lobby-finder__badges');
                const labels = (values, mapping) => (Array.isArray(values) ? values.map(value => Object.hasOwn(mapping, value) ? mapping[value] : '').filter(Boolean) : []);
                const clientBadge = el('span', 'vip-lobby-finder__badge vip-lobby-finder__client', clientLabels[row.client]);
                clientBadge.dataset.client = row.client;
                badges.append(clientBadge);
                for (const label of [...labels(row.teams, teamLabels), ...(row.client === 'stable' ? labels(row.scoring, scoreLabels) : [])]) {
                    badges.append(el('span', 'vip-lobby-finder__badge', label));
                }
                const mods = Array.isArray(row.mods) ? row.mods.filter(code => /^[A-Z0-9]{2,4}$/.test(code)) : [];
                if (mods.length) {
                    const chip = el('span', 'vip-lobby-finder__badge vip-lobby-finder__mods', mods.slice(0, 5).join(' ') + (mods.length > 5 ? ` +${mods.length - 5}` : ''));
                    chip.title = mods.join(' ');
                    badges.append(chip);
                }
                details.append(badges);
                const statusCell = el('td', 'vip-lobby-finder__state');
                statusCell.hidden = !showState;
                const started = el('td', 'vip-lobby-finder__started');
                const date = Date.parse(row.starts_at);
                if (typeof row.active === 'boolean') {
                    const badge = el('span', 'vip-lobby-finder__badge', row.active ? word.active : word.ended);
                    badge.dataset.active = String(row.active);
                    statusCell.append(badge);
                    const mobileStatus = badge.cloneNode(true);
                    mobileStatus.classList.add('vip-lobby-finder__mobile-status');
                    badges.append(mobileStatus);
                }
                if (Number.isFinite(date)) {
                    const time = el('time', '', dateFormat.format(date));
                    time.dateTime = new Date(date).toISOString();
                    started.append(time);
                }
                item.append(id, name, details, statusCell, started);
                return item;
            }));
            const error = sources.some(source => source.error);
            status.textContent = data.shortQuery ? word.shortQuery : data.badMod ? word.badMod : data.missing ? word.playerMissing : error ? word.unavailable
                : data.pending || sources.some(source => !source.loaded) ? word.loading
                : visible.length ? '' : filters.query || data.indexed ? word.noArchiveMatches : word.empty;
            more.hidden = !sources.some(source => source.cursor || source.error);
            more.disabled = data.pending;
            more.textContent = error ? word.retry : filters.query || data.indexed ? word.moreResults : word.more;
        }

        async function load(data) {
            const isCurrent = () => current === state && state.lists[state.tab] === data;
            if (!isCurrent() || data.shortQuery || data.badMod || data.pending) return;
            const failures = data.sources.filter(source => source.error);
            const next = failures.length ? failures : data.sources.filter(source => !source.loaded || source.cursor);
            if (!next.length) return;
            data.pending = true;
            next.forEach(source => { source.error = false; });
            render();
            try {
                const { filters } = data;
                if (data.playerId === undefined) {
                    data.playerId = state.tab === 'user' ? profileId : null;
                    if (filters.username) {
                        data.playerId = /^\d+$/.test(filters.username) ? Number(filters.username)
                            : (await chrome.runtime.sendMessage({ action: 'vipLobbyPlayer', username: filters.username }))?.id;
                        if (!Number.isSafeInteger(data.playerId) || data.playerId <= 0) {
                            data.missing = true;
                            return;
                        }
                    }
                }
                if (!isCurrent()) return;
                await Promise.all(next.map(async source => {
                    try {
                        const request = source.name === 'history' ? {
                            action: 'vipLobbyHistory', cursor: source.cursor, player: data.playerId,
                            client: filters.client, query: filters.query, team: filters.team, scoring: filters.scoring,
                            mod: filters.mod,
                        } : { action: 'vipLobbyPage', profileId: source.name === 'profile' ? data.playerId : profileId,
                            scope: source.name === 'profile' ? 'user' : 'all', cursor: source.cursor };
                        if (source.name === 'archive' && filters.query) request.query = filters.query;
                        const response = await chrome.runtime.sendMessage(request);
                        const page = response?.page;
                        if (!Array.isArray(page?.lobbies)) throw new Error('Lobby list unavailable');
                        for (const row of page.lobbies) {
                            if (!Number.isSafeInteger(row?.id) || row.id <= 0 || typeof row.name !== 'string'
                                || !Object.hasOwn(clientLabels, row.client)) continue;
                            if (source.name === 'profile' && ((filters.team && !row.teams?.includes(filters.team))
                                || !row.name.normalize('NFKC').toLocaleLowerCase().includes(filters.query.toLocaleLowerCase()))) continue;
                            source.rows.set(`${row.client}:${row.id}`, row);
                        }
                        source.cursor = typeof page.cursor === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(page.cursor)
                            && page.cursor !== source.cursor ? page.cursor : null;
                        source.loaded = true;
                        if (page.archive) data.archive = page.archive;
                    } catch (_) {
                        source.error = true;
                    }
                }));
            } catch (_) {
                next.forEach(source => { source.error = true; });
            } finally {
                data.pending = false;
                if (isCurrent()) render();
            }
        }

        async function refreshStats() {
            if (document.hidden) return;
            try {
                const { stats } = await chrome.runtime.sendMessage({ action: 'vipLobbyStats' }) || {};
                if (current !== state || !Number.isSafeInteger(stats?.archive_count) || stats.archive_count < 0) return;
                const count = (label, value) => {
                    const item = el('span');
                    item.append(label, ' · ', el('strong', '', numberFormat.format(value)));
                    return item;
                };
                const items = [count(word.archiveCount, stats.archive_count)];
                if (Number.isSafeInteger(stats.details_count) && stats.details_count >= 0) {
                    items.push(count(word.detailsCount, stats.details_count));
                }
                if (stats.complete === false) {
                    const oldest = Date.parse(stats.oldest_at);
                    items.push(el('span', 'vip-lobby-finder__progress', Number.isFinite(oldest)
                        ? `${word.oldest} — ${dateFormat.format(oldest)}. ${word.indexing}` : word.indexing));
                }
                const first = !state.stats;
                state.stats = stats;
                statsFooter.replaceChildren(...items);
                statsFooter.hidden = false;
                if (first && state.lists[state.tab].archive) render();
            } catch (_) {}
        }

        host.prepend(panel);
        select('user');
        void refreshStats();
        state.statsTimer = setInterval(refreshStats, 60000);
    }

    globalThis.VipLobbyFinder = Object.freeze({ mount, unmount });
})();
