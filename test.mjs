import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import core from './features/match-cost/match-cost-core.js';
const game={id:1,end_time:'done',scoring_type:'scorev2',team_type:'team-vs',scores:[
 {user_id:2,team:'red',score:100,mods:['EZ']},{user_id:3,team:'blue',score:200}]};
const ids=new Set(['1']);
const r=core.calculate([game,game],ids,2);
assert.equal(r.included,1);
assert.equal(r.teams.length,2);
assert.equal(r.players[0].cost,2/3);
assert.equal(core.calculate([game],new Set()).included,0);
assert.equal(core.normalize({...game,end_time:null}),null);
assert.equal(core.calculate([game],ids).players[0].id,'3');
console.log('Match Cost OK');
globalThis.self=globalThis;
globalThis.fetch=async url=>new Response(await readFile(url));
const {standardResult}=await import('./live/standard.mjs');
const osuSource='osu file format v14\n[General]\nMode:0\n[Difficulty]\nCircleSize:4\nOverallDifficulty:8\nApproachRate:9\nHPDrainRate:6\nSliderMultiplier:1.4\nSliderTickRate:1\n[TimingPoints]\n0,500,4,2,1,60,1,0\n[HitObjects]\n'+Array.from({length:60},(_,i)=>[100+i%2*210,192,1000+i*200,1,0,'0:0:0:0:'].join(',')).join('\n');
for(const n of [0,30,60]){
 const result=await standardResult({osuSource,score:{ruleset_id:0,beatmap:{mode_int:0,ar:9,cs:4,accuracy:8,drain:6},mods:[],max_combo:n,accuracy:1,statistics:{great:n},maximum_statistics:{great:n}}},n<60);
 console.log(n,result);
 assert.ok(n===0?result.pp===0:Number.isFinite(result.pp)&&result.pp>0);
 if(n===60)assert.equal(result.maxCombo,60);
}
import engine from './features/calculator/pp-calculator.js';
import vm from 'node:vm';
const attrs={star_rating:5.7,max_combo:1200,aim_difficulty:2.7,speed_difficulty:2.4,
  speed_note_count:410,aim_difficult_slider_count:75,slider_factor:0.93,
  aim_difficult_strain_count:70,speed_difficult_strain_count:81,
  reading_difficulty:0.74,reading_difficult_note_count:125,aim_top_weighted_slider_factor:0.35,
  speed_top_weighted_slider_factor:0.26,great_hit_window:22,mono_stamina_factor:0.23,
  rhythm_difficulty:1.9,consistency_factor:0.83,maximum_legacy_combo_score:3000000,
  legacy_score_base_multiplier:3,nested_score_per_object:27};
const base={beatmap:{max_combo:1200,count_circles:800,count_sliders:190,count_spinners:10,
  ar:9,accuracy:8,drain:5},statistics:{great:940,ok:50,meh:7,miss:3,slider_tail_hit:185,
  large_tick_hit:100,large_tick_miss:2,small_tick_hit:40,small_tick_miss:6},max_combo:740,
  accuracy:0.956,mods:['HD']};
const cases=[0,1,2,3].map(ruleset_id=>({...base,ruleset_id}));
cases.push({...cases[0],mods:['CL','HD'],legacy_total_score:2050000},
  {...cases[0],mods:[{acronym:'DT',settings:{speed_change:1.25}}]},
  {...cases[1],pp_system:'legacy'});
const expected=[
 [125.49595488,157.54279115,0.9642313546423136],
 [348.21705719,364.76536125,0.968],
 [280.28085118,396.50621173,0.9945004582951421],
 [181.39313413,186.60059252,0.9608333333333333],
 [105.15390399,151.11374754,0.9608333333333333],
 [147.48244479,182.15033826,0.9642313546423136],
 [349.84054732,362.31944148,0.968]
];
const snapshot=JSON.stringify(cases);
for (const [i,score] of cases.entries()) {
  const result=engine.computeIfFc(score,attrs);
  const [now,fc,acc]=expected[i];
  assert.ok(Math.abs(result.currentPp-now)<0.001);
  assert.ok(Math.abs(result.pp-fc)<0.001);
  assert.ok(Math.abs(result.fcAccuracy-acc)<1e-10);
}
assert.equal(JSON.stringify(cases),snapshot);
assert.equal(engine.buildScore(null),null);
assert.equal(engine.buildScore({...base,ruleset_id:4}),null);
const mid={...attrs,overall_difficulty:5,approach_rate:5};
for (const ruleset_id of [0,1]) {
  const get=od=>engine.buildScore({...base,ruleset_id,pp_system:'legacy'},{...mid,overall_difficulty:od}).calculator;
  assert.ok(get(5).pp>0);
  assert.ok(Math.abs(get(5).pp-get(4.99999999).pp)<0.001);
}
const source=await readFile('features/calculator/pp-calculator.js','utf8');
for(const name of ['window','self']){
  const scope=vm.createContext({});
  scope[name]=scope;
  vm.runInContext(source,scope);
  assert.equal(scope[name].PpCalc.buildScore(cases[0],attrs).calculator.pp,engine.buildScore(cases[0],attrs).calculator.pp);
}
console.log('Four modes, stable, custom rate, FC, midpoint and browser/worker exports OK');


// A score can identify a map when an .osr header has no checksum.
// Use a minimal header and a placeholder compressed block. No player data is needed.
const {default: replay} = await import('./extension/beatmap-viewer/replay.js');
function replayHeader(hash) {
  const field = hash ? Buffer.from([11, hash.length, ...Buffer.from(hash)]) : Buffer.of(0);
  return Buffer.concat([
    Buffer.alloc(5), field, Buffer.alloc(2), // mode, version, map, player and replay strings
    Buffer.alloc(32), Buffer.of(13, 0, 0, 0), Buffer.alloc(13) // stats, length and payload
  ]);
}
for (const hash of ['', '0'.repeat(32)]) {
  const bytes = replayHeader(hash);
  assert.equal(replay.header(bytes, 12345).beatmapHash, hash);
  for (const id of [undefined, 0, -1, 'invalid']) {
    assert.throws(() => replay.header(bytes, id), /MD5/);
  }
}
assert.throws(() => replay.header(replayHeader('invalid'), 12345), /MD5/);
const mapHash = '0123456789abcdef'.repeat(2);
assert.equal(replay.header(replayHeader(mapHash), 12345).beatmapHash, mapHash);
console.log('Replay header and beatmap ID fallback OK');
