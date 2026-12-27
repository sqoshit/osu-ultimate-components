// Read-only imports for Ref Sheet Template v2 and Stats v5. Never executes formulas.
(function (root) {
    'use strict';
    const MAX_EXPANDED = 48 * 1024 * 1024;
    function checkZip(buffer) {
        const view = new DataView(buffer);
        let end = -1;
        for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
            if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === buffer.byteLength) { end = i; break; }
        }
        if (end < 0 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw new Error('Invalid XLSX archive');
        const count = view.getUint16(end + 10, true), central = view.getUint32(end + 16, true);
        if (!count || count > 256 || central >= end) throw new Error('XLSX archive has too many entries');
        let cursor = central, expanded = 0;
        for (let n = 0; n < count; n++) {
            if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) throw new Error('Invalid XLSX directory');
            expanded += view.getUint32(cursor + 24, true);
            if (expanded > MAX_EXPANDED) throw new Error('Expanded XLSX exceeds 48 MiB');
            cursor += 46 + view.getUint16(cursor + 28, true) + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
        }
        if (cursor > end) throw new Error('Invalid XLSX directory size');
    }
    function fromSheets(sheets, date1904 = false) {
        if (sheets.Mappools?.A1 === 'Round' && sheets.Mappools?.B1 === 'Pick') return fromStats(sheets);
        const settings = sheets.Settings, maps = sheets.Mappools, schedule = sheets.Schedule, teams = sheets['Team List'];
        if (!settings || !maps || !schedule || !teams) throw new Error('Expected Settings, Mappools, Schedule and Team List sheets');
        const text = (sheet, cell) => String(sheet[cell] ?? '').trim();
        const num = (cell, fallback) => settings[cell] === undefined || text(settings, cell) === '' ? fallback : Number(settings[cell]);
        const enabled = cell => ['1', 'true', 'yes'].includes(text(settings, cell).toLowerCase());
        const doc = {
            settings: { name: text(settings, 'D2'), abbreviation: text(settings, 'D3'), mode: num('D6', 0), team_format: text(settings, 'D4').toLowerCase() === 'solo' ? 'solo' : 'team', team_size: num('D5', 4), scoring: num('D8', 3) === 3 ? 'scorev2' : 'score', no_fail: enabled('D9'), public: false, forum_url: text(settings, 'D11'), sheet_url: text(settings, 'D12'), pick_timer: num('D13', 120), lineup_timer: num('D14', 120), bans_lost_minutes: num('D15', 10), forfeit_minutes: num('D16', 15), double_pick: enabled('D17'), double_ban: enabled('D18'), notes: '' },
            stages: [], mappools: [], schedule: [], teams: [], protocols: [],
        };
        if (!doc.settings.name) throw new Error('Settings!D2 must contain the tournament name');
        const stageIds = new Map();
        function stage(name, best = 7, bans = 1) {
            if (!stageIds.has(name)) {
                if (stageIds.size >= 32) throw new Error('Maximum 32 stages');
                const id = `import-stage-${stageIds.size + 1}`; stageIds.set(name, id); doc.stages.push({ id, name, best_of: best, bans });
            }
            return stageIds.get(name);
        }
        for (let row = 3; row <= 34; row++) {
            const name = text(settings, `G${row}`); if (name) stage(name, Number(settings[`H${row}`] || 7), Number(settings[`I${row}`] ?? 1));
        }
        for (let row = 4; row <= 1000; row++) {
            const label = text(maps, `C${row}`).toUpperCase(), id = text(maps, `D${row}`), name = text(maps, `B${row}`);
            if (!id && !label) continue;
            if (!id || !label || !name) throw new Error(`Incomplete mappool row ${row}`);
            if (doc.mappools.length >= 512) throw new Error('Maximum 512 mappool entries');
            const prefix = label.replace(/\d+$/, '');
            if (!['NM', 'HD', 'HR', 'DT', 'NC', 'HT', 'EZ', 'FL', 'FM', 'TB'].includes(prefix)) throw new Error(`Unsupported mod category ${prefix} in row ${row}`);
            const beatmap_id = root.VipTournamentCore.beatmapId(id);
            doc.mappools.push({ stage_id: stage(name), label, beatmap_id, title: text(maps, `E${row}`), mods: prefix === 'NM' ? [] : [prefix] });
        }
        if (!doc.stages.length) stage('Group Stage');
        // Schedule v2 has no stage column. Use Template!N2 when available, otherwise the first stage.
        const scheduleStage = stageIds.get(text(sheets.Template || {}, 'N2')) || doc.stages[0].id;
        for (let row = 4; row <= 1000; row++) {
            const name = text(schedule, `D${row}`); if (!name) continue;
            if (doc.schedule.length >= 500) throw new Error('Maximum 500 scheduled matches');
            let starts_at = '';
            const date = schedule[`E${row}`], time = schedule[`F${row}`];
            if (date !== undefined && date !== '') {
                if (!Number.isFinite(Number(date)) || time !== undefined && !Number.isFinite(Number(time))) throw new Error(`Invalid Excel date in schedule row ${row}`);
                const millis = Date.UTC(date1904 ? 1904 : 1899, date1904 ? 0 : 11, date1904 ? 1 : 30) + Math.round((Number(date) + Number(time || 0)) * 86400000);
                starts_at = new Date(millis).toISOString();
            }
            const mp = text(schedule, `O${row}`).match(/(?:matches\/|^)(\d+)\/?$/)?.[1];
            doc.schedule.push({ id: `import-match-${row}`, stage_id: scheduleStage, name, starts_at, team1: text(schedule, `G${row}`), team2: text(schedule, `H${row}`), referee: text(schedule, `I${row}`), streamer: text(schedule, `J${row}`), commentator1: text(schedule, `K${row}`), commentator2: text(schedule, `L${row}`), lobby_id: mp ? Number(mp) : null, notes: '' });
        }
        for (let row = 3; row <= 1000; row++) {
            const name = text(teams, `B${row}`); if (!name) continue;
            if (doc.teams.length >= 256) throw new Error('Maximum 256 teams');
            doc.teams.push({ id: `import-team-${row}`, name, players: [...'CDEFGHIJK'].map(col => text(teams, `${col}${row}`)).filter(Boolean) });
        }
        return doc;
    }
    function fromStats(sheets) {
        const text = (s, cell) => String(s?.[cell] ?? '').trim(), settings = sheets.Settings || {}, maps = sheets.Mappools;
        if (settings.B3 && !/^score(?:v2)?$/i.test(text(settings, 'B3').replace(/\s+/g, ''))) throw new Error('This results import supports Score and Score v2 scoring.');
        const doc = { settings: { name: text(settings, 'B9') ? `${text(settings, 'B9')} tournament` : 'Imported tournament', abbreviation: '', mode: 0, team_format: text(settings, 'B4').includes('1v1') ? 'solo' : 'team', team_size: Number(settings.B5) || 1, scoring: /v2/i.test(text(settings, 'B3')) ? 'scorev2' : 'score', no_fail: ['1', 'true'].includes(text(settings, 'B6').toLowerCase()), public: false, notes: '' }, stages: [], mappools: [], schedule: [], teams: [], protocols: [] };
        const stageIds = new Map(), setIds = new Map(), dump = sheets._score_dump || {};
        for (let row = 3; row <= 5002; row++) { const id = Number(dump[`C${row}`]), sid = Number(dump[`D${row}`]); if (id > 0 && sid > 0 && Number.isSafeInteger(sid)) setIds.set(id, sid); }
        for (let row = 2; row <= 1000; row++) {
            const name = text(maps, `A${row}`), label = text(maps, `B${row}`).toUpperCase(), raw = text(maps, `D${row}`);
            if (!name && !label && !raw) continue;
            if (!name || !label || !raw) throw new Error(`Incomplete mappool row ${row}`);
            if (!stageIds.has(name)) { const id = `import-stage-${stageIds.size + 1}`; stageIds.set(name, id); doc.stages.push({ id, name, best_of: 7, bans: 1 }); }
            if (doc.stages.length > 32 || doc.mappools.length >= 512) throw new Error('Too many stages or pool maps');
            const prefix = label.replace(/\d+$/, ''); if (!['NM', 'HD', 'HR', 'DT', 'NC', 'HT', 'EZ', 'FL', 'FM', 'TB'].includes(prefix)) throw new Error(`Unsupported mod category ${prefix}`);
            const id = root.VipTournamentCore.beatmapId(raw);
            doc.mappools.push({ stage_id: stageIds.get(name), label, beatmap_id: id, title: text(maps, `E${row}`).slice(0, 200), mods: prefix === 'NM' ? [] : [prefix], beatmapset_id: setIds.get(id) || null });
        }
        if (!doc.mappools.length) throw new Error('No mappool entries in Stats v5 workbook');
        const teams = new Map();
        for (let row = 2; row <= 1000; row++) {
            const user = text(sheets.Teams, `A${row}`), nickname = text(sheets.Teams, `B${row}`), teamName = text(sheets.Teams, `C${row}`) || nickname;
            if (!teamName || !user && !nickname) continue;
            if (!teams.has(teamName)) teams.set(teamName, { id: `import-team-${teams.size + 1}`, name: teamName, players: [] });
            teams.get(teamName).players.push(user || nickname);
        }
        doc.teams = [...teams.values()];
        const enabled = value => ['1', 'true'].includes(String(value).toLowerCase());
        const multipliers = {};
        for (let row = 16; row <= 31; row++) {
            const mod = text(settings, `A${row}`).toUpperCase(), value = Number(settings[`B${row}`]);
            if (mod && Number.isFinite(value) && value > 0) multipliers[mod] = value;
        }
        const stats = { rules: { enforce_nf: enabled(settings.B6), count_failed: settings.B7 === undefined || enabled(settings.B7), calculation: text(settings, 'B8') || 'Z-Sum', fm_multipliers: multipliers }, scores: [], skipped_unpooled: 0 };
        if (stats.rules.calculation !== 'Z-Sum') throw new Error('This results import supports Z-Sum. Select Z-Sum in the source workbook Settings before importing.');
        const links = sheets['Match LinksIDs'] || {}, allowed = new Set(Object.keys(links).filter(k => /^A\d+$/.test(k) && k !== 'A1').map(k => Number(text(links, k).match(/(?:matches\/|^)(\d+)\/?$/)?.[1])).filter(Boolean));
        if (dump.A2 !== 'match_id' && Object.keys(dump).some(k => /^A\d+$/.test(k) && Number(k.slice(1)) >= 3 && Number(dump[k]) > 0)) throw new Error('Expected match_id in _score_dump!A2.');
        if (dump.A2 === 'match_id') {
            for (let row = 3; row <= 5002; row++) {
                const match = Number(dump[`A${row}`]); if (!match) continue;
                if (allowed.size && !allowed.has(match)) continue;
                const beatmap = Number(dump[`C${row}`]), candidates = doc.mappools.filter(m => m.beatmap_id === beatmap);
                if (!candidates.length) { stats.skipped_unpooled++; continue; }
                const mods = text(dump, `U${row}`).toUpperCase();
                const active = candidates.filter(m => m.stage_id === stageIds.get(text(settings, 'B9')));
                const options = active.length ? active : candidates;
                const matched = options.length === 1 ? options : root.VipTournamentCore.slots({ beatmap_id: beatmap, mods: mods.match(/[A-Z]{2}/g) || [] }, options, options[0].stage_id);
                if (matched.length !== 1) throw new Error(`Ambiguous pool slot for score row ${row}`);
                const map = matched[0], filterRow = row - 1;
                const fmCell = maps[`C${doc.mappools.indexOf(map) + 2}`];
                const fm = fmCell === undefined ? ['FM', 'TB'].includes(map.mods[0]) : enabled(fmCell);
                const score = { stage_id: map.stage_id, label: map.label, beatmap_id: beatmap, match_id: match, match_name: text(dump, `B${row}`).slice(0, 200), user_id: Number(dump[`I${row}`]), username: text(dump, `J${row}`).slice(0, 100), score: Number(dump[`K${row}`]), normalized: Number(dump[`L${row}`]), accuracy: Number(dump[`M${row}`]), combo: Number(dump[`N${row}`]), mods, grade: text(dump, `V${row}`), passed: enabled(dump[`W${row}`]), freemod: fm, excluded: enabled(sheets['Filter Scores']?.[`B${filterRow}`]), source_row: row };
                if (![score.score, score.normalized, score.accuracy, score.combo, score.user_id].every(Number.isFinite) || !score.username) throw new Error(`Incomplete score row ${row}`);
                stats.scores.push(score);
            }
        }
        doc.statistics = stats;
        return doc;
    }
    async function read(file) {
        if (!file || file.size > 8 * 1024 * 1024 || !/\.xlsx$/i.test(file.name)) throw new Error('Choose an XLSX file up to 8 MiB');
        const buffer = await file.arrayBuffer(); checkZip(buffer);
        const zip = await root.JSZip.loadAsync(buffer);
        const parser = new DOMParser();
        let inflated = 0;
        async function xml(path, optional = false) {
            const entry = zip.file(path); if (!entry) { if (optional) return null; throw new Error(`Missing XLSX part: ${path}`); }
            // A dishonest ZIP header must not bypass the expansion budget.
            const raw = await new Promise((resolve, reject) => {
                const decoder = new TextDecoder('utf-8', { fatal: true }), parts = [];
                const stream = entry.internalStream('uint8array');
                stream.on('data', chunk => {
                    inflated += chunk.byteLength;
                    if (inflated > MAX_EXPANDED) { stream.pause(); reject(new Error('Expanded XLSX exceeds 48 MiB')); return; }
                    try { parts.push(decoder.decode(chunk, { stream: true })); }
                    catch (error) { stream.pause(); reject(error); }
                }).on('error', reject).on('end', () => { try { parts.push(decoder.decode()); resolve(parts.join('')); } catch (error) { reject(error); } }).resume();
            });
            if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw new Error('Unsupported XML declarations');
            const doc = parser.parseFromString(raw, 'application/xml');
            if (doc.querySelector('parsererror')) throw new Error(`Invalid XML: ${path}`);
            return doc;
        }
        const shared = await xml('xl/sharedStrings.xml', true);
        const strings = [...(shared?.getElementsByTagNameNS('*', 'si') ?? [])].map(si => [...si.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join(''));
        const workbook = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels');
        const targets = new Map([...rels.getElementsByTagNameNS('*', 'Relationship')].filter(rel => rel.getAttribute('TargetMode') !== 'External').map(rel => [rel.getAttribute('Id'), rel.getAttribute('Target')]));
        const sheets = {};
        for (const sheet of workbook.getElementsByTagNameNS('*', 'sheet')) {
            const name = sheet.getAttribute('name'); if (!['Settings', 'Mappools', 'Schedule', 'Team List', 'Template', 'Teams', '_score_dump', 'Filter Scores', 'Match LinksIDs'].includes(name)) continue;
            const id = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
            const target = targets.get(id) || '';
            if (target.includes('..') || !/^(?:\/?xl\/)?worksheets\/[^/]+\.xml$/.test(target)) throw new Error('Invalid sheet path');
            const path = target.replace(/^\//, '').startsWith('xl/') ? target.replace(/^\//, '') : `xl/${target}`;
            const data = await xml(path), cells = {};
            for (const cell of data.getElementsByTagNameNS('*', 'c')) {
                const ref = cell.getAttribute('r');
                if (name === '_score_dump' && /^A[1-9]\d*$/.test(ref) && Number(ref.slice(1)) > 5002 && !cell.getElementsByTagNameNS('*', 'f').length && cell.getElementsByTagNameNS('*', 'v')[0]?.textContent) throw new Error('Maximum 5000 score rows; split the results workbook before importing.');
                if (!/^[A-Z]{1,2}[1-9]\d{0,3}$/.test(ref) || Number(ref.match(/\d+$/)[0]) > (['_score_dump', 'Filter Scores'].includes(name) ? 5002 : 1000)) continue;
                if (cell.getElementsByTagNameNS('*', 'f').length) continue; // Ignore stale cached formula outputs.
                const type = cell.getAttribute('t'), raw = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent;
                if (type === 's') cells[ref] = strings[Number(raw)] ?? '';
                else if (type === 'inlineStr') cells[ref] = [...cell.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('');
                else if (type === 'str') cells[ref] = raw ?? '';
                else if (raw != null && raw !== '') cells[ref] = Number(raw);
            }
            sheets[name] = cells;
        }
        return fromSheets(sheets, ['1', 'true'].includes(workbook.getElementsByTagNameNS('*', 'workbookPr')[0]?.getAttribute('date1904')));
    }
    const api = { read, fromSheets, fromStats, checkZip };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.VipRefSheetImport = api;
})(globalThis);
