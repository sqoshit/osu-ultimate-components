// Independent implementation of the osuplus match-cost formula.
(function (root) {
    'use strict';
    const id = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? String(value) : null;
    const multiplier = value => Number.isFinite(Number(value)) && Number(value) >= 0.01 && Number(value) <= 100 ? Number(value) : 1;
    function hasEZ(mods) {
        if (typeof mods === 'number') return (mods & 2) !== 0;
        if (typeof mods === 'string') return (mods.toUpperCase().match(/[A-Z]{2}/g) || []).includes('EZ');
        return Array.isArray(mods) && mods.some(mod => (typeof mod === 'string' ? mod : mod?.acronym)?.toUpperCase() === 'EZ');
    }
    function normalize(game, ezMultiplier = 1) {
        if (!game || !id(game.id) || !game.end_time || !Array.isArray(game.scores)) return null;
        // Tag/co-op and accuracy/combo scoring need different comparisons.
        if (!['score', 'scorev2'].includes(game.scoring_type) || !['head-to-head', 'team-vs'].includes(game.team_type)) return null;
        const scores = new Map();
        for (const row of game.scores) {
            const userId = id(row.user_id);
            const rawValue = row.total_score ?? row.score;
            const value = rawValue == null ? NaN : Number(rawValue) * (hasEZ(row.mods) || hasEZ(game.mods) ? multiplier(ezMultiplier) : 1);
            if (!userId || !Number.isFinite(value) || value < 0 || scores.has(userId)) continue;
            const accuracy = row.accuracy == null ? NaN : Number(row.accuracy);
            const rawTeam = row.match?.team ?? row.team;
            const team = rawTeam === 'red' || rawTeam === 1 ? 'red' : rawTeam === 'blue' || rawTeam === 2 ? 'blue' : null;
            scores.set(userId, { userId, value, team, accuracy: Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 1 ? accuracy : null });
        }
        return { id: id(game.id), teamType: game.team_type, scores: [...scores.values()] };
    }
    function calculate(games, selected, ezMultiplier = 1) {
        const players = new Map();
        const teams = new Map();
        let included = 0, skipped = 0, comparable = 0, missingTeams = 0;
        const seen = new Set();
        for (const raw of games) {
            const gameId = id(raw?.id);
            if (!selected.has(gameId) || seen.has(gameId)) continue;
            seen.add(gameId);
            const game = normalize(raw, ezMultiplier);
            const total = game?.scores.reduce((sum, score) => sum + score.value, 0) ?? 0;
            if (!game || !game.scores.length || !Number.isFinite(total)) { skipped++; continue; }
            included++;
            const canCompare = game.scores.length >= 2 && total > 0;
            if (canCompare) comparable++;
            const mean = total / game.scores.length;
            const top = Math.max(...game.scores.map(score => score.value));
            for (const score of game.scores) {
                const player = players.get(score.userId) ?? { id: score.userId, plays: 0, mcPlays: 0, sum: 0, scoreSum: 0, accuracySum: 0, accuracyCount: 0, tops: 0 };
                player.plays++;
                if (canCompare) { player.sum += score.value / mean; player.mcPlays++; }
                player.scoreSum += score.value;
                if (score.accuracy !== null) { player.accuracySum += score.accuracy; player.accuracyCount++; }
                if (canCompare && score.value === top) player.tops++;
                players.set(player.id, player);
            }
            if (game.teamType === 'team-vs') {
                if (game.scores.some(score => !score.team)) { missingTeams++; continue; }
                const totals = new Map();
                for (const score of game.scores) totals.set(score.team, (totals.get(score.team) ?? 0) + score.value);
                for (const [team, scoreSum] of totals) {
                    const stats = teams.get(team) ?? { id: team, plays: 0, scoreSum: 0 };
                    stats.plays++;
                    stats.scoreSum += scoreSum;
                    teams.set(team, stats);
                }
            }
        }
        return { included, skipped, comparable, missingTeams,
            teams: [...teams.values()].map(team => ({ ...team, averageScore: team.scoreSum / team.plays })).sort((a, b) => b.averageScore - a.averageScore || a.id.localeCompare(b.id)),
            players: [...players.values()].map(player => ({
            ...player, cost: player.mcPlays ? 2 * player.sum / (player.mcPlays + 2) : null, averageRatio: player.mcPlays ? player.sum / player.mcPlays : null,
            averageScore: player.scoreSum / player.plays,
            averageAccuracy: player.accuracyCount ? player.accuracySum / player.accuracyCount : null,
        })).sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1) || b.averageScore - a.averageScore || Number(a.id) - Number(b.id)) };
    }
    const api = { normalize, calculate, multiplier };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.VipMatchCostCore = api;
})(globalThis);
