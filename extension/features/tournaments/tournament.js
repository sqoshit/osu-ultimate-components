(() => {
    'use strict';
    if (window.VipTournaments || !window.VipTournamentCore) return;
    const core = window.VipTournamentCore;
    const ua = ['ua', 'uk', 'uk-ua'].includes(String(localStorage.getItem('osu_custom_bg_lang') || 'en').toLowerCase());
    const t = (uk, en) => ua ? uk : en;
    const origin = 'https://viptob.pp.ua';
    const key = 'vipTournamentBindings';
    const themeKey = 'vipTournamentTheme';
    const profileButtonKey = 'oep-util-profile-refsheet';
    let profileButtonReady = false, profileButtonEnabled = true;
    let theme = 'dark', themeButton;
    const sections = ['settings', 'stages', 'mappools', 'schedule', 'teams', 'protocols'];
    const names = { setup: t('Огляд', 'Setup'), settings: t('Налаштування', 'Settings'), stages: t('Стадії', 'Stages'), mappools: t('Маппули', 'Mappools'), schedule: t('Розклад', 'Schedule'), teams: t('Команди', 'Team List'), protocols: t('Рефшит', 'Template'), results: t('Результати', 'Results'), performance: t('Показники гравців', 'Performance Scores'), poolstats: t('Статистика маппулу', 'Mappool Stats'), individual: t('Рейтинг на мапах', 'Individual Stats'), placements: t('Соло-рейтинг', 'Solo Placements'), access: t('Доступи', 'Access') };
    const icon = globalThis.VipSettings.profileActionIcons.refsheet.svg;
    let bindings = {}, matchId = '', games = new Map(), bound = null, routeSerial = 0, helpers;
    const resultSections = ['overview', 'performance', 'poolstats', 'individual', 'placements'];
    let overlay = null, body, status, workbookBar, sheetTabs, resultNav, workbookTitle, current = null, tab = 'setup', resultSection = 'overview', stageId = '', activeScheduleId = '', page = 1, query = '', listing, busy = false, uiSerial = 0, focusBefore, dirty = false, coverObserver;
    const metaCache = new Map(), metaQueue = [];
    let metaActive = 0, metaCooldown = 0;
    const ready = new Promise(resolve => {
        try { chrome.storage.local.get([key, themeKey, profileButtonKey], data => { if (!chrome.runtime.lastError) { bindings = data?.[key] ?? {}; theme = data?.[themeKey] === 'light' ? 'light' : 'dark'; applyTheme(); }
            const value = data?.[profileButtonKey] ?? localStorage.getItem(profileButtonKey);
            profileButtonEnabled = value == null || value === true || value === 1 || value === '1';
            profileButtonReady = true; sync(); resolve();
        }); } catch (_) { profileButtonReady = true; sync(); resolve(); }
    });
    function node(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
    function button(label, action, disabled = false, primary = false) {
        const b = node('button', label, primary ? 'vip-ts-primary' : ''); b.type = 'button'; b.disabled = disabled; b.addEventListener('click', action); return b;
    }
    function applyTheme() {
        if (!overlay) return;
        overlay.querySelector('.vip-ts-modal').dataset.theme = theme;
        if (themeButton) {
            themeButton.textContent = theme === 'dark' ? t('☀ Світла тема', '☀ Light theme') : t('☾ Темна тема', '☾ Dark theme');
            themeButton.setAttribute('aria-label', theme === 'dark' ? t('Увімкнути світлу тему', 'Switch to light theme') : t('Увімкнути темну тему', 'Switch to dark theme'));
        }
    }
    function toggleTheme() {
        theme = theme === 'dark' ? 'light' : 'dark'; applyTheme();
        try { chrome.storage.local.set({ [themeKey]: theme }); } catch (_) { /* The current view remains usable when storage is unavailable. */ }
    }
    function say(text = '', error = false) { if (status) { status.textContent = text; status.classList.toggle('is-error', error); } }
    function editable(section) { return current?.permissions?.includes(section) && !busy; }
    async function api(path, value, absolute = false) {
        return new Promise((resolve, reject) => {
            let done = false;
            const timeout = setTimeout(() => { done = true; reject(new Error(t('Сервер не відповів. Спробуй ще раз.', 'Server timed out. Try again.'))); }, 40000);
            const finish = response => {
                if (done) return; done = true; clearTimeout(timeout);
                const error = chrome.runtime.lastError;
                if (error || !response?.httpOk) {
                    const code = response?.httpStatus;
                    const raw = response?.data?.detail;
                    const friendly = code === 401 ? t('Увійди через osu! в попапі розширення.', 'Sign in with osu! in the extension popup.') : code === 409 ? t('Дані змінилися або досягнуто ліміт. Натисни «Оновити» перед збереженням.', 'Data changed or a limit was reached. Refresh before saving.') : code === 403 ? t('Немає права редагувати цю секцію.', 'You cannot edit this section.') : code === 404 ? t('Турнір недоступний або сервер ще не оновлено.', 'Tournament unavailable or the server has not been updated yet.') : typeof raw === 'string' ? raw : `HTTP ${code || 0}`;
                    const failure = new Error(friendly); failure.status = code; reject(failure);
                } else resolve(response.data);
            };
            try { chrome.runtime.sendMessage({ action: 'proxyFetchJSON', url: `${origin}${absolute ? '' : '/tournaments'}${path}`, options: value === undefined ? { headers: { Accept: 'application/json' } } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) } }, finish); }
            catch (error) { clearTimeout(timeout); reject(error); }
        });
    }
    function metadata(id) {
        const cached = metaCache.get(id);
        if (cached && cached.until > Date.now()) return cached.promise;
        if (Date.now() < metaCooldown) return Promise.reject(new Error(t('osu! API тимчасово недоступне. Назву можна ввести вручну.', 'osu! API is temporarily unavailable. You can enter the title manually.')));
        const promise = new Promise((resolve, reject) => { metaQueue.push({ id, resolve, reject }); });
        metaCache.delete(id); metaCache.set(id, { promise, until: Date.now() + 3600000 });
        while (metaCache.size > 128) metaCache.delete(metaCache.keys().next().value);
        pumpMetadata(); return promise;
    }
    function pumpMetadata() {
        while (metaActive < 2 && metaQueue.length) {
            const task = metaQueue.shift();
            if (Date.now() < metaCooldown) { task.reject(new Error(t('osu! API тимчасово недоступне.', 'osu! API is temporarily unavailable.'))); metaCache.delete(task.id); continue; }
            metaActive++;
            pageMetadata(task.id).then(task.resolve).catch(error => {
                if ([429, 502, 503, 504].includes(error.status)) metaCooldown = Date.now() + 60000;
                const cached = metaCache.get(task.id); if (cached) cached.until = Date.now() + 60000;
                task.reject(error);
            }).finally(() => { metaActive--; pumpMetadata(); });
        }
    }
    async function osuText(path, limit) {
        const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 12000);
        let reader;
        try {
            const response = await fetch(path, { credentials: 'same-origin', signal: controller.signal });
            if (!response.ok) { const error = new Error(`osu! HTTP ${response.status}`); error.status = response.status; throw error; }
            if (new URL(response.url).origin !== location.origin) throw new Error('Unexpected beatmap redirect');
            if (Number(response.headers.get('content-length')) > limit) throw new Error('Beatmap response is too large');
            reader = response.body.getReader(); const chunks = []; let size = 0;
            while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > limit) { await reader.cancel(); throw new Error('Beatmap response is too large'); } chunks.push(value); }
            const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
            return new TextDecoder().decode(bytes);
        } finally { clearTimeout(timeout); reader?.releaseLock(); }
    }
    async function pageMetadata(id) {
        try {
            const html = await osuText(`/beatmaps/${id}`, 2 * 1024 * 1024);
            // Read only inert JSON. Page scripts and markup are never inserted or executed.
            const encoded = html.match(/<script\b(?=[^>]*\bid\s*=\s*["']json-beatmapset["'])[^>]*>([\s\S]*?)<\/script\s*>/i)?.[1];
            if (!encoded) throw new Error('The map page has no beatmap data');
            const result = core.setMetadata(JSON.parse(encoded), id);
            if (!result.beatmapset_id) throw new Error('The map page has no set ID');
            return result;
        } catch (error) {
            if (error.status === 429) throw error;
            return core.osuMetadata(await osuText(`/osu/${id}`, 512 * 1024), id);
        }
    }
    function slotBadge(label) { const badge = node('span', label, 'vip-ts-slot'); badge.dataset.category = label.replace(/\d+$/, ''); return badge; }
    function mapVisual(item, compact = false) {
        const box = node('div', null, compact ? 'vip-ts-map compact' : 'vip-ts-map');
        const art = node('div', null, 'vip-ts-cover'), image = node('img'); image.alt = ''; image.loading = 'lazy'; image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
        art.append(node('span', '♪', 'vip-ts-cover-placeholder'), image); box.append(art);
        const info = node('div', null, 'vip-ts-map-info'), link = node('a', item.title || `Beatmap #${item.beatmap_id}`);
        link.href = `https://osu.ppy.sh/beatmaps/${item.beatmap_id}`; link.target = '_blank'; link.rel = 'noopener';
        const details = node('div', null, 'vip-ts-note'); info.append(link, details); box.append(info);
        function paint(meta) {
            const url = core.cover(meta); if (url) image.src = url;
            details.textContent = [meta.stars != null ? `${Number(meta.stars).toFixed(2)} ★` : '', meta.bpm ? `${meta.bpm} BPM` : '', meta.total_length != null ? `${Math.floor(meta.total_length / 60)}:${String(meta.total_length % 60).padStart(2, '0')}` : '', meta.creator ? `${t('мапер', 'by')} ${meta.creator}` : `#${item.beatmap_id}`].filter(Boolean).join(' · ');
        }
        image.addEventListener('load', () => art.classList.add('has-cover'));
        image.addEventListener('error', () => { art.classList.remove('has-cover'); image.removeAttribute('src'); }); paint(item);
        if (!core.cover(item)) {
            box._loadCover = () => metadata(item.beatmap_id).then(meta => { if (box.isConnected) { paint(meta); if (!item.title) link.textContent = meta.title; } }).catch(() => { /* Covers are optional; editing remains available during an API outage. */ });
            coverObserver ??= new IntersectionObserver(entries => { for (const entry of entries) if (entry.isIntersecting) { coverObserver.unobserve(entry.target); if (entry.target.isConnected) void entry.target._loadCover?.(); } }, { root: body, rootMargin: '100px' });
            coverObserver.observe(box);
        }
        return box;
    }
    function heading(title, description, tools) {
        const row = node('div', null, 'vip-ts-section-heading'), text = node('div'); text.append(node('h3', title)); if (description) text.append(node('p', description)); row.append(text); if (tools) row.append(tools); body.append(row);
    }
    function panel(title) { const box = node('section', null, 'vip-ts-card'); box.append(node('h4', title)); return box; }
    function leaveEditor(action) {
        if (busy) return;
        if (!dirty) { action(); return; }
        if (overlay.querySelector('.vip-ts-discard')) return;
        const shade = node('div', null, 'vip-ts-discard'), box = node('div', null, 'vip-ts-card'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t('Незбережені зміни', 'Unsaved changes'));
        box.append(node('h3', t('Залишити незбережені зміни?', 'Leave unsaved changes?')), node('p', t('Можеш повернутися до редагування або відкинути зміни.', 'You can keep editing or discard these changes.')));
        const keep = button(t('Продовжити редагування', 'Keep editing'), () => shade.remove()), discard = button(t('Відкинути зміни', 'Discard changes'), () => { dirty = false; shade.remove(); action(); }, false, true);
        const tools = node('div', null, 'vip-ts-row'); tools.append(keep, discard); box.append(tools); shade.append(box); overlay.append(shade); keep.focus();
    }
    function navigate(section) { leaveEditor(() => { dirty = false; if (resultSections.includes(section)) { tab = 'results'; resultSection = section; } else { tab = section; if (section === 'results') resultSection = 'overview'; } renderCurrent(); }); }
    function remember() {
        bindings = Object.fromEntries(Object.entries(bindings).sort((a, b) => (b[1]?.updated ?? 0) - (a[1]?.updated ?? 0)).slice(0, 30));
        try { chrome.storage.local.set({ [key]: bindings }, () => { void chrome.runtime.lastError; }); } catch (_) {}
    }
    function binding() { return bindings[matchId]; }
    function applyTournament() {
        if (!matchId || !current || !stageId) return;
        bindings[matchId] = { id: current.id, stage: stageId, overrides: {}, updated: Date.now() };
        bound = structuredClone(current); remember(); decorate();
        say(t('Маппул застосовано до цього лобі.', 'Mappool applied to this lobby.'));
    }
    function decorate() {
        for (const card of document.querySelectorAll('.mp-history-game')) {
            const gid = card.id.match(/^(?:playlist|game)-(\d+)$/)?.[1];
            const game = games.get(gid), data = binding();
            const candidates = game && bound && data?.id === bound.id ? core.slots(game, bound.mappools, data.stage) : [];
            const existing = card.querySelector(':scope > .vip-ts-badge');
            if (!candidates.length) { existing?.remove(); continue; }
            const chosen = candidates.find(item => item.label === data.overrides?.[gid]);
            const signature = JSON.stringify([bound.id, data.stage, candidates.map(item => item.label), chosen?.label]);
            if (existing?.dataset.signature === signature) continue;
            existing?.remove();
            const badge = node('div', null, 'vip-ts-badge'); badge.dataset.signature = signature;
            badge.title = `${bound.settings.name} · ${bound.stages.find(stage => stage.id === data.stage)?.name ?? ''}`;
            const item = chosen ?? (candidates.length === 1 ? candidates[0] : null);
            if (item) { badge.append(node('span', item.label)); badge.dataset.category = item.label.replace(/\d+$/, ''); }
            else {
                badge.append(node('span', t('Слот пулу:', 'Pool slot:')));
                const select = node('select'); select.setAttribute('aria-label', t('Вибери слот цієї мапи', 'Select this map’s pool slot'));
                select.append(new Option(t('Вибери слот', 'Choose slot'), ''));
                for (const candidate of candidates) select.append(new Option(candidate.label, candidate.label));
                select.addEventListener('change', () => { data.overrides ??= {}; data.overrides[gid] = select.value; data.updated = Date.now(); remember(); decorate(); });
                badge.append(select);
            }
            card.prepend(badge);
        }
    }
    function updateGames(id, values) {
        if (String(id) !== matchId) return;
        for (const game of values) if (game && Number.isSafeInteger(Number(game.id)) && Number(game.id) > 0 && (games.size < 1000 || games.has(String(game.id)))) games.set(String(game.id), game);
        decorate();
    }
    function field(label, name, type, value, options, disabled = false) {
        const wrapper = node('label', null, 'vip-ts-field'); wrapper.append(node('span', label));
        const input = node(type === 'select' ? 'select' : type === 'textarea' ? 'textarea' : 'input'); input.name = name;
        input.setAttribute('aria-label', label);
        if (type === 'select') { for (const [v, text] of options ?? []) input.append(new Option(text, v)); input.value = String(value ?? ''); }
        else if (type === 'checkbox') { input.type = type; input.checked = !!value; }
        else { if (type !== 'textarea') input.type = type || 'text'; input.value = value ?? ''; }
        input.disabled = disabled; if (type === 'number') { input.min = '0'; input.step = '1'; }
        wrapper.append(input);
        if (['team1', 'team2'].includes(name) && current?.teams.length) {
            const list = node('datalist'); list.id = `vip-ts-options-${crypto.randomUUID()}`;
            for (const team of current.teams) { const option = node('option'); option.value = team.name; list.append(option); }
            input.setAttribute('list', list.id); wrapper.append(list);
        }
        return { wrapper, input };
    }
    function form(fields, initial, submit, section) {
        const f = node('form'), grid = node('div', null, 'vip-ts-grid'), inputs = {};
        for (const [name, label, type, options, required] of fields) {
            const item = field(label, name, type, initial[name], options, !editable(section)); item.input.required = !!required;
            if (name === 'public' && current.owner_id !== listing?.user_id) item.input.disabled = true;
            inputs[name] = item.input; grid.append(item.wrapper);
        }
        f.append(grid); const tools = node('div', null, 'vip-ts-toolbar'); tools.style.marginTop = '18px';
        tools.append(button(t('Скасувати', 'Cancel'), () => renderCurrent()));
        const save = node('button', t('Зберегти', 'Save'), 'vip-ts-primary'); save.type = 'submit'; save.disabled = !editable(section); tools.append(save); f.append(tools);
        f.addEventListener('submit', event => {
            event.preventDefault();
            const values = { ...initial };
            for (const [name, input] of Object.entries(inputs)) values[name] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value.trim();
            submit(values);
        }); return f;
    }
    async function save(section, value) {
        if (busy || !current) return;
        const serial = uiSerial; busy = true; say(t('Збереження…', 'Saving…'));
        overlay?.querySelectorAll('button[type=submit]').forEach(b => { b.disabled = true; });
        try {
            const updated = await api(`/${current.id}/${section}`, { revision: current.revision, value });
            if (serial !== uiSerial || !overlay) return;
            current = updated;
            dirty = false;
            stageId = current.stages.some(stage => stage.id === stageId) ? stageId : current.stages[0]?.id ?? '';
            if (bound?.id === current.id) { bound = structuredClone(current); decorate(); }
            busy = false; renderCurrent(); say(t('Збережено на сервері.', 'Saved on the server.'));
        } catch (error) { if (serial === uiSerial) { busy = false; overlay?.querySelectorAll('button[type=submit]').forEach(b => { b.disabled = !editable(section); }); say(error.message, true); } }
        finally { if (serial === uiSerial) busy = false; }
    }
    function removeRow(section, index) {
        if (!editable(section) || !confirm(t('Видалити цей запис? Пов’язані записи потрібно видалити спочатку.', 'Delete this entry? Linked entries must be removed first.'))) return;
        const values = structuredClone(current[section]); values.splice(index, 1); void save(section, values);
    }
    function rowEditor(section, index, fields, defaults, transform = value => value) {
        body.replaceChildren(node('h3', index == null ? t('Новий запис', 'New entry') : t('Редагування', 'Edit entry')));
        const values = index == null ? { id: crypto.randomUUID(), ...defaults } : structuredClone(current[section][index]);
        body.append(form(fields, values, input => {
            try { const rows = structuredClone(current[section]); const changed = transform(input); index == null ? rows.push(changed) : rows.splice(index, 1, changed); void save(section, rows); }
            catch (error) { say(error.message, true); }
        }, section));
    }
    function table(headers, rows) {
        const wrapper = node('div', null, 'vip-ts-scroll'), table = node('table'), head = node('tr');
        headers.forEach(text => { const cell = node('th', text); cell.scope = 'col'; head.append(cell); });
        const thead = node('thead'); thead.append(head); table.append(thead); const tbody = node('tbody');
        for (const cells of rows) { const tr = node('tr'); for (const value of cells) { const td = node('td'); td.append(typeof value === 'object' ? value : node('span', String(value ?? ''))); tr.append(td); } tbody.append(tr); }
        table.append(tbody); wrapper.append(table); return wrapper;
    }
    function actions(section, index, edit) {
        const tools = node('div', null, 'vip-ts-row'); tools.append(button(t('Редагувати', 'Edit'), edit, !editable(section)), button(t('Видалити', 'Delete'), () => removeRow(section, index), !editable(section))); return tools;
    }
    function stageOptions() { return current.stages.map(stage => [stage.id, stage.name]); }
    function command(text) {
        const row = node('div', null, 'vip-ts-command'); row.append(node('code', text), button(t('Копіювати', 'Copy'), async () => {
            try { await navigator.clipboard.writeText(text); say(t('Скопійовано.', 'Copied.')); } catch (_) { say(t('Не вдалося скопіювати.', 'Could not copy.'), true); }
        })); return row;
    }
    function setupView() {
        heading(t('Твій турнір, в одному шиті', 'Your tournament, in one workbook'), t('Налаштуй стадії, заповни пул і признач рефері. Вкладки завжди під рукою.', 'Set up stages, build your pool and assign referees. Your sheets stay within reach.'));
        const hero = node('div', null, 'vip-ts-hero'), intro = node('div');
        intro.append(node('span', 'Osu! ultimate / TOURNAMENT WORKBOOK', 'vip-ts-eyebrow'), node('h3', current.settings.name), node('p', `${current.settings.abbreviation || 'osu!'} · ${current.settings.team_format === 'team' ? `${current.settings.team_size}v${current.settings.team_size}` : '1v1'} · ${current.settings.scoring === 'scorev2' ? 'Score V2' : 'Score'} · ${current.settings.public ? t('Публічний', 'Public') : t('Приватний', 'Private')}`), button(t('Відкрити маппул', 'Open mappool'), () => navigate('mappools'), false, true));
        const counts = node('div', null, 'vip-ts-metrics');
        for (const [section, count] of [['stages', current.stages.length], ['mappools', current.mappools.length], ['schedule', current.schedule.length], ['teams', current.teams.length]]) { const metric = button('', () => navigate(section)); metric.append(node('strong', count), node('span', names[section])); counts.append(metric); }
        hero.append(intro, counts); body.append(hero);
        const grid = node('div', null, 'vip-ts-overview-grid');
        const stages = panel(t('Стадії турніру', 'Tournament stages'));
        for (const stage of current.stages) { const row = button('', () => { stageId = stage.id; navigate('mappools'); }); row.className = 'vip-ts-stage-row'; row.append(node('span', stage.name), node('span', `BO${stage.best_of} · ${current.mappools.filter(map => map.stage_id === stage.id).length} ${t('мап', 'maps')}`, 'vip-ts-note')); stages.append(row); }
        const matches = panel(t('Матчі та рефері', 'Matches & referees'));
        for (const match of current.schedule.slice(0, 6)) { const row = button('', () => protocolView(match.id)); row.className = 'vip-ts-stage-row'; row.append(node('span', `${match.team1 || '—'} vs ${match.team2 || '—'}`), node('span', match.referee || t('Без рефері', 'Unassigned'), 'vip-ts-note')); matches.append(row); }
        if (!current.schedule.length) matches.append(node('p', t('Додай перший матч у розкладі.', 'Add your first match in Schedule.')), button(t('Відкрити розклад', 'Open schedule'), () => navigate('schedule')));
        grid.append(stages, matches); body.append(grid);
    }
    function settingsView() {
        heading(names.settings, t('Загальні параметри та правила. Стадії редагуються в окремій вкладці.', 'General settings and rules. Edit stages in their own sheet.'));
        const fields = [
            ['name', t('Назва турніру', 'Tournament name'), 'text', null, true], ['abbreviation', t('Скорочення', 'Abbreviation')],
            ['team_format', t('Формат', 'Format'), 'select', [['solo', 'Solo'], ['team', 'Team']]], ['team_size', t('Гравців на команду', 'Players per team'), 'number'],
            ['mode', t('Режим гри', 'Game mode'), 'select', [[0, 'osu!'], [1, 'taiko'], [2, 'catch'], [3, 'mania']]], ['scoring', t('Скоринг', 'Scoring'), 'select', [['score', 'Score'], ['scorev2', 'Score V2']]],
            ['no_fail', 'NoFail', 'checkbox'], ['public', t('Публічний перегляд', 'Public viewing'), 'checkbox'],
            ['forum_url', t('Пост на форумі', 'Forum post'), 'url'], ['sheet_url', t('Головний шит', 'Main sheet'), 'url'],
            ['pick_timer', t('Таймер піку (сек)', 'Pick timer (seconds)'), 'number'], ['lineup_timer', t('Таймер складу (сек)', 'Lineup timer (seconds)'), 'number'],
            ['bans_lost_minutes', t('Втрата банів після (хв)', 'Bans lost after (minutes)'), 'number'], ['forfeit_minutes', t('Технічна поразка після (хв)', 'Forfeit after (minutes)'), 'number'],
            ['double_pick', t('Повторні піки', 'Repeated picks'), 'checkbox'], ['double_ban', t('Повторні бани', 'Repeated bans'), 'checkbox'], ['notes', t('Правила та нотатки', 'Rules and notes'), 'textarea'],
        ];
        const editor = form(fields, current.settings, value => { value.mode = Number(value.mode); void save('settings', value); }, 'settings');
        const grid = editor.querySelector('.vip-ts-grid'), groups = node('div', null, 'vip-ts-settings-grid');
        for (const [title, start, end] of [[t('Загальні налаштування', 'General settings'), 0, 8], [t('Правила та ресурси', 'Rules & resources'), 8, fields.length]]) {
            const box = panel(title), inner = node('div', null, 'vip-ts-grid');
            for (const [name] of fields.slice(start, end)) inner.append(grid.querySelector(`[name="${name}"]`).closest('.vip-ts-field'));
            box.append(inner); groups.append(box);
        }
        grid.replaceWith(groups); body.append(editor);
        if (current.owner_id === listing?.user_id) {
            importView();
            body.append(button(t('Видалити турнір', 'Delete tournament'), async () => {
                if (busy || !confirm(t('Видалити весь турнір, його маппули, розклад і доступи? Це не можна скасувати.', 'Delete this tournament, its mappools, schedule and access? This cannot be undone.'))) return;
                const id = current.id, serial = uiSerial; busy = true;
                try { await api(`/${id}/delete`, { revision: current.revision }); if (serial !== uiSerial) return; for (const [lobby, data] of Object.entries(bindings)) if (data.id === id) delete bindings[lobby]; if (bound?.id === id) bound = null; remember(); decorate(); current = null; busy = false; await showList(); }
                catch (error) { if (serial === uiSerial) say(error.message, true); }
                finally { if (serial === uiSerial) busy = false; }
            }, busy));
        }
    }
    function stagesView() {
        heading(names.stages, t('Для кожної стадії — свій маппул, Best of і кількість банів.', 'Each stage has its own mappool, Best of and ban count.'));
        const edit = index => rowEditor('stages', index, [['name', t('Назва стадії', 'Stage name'), 'text', null, true], ['best_of', 'Best of', 'number'], ['bans', t('Банів на команду', 'Bans per team'), 'number']], { name: '', best_of: 7, bans: 1 });
        body.append(button(t('Додати стадію', 'Add stage'), () => edit(null), !editable('stages'), true));
        body.append(table([t('Стадія', 'Stage'), 'Best of', t('Бани', 'Bans'), ''], current.stages.map((stage, index) => [stage.name, stage.best_of, stage.bans, actions('stages', index, () => edit(index))])));
    }
    function poolView() {
        if (!stageId) { body.append(node('p', t('Спочатку додай стадію.', 'Add a stage first.'))); return; }
        const edit = index => {
            coverObserver?.disconnect(); dirty = false;
            const initial = index == null ? { stage_id: stageId, label: nextSlot('NM'), beatmap_id: '', title: '', mods: '' } : { ...current.mappools[index], mods: current.mappools[index].mods.join(' ') };
            let meta = initial, loadedId = Number(initial.beatmap_id), lookupSerial = 0;
            body.replaceChildren(); heading(index == null ? t('Додати мапу до пулу', 'Add a map to your pool') : t('Редагувати мапу', 'Edit pool map'), t('Встав ID або посилання на складність — назва та фон підтягнуться автоматично.', 'Paste a difficulty ID or URL to load its title and cover.'));
            const preview = node('div', null, 'vip-ts-map-preview'); if (initial.beatmap_id) preview.append(mapVisual(initial));
            const editor = form([['stage_id', names.stages, 'select', stageOptions()], ['label', t('Слот (HD1, HR3…)', 'Slot (HD1, HR3…)'), 'text', null, true], ['beatmap_id', t('Beatmap ID або URL складності', 'Beatmap ID or difficulty URL'), 'text', null, true], ['title', t('Назва мапи', 'Map title')], ['mods', t('Моди: HD HR / DT / FM / TB. Порожньо = NM', 'Mods: HD HR / DT / FM / TB. Empty = NM')]], initial, input => {
                try {
                    input.beatmap_id = core.beatmapId(input.beatmap_id); input.label = input.label.toUpperCase().replace(/\s/g, ''); input.mods = input.mods.toUpperCase().split(/[ ,+]+/).filter(Boolean).filter(mod => mod !== 'NM');
                    const cleanMeta = loadedId === input.beatmap_id ? meta : { beatmapset_id: null, artist: '', version: '', creator: '', stars: null, bpm: null, total_length: null };
                    for (const key of ['beatmapset_id', 'artist', 'version', 'creator', 'stars', 'bpm', 'total_length']) if (cleanMeta[key] !== undefined) input[key] = cleanMeta[key];
                    const rows = structuredClone(current.mappools); index == null ? rows.push(input) : rows.splice(index, 1, input); void save('mappools', rows);
                } catch (error) { say(error.message, true); }
            }, 'mappools');
            const idInput = editor.elements.beatmap_id, titleInput = editor.elements.title, message = node('p', '', 'vip-ts-note');
            async function lookup() {
                const serial = ++lookupSerial; let id;
                try { id = core.beatmapId(idInput.value); } catch (_) { message.textContent = t('Вибери конкретну складність: /beatmaps/ID або #osu/ID.', 'Choose a specific difficulty: /beatmaps/ID or #osu/ID.'); return; }
                const priorTitle = titleInput.value;
                message.textContent = t('Завантаження мапи…', 'Loading beatmap…');
                try {
                    const data = await metadata(id); if (!editor.isConnected || serial !== lookupSerial || core.beatmapId(idInput.value) !== id) return;
                    meta = data; loadedId = id;
                    if (!titleInput.value || titleInput.value === priorTitle && titleInput.value === initial.title) titleInput.value = data.title;
                    preview.replaceChildren(mapVisual({ ...data, beatmap_id: id, title: titleInput.value || data.title }));
                    message.textContent = t('Мапу знайдено. Характеристики без модів.', 'Beatmap loaded. Difficulty stats are without mods.'); dirty = true;
                } catch (error) { if (editor.isConnected && serial === lookupSerial) message.textContent = `${t('Не вдалося завантажити прев’ю. Можна зберегти вручну.', 'Preview unavailable. You can still save manually.')} ${error.message}`; }
            }
            idInput.addEventListener('change', lookup);
            const categories = node('div', null, 'vip-ts-toolbar');
            for (const category of ['NM', 'HD', 'HR', 'DT', 'FM', 'TB']) { const b = button(category, () => { editor.elements.mods.value = category === 'NM' ? '' : category; editor.elements.label.value = nextSlot(category, index); dirty = true; }); b.append(slotBadge(category)); b.firstChild.remove(); categories.append(b); }
            editor.prepend(categories); const tools = node('div', null, 'vip-ts-toolbar'); tools.append(button(t('Завантажити прев’ю', 'Load preview'), lookup, !editable('mappools')), message); editor.querySelector('.vip-ts-grid').after(tools, preview); body.append(editor);
        };
        const maps = current.mappools.map((item, index) => ({ item, index })).filter(({ item }) => item.stage_id === stageId);
        heading(names.mappools, `${current.stages.find(s => s.id === stageId)?.name} · ${maps.length} ${t('мап', 'maps')} · ${t('характеристики без модів', 'difficulty stats without mods')}`, button(t('+ Додати мапу', '+ Add map'), () => edit(null), !editable('mappools'), true));
        const filters = node('div', null, 'vip-ts-toolbar'), search = node('input'); search.placeholder = t('Пошук за назвою або ID', 'Search title or ID'); search.setAttribute('aria-label', search.placeholder);
        const category = field(t('Моди', 'Mods'), 'category', 'select', '', [['', t('Усі моди', 'All mods')], ...['NM', 'HD', 'HR', 'DT', 'FM', 'TB'].map(x => [x, x])]); filters.append(search, category.wrapper); body.append(filters);
        const results = node('div'); body.append(results);
        function draw() {
            coverObserver?.disconnect(); const query = search.value.trim().toLowerCase();
            const selected = maps.filter(({ item }) => (!category.input.value || item.label.replace(/\d+$/, '') === category.input.value) && `${item.title} ${item.beatmap_id} ${item.label}`.toLowerCase().includes(query));
            const rows = selected.map(({ item, index }, n) => { const commands = node('div'); core.mapCommands(item, current.settings).forEach(text => commands.append(command(text))); return [n + 1, slotBadge(item.label), mapVisual(item), item.mods.join(' ') || 'NM', commands, actions('mappools', index, () => edit(index))]; });
            results.replaceChildren(table(['#', t('Слот', 'Slot'), t('Мапа та фон', 'Beatmap & cover'), t('Моди', 'Mods'), t('Команди чату', 'Chat commands'), ''], rows));
            if (!rows.length) results.append(node('p', t('Мап не знайдено. Додай мапу або зміни фільтр.', 'No maps found. Add a map or change the filter.')));
        }
        search.addEventListener('input', draw); category.input.addEventListener('change', draw); draw();
    }
    function nextSlot(category, editingIndex) { let n = 1; while (current.mappools.some((m, i) => i !== editingIndex && m.stage_id === stageId && m.label === `${category}${n}`)) n++; return `${category}${n}`; }
    function scheduleView() {
        heading(names.schedule, t('Учасники, час, стаф і рахунок — у рядку кожного матчу.', 'Participants, time, staff and score — one row per match.'));
        const edit = index => {
            const fields = [['stage_id', names.stages, 'select', stageOptions()], ['name', t('ID / назва матчу', 'Match ID / name'), 'text', null, true], ['starts_at', t('Дата й час (твій часовий пояс)', 'Date and time (your time zone)'), 'datetime-local'], ['team1', t('Команда / гравець 1 (червоні)', 'Team / player 1 (red)')], ['team2', t('Команда / гравець 2 (сині)', 'Team / player 2 (blue)')], ['referee', t('Рефері', 'Referee')], ['streamer', t('Стрімер', 'Streamer')], ['commentator1', t('Коментатор 1', 'Commentator 1')], ['commentator2', t('Коментатор 2', 'Commentator 2')], ['lobby_id', t('ID лобі osu! (необов’язково)', 'osu! lobby ID (optional)')], ['notes', t('Нотатки', 'Notes'), 'textarea']];
            body.replaceChildren();
            const initial = index == null ? { id: crypto.randomUUID(), stage_id: stageId || current.stages[0]?.id, name: '', starts_at: '', team1: '', team2: '', referee: '', streamer: '', commentator1: '', commentator2: '', lobby_id: '', notes: '' } : structuredClone(current.schedule[index]);
            if (initial.starts_at) { const date = new Date(initial.starts_at); initial.starts_at = new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0, 16); }
            body.append(form(fields, initial, input => { try { input.starts_at = input.starts_at ? new Date(input.starts_at).toISOString() : ''; input.lobby_id = input.lobby_id ? Number(input.lobby_id) : null; const rows = structuredClone(current.schedule); index == null ? rows.push(input) : rows.splice(index, 1, input); void save('schedule', rows); } catch (error) { say(error.message, true); } }, 'schedule'));
        };
        body.append(button(t('Додати матч', 'Add match'), () => edit(null), !editable('schedule') || !current.stages.length, true));
        body.append(node('p', t('Час показується у твоєму часовому поясі; на сервері зберігається UTC.', 'Times are displayed in your time zone and stored in UTC.')));
        const scheduleTable = table([t('Матч', 'Match'), t('Стадія', 'Stage'), t('Дата й час', 'Date & time'), t('Червоні', 'Red team'), t('Сині', 'Blue team'), t('Рефері', 'Referee'), t('Стрімер', 'Streamer'), t('Коментатори', 'Commentators'), t('Рахунок', 'Score'), 'MP', ''], current.schedule.map((match, index) => {
            const lobby = match.lobby_id ? node('a', `#${match.lobby_id}`) : node('span', '—'); if (match.lobby_id) { lobby.href = `https://osu.ppy.sh/community/matches/${match.lobby_id}`; lobby.target = '_blank'; lobby.rel = 'noopener'; }
            const tools = actions('schedule', index, () => edit(index)); tools.append(button(t('Рефшит', 'Ref sheet'), () => protocolView(match.id)));
            const protocol = current.protocols.find(p => p.schedule_id === match.id), stage = current.stages.find(s => s.id === match.stage_id);
            const score = protocol ? core.score(protocol, stage?.best_of || 7) : null;
            return [match.name, stage?.name || '', match.starts_at ? new Date(match.starts_at).toLocaleString(ua ? 'uk-UA' : 'en-US') : '—', node('span', match.team1, 'vip-ts-red'), node('span', match.team2, 'vip-ts-blue'), match.referee || '—', match.streamer || '—', [match.commentator1, match.commentator2].filter(Boolean).join(' · ') || '—', score ? `${score.red} : ${score.blue}${protocol.forfeit ? ' (FF)' : ''}` : '—', lobby, tools];
        }));
        const groups = node('tr', null, 'vip-ts-table-groups');
        for (const [label, size] of [[t('Матч та час', 'Match & time'), 3], [t('Учасники', 'Participants'), 2], [t('Стаф', 'Staff'), 3], [t('Результат', 'Result'), 3]]) { const th = node('th', label); th.colSpan = size; th.scope = 'colgroup'; groups.append(th); }
        scheduleTable.querySelector('thead').prepend(groups); body.append(scheduleTable);
    }
    function teamsView() {
        heading(names.teams, t('Склади команд. Ніки або osu! ID можна редагувати списком.', 'Team rosters. Edit usernames or osu! IDs as a list.'));
        const edit = index => {
            const initial = index == null ? { id: crypto.randomUUID(), name: '', players: '' } : { ...current.teams[index], players: current.teams[index].players.join('\n') };
            body.replaceChildren(form([['name', t('Назва команди', 'Team name'), 'text', null, true], ['players', t('Гравці: osu! ID або нік, кожен із нового рядка', 'Players: osu! ID or username, one per line'), 'textarea']], initial, input => { input.players = input.players.split('\n').map(s => s.trim()).filter(Boolean); const rows = structuredClone(current.teams); index == null ? rows.push(input) : rows.splice(index, 1, input); void save('teams', rows); }, 'teams'));
        };
        body.append(button(t('Додати команду', 'Add team'), () => edit(null), !editable('teams'), true));
        const count = Math.max(4, ...current.teams.map(team => team.players.length));
        body.append(table(['#', t('Команда', 'Team'), ...Array.from({ length: count }, (_, n) => `${t('Гравець', 'Player')} ${n + 1}`), ''], current.teams.map((team, index) => [index + 1, node('strong', team.name), ...Array.from({ length: count }, (_, n) => team.players[n] || '—'), actions('teams', index, () => edit(index))])));
    }
    function protocolView(scheduleId) {
        if (busy) return; if (dirty) { leaveEditor(() => protocolView(scheduleId)); return; }
        const match = current.schedule.find(row => row.id === scheduleId); if (!match) return;
        const stage = current.stages.find(row => row.id === match.stage_id); if (!stage) return;
        tab = 'protocols'; activeScheduleId = scheduleId; stageId = stage.id; dirty = false; coverObserver?.disconnect(); body.replaceChildren(); renderTabs();
        const stageSelect = workbookBar.querySelector('[name=stage]'); if (stageSelect) stageSelect.value = stageId;
        heading(match.name + ' · ' + stage.name, t('Бани, піки, команди чату й маппул. Збережи протокол після внесення результатів.', 'Bans, picks, chat commands and your mappool. Save after entering results.'), button(t('Усі матчі', 'All matches'), () => leaveEditor(() => { activeScheduleId = ''; renderCurrent(); })));
        const index = current.protocols.findIndex(row => row.schedule_id === scheduleId);
        const protocol = index < 0 ? { id: crypto.randomUUID(), schedule_id: scheduleId, bans_red: [], bans_blue: [], first_pick: 'red', forfeit: '', picks: [], notes: '' } : structuredClone(current.protocols[index]);
        const pool = current.mappools.filter(map => map.stage_id === stage.id);
        const values = [['', t('Не обрано', 'Not selected')], ...pool.map(map => [map.label, map.label + ' · ' + (map.title || map.beatmap_id)])];
        const layout = node('div', null, 'vip-ts-ref-layout vip-ts-protocol'), left = node('div'), middle = node('div'), right = node('div');
        const scoreboard = node('div', null, 'vip-ts-scoreboard'), red = node('div', null, 'vip-ts-red'), blue = node('div', null, 'vip-ts-blue');
        const redScore = node('strong', '0'), blueScore = node('strong', '0');
        red.append(node('span', match.team1 || 'Red'), redScore); blue.append(node('span', match.team2 || 'Blue'), blueScore);
        const scoreMeta = node('div', null, 'vip-ts-score-meta'); scoreMeta.append(node('span', 'BEST OF ' + stage.best_of), node('strong', 'VS'), node('span', t('До ', 'First to ') + (Math.floor(stage.best_of / 2) + 1)));
        scoreboard.append(red, scoreMeta, blue); left.append(scoreboard);
        const summaryText = node('p', '', 'vip-ts-match-status'); left.append(summaryText);
        const bans = panel(t('Бани та перший пік', 'Bans & first pick')), fields = [], grid = node('div', null, 'vip-ts-grid');
        for (const team of ['red', 'blue']) for (let n = 0; n < stage.bans; n++) {
            const f = field((team === 'red' ? match.team1 : match.team2) + ' · ' + t('Бан ', 'Ban ') + (n + 1), team + '_' + n, 'select', protocol['bans_' + team][n] || '', values, !editable('protocols'));
            fields.push([team, f.input]); grid.append(f.wrapper); f.input.addEventListener('change', summary);
        }
        const first = field(t('Перший пік', 'First pick'), 'first', 'select', protocol.first_pick, [['red', match.team1 || 'Red'], ['blue', match.team2 || 'Blue']], !editable('protocols'));
        const forfeit = field(t('Технічна перемога', 'Walkover winner'), 'forfeit', 'select', protocol.forfeit, [['', '—'], ['red', match.team1 || 'Red'], ['blue', match.team2 || 'Blue']], !editable('protocols'));
        grid.append(first.wrapper, forfeit.wrapper); bans.append(grid); left.append(bans);
        const picksBox = panel(t('Піки та результати', 'Picks & results')), picks = node('div', null, 'vip-ts-list'), pickInputs = [], pickButtons = [];
        const currentMap = panel(t('Поточна мапа', 'Current map')), currentCommands = node('div'); middle.append(currentMap);
        function showMap(label) {
            const map = pool.find(m => m.label === label);
            currentMap.replaceChildren(node('h4', t('Поточна мапа', 'Current map')));
            if (map) { currentMap.append(slotBadge(map.label), mapVisual(map)); currentCommands.replaceChildren(); core.mapCommands(map, current.settings).forEach(text => currentCommands.append(command(text))); currentMap.append(currentCommands); }
            else currentMap.append(node('p', t('Обери мапу в піках або з пулу праворуч.', 'Choose a pick or a map from the pool on the right.')));
        }
        function summary() {
            const result = core.score({ ...protocol, forfeit: forfeit.input.value, picks: pickInputs.map(row => ({ winner: row.winner.value })) }, stage.best_of);
            redScore.textContent = result.red; blueScore.textContent = result.blue;
            summaryText.textContent = result.winner ? t('Переможець: ', 'Winner: ') + (result.winner === 'red' ? match.team1 : match.team2) + (forfeit.input.value ? ' · FF' : '') : t('Матч триває', 'Match in progress');
            const banned = new Set(fields.map(([, input]) => input.value).filter(Boolean)), used = new Set(pickInputs.map(row => row.label.value));
            for (const { map, button, card } of pickButtons) {
                card.classList.toggle('is-banned', banned.has(map.label)); card.classList.toggle('is-picked', used.has(map.label));
                button.disabled = !editable('protocols') || !!result.winner || pickInputs.length >= stage.best_of || banned.has(map.label) || used.has(map.label) && !current.settings.double_pick;
                button.textContent = banned.has(map.label) ? t('Бан', 'Banned') : used.has(map.label) ? t('Обрано', 'Picked') : t('Пік', 'Pick');
            }
        }
        function addPick(value = {}) {
            if (pickInputs.length >= stage.best_of) return;
            const row = node('div', null, 'vip-ts-pick-row');
            const nextTeam = (pickInputs.length % 2 === 0) === (first.input.value === 'red') ? 'red' : 'blue';
            const label = field(t('Мапа', 'Map'), 'label', 'select', value.label || '', values, !editable('protocols'));
            const picker = field(t('Хто пікнув', 'Picked by'), 'picker', 'select', value.picker || nextTeam, [['red', match.team1 || 'Red'], ['blue', match.team2 || 'Blue'], ['tb', 'Tiebreaker']], !editable('protocols'));
            const winner = field(t('Переможець', 'Winner'), 'winner', 'select', value.winner || '', [['', '—'], ['red', match.team1 || 'Red'], ['blue', match.team2 || 'Blue']], !editable('protocols'));
            row.append(label.wrapper, picker.wrapper, winner.wrapper);
            const entry = { label: label.input, picker: picker.input, winner: winner.input }; pickInputs.push(entry);
            winner.input.addEventListener('change', summary); label.input.addEventListener('change', () => { summary(); showMap(label.input.value); });
            const remove = button('×', () => { pickInputs.splice(pickInputs.indexOf(entry), 1); row.remove(); dirty = true; summary(); showMap(pickInputs.at(-1)?.label.value); }, !editable('protocols')); remove.setAttribute('aria-label', t('Прибрати пік', 'Remove pick')); row.append(remove);
            picks.append(row); summary();
            if (value.label) showMap(value.label);
        }
        protocol.picks.forEach(addPick);
        const add = button(t('+ Додати пік', '+ Add pick'), () => { addPick(); dirty = true; }, !editable('protocols'));
        picksBox.append(picks, add); left.append(picksBox);
        forfeit.input.addEventListener('change', summary);
        const notes = field(t('Нотатки рефері', 'Referee notes'), 'notes', 'textarea', protocol.notes, null, !editable('protocols')); left.append(notes.wrapper);
        left.append(button(t('Зберегти протокол', 'Save ref sheet'), () => {
            protocol.bans_red = fields.filter(([team]) => team === 'red').map(([, input]) => input.value).filter(Boolean);
            protocol.bans_blue = fields.filter(([team]) => team === 'blue').map(([, input]) => input.value).filter(Boolean);
            protocol.first_pick = first.input.value; protocol.forfeit = forfeit.input.value; protocol.notes = notes.input.value;
            protocol.picks = pickInputs.map(row => ({ label: row.label.value, picker: row.picker.value, winner: row.winner.value }));
            if (protocol.picks.some(p => !p.label)) { say(t('Обери мапу для кожного піку.', 'Choose a map for every pick.'), true); return; }
            const rows = structuredClone(current.protocols); index < 0 ? rows.push(protocol) : rows.splice(index, 1, protocol); void save('protocols', rows);
        }, !editable('protocols'), true));
        const info = panel(t('Інформація про матч', 'Match information'));
        info.append(node('p', match.starts_at ? new Date(match.starts_at).toLocaleString(ua ? 'uk-UA' : 'en-US') : t('Час не призначено', 'Not scheduled')), node('p', t('Рефері: ', 'Referee: ') + (match.referee || '—')));
        if (match.lobby_id) { const link = node('a', 'osu! MP #' + match.lobby_id); link.href = 'https://osu.ppy.sh/community/matches/' + match.lobby_id; link.target = '_blank'; link.rel = 'noopener'; info.append(link); }
        middle.append(info);
        const commands = panel(t('Команди рефері', 'Referee commands')); core.matchCommands(match, current.settings).forEach(text => commands.append(command(text))); middle.append(commands);
        const rules = panel(t('Правила та склади', 'Rules & rosters'));
        rules.append(node('p', 'BO' + stage.best_of + ' · ' + stage.bans + ' ' + t('банів на команду', 'bans per team')), node('p', t('Пік / склад: ', 'Pick / lineup: ') + current.settings.pick_timer + 's / ' + current.settings.lineup_timer + 's'), node('p', current.settings.notes));
        for (const team of [match.team1, match.team2]) { const roster = current.teams.find(row => row.name === team); if (roster) { rules.append(node('strong', team), node('p', roster.players.join(' · '))); } }
        middle.append(rules);
        const maps = panel(t('Маппул', 'Mappool') + ' · ' + stage.name);
        for (const map of pool) {
            const card = node('div', null, 'vip-ts-pool-pick'), tools = node('div', null, 'vip-ts-row');
            const pick = button(t('Пік', 'Pick'), () => { addPick({ label: map.label }); dirty = true; summary(); }, !editable('protocols'));
            tools.append(slotBadge(map.label), button(t('Перегляд', 'Preview'), () => showMap(map.label)), pick);
            card.append(tools, mapVisual(map, true)); maps.append(card); pickButtons.push({ map, button: pick, card });
        }
        if (!pool.length) maps.append(node('p', t('Спочатку додай мапи у маппул цієї стадії.', 'Add maps to this stage’s pool first.')));
        right.append(maps); layout.append(left, middle, right); body.append(layout);
        if (!protocol.picks.length) showMap(''); summary();
    }
    function protocolsView() {
        heading(names.protocols, t('Обери матч — відкриється робочий шит із рахунком, піками й маппулом.', 'Choose a match to open its score, picks and mappool workspace.'));
        if (!current.schedule.length) body.append(node('p', t('Спочатку створи матч у розкладі.', 'Create a match in Schedule first.')), button(names.schedule, () => navigate('schedule')));
        for (const match of current.schedule) {
            const row = node('div', null, 'vip-ts-card'); row.append(node('h3', `${match.name}: ${match.team1} vs ${match.team2}`), button(t('Відкрити рефшит', 'Open ref sheet'), () => protocolView(match.id)));
            const index = current.protocols.findIndex(p => p.schedule_id === match.id); if (index >= 0) row.append(button(t('Видалити протокол', 'Delete ref sheet'), () => removeRow('protocols', index), !editable('protocols'))); body.append(row);
        }
    }
    function resultsView() {
        ({ overview: resultsOverview, performance: performanceView, poolstats: poolStatsView, individual: individualView, placements: placementsView })[resultSection]();
    }
    function resultsOverview() {
        heading(names.results, t('Результати протоколів та огляд імпортованих скорів для обраної стадії.', 'Ref sheet results and imported score overview for the selected stage.'));
        if (current.schedule.length) body.append(table([t('Матч', 'Match'), names.stages, t('Червоні', 'Red team'), t('Сині', 'Blue team'), t('Рахунок', 'Score'), t('Переможець', 'Winner'), t('Статус', 'Status'), ''], current.schedule.map(match => {
            const stage = current.stages.find(s => s.id === match.stage_id), protocol = current.protocols.find(p => p.schedule_id === match.id), result = protocol ? core.score(protocol, stage?.best_of || 7) : null;
            return [match.name, stage?.name, node('span', match.team1, 'vip-ts-red'), node('span', match.team2, 'vip-ts-blue'), result ? `${result.red} : ${result.blue}` : '—', result?.winner ? (result.winner === 'red' ? match.team1 : match.team2) : '—', protocol?.forfeit ? 'FF' : result?.winner ? t('Завершено', 'Finished') : result && (result.red || result.blue) ? t('Триває', 'In progress') : t('Не зіграно', 'Not played'), button(t('Рефшит', 'Ref sheet'), () => protocolView(match.id))];
        })));
        const data = statsData();
        if (!data.scores.length) { statsEmpty(); return; }
        const metrics = node('div', null, 'vip-ts-stats-metrics');
        for (const [label, count, target] of [[t('Зіграні лобі', 'Played lobbies'), data.matches.length, 'results'], [t('Гравці', 'Players'), data.performance.length, 'performance'], [t('Скори', 'Scores'), data.scores.length, 'individual'], [t('Мапи в пулі', 'Pool maps'), data.pool.length, 'poolstats']]) { const b = button('', () => navigate(target)); b.append(node('strong', count), node('span', label)); metrics.append(b); }
        body.append(metrics, node('p', `${t('Ручні виключення', 'Manual exclusions')}: ${data.excluded} · ${t('Скори поза пулом у файлі', 'Out-of-pool scores in file')}: ${data.skipped}`, 'vip-ts-note'));
        body.append(table([t('Лобі', 'Lobby'), t('Назва', 'Name'), t('Мапи', 'Maps'), t('Гравці', 'Players'), t('Скори', 'Scores')], data.matches.map(m => [lobbyLink(m.id), m.name, m.maps, m.players, m.scores])));
        body.append(node('p', t('Статистику імпортованих скорів можна перемикати кнопками внизу розділу «Результати». Рахунок матчу визначається протоколом, а не кількістю скорів.', 'Switch imported score statistics using the buttons at the bottom of Results. Match wins come from ref sheets, not score counts.'), 'vip-ts-note'));
    }
    const statsCache = new WeakMap();
    function statsData() {
        let stages = statsCache.get(current); if (!stages) { stages = new Map(); statsCache.set(current, stages); }
        if (!stages.has(stageId)) stages.set(stageId, window.VipTournamentStats.calculate(current, stageId));
        return stages.get(stageId);
    }
    const number = (value, digits = 0) => Number(value).toLocaleString(ua ? 'uk-UA' : 'en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
    const percent = value => `${number(value * 100, 2)}%`;
    function playerLink(player) {
        const a = node('a', player.name || player.username, 'vip-ts-player'); a.href = `https://osu.ppy.sh/users/${player.id || player.user_id}`; a.target = '_blank'; a.rel = 'noopener noreferrer';
        const image = node('img'); image.src = `https://a.ppy.sh/${player.id || player.user_id}`; image.alt = ''; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer'; a.prepend(image); return a;
    }
    function lobbyLink(id) { const a = node('a', `#${id}`); a.href = `https://osu.ppy.sh/community/matches/${id}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
    function statsTable(headers, items, row) {
        const wrapper = node('div'); let offset = 0;
        function draw() {
            coverObserver?.disconnect(); wrapper.replaceChildren(table(headers, items.slice(offset, offset + 100).map((item, i) => row(item, offset + i))));
            if (items.length > 100) { const nav = node('div', null, 'vip-ts-toolbar'); nav.append(button(t('← Назад', '← Previous'), () => { offset -= 100; draw(); }, offset === 0), node('span', `${offset + 1}–${Math.min(offset + 100, items.length)} / ${items.length}`), button(t('Далі →', 'Next →'), () => { offset += 100; draw(); }, offset + 100 >= items.length)); wrapper.append(nav); }
        }
        draw(); return wrapper;
    }
    function statsEmpty() { body.append(node('p', t('Немає скорів для цієї стадії. Якщо XLSX імпортовано в старій версії, власнику потрібно повторити імпорт у Налаштуваннях — попередній імпорт не зберігав результати.', 'No scores for this stage. If the XLSX was imported with an older version, the owner needs to reimport it in Settings: the previous importer did not save results.'), 'vip-ts-readonly')); }
    function performanceView() {
        heading(names.performance, t('MC, MVP та AVG за зіграними мапами. AVG і MC використовують нормалізовані скори без множників модів, як у Stats v5.', 'MC, MVP and AVG across played maps. AVG and MC use normalized scores without mod multipliers, as in Stats v5.'));
        const data = statsData(); if (!data.scores.length) { statsEmpty(); return; }
        body.append(statsTable(['#', t('Гравець', 'Player'), 'MC ↓', t('Зіграно', 'Played'), 'MVP', 'AVG', t('Сер. точність', 'Avg. accuracy'), t('Найкращий скор', 'Highest score'), t('Лобі', 'Lobby')], data.performance, (p, i) => [i + 1, playerLink(p), number(p.mc, 3), `${p.played} (${percent(p.participation)})`, p.mvps, number(p.avg), percent(p.accuracy), `${p.best.label} · ${p.best.grade} · ${number(p.best.adjusted)}`, lobbyLink(p.best.match_id)]));
        const detail = node('details', null, 'vip-ts-card'); detail.append(node('summary', t('Як рахується MC', 'How MC is calculated')), node('p', t('Для кожної зіграної мапи у матчі: нормалізований скор гравця / середній скор цієї мапи за стадію. MC = сума цих відношень × 2 / (зіграні мапи + 2). MVP — найкращий скор мапи у лобі. Ручні виключення не враховуються.', 'For each played map in a match: player normalized score / that map’s average adjusted score across the stage. MC = sum of these ratios × 2 / (maps played + 2). MVP is the best score on a map in its lobby. Manual exclusions are omitted.'))); body.append(detail);
    }
    function poolStatsView() {
        heading(names.poolstats, t('Найкращі скори, середня точність та частота гри мапи. Множники модів збережені; для FM застосовано множники з файлу.', 'Best scores, average accuracy and map play counts. Mod multipliers are retained; FM uses the workbook multipliers.'));
        const data = statsData(); if (!data.scores.length) { statsEmpty(); return; }
        body.append(statsTable([t('Слот', 'Slot'), t('Мапа', 'Beatmap'), t('Найкращий гравець', 'Best player'), t('Скор', 'Score'), t('Точність', 'Accuracy'), t('Моди', 'Mods'), t('Лобі', 'Lobby'), 'AVG', t('Сер. точність', 'Avg. accuracy'), t('Піки / лобі', 'Picks / lobbies')], data.maps, m => [slotBadge(m.map.label), mapVisual(m.map), m.best ? playerLink(m.best) : '—', m.best ? `${m.best.grade} · ${number(m.best.adjusted)}` : '—', m.best ? percent(m.best.accuracy) : '—', m.best?.display_mods || '—', m.best ? lobbyLink(m.best.match_id) : '—', m.scores.length ? number(m.avg, 2) : '—', m.scores.length ? percent(m.accuracy) : '—', `${m.picks} / ${data.matches.length} (${percent(m.picks / data.matches.length)})`]));
        body.append(node('p', t('Піки — кількість лобі, де мапа має врахований скор. Банів у сирих скорах немає; їх видно у рефшитах.', 'Picks count lobbies with an included score on this map. Raw scores contain no bans; those remain in ref sheets.'), 'vip-ts-note'));
    }
    function individualView() {
        heading(names.individual, t('Усі враховані спроби на кожній мапі, від найвищого скора. Повторні ігри залишаються окремими рядками.', 'Every included attempt on each map, sorted by score. Repeat games remain separate rows.'));
        const data = statsData(); if (!data.scores.length) { statsEmpty(); return; }
        const filter = field(t('Мапа', 'Beatmap'), 'stats_map', 'select', '', [['', t('Усі мапи', 'All maps')], ...data.maps.map(m => [m.map.label, m.map.label])]), results = node('div', null, 'vip-ts-leaderboards'); body.append(filter.wrapper, results);
        let offset = 0;
        function draw() {
            coverObserver?.disconnect(); results.replaceChildren();
            const maps = data.maps.filter(m => !filter.input.value || m.map.label === filter.input.value);
            for (const m of maps.slice(offset, offset + 8)) {
                const card = node('section', null, 'vip-ts-card vip-ts-leaderboard'); card.append(slotBadge(m.map.label), mapVisual(m.map));
                if (!m.scores.length) card.append(node('p', t('Мапа не гралася.', 'This map was not played.')));
                else {
                    let scoreOffset = 0; const rows = node('div');
                    function drawScores() { rows.replaceChildren(table(['#', t('Гравець', 'Player'), t('Скор', 'Score'), t('Точність', 'Accuracy'), t('Комбо', 'Combo'), t('Моди', 'Mods'), t('Лобі', 'Lobby')], m.scores.slice(scoreOffset, scoreOffset + 20).map((s, i) => [scoreOffset + i + 1, playerLink(s), `${s.grade} · ${number(s.adjusted)}`, percent(s.accuracy), `${s.combo}x`, s.display_mods, lobbyLink(s.match_id)]))); if (m.scores.length > 20) rows.append(button(t('← Назад', '← Previous'), () => { scoreOffset -= 20; drawScores(); }, scoreOffset === 0), button(t('Далі →', 'Next →'), () => { scoreOffset += 20; drawScores(); }, scoreOffset + 20 >= m.scores.length)); }
                    drawScores(); card.append(rows);
                }
                results.append(card);
            }
            if (maps.length > 8) { const nav = node('div', null, 'vip-ts-toolbar'); nav.append(button(t('← Назад', '← Previous'), () => { offset -= 8; draw(); }, offset === 0), node('span', `${offset + 1}–${Math.min(offset + 8, maps.length)} / ${maps.length}`), button(t('Далі →', 'Next →'), () => { offset += 8; draw(); }, offset + 8 >= maps.length)); results.append(nav); }
        }
        filter.input.addEventListener('change', () => { offset = 0; draw(); }); draw();
    }
    function placementsView() {
        heading(names.placements, t('Z-Sum і найкращий результат кожного гравця на мапах. AVG ділиться на весь пул; пропущені мапи мають 0.', 'Z-Sum and each player’s best result on the pool maps. AVG is divided by the entire pool; missing maps count as 0.'));
        const data = statsData(); if (!data.scores.length) { statsEmpty(); return; }
        body.append(statsTable(['#', t('Гравець', 'Player'), 'Z-Sum ↓', 'AVG', ...data.pool.map(m => m.label)], data.placements, (p, i) => [i + 1, playerLink(p), number(p.zsum, 2), number(p.avg), ...p.values.map((v, n) => v ? `#${p.ranks[n]} · ${number(v)}` : '— · 0')]));
        body.append(node('p', t('Для кожної мапи: Φ((скор − середнє) / вибіркове стандартне відхилення), потім сума за пулом. Мапа з однаковими скорами всіх гравців дає 0, як у файлі. Це окремий рейтинг від MC.', 'For each map: Φ((score − mean) / sample standard deviation), then sum across the pool. A map with identical scores for all players contributes 0, as in the workbook. This ranking is separate from MC.'), 'vip-ts-note'));
    }
    function accessView() {
        body.append(node('p', t('Люди з доступом можуть переглядати весь шит. Позначки дозволяють редагувати лише відповідні секції. Власник завжди має повний доступ.', 'Members can view the whole sheet. Checkboxes grant editing for specific sections. The owner always has full access.')));
        const form = node('form'), idField = field('osu! ID', 'user_id', 'text', ''), grid = node('div', null, 'vip-ts-grid'); idField.input.required = true; idField.input.pattern = '[1-9][0-9]{0,9}'; grid.append(idField.wrapper);
        const inputs = sections.map(section => { const f = field(names[section], section, 'checkbox', false); grid.append(f.wrapper); return [section, f.input]; }); form.append(grid);
        const submit = node('button', t('Надати / оновити доступ', 'Grant / update access'), 'vip-ts-primary'); submit.type = 'submit'; submit.disabled = busy; form.append(submit);
        form.addEventListener('submit', event => { event.preventDefault(); void changeAccess({ user_id: idField.input.value.trim(), sections: inputs.filter(([, input]) => input.checked).map(([section]) => section) }); }); body.append(form);
        for (const member of current.members ?? []) {
            const row = node('div', null, 'vip-ts-card'); row.append(node('p', `osu! #${member.user_id} · ${member.sections.map(section => names[section]).join(', ') || t('Лише перегляд', 'View only')}`), button(t('Відкликати', 'Revoke'), () => { if (confirm(t('Відкликати доступ?', 'Revoke access?'))) void changeAccess({ user_id: member.user_id, sections: [], revoke: true }); }, busy)); body.append(row);
        }
    }
    async function changeAccess(value) {
        const serial = uiSerial; if (busy) return; busy = true; say(t('Оновлення доступів…', 'Updating access…'));
        try { const result = await api(`/${current.id}/access`, { revision: current.revision, ...value }); if (serial === uiSerial && overlay) { current = result; busy = false; renderCurrent(); say(t('Доступ оновлено.', 'Access updated.')); } }
        catch (error) { if (serial === uiSerial) say(error.message, true); }
        finally { if (serial === uiSerial) busy = false; }
    }
    function renderCurrent() {
        if (!overlay || !current) return; coverObserver?.disconnect(); body.replaceChildren(); dirty = false; body.scrollTop = 0;
        if (tab === 'access' && current.owner_id !== listing?.user_id) tab = 'mappools';
        workbookTitle.textContent = current.settings.name; workbookBar.hidden = false; workbookBar.replaceChildren();
        const toolbar = node('div', null, 'vip-ts-toolbar'); toolbar.append(button(t('← Усі турніри', '← All tournaments'), () => leaveEditor(() => { dirty = false; current = null; void showList(); })), button(t('Оновити', 'Refresh'), () => leaveEditor(() => { void selectTournament(current.id); }), busy));
        const stage = field(t('Стадія', 'Stage'), 'stage', 'select', stageId, stageOptions()); stage.input.addEventListener('change', () => { const next = stage.input.value; stage.input.value = stageId; leaveEditor(() => { stageId = next; activeScheduleId = ''; renderCurrent(); }); }); toolbar.append(stage.wrapper);
        if (matchId) toolbar.append(button(t('Застосувати до лобі', 'Apply to lobby'), applyTournament, !stageId || busy, true), button(t('Прибрати позначки', 'Remove labels'), () => { delete bindings[matchId]; bound = null; remember(); decorate(); say(t('Позначки прибрано.', 'Labels removed.')); }));
        toolbar.append(node('span', `${current.settings.public ? t('Публічний', 'Public') : t('Приватний', 'Private')} · ${t('Ревізія', 'Revision')} ${current.revision}`, 'vip-ts-workbook-meta'));
        workbookBar.append(toolbar); renderTabs();
        if (tab === 'protocols' && activeScheduleId && current.schedule.some(match => match.id === activeScheduleId)) { protocolView(activeScheduleId); return; }
        if (sections.includes(tab) && !editable(tab)) body.append(node('p', t('Режим перегляду: право редагування цієї секції не надано.', 'View mode: you do not have editing access to this section.'), 'vip-ts-readonly'));
        ({ setup: setupView, settings: settingsView, stages: stagesView, mappools: poolView, schedule: scheduleView, teams: teamsView, protocols: protocolsView, results: resultsView, access: accessView })[tab]?.();
    }
    function renderTabs() {
        sheetTabs.replaceChildren(); sheetTabs.hidden = false;
        resultNav.replaceChildren(); resultNav.hidden = tab !== 'results';
        if (tab === 'results') for (const section of resultSections) {
            const b = button(section === 'overview' ? t('Огляд результатів', 'Results overview') : names[section], () => { navigate(section); resultNav.querySelector(`[data-result-section="${section}"]`)?.focus(); });
            b.dataset.resultSection = section; b.setAttribute('aria-pressed', String(resultSection === section)); b.setAttribute('aria-controls', 'vip-ts-sheet'); resultNav.append(b);
        }
        const available = ['setup', ...sections, 'results', ...(current.owner_id === listing?.user_id ? ['access'] : [])];
        for (const section of available) {
            const b = button(names[section], () => navigate(section)); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(tab === section)); b.tabIndex = tab === section ? 0 : -1;
            b.setAttribute('aria-controls', 'vip-ts-sheet'); b.id = `vip-ts-tab-${section}`;
            b.addEventListener('keydown', event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const n = available.indexOf(section), next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : (n + (event.key === 'ArrowRight' ? 1 : -1) + available.length) % available.length; navigate(available[next]); document.getElementById(`vip-ts-tab-${available[next]}`)?.focus(); });
            sheetTabs.append(b);
        }
        body.setAttribute('aria-labelledby', `vip-ts-tab-${tab}`);
    }
    async function selectTournament(id) {
        const serial = ++uiSerial; busy = true; say(t('Завантаження…', 'Loading…'));
        try { const data = await api(`/${encodeURIComponent(id)}`); if (serial !== uiSerial || !overlay) return; if (current?.id !== id) activeScheduleId = ''; current = data; stageId = current.stages.some(stage => stage.id === stageId) ? stageId : current.stages[0]?.id ?? ''; busy = false; renderCurrent(); say(''); }
        catch (error) { if (serial === uiSerial) say(error.message, true); }
        finally { if (serial === uiSerial) busy = false; }
    }
    async function showList() {
        dirty = false; coverObserver?.disconnect(); workbookBar.hidden = true; sheetTabs.hidden = true; resultNav.hidden = true; workbookTitle.textContent = t('Турніри та рефшити', 'Tournaments & ref sheets'); body.removeAttribute('aria-labelledby');
        const serial = ++uiSerial; busy = true; body.replaceChildren(node('p', t('Завантаження турнірів…', 'Loading tournaments…')));
        try {
            const data = await api(`?page=${page}&search=${encodeURIComponent(query)}`); if (serial !== uiSerial || !overlay) return;
            listing = data; busy = false; body.replaceChildren(); heading(t('Турнірні шити', 'Tournament workbooks'), t('Твої турніри та шити, до яких тобі надали доступ.', 'Your tournaments and workbooks shared with you.'));
            const tools = node('div', null, 'vip-ts-toolbar'), search = node('input'); search.value = query; search.placeholder = t('Знайти турнір', 'Search tournaments'); search.setAttribute('aria-label', search.placeholder);
            const searchNow = () => { query = search.value.trim(); page = 1; void showList(); }; search.addEventListener('keydown', event => { if (event.key === 'Enter') searchNow(); });
            tools.append(search, button(t('Пошук', 'Search'), searchNow), button(t('Створити турнір', 'Create tournament'), () => {
                body.replaceChildren(); const f = node('form'), fieldName = field(t('Назва турніру', 'Tournament name'), 'name', 'text', ''); fieldName.input.required = true; fieldName.input.maxLength = 100; f.append(fieldName.wrapper);
                const submit = node('button', t('Створити приватний турнір', 'Create private tournament'), 'vip-ts-primary'); submit.type = 'submit'; f.append(submit, button(t('Назад', 'Back'), () => showList()));
                f.addEventListener('submit', async event => { event.preventDefault(); if (busy) return; const createSerial = uiSerial; busy = true; submit.disabled = true; try { const created = await api('', { name: fieldName.input.value.trim() }); if (createSerial === uiSerial && overlay) { current = created; stageId = current.stages[0]?.id ?? ''; tab = 'settings'; busy = false; renderCurrent(); } } catch (error) { if (createSerial === uiSerial) { say(error.message, true); submit.disabled = false; } } finally { if (createSerial === uiSerial) busy = false; } }); body.append(f);
            }, !data.user_id, true)); body.append(tools);
            if (!data.user_id) body.append(node('p', t('Публічні шити доступні для перегляду. Для створення та приватних шитів увійди через osu! в попапі.', 'Public sheets are available to view. Sign in with osu! in the popup to create sheets or access private ones.')));
            for (const item of data.items) { const card = node('div', null, 'vip-ts-card'), row = node('div', null, 'vip-ts-row'); row.append(node('strong', item.name), node('span', item.public ? t('Публічний', 'Public') : t('Приватний', 'Private'), 'vip-ts-note'), button(t('Відкрити', 'Open'), () => selectTournament(item.id))); card.append(row, node('p', `${t('Власник', 'Owner')}: osu! #${item.owner_id}`)); body.append(card); }
            if (!data.items.length) body.append(node('p', t('Доступних турнірів немає. Створи свій або попроси власника надати доступ за твоїм osu! ID.', 'No tournaments found. Create one or ask its owner to grant access to your osu! ID.')));
            const nav = node('div', null, 'vip-ts-toolbar'); nav.append(button(t('Назад', 'Previous'), () => { page--; void showList(); }, page <= 1), node('span', `${page} / ${data.pages}`), button(t('Далі', 'Next'), () => { page++; void showList(); }, page >= data.pages)); body.append(nav); say('');
        } catch (error) { if (serial === uiSerial && overlay) { body.replaceChildren(button(t('Спробувати ще раз', 'Try again'), showList)); say(error.message, true); } }
        finally { if (serial === uiSerial) busy = false; }
    }
    function close(force = false) { if (force !== true) { leaveEditor(() => close(true)); return; } uiSerial++; busy = false; dirty = false; coverObserver?.disconnect(); coverObserver = null; overlay?.remove(); overlay = null; document.documentElement.classList.remove('vip-ts-open'); document.removeEventListener('keydown', keys); focusBefore?.focus?.({ preventScroll: true }); }
    function keys(event) {
        if (!overlay) return;
        if (event.key === 'Escape') { event.preventDefault(); const discard = overlay.querySelector('.vip-ts-discard'); if (discard) discard.remove(); else close(); }
        if (event.key === 'Tab') {
            const scope = overlay.querySelector('.vip-ts-discard') || overlay;
            const items = [...scope.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')].filter(item => item.getClientRects().length && item.tabIndex >= 0);
            if (!items.length) return;
            if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus(); }
            else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
        }
    }
    function open() {
        if (overlay) return; focusBefore = document.activeElement; overlay = node('div', null, 'vip-ts-overlay');
        const modal = node('section', null, 'vip-ts-modal'); modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'vip-ts-title');
        const header = node('div', null, 'vip-ts-header'), brand = node('div', null, 'vip-ts-brand'), mark = node('span', 'osu!', 'vip-ts-logo'), title = node('div');
        workbookTitle = node('h2', t('Турніри та рефшити', 'Tournaments & ref sheets')); workbookTitle.id = 'vip-ts-title'; title.append(workbookTitle, node('span', t('ТУРНІРНИЙ РОБОЧИЙ ПРОСТІР', 'TOURNAMENT WORKSPACE'), 'vip-ts-eyebrow')); brand.append(mark, title);
        const x = button('×', () => close()); x.className = 'vip-ts-close'; x.setAttribute('aria-label', t('Закрити', 'Close'));
        const headerActions = node('div', null, 'vip-ts-header-actions'); themeButton = button('', toggleTheme); themeButton.className = 'vip-ts-theme-toggle'; headerActions.append(themeButton, x); header.append(brand, headerActions);
        workbookBar = node('div', null, 'vip-ts-workbook-bar'); workbookBar.hidden = true;
        body = node('div', null, 'vip-ts-body'); body.id = 'vip-ts-sheet'; body.setAttribute('role', 'tabpanel');
        body.addEventListener('input', event => { if (event.target.closest('form,.vip-ts-protocol')) dirty = true; });
        sheetTabs = node('div', null, 'vip-ts-tabs'); sheetTabs.setAttribute('role', 'tablist'); sheetTabs.setAttribute('aria-label', t('Аркуші турніру', 'Tournament worksheets')); sheetTabs.hidden = true;
        resultNav = node('nav', null, 'vip-ts-result-nav'); resultNav.setAttribute('aria-label', t('Розділи результатів', 'Result sections')); resultNav.hidden = true;
        status = node('div', '', 'vip-ts-status'); status.setAttribute('role', 'status');
        modal.append(header, workbookBar, body, resultNav, sheetTabs, status); overlay.append(modal); applyTheme(); document.body.append(overlay); document.documentElement.classList.add('vip-ts-open'); document.addEventListener('keydown', keys); x.focus(); void showList();
    }
    function sync(profileHelpers) {
        if (profileHelpers) helpers = profileHelpers;
        const next = location.pathname.match(/^\/community\/matches\/(\d+)\/?$/)?.[1] ?? '';
        const profile = /^\/users\/\d+(?:\/|$)/.test(location.pathname);
        const oldRoute = matchId;
        if (next !== matchId) {
            matchId = next; routeSerial++; games = new Map(); bound = null; document.querySelectorAll('.vip-ts-badge').forEach(badge => badge.remove());
            if (overlay) close(true);
            const serial = routeSerial;
            if (next) ready.then(async () => {
                if (serial !== routeSerial) return;
                try { const json = JSON.parse(document.getElementById('json-events')?.textContent ?? '{}'); if (String(json.match?.id) === next) updateGames(next, json.events?.filter(event => event.game).map(event => event.game) ?? []); } catch (_) {}
                if (!bindings[next]?.id) return;
                try { const data = await api(`/${encodeURIComponent(bindings[next].id)}`); if (serial === routeSerial) { bound = data; decorate(); } } catch (_) { /* Unavailable sheets never retain old labels. */ }
            });
        }
        const title = t('Турніри та рефшити', 'Tournaments & ref sheets');
        if (profile && (!profileButtonReady || !profileButtonEnabled)) {
            helpers?.remove('vip-refsheet-btn');
            document.getElementById('vip-ts-launch')?.remove();
        } else if (profile && helpers) {
            document.getElementById('vip-ts-launch')?.remove();
            if (!document.getElementById('vip-refsheet-btn')) helpers.mount({ id: 'vip-refsheet-btn', order: 7, kind: 'refsheet', title, label: t('Рефшити', 'Ref sheets'), icon, onClick: open });
        } else {
            helpers?.remove('vip-refsheet-btn');
            if ((next || profile) && !document.getElementById('vip-ts-launch')) { const launch = button('', open); launch.id = 'vip-ts-launch'; launch.className = 'vip-ts-launch'; launch.setAttribute('aria-label', title); launch.innerHTML = icon; launch.append(node('span', t('Рефшити', 'Ref sheets'))); document.body.append(launch); }
            else if (!next && !profile) document.getElementById('vip-ts-launch')?.remove();
        }
        if (oldRoute === next) decorate();
    }
    function importView() {
        const box = node('div', null, 'vip-ts-card'); box.style.marginTop = '18px'; box.append(node('h3', t('Імпорт XLSX', 'Import XLSX')), node('p', t('Ref Sheet Template v2: налаштування, маппули, розклад і команди. Stats v5: маппули, фони, учасники та сирі скори з ручними виключеннями Filter Scores. MC, статистика мап і Z-Sum обчислюються заново. XLSX до 8 MiB. Підтвердження замінить дані турніру.', 'Ref Sheet Template v2: settings, pools, schedule and teams. Stats v5: pools, covers, participants and raw scores with Filter Scores exclusions. MC, map statistics and Z-Sum are recalculated. XLSX up to 8 MiB. Confirmation replaces tournament data.')));
        const file = node('input'); file.type = 'file'; file.accept = '.xlsx'; file.setAttribute('aria-label', t('Файл рефшита XLSX', 'Ref sheet XLSX file'));
        file.addEventListener('change', async () => {
            const serial = uiSerial, id = current.id;
            try {
                const selectedFile = file.files[0];
                if (!selectedFile) return;
                await globalThis.VipFeatures.load('importer');
                if (serial !== uiSerial || current?.id !== id || !overlay) return;
                const imported = await window.VipRefSheetImport.read(selectedFile);
                if (serial !== uiSerial || current?.id !== id || !overlay) return;
                const stage = field(t('Стадія для імпортованого розкладу', 'Stage for imported schedule'), 'import_stage', 'select', imported.schedule[0]?.stage_id || imported.stages[0]?.id, imported.stages.map(s => [s.id, s.name]));
                body.replaceChildren(node('h3', t('Перевір імпорт', 'Review import')), node('p', `${imported.settings.name} · ${imported.stages.length} ${names.stages} · ${imported.mappools.length} ${names.mappools} · ${imported.schedule.length} ${names.schedule} · ${imported.teams.length} ${names.teams}`), node('p', t('Поточні протоколи, стадії й інші секції будуть замінені. Доступи учасників збережуться. Нові дані приватні. У Schedule немає колонки стадії — обери її тут, потім можна змінити окремі матчі.', 'Existing ref sheets, stages and other sections will be replaced. Member permissions are preserved. Imported data is private. Schedule has no stage column; choose it here, then adjust individual matches.')), stage.wrapper, button(t('Замінити дані цим імпортом', 'Replace data with this import'), () => { imported.schedule.forEach(match => { match.stage_id = stage.input.value; }); void save('import', imported); }, busy, true), button(t('Скасувати', 'Cancel'), renderCurrent));
                if (imported.statistics) { const stats = imported.statistics; body.insertBefore(node('p', `${t('Скори в пулі', 'Pool scores')}: ${stats.scores.filter(s => !s.excluded).length} · ${t('Ручні виключення', 'Manual exclusions')}: ${stats.scores.filter(s => s.excluded).length} · ${t('Поза пулом', 'Out of pool')}: ${stats.skipped_unpooled}`, 'vip-ts-readonly'), stage.wrapper); }
            } catch (error) { if (serial === uiSerial && overlay) say(error.message, true); }
        }); box.append(file); body.append(box);
    }
    try {
        chrome.storage.onChanged?.addListener((changes, namespace) => {
            if (namespace !== 'local' || !Object.prototype.hasOwnProperty.call(changes, profileButtonKey)) return;
            const value = changes[profileButtonKey].newValue;
            profileButtonEnabled = value == null || value === true || value === 1 || value === '1';
            profileButtonReady = true;
            sync();
        });
    } catch (_) {}
    window.VipTournaments = { sync, updateGames, open };
    sync();
})();
