import "../features/calculator/pp-calculator.js";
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
export { standardResult };
