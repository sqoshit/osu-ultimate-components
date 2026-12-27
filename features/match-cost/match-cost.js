(() => {
    'use strict';
    if (globalThis.VipMatchCost || !globalThis.VipMatchCostCore) return;
    const core = globalThis.VipMatchCostCore;
    const storageKey = 'vipMatchCostPools';
    let state = null, pools = {}, saveTimer;
    const ready = new Promise(resolve => {
        try { chrome.storage.local.get(storageKey, result => {
            if (!chrome.runtime.lastError && result?.[storageKey] && typeof result[storageKey] === 'object') pools = result[storageKey];
            resolve();
        }); } catch (_) { resolve(); }
    });
    const language = String(localStorage.getItem('osu_custom_bg_lang') || 'en').toLowerCase();
    const ukrainian = ['ua', 'uk', 'uk-ua'].includes(language);
    const tr = (ua, en) => ukrainian ? ua : en;
    const number = new Intl.NumberFormat(ukrainian ? 'uk-UA' : 'en-US', { maximumFractionDigits: 0 });
    const route = () => location.pathname.match(/^\/community\/matches\/(\d+)\/?$/)?.[1] ?? null;
    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    }
    function save() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            if (state) pools[state.id] = { updated: Date.now(), selected: [...state.selected].slice(0, 1000), ezMultiplier: state.ezMultiplier };
            pools = Object.fromEntries(Object.entries(pools).sort((a, b) => (b[1]?.updated ?? 0) - (a[1]?.updated ?? 0)).slice(0, 20));
            try { chrome.storage.local.set({ [storageKey]: pools }, () => { void chrome.runtime.lastError; }); } catch (_) {}
        }, 250);
    }
    function toggle(gameId, checked) {
        if (!state) return;
        checked ? state.selected.add(gameId) : state.selected.delete(gameId);
        // Update immediately so a navigation before the debounce doesn't lose selection.
        pools[state.id] = { updated: Date.now(), selected: [...state.selected].slice(0, 1000), ezMultiplier: state.ezMultiplier };
        save(); render(); syncPicks();
    }
    function title(game) {
        const beatmap = game.beatmap;
        return beatmap ? `${beatmap.beatmapset?.title ?? beatmap.title ?? 'Beatmap'} [${beatmap.version ?? game.beatmap_id}]` : `Beatmap #${game.beatmap_id}`;
    }
    function pick(game, inline) {
        const label = element('label', undefined, inline ? 'vip-mc__pick' : '');
        const input = document.createElement('input'); input.type = 'checkbox';
        input.dataset.vipMcGame = String(game.id); input.checked = state.selected.has(String(game.id));
        input.addEventListener('change', () => toggle(String(game.id), input.checked));
        label.append(input, element('span', inline ? tr("Додати в пул match-cost", "Include in match-cost pool") : title(game)));
        if (inline) label.append(element('span', mapAverage(game), 'vip-mc__map-avg'));
        return label;
    }
    function mapAverage(game) {
        const scores = core.normalize(game, state?.ezMultiplier)?.scores ?? [];
        return scores.length ? tr(`Середній скор лобі: ${number.format(scores.reduce((sum, score) => sum + score.value, 0) / scores.length)} · ${scores.length} гравців`, `Lobby mean score: ${number.format(scores.reduce((sum, score) => sum + score.value, 0) / scores.length)} · ${scores.length} players`) : tr("Немає результатів", "No scores");
    }
    function syncPicks() {
        if (!state) return;
        for (const card of document.querySelectorAll('.mp-history-game')) {
            const gameId = card.id.match(/^(?:playlist|game)-(\d+)$/)?.[1];
            const game = state.games.get(gameId);
            const old = card.querySelector(':scope > .vip-mc__pick');
            if (!game || !core.normalize(game)) { old?.remove(); continue; }
            if (!old) card.prepend(pick(game, true));
            else {
                const average = old.querySelector('.vip-mc__map-avg');
                const value = mapAverage(game);
                if (average && average.textContent !== value) average.textContent = value;
            }
        }
        for (const input of document.querySelectorAll('input[data-vip-mc-game]')) input.checked = state.selected.has(input.dataset.vipMcGame);
    }
    function merge(data, target) {
        if (state !== target || String(data?.match?.id) !== target.id || !Array.isArray(data.events)) return;
        for (const user of data.users ?? []) if (user && Number.isSafeInteger(Number(user.id))) target.users.set(String(user.id), String(user.username ?? user.id));
        for (const event of data.events.slice(0, 500)) {
            if (Number.isSafeInteger(Number(event.id))) target.oldest = Math.min(target.oldest, Number(event.id));
            const game = event.game;
            if (game && Number.isSafeInteger(Number(game.id)) && (target.games.has(String(game.id)) || target.games.size < 1000)) target.games.set(String(game.id), game);
        }
        if (Number.isSafeInteger(Number(data.first_event_id))) target.first = Number(data.first_event_id);
        target.loaded = true; render(); syncPicks();
        (globalThis.VipTournamentLauncher || window.VipTournaments)?.updateGames(target.id, target.games.values());
    }
    async function load(previous = false) {
        const target = state;
        if (!target || target.busy) return;
        target.busy = true; target.error = ''; render();
        const controller = new AbortController(); target.controller = controller;
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const url = new URL(`/community/matches/${target.id}`, location.origin);
            url.searchParams.set('limit', '100');
            if (previous && Number.isFinite(target.oldest)) url.searchParams.set('before', String(target.oldest));
            const oldestBefore = target.oldest;
            const response = await fetch(url, { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin', signal: controller.signal });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (String(data?.match?.id) !== target.id || !Array.isArray(data.events)) throw new Error(tr("Невідомий формат відповіді osu!", "Unexpected osu! response format"));
            merge(data, target);
            if (state === target && previous && target.oldest >= oldestBefore) {
                target.historyExhausted = true;
                target.error = tr("osu! не повернув раніших подій. Розрахунок охоплює лише завантажені мапи.", "osu! returned no earlier events. Results cover the loaded maps only.");
            }
        } catch (error) {
            if (state === target) target.error = error.name === 'AbortError' ? tr("Запит перервано або osu! не відповів. Спробуй оновити пізніше.", "Request cancelled or osu! timed out. Try refreshing later.") : tr(`Не вдалося отримати історію: ${error.message}`, `Could not load match history: ${error.message}`);
        } finally {
            clearTimeout(timeout);
            if (state === target) { target.busy = false; target.controller = null; render(); }
        }
    }
    function button(text, action, disabled = false) {
        const node = element('button', text); node.type = 'button'; node.disabled = disabled; node.addEventListener('click', action); return node;
    }
    function render() {
        if (!state?.panel?.isConnected) return;
        const panel = state.panel;
        const expanded = panel.querySelector('details')?.open ?? false;
        const focusGame = panel.contains(document.activeElement) ? document.activeElement.dataset.vipMcGame : null;
        panel.replaceChildren();
        panel.append(element('h3', 'Match-cost'));
        panel.append(element('p', tr("Обери мапи біля результатів нижче. Розминку залиш без позначки — у підсумок потрапляє лише твій пул.", "Select maps beside the results below. Leave warmups unchecked — only your selected pool counts.")));
        const tools = element('div', undefined, 'vip-mc__tools');
        tools.append(button(tr("Оновити результати", "Refresh results"), () => load(), state.busy));
        tools.append(button(tr("Раніші мапи", "Earlier maps"), () => load(true), state.busy || state.historyExhausted || state.games.size >= 1000 || !Number.isFinite(state.oldest) || state.oldest <= state.first));
        tools.append(button(tr("Обрати всі завантажені", "Select all loaded maps"), () => {
            for (const game of state.games.values()) if (core.normalize(game)) state.selected.add(String(game.id));
            pools[state.id] = { updated: Date.now(), selected: [...state.selected], ezMultiplier: state.ezMultiplier }; save(); render(); syncPicks();
        }, state.busy));
        tools.append(button(tr("Очистити пул", "Clear pool"), () => { state.selected.clear(); pools[state.id] = { updated: Date.now(), selected: [], ezMultiplier: state.ezMultiplier }; save(); render(); syncPicks(); }));
        const ezLabel = element('label', tr('Множник EZ ×', 'EZ multiplier ×'), 'vip-mc__multiplier');
        const ezInput = element('input');
        ezInput.type = 'number';
        ezInput.min = '0.1';
        ezInput.max = '100';
        ezInput.step = '0.1';
        // Keep previously saved custom values exact until the next adjustment.
        ezInput.defaultValue = Number.isInteger(state.ezMultiplier) ? state.ezMultiplier.toFixed(1) : String(state.ezMultiplier);
        ezInput.dataset.vipMcMultiplier = 'ez';
        const applyEZ = () => {
            if (ezInput.valueAsNumber === state.ezMultiplier) {
                ezInput.value = ezInput.defaultValue;
                return;
            }
            if (!ezInput.reportValidity() || !ezInput.value) return;
            state.ezMultiplier = core.multiplier(ezInput.value);
            pools[state.id] = { updated: Date.now(), selected: [...state.selected], ezMultiplier: state.ezMultiplier };
            save(); render(); syncPicks();
            state.panel.querySelector('[data-vip-mc-multiplier]')?.focus({ preventScroll: true });
        };
        ezInput.addEventListener('change', applyEZ);
        ezInput.addEventListener('wheel', event => {
            if (document.activeElement !== ezInput || event.ctrlKey || !event.deltaY) return;
            event.preventDefault();
            const previous = ezInput.valueAsNumber;
            if (event.deltaY < 0) ezInput.stepUp();
            else ezInput.stepDown();
            if (ezInput.valueAsNumber !== previous) applyEZ();
        }, { passive: false });
        ezLabel.append(ezInput); tools.append(ezLabel, button(tr('Застосувати', 'Apply'), applyEZ));
        panel.append(tools);
        panel.append(element('p', tr('Скори з EZ множаться на це значення перед розрахунком MC, AVG і топів. 1 = без корекції. Зберігається окремо для цього лобі.', 'EZ scores are multiplied by this value before calculating MC, AVG and top finishes. 1 = no adjustment. Saved separately for this lobby.'), 'vip-mc__status'));
        const result = core.calculate(state.games.values(), state.selected, state.ezMultiplier);
        const missing = [...state.selected].filter(id => !state.games.has(id)).length;
        const status = tr(`${result.included} мап у розрахунку · ${state.games.size} завантажено`, `${result.included} maps included · ${state.games.size} loaded`) + `${missing ? tr(` · ${missing} обраних мап ще не завантажено (натисни «Раніші мапи»)`, ` · ${missing} selected maps not loaded yet (click Earlier maps)`) : ''}${result.skipped ? tr(` · ${result.skipped} пропущено (немає придатних результатів)`, ` · ${result.skipped} skipped (no eligible scores)`) : ''}${result.comparable < result.included ? tr(` · ${result.comparable} мап для MC`, ` · ${result.comparable} maps eligible for MC`) : ''}`;
        const message = element('div', state.error || (state.busy ? tr("Завантаження історії…", "Loading match history…") : status), 'vip-mc__status'); message.setAttribute('role', 'status'); panel.append(message);
        if (state.games.size >= 1000) panel.append(element('p', tr("Досягнуто ліміт 1000 мап. Показано розрахунок завантаженого пулу.", "Reached the 1,000-map limit. Results cover the loaded pool.")));
        const details = element('details'); details.open = expanded; details.append(element('summary', tr("Пул мап та формула", "Map pool and formula")));
        const pool = element('div', undefined, 'vip-mc__pool');
        for (const game of [...state.games.values()].sort((a, b) => Number(a.id) - Number(b.id))) if (core.normalize(game)) pool.append(pick(game, false));
        details.append(pool, element('p', tr("AVG гравця = сума його скорів / кількість зіграних ним мап пулу. AVG команди = сума командних скорів / кількість зіграних командою мап; скор команди на мапі — сума скорів її гравців. Нульові результати й невдачі входять у AVG, пропущені мапи не стають нулями. Для MC результат кожного гравця ділиться на середній скор лобі на мапі; MC = 2 × сума відношень / (кількість мап для MC + 2). Для MC потрібні щонайменше два результати й ненульова сума. Підтримуються Score / ScoreV2, Head-to-head / Team-vs.", "Player AVG = total player score / maps played in the pool. Team AVG = total team score / maps played by the team; a team score is the sum of its players’ scores on that map. Zero scores and failed plays count toward AVG; absent plays are not zeros. For MC, each score is divided by the lobby mean on its map; MC = 2 × sum of ratios / (MC maps played + 2). MC requires at least two scores and a nonzero total. Supports Score / ScoreV2 and Head-to-head / Team-vs.")));
        panel.append(details);
        if (focusGame) panel.querySelector(`input[data-vip-mc-game="${focusGame.replace(/[^0-9]/g, '')}"]`)?.focus({ preventScroll: true });
        if (result.teams.length) {
            panel.append(element('h4', tr("AVG команд", "Team AVG")));
            const teamScroll = element('div', undefined, 'vip-mc__scroll');
            const teamTable = element('table'); teamTable.setAttribute('aria-label', tr("Середні скори команд вибраного пулу", "Average team scores for the selected pool"));
            const teamHead = element('thead'), teamHeader = element('tr');
            for (const name of [tr("Команда", "Team"), tr("AVG команди", "Team AVG"), tr("Сума скорів", "Total score"), tr("Мапи", "Maps")]) { const cell = element('th', name); cell.scope = 'col'; teamHeader.append(cell); }
            teamHead.append(teamHeader); teamTable.append(teamHead);
            const teamBody = element('tbody');
            for (const team of result.teams) {
                const row = element('tr');
                row.append(element('td', team.id === 'red' ? tr("Червона команда", "Red team") : tr("Синя команда", "Blue team"), `vip-mc__team-${team.id}`), element('td', number.format(team.averageScore)), element('td', number.format(team.scoreSum)), element('td', String(team.plays)));
                teamBody.append(row);
            }
            teamTable.append(teamBody); teamScroll.append(teamTable); panel.append(teamScroll);
        }
        if (result.missingTeams) panel.append(element('p', tr(`${result.missingTeams} командних мап не включено в AVG команд: osu! не повернув команду для всіх результатів.`, `${result.missingTeams} team maps excluded from Team AVG: osu! did not return team data for every score.`)));
        if (!result.players.length) { panel.append(element('p', tr("Обери хоча б одну завершену мапу з результатами гравців.", "Select at least one completed map with player scores."))); return; }
        const scroll = element('div', undefined, 'vip-mc__scroll');
        const table = element('table'); table.setAttribute('aria-label', tr("Порівняння гравців вибраного пулу", "Player comparison for the selected pool"));
        const head = element('thead'), header = element('tr');
        for (const name of [tr("Гравець", "Player"), 'MC ↓', tr("AVG гравця", "Player AVG"), tr("Відносно лобі", "Vs. lobby"), tr("Сер. точність", "Avg. accuracy"), tr("Мапи", "Maps"), tr("Топ-1", "Top finishes")]) { const cell = element('th', name); cell.scope = 'col'; header.append(cell); }
        head.append(header); table.append(head);
        const body = element('tbody');
        result.players.forEach((player, index) => {
            const row = element('tr'), name = element('td');
            const link = element('a', `${index + 1}. ${state.users.get(player.id) ?? `osu! #${player.id}`}`); link.href = `/users/${player.id}`; name.append(link); row.append(name);
            const cost = element('td', player.cost === null ? '—' : player.cost.toFixed(3)); cost.title = tr(`MC за ${player.mcPlays} мапами`, `MC across ${player.mcPlays} maps`); row.append(cost);
            const average = element('td', number.format(player.averageScore)); average.title = `${number.format(player.scoreSum)} / ${player.plays}`; row.append(average);
            const percent = player.averageRatio === null ? null : (player.averageRatio - 1) * 100;
            row.append(element('td', percent === null ? '—' : `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`, percent === null ? '' : percent >= 0 ? 'vip-mc__positive' : 'vip-mc__negative'));
            row.append(element('td', player.averageAccuracy === null ? '—' : `${(100 * player.averageAccuracy).toFixed(2)}%`), element('td', `${player.plays}/${result.included}`), element('td', String(player.tops)));
            body.append(row);
        });
        table.append(body); scroll.append(table); panel.append(scroll);
    }
    function sync() {
        const match = route();
        if (state?.id !== match) {
            state?.controller?.abort(); state?.panel?.remove();
            document.querySelectorAll('.vip-mc__pick').forEach(node => node.remove());
            state = match ? { id: match, games: new Map(), users: new Map(), selected: new Set(), ezMultiplier: 1, oldest: Infinity, first: 0, panel: null, busy: false, loaded: false } : null;
            const target = state;
            if (target) ready.then(() => {
                if (state !== target) return;
                target.selected = new Set((Array.isArray(pools[match]?.selected) ? pools[match].selected : []).slice(0, 1000).map(String));
                target.ezMultiplier = core.multiplier(pools[match]?.ezMultiplier);
                render(); syncPicks();
            });
        }
        if (!state) return;
        const host = document.querySelector('.mp-history-content');
        if (!host) return;
        if (!state.panel?.isConnected) { state.panel = element('section', undefined, 'vip-mc'); host.prepend(state.panel); render(); }
        const json = document.getElementById('json-events');
        if (json && state.source !== json) {
            state.source = json;
            try { merge(JSON.parse(json.textContent), state); } catch (_) {}
        }
        if (!state.loaded && !state.busy && !state.attempted) { state.attempted = true; void load(); }
        syncPicks();
    }
    window.addEventListener('message', event => {
        if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'VIP_MATCH_COST_DATA') return;
        sync();
        if (state && event.data.match === state.id) merge(event.data.data, state);
    });
    globalThis.VipMatchCost = { sync };
    sync();
})();
