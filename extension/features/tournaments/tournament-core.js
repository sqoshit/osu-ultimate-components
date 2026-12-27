// Pure helpers shared by the editor, lobby labels and tests.
(function (root) {
    'use strict';
    const mods = list => [...new Set((Array.isArray(list) ? list : []).map(mod => String(mod && typeof mod === 'object' ? mod.acronym : mod).toUpperCase()).map(mod => mod === 'NC' ? 'DT' : mod).filter(mod => !['NF', 'SD', 'PF', 'NM', ''].includes(mod)))].sort();
    function slots(game, pool, stageId) {
        const actual = mods(game.mods);
        return pool.filter(item => item.stage_id === stageId && Number(item.beatmap_id) === Number(game.beatmap_id ?? game.beatmap?.id)).filter(item => item.mods?.some(mod => ['FM', 'TB'].includes(mod)) || JSON.stringify(mods(item.mods)) === JSON.stringify(actual));
    }
    function beatmapId(value) {
        const text = String(value).trim();
        if (/^[1-9]\d*$/.test(text)) return Number(text);
        const url = new URL(text);
        if (url.hostname !== 'osu.ppy.sh') throw new Error('Use an osu! beatmap URL or ID');
        const id = url.pathname.match(/^\/(?:b|beatmaps)\/(\d+)\/?$/)?.[1] ?? url.hash.match(/^#(?:osu|taiko|fruits|mania)\/(\d+)$/)?.[1];
        if (!id) throw new Error('Select a difficulty URL, not a beatmapset URL');
        return Number(id);
    }
    function mapCommands(item, settings) {
        const free = item.mods?.some(mod => ['FM', 'TB'].includes(mod));
        const selected = [...new Set([...(free ? ['Freemod'] : item.mods ?? []), ...(settings.no_fail ? ['NF'] : [])])];
        return [`!mp map ${item.beatmap_id} ${settings.mode}`, `!mp mods ${selected.join(' ') || 'None'}`];
    }
    function matchCommands(match, settings) {
        const teamMode = settings.team_format === 'team' ? 2 : 0;
        const slots = Math.min(16, settings.team_format === 'team' ? settings.team_size * 2 + 3 : 3);
        const refs = [match.referee, match.streamer, match.commentator1, match.commentator2].filter(Boolean).map(name => /^\d+$/.test(name) ? `#${name}` : name.replace(/\s/g, '_'));
        return [`!mp make ${settings.abbreviation || settings.name}: (${match.team1}) vs (${match.team2})`, `!mp set ${teamMode} ${settings.scoring === 'scorev2' ? 3 : 0} ${slots}`, ...(refs.length ? [`!mp addref ${[...new Set(refs)].join(' ')}`] : []), `!mp timer ${settings.pick_timer}`, `!mp timer ${settings.lineup_timer}`, '!mp start 5', '!mp abort', '!mp aborttimer'];
    }
    function score(protocol, bestOf) {
        const red = protocol.picks.filter(pick => pick.winner === 'red').length;
        const blue = protocol.picks.filter(pick => pick.winner === 'blue').length;
        const target = Math.floor(bestOf / 2) + 1;
        return { red, blue, winner: protocol.forfeit || (red >= target ? 'red' : blue >= target ? 'blue' : '') };
    }
    function metadata(data, id) {
        if (Number(data?.id) !== Number(id)) throw new Error('Beatmap metadata does not match the selected difficulty');
        const set = data.beatmapset ?? {};
        const clean = (value, limit) => String(value ?? '').replace(/[\x00-\x1f]/g, ' ').slice(0, limit);
        const number = (value, max) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
        const sid = Number(data.beatmapset_id ?? set.id);
        return { beatmapset_id: Number.isSafeInteger(sid) && sid > 0 && sid <= 2147483647 ? sid : null,
            title: clean(`${set.artist ? `${set.artist} - ` : ''}${set.title || `Beatmap #${id}`}${data.version ? ` [${data.version}]` : ''}`, 200),
            artist: clean(set.artist, 200), version: clean(data.version, 200), creator: clean(set.creator, 100),
            stars: number(data.difficulty_rating, 100), bpm: number(data.bpm, 10000), total_length: Number.isInteger(data.total_length) ? number(data.total_length, 86400) : null };
    }
    function cover(item) {
        const id = Number(item?.beatmapset_id);
        return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? `https://assets.ppy.sh/beatmaps/${id}/covers/cover.jpg` : '';
    }
    function setMetadata(set, id) {
        const map = set?.beatmaps?.find(map => Number(map.id) === Number(id));
        if (!map) throw new Error('The page does not contain the selected difficulty');
        return metadata({ ...map, beatmapset_id: set.id, beatmapset: set }, id);
    }
    function osuMetadata(text, id) {
        if (!/^osu file format v\d+/m.test(text)) throw new Error('Invalid osu! beatmap file');
        const section = text.match(/^\[Metadata\]\s*\r?\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m)?.[1] || '';
        const fields = Object.fromEntries(section.split(/\r?\n/).filter(line => line.includes(':')).map(line => { const n = line.indexOf(':'); return [line.slice(0, n).trim(), line.slice(n + 1).trim()]; }));
        if (Number(fields.BeatmapID) !== Number(id)) throw new Error('The file does not match the selected difficulty');
        const result = metadata({ id, version: fields.Version, beatmapset_id: Number(fields.BeatmapSetID), beatmapset: { artist: fields.Artist, title: fields.Title, creator: fields.Creator } }, id);
        if (!result.beatmapset_id) throw new Error('The beatmap file has no uploaded set ID');
        return result;
    }
    const api = { slots, beatmapId, mapCommands, matchCommands, score, metadata, cover, setMetadata, osuMetadata };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.VipTournamentCore = api;
})(globalThis);
