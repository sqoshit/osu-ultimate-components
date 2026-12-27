// Local score and full-combo calculations never block playback/rendering.
import init, {Beatmap, Difficulty, Performance} from "../vendor/rosu_pp_js.js";
import "../features/calculator/pp-calculator.js";
let rosuReady;
const ready = () => rosuReady ||= init({module_or_path:new URL("../vendor/rosu_pp_js_bg.wasm", import.meta.url)});
let liveReady;
const liveEngine = () => liveReady ||= (async () => {
  const response = await fetch(new URL("../vendor/live-v19/calculator.wasm", import.meta.url));
  if (!response.ok) throw Error("Live PP calculator unavailable");
  return (await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
})();
const encoder=new TextEncoder(),decoder=new TextDecoder();
function liveAttributes(engine,source,mods) {
  if(mods.some(mod=>["AS","WU","WD"].includes(mod.acronym))) throw Error("Variable-rate mods are not supported");
  const call=(text,callback,json=false)=>{
    const bytes=encoder.encode(text),input=engine.allocate(bytes.length);let output=0,length=0;
    try {
      new Uint8Array(engine.memory.buffer,input,bytes.length).set(bytes);
      const packed=callback(input,bytes.length);
      if (!json) return packed;
      output=Number(packed&0xffffffffn);length=Number(packed>>32n);
      const attributes=JSON.parse(decoder.decode(new Uint8Array(engine.memory.buffer,output,length)));
      if(attributes.error)throw Error(attributes.error);
      return attributes;
    } finally {engine.deallocate(input,bytes.length);if(output)engine.deallocate(output,length);}
  };
  const handle=call(source,(p,n)=>engine.register_map(p,n));
  if(!handle)throw Error("Invalid map source");
  return call(JSON.stringify({mapHandle:handle,ruleset:0,mods}),(p,n)=>engine.calculate_request(p,n),true);
}
let standardMemo = null;
async function standardResult(data, live = false) {
  // Legacy replay flags expose NC together with DT; apply its rate once.
  data={...data,score:{...data.score,mods:data.score.mods.filter(mod=>mod.acronym!=="DT" || !data.score.mods.some(m=>m.acronym==="NC"))}};
  const engine=await liveEngine(),modsKey=JSON.stringify(data.score.mods);
  if (!standardMemo || standardMemo.source!==data.osuSource || standardMemo.mods!==modsKey) {
    standardMemo={source:data.osuSource,mods:modsKey,full:liveAttributes(engine,data.osuSource,data.score.mods),prefixes:new Map()};
  }
  const full=standardMemo.full;
  const objects=full.hit_circle_count+full.slider_count+full.spinner_count;
  const makeMap=a=>({...data.score.beatmap,max_combo:a.max_combo,count_circles:a.hit_circle_count,count_sliders:a.slider_count,count_spinners:a.spinner_count});
  const c=data.score.statistics,passed=(c.great||0)+(c.ok||0)+(c.meh||0)+(c.miss||0);
  let current=full;
  if(live && passed===0) return {pp:0,engine:"live-v19"};
  if(passed>0 && passed<objects){
    current=standardMemo.prefixes.get(passed);
    if (!current) {
    // Partial recordings use difficulty only through the objects reached.
    const lines=data.osuSource.split(/\r?\n/);let inObjects=false,index=0;
    const prefix=lines.filter(line=>{
      const trimmed=line.trim();
      if(/^\[[^\]]+\]$/.test(trimmed)){inObjects=trimmed==="[HitObjects]";return true;}
      return !inObjects || !/^\s*-?\d+\s*,/.test(line) || index++<passed;
    }).join("\n");
    current=liveAttributes(engine,prefix,data.score.mods);
    standardMemo.prefixes.set(passed,current);
    while(standardMemo.prefixes.size>16)standardMemo.prefixes.delete(standardMemo.prefixes.keys().next().value);
    }
  }
  const actualScore=data.mapPreviewLive?{...data.score,max_combo:Number(current.max_combo)||0}:data.score;
  const actual=self.PpCalc.buildScore({...actualScore,beatmap:makeMap(current),pp_system:"live-v19"},current);
  if(live)return {pp:finite(actual?.calculator.pp),engine:"live-v19"};
  const fcStatistics={...c,great:Math.max(0,objects-(c.ok||0)-(c.meh||0)),miss:0};
  const fc=self.PpCalc.buildScore({...data.score,beatmap:makeMap(full),pp_system:"live-v19",legacy_total_score:0,
    max_combo:full.max_combo,statistics:fcStatistics},full);
  const complete=passed===objects;
  const classic=actual?.calculator.usingClassicSliderAccuracy;
  return {pp:finite(actual?.calculator.pp),fcPp:finite(fc?.calculator_fc.pp),maxCombo:full.max_combo,
    fullCombo:complete && !(c.miss||0) && (data.score.max_combo>=full.max_combo || classic && actual?.calculator.effectiveMissCount===0),
    effectiveMissCount:finite(actual?.calculator.effectiveMissCount),engine:"live-v19"};
}
const finite = value => Number.isFinite(value) && value >= 0 ? value : null;
async function mapPreviewResult(data) {
  if (typeof data.osuSource !== "string" || data.osuSource.length > 32 * 1024 * 1024) throw Error("Invalid map source");
  const mods = Array.isArray(data.mods) ? data.mods : [];
  if (mods.some(mod => !mod || typeof mod.acronym !== "string")) throw Error("Invalid map mods");
  let map, difficulty, full, calculator, attributes;
  const mode = Number(data.mode) || 0;
  if (mode === 0) {
    const normalizedMods = mods.filter(mod => mod.acronym !== "DT" || !mods.some(item => item.acronym === "NC"));
    const full = liveAttributes(await liveEngine(), data.osuSource, normalizedMods);
    const objects = full.hit_circle_count + full.slider_count + full.spinner_count;
    const beatmap = data.difficulty || {};
    standardMemo = {source:data.osuSource,mods:JSON.stringify(normalizedMods),full,prefixes:new Map()};
    const score = {
      ruleset_id:0, mods, max_combo:full.max_combo, accuracy:1, legacy_total_score:0,
      statistics:{great:objects,ok:0,meh:0,miss:0}, maximum_statistics:{great:objects},
      beatmap:{ar:Number(beatmap.ar)||5,accuracy:Number(beatmap.od)||5,cs:Number(beatmap.cs)||5,drain:Number(beatmap.hp)||5,mode_int:0},
    };
    const result = await standardResult({osuSource:data.osuSource,score});
    return {pp:finite(Number(result.pp)),fcPp:finite(Number(result.fcPp)),maxCombo:finite(Number(result.maxCombo))};
  }

  try {
    await ready();
    map = new Beatmap(data.osuSource);
    difficulty = new Difficulty({mods,lazer:false});
    full = difficulty.calculate(map);
    const options = {mods,lazer:false,combo:Number(full.maxCombo)||0,misses:0,n300:0,n100:0,n50:0,nGeki:0,nKatu:0};
    if (mode === 1) options.n300 = Number(full.nObjects)||0;
    else if (mode === 2) {
      options.n300 = Number(full.nFruits)||0;
      options.n100 = Number(full.nDroplets)||0;
      options.n50 = Number(full.nTinyDroplets)||0;
    } else if (mode === 3) options.nGeki = Number(full.nObjects)||0;
    else throw Error("Unsupported ruleset");
    calculator = new Performance(options);
    attributes = calculator.calculate(map);
    return {pp:finite(Number(attributes.pp)),maxCombo:finite(Number(full.maxCombo))};
  } finally {
    attributes?.free();calculator?.free();full?.free();difficulty?.free();map?.free();
  }
}
let liveContext=null, liveMap=null;
let mapPreviewLiveContext=null;
const mapPreviewLiveCache=new Map();
function mapPreviewHitObjectLayout(lines) {
  let header=-1,end=lines.length,inside=false;
  const objects=[];
  for(let index=0;index<lines.length;index++){
    const line=lines[index],section=line.trim();
    if(/^\[[^\]]+\]$/.test(section)){
      if(inside){end=index;break;}
      if(section==="[HitObjects]"){header=index;inside=true;continue;}
    }
    if(inside && /^\s*-?\d+\s*,/.test(line))objects.push(index);
  }
  return {header,end,objects};
}
function mapPreviewPrefix(context,count) {
  const {lines,header,end,objects}=context;
  if(header<0)throw Error("Beatmap has no hit objects");
  const kept=objects.slice(0,Math.max(0,Math.min(objects.length,Math.trunc(count)))).map(index=>lines[index]);
  return [...lines.slice(0,header+1),...kept,...lines.slice(end)].join("\n");
}
async function mapPreviewLiveResult(context,count) {
  if(count<=0)return {pp:0,passedObjects:0};
  const source=mapPreviewPrefix(context,count),mode=context.mode;
  if(mode===0){
    const score={ruleset_id:0,mods:context.mods,max_combo:count,accuracy:1,legacy_total_score:0,
      statistics:{great:count,ok:0,meh:0,miss:0},maximum_statistics:{great:count},
      beatmap:{ar:Number(context.difficulty.ar)||5,accuracy:Number(context.difficulty.od)||5,
        cs:Number(context.difficulty.cs)||5,drain:Number(context.difficulty.hp)||5,mode_int:0}};
    const result=await standardResult({osuSource:source,score,mapPreviewLive:true},true);
    return {pp:finite(Number(result.pp)),passedObjects:count};
  }
  let map,difficulty,full,calculator,attributes;
  try{
    await ready();map=new Beatmap(source);difficulty=new Difficulty({mods:context.mods,lazer:false});
    full=difficulty.calculate(map);
    const options={mods:context.mods,lazer:false,combo:Number(full.maxCombo)||0,misses:0,n300:0,n100:0,n50:0,nGeki:0,nKatu:0};
    if(mode===1)options.n300=Number(full.nObjects)||0;
    else if(mode===2){options.n300=Number(full.nFruits)||0;options.n100=Number(full.nDroplets)||0;options.n50=Number(full.nTinyDroplets)||0;}
    else if(mode===3)options.nGeki=Number(full.nObjects)||0;
    else throw Error("Unsupported ruleset");
    calculator=new Performance(options);attributes=calculator.calculate(map);
    return {pp:finite(Number(attributes.pp)),passedObjects:count,maxCombo:finite(Number(full.maxCombo))};
  }finally{attributes?.free();calculator?.free();full?.free();difficulty?.free();map?.free();}
}
self.onmessage = async ({data}) => {
  if(data?.type==="map-preview-live-init"){
    try{
      if(typeof data.osuSource!=="string" || data.osuSource.length>32*1024*1024)throw Error("Invalid map source");
      const lines=data.osuSource.split(/\r?\n/),layout=mapPreviewHitObjectLayout(lines);
      if(layout.header<0)throw Error("Invalid beatmap");
      mapPreviewLiveContext={...data,lines,...layout};mapPreviewLiveCache.clear();
      self.postMessage({type:"map-preview-live-ready",generation:data.generation});
    }catch{mapPreviewLiveContext=null;self.postMessage({type:"map-preview-live-error",generation:data.generation});}
    return;
  }
  if(data?.type==="map-preview-live-progress"){
    const context=mapPreviewLiveContext;
    if(!context || context.generation!==data.generation)return;
    const count=Math.max(0,Math.min(context.objects.length,Math.trunc(Number(data.passedObjects)||0)));
    const key=`${context.mode}|${JSON.stringify(context.mods)}|${count}`;
    try{
      let result=mapPreviewLiveCache.get(key);
      if(!result){result=await mapPreviewLiveResult(context,count);mapPreviewLiveCache.set(key,result);while(mapPreviewLiveCache.size>32)mapPreviewLiveCache.delete(mapPreviewLiveCache.keys().next().value);}
      self.postMessage({type:"map-preview-live-result",generation:data.generation,key:data.key,passedObjects:count,...result});
    }catch{self.postMessage({type:"map-preview-live-result",generation:data.generation,key:data.key,passedObjects:count,pp:null});}
    return;
  }
  if(data?.type==="map-preview"){
    try{self.postMessage({type:"map-preview-result",...await mapPreviewResult(data)});}
    catch{self.postMessage({type:"map-preview-result",pp:null,fcPp:null,maxCombo:null});}
    return;
  }
  if(data?.type==="init-live"){
    liveContext=data;self.postMessage({type:"live-ready"});return;
  }
  if(data?.type==="live-progress"){
    let pp=null;
    try{
      if(!liveContext || typeof liveContext.osuSource!=="string" || liveContext.osuSource.length>32*1024*1024)throw Error("No live map");
      const snapshot=data.snapshot,c=snapshot.counts,mode=liveContext.score.ruleset_id;
      const passed=c.count300+c.count100+c.countMiss+(mode===0?c.count50:mode===3?c.count50+c.countGeki+c.countKatu:0);
      if(snapshot.source==="osr"){
        if(mode===0)pp=(await standardResult(liveContext,true)).pp;
      }else if(mode===0){
        const score={...liveContext.score,max_combo:snapshot.maxCombo,accuracy:snapshot.accuracy/100,legacy_total_score:0,
          statistics:snapshot.statistics || {great:c.count300,ok:c.count100,meh:c.count50,miss:c.countMiss},
          maximum_statistics:snapshot.maximumStatistics || {great:passed}};
        pp=(await standardResult({...liveContext,score},true)).pp;
      }
      if(mode!==0){
        await ready();liveMap ||= new Beatmap(liveContext.osuSource);
        const options=snapshot.source==="osr" ? liveContext.options : {...liveContext.options,combo:snapshot.maxCombo,
          n300:c.count300,n100:c.count100,n50:c.count50,nGeki:c.countGeki,nKatu:c.countKatu,misses:c.countMiss,passedObjects:passed};
        if(passed===0 && snapshot.source!=="osr")pp=0;
        else {
          const calculator=new Performance(options);let attrs;
          try{attrs=calculator.calculate(liveMap);pp=finite(Number(attrs.pp));}
          finally{attrs?.free();calculator.free();}
        }
      }
    }catch{/* Unavailable calculations remain unavailable, never estimated. */}
    self.postMessage({type:"live-result",key:data.key,epoch:data.epoch,pp});return;
  }
  if (data?.type !== "calculate") return;
  let map, calculator, attributes, difficulty, full, fcCalculator, fcAttributes;
  let pp=null, fcPp=null, maxCombo=null;
  try {
    if (typeof data.osuSource !== "string" || data.osuSource.length > 32 * 1024 * 1024) throw Error("Invalid map source");
    if (data.score?.ruleset_id===0) {self.postMessage(await standardResult(data));return;}
    await ready();
    map = new Beatmap(data.osuSource);
    calculator = new Performance(data.options);
    attributes = calculator.calculate(map);
    pp = finite(Number(attributes.pp));
    difficulty = new Difficulty({mods:data.options.mods,lazer:data.options.lazer});
    full = difficulty.calculate(map);
    maxCombo = finite(Number(full.maxCombo));
    const fc = {...data.options,combo:full.maxCombo,misses:0};
    delete fc.passedObjects;
    // Preserve recorded imperfect judgements. Misses and unplayed objects
    // become the best judgement on the complete original map, with full combo.
    const retain=(key,remaining)=>fc[key]=Math.min(Math.max(0,Number(fc[key])||0),remaining);
    if(map.mode===2){
      fc.n300=full.nFruits;fc.n100=full.nDroplets;
      fc.nKatu=Math.min(fc.nKatu,full.nTinyDroplets);
      fc.n50=full.nTinyDroplets-fc.nKatu;
    } else if(map.mode===3){
      let remaining=full.nObjects;
      for(const key of ['n50','n100','nKatu','n300'])remaining-=retain(key,remaining);
      fc.nGeki=remaining;
    } else {
      let remaining=map.mode===1?full.maxCombo:map.nObjects;
      if(map.mode===0)remaining-=retain('n50',remaining);else fc.n50=0;
      remaining-=retain('n100',remaining);fc.n300=remaining;
    }
    if(map.mode===0 && data.options.lazer){
      fc.largeTickHits=full.nLargeTicks;fc.smallTickHits=full.nSliders;fc.sliderEndHits=full.nSliders;
    }
    fcCalculator = new Performance(fc);
    fcAttributes = fcCalculator.calculate(map);
    fcPp = finite(Number(fcAttributes.pp));
  } catch { /* Return the actual score even if the hypothetical FC fails. */ }
  finally {fcAttributes?.free();fcCalculator?.free();full?.free();difficulty?.free();attributes?.free();calculator?.free();map?.free();}
  self.postMessage({pp,fcPp,maxCombo});
};
