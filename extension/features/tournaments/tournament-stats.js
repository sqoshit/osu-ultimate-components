// Stats v5 calculations use raw scores, never cached spreadsheet formulas.
(function (root) {
    'use strict';
    const sum = values => values.reduce((a, b) => a + b, 0);
    const mean = values => values.length ? sum(values) / values.length : 0;
    function cdf(x) {
        // Abramowitz & Stegun 7.1.26; absolute error below 1.5e-7.
        const sign = x < 0 ? -1 : 1, z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + .3275911 * z);
        const erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t) * Math.exp(-z * z);
        return (1 + sign * erf) / 2;
    }
    function calculate(doc, stageId) {
        const source = doc.statistics || { scores: [] }, pool = doc.mappools.filter(m => m.stage_id === stageId);
        const rules = source.rules || {}, all = (source.scores || []).filter(s => s.stage_id === stageId);
        const scores = all.filter(s => !s.excluded).map(s => ({ ...s, adjusted: s.score * (s.freemod ? (rules.fm_multipliers?.[s.mods.replace(/NF/g, '')] ?? 1) : 1) * (rules.count_failed === false && !s.passed ? 0 : 1), display_mods: rules.enforce_nf ? s.mods.replace(/NF/g, '') || 'NM' : s.mods || 'NM' }));
        scores.sort((a, b) => b.adjusted - a.adjusted || a.source_row - b.source_row);
        const byMap = new Map(), byUser = new Map(), byMatch = new Map(), games = new Map(), wins = new Map();
        const push = (index, key, score) => { if (!index.has(key)) index.set(key, []); index.get(key).push(score); };
        for (const score of scores) { push(byMap, score.label, score); push(byUser, score.user_id, score); push(byMatch, score.match_id, score); push(games, `${score.match_id}:${score.label}`, score); }
        for (const game of games.values()) wins.set(game[0].user_id, (wins.get(game[0].user_id) || 0) + 1);
        const maps = pool.map(map => {
            const rows = byMap.get(map.label) || [], matches = new Set(rows.map(s => s.match_id));
            return { map, scores: rows, best: rows[0], avg: mean(rows.map(s => s.adjusted)), accuracy: mean(rows.map(s => s.accuracy)), picks: matches.size };
        });
        const mapAverages = new Map(maps.map(m => [m.map.label, m.avg]));
        const matches = [...byMatch].map(([id, rows]) => ({ id, name: rows[0].match_name, maps: new Set(rows.map(s => s.label)).size, scores: rows.length, players: new Set(rows.map(s => s.user_id)).size }));
        const matchSizes = new Map(matches.map(m => [m.id, m.maps]));
        const users = [...byUser.keys()];
        const performance = users.map(id => {
            const rows = byUser.get(id), playedMatches = [...new Set(rows.map(s => s.match_id))], seen = new Set();
            let contribution = 0;
            for (const score of rows) { const key = `${score.match_id}:${score.label}`, average = mapAverages.get(score.label) || 0; if (!seen.has(key) && average > 0) contribution += score.normalized / average; seen.add(key); }
            const possible = sum(playedMatches.map(id => matchSizes.get(id)));
            return { id, name: rows[0].username, mc: 2 * contribution / (rows.length + 2), played: rows.length, participation: possible ? rows.length / possible : 0, mvps: wins.get(id) || 0, avg: mean(rows.map(s => s.normalized)), accuracy: mean(rows.map(s => s.accuracy)), best: rows[0] };
        }).sort((a, b) => b.mc - a.mc || b.avg - a.avg);
        // The workbook's solo format uses the best per-match map total, then zeros
        // for missing pool entries. Its Z-Sum is a sum of normal CDFs, using STDEV.S.
        const placements = users.map(id => {
            const totals = new Map();
            for (const s of byUser.get(id)) { if (!totals.has(s.label)) totals.set(s.label, new Map()); const matches = totals.get(s.label); matches.set(s.match_id, (matches.get(s.match_id) || 0) + s.adjusted); }
            return { id, name: byUser.get(id)[0].username, values: pool.map(map => Math.max(0, ...(totals.get(map.label)?.values() || []))), ranks: [], zsum: 0 };
        });
        for (let i = 0; i < pool.length; i++) {
            const values = placements.map(p => p.values[i]), avg = mean(values), sd = values.length > 1 ? Math.sqrt(sum(values.map(v => (v - avg) ** 2)) / (values.length - 1)) : 0;
            const ranks = new Map(); values.slice().sort((a, b) => b - a).forEach((value, i) => { if (!ranks.has(value)) ranks.set(value, i + 1); });
            for (const player of placements) {
                player.ranks.push(ranks.get(player.values[i]));
                if (sd > 0) player.zsum += cdf((player.values[i] - avg) / sd);
            }
        }
        for (const player of placements) player.avg = mean(player.values);
        placements.sort((a, b) => b.zsum - a.zsum || b.avg - a.avg);
        return { pool, maps, scores, matches, performance, placements, excluded: all.filter(s => s.excluded).length, skipped: source.skipped_unpooled || 0 };
    }
    const api = { calculate, cdf };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.VipTournamentStats = api;
})(globalThis);
