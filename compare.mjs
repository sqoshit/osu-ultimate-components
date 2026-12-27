// Compare with a trusted, local baseline. Never bundle the baseline or .osu files.
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import current from './features/calculator/pp-calculator.js';
const [reference,directory,limit='30']=process.argv.slice(2);
const old={};
const baseline=readFileSync(reference,'utf8');
vm.runInNewContext(baseline,{window:old});
const corrected={};
const signature='static DifficultyRange(difficulty, min = null, mid = null, max = null) {';
assert.ok(baseline.includes(signature));
vm.runInNewContext(baseline.replace(signature,signature+' if (difficulty===5 && mid!==null) return mid;'),{window:corrected});
const events=[];
const context={TextEncoder,TextDecoder,WebAssembly,postMessage:x=>events.push(x),onmessage:null,
  fetch:async()=>new Response(readFileSync('vendor/live-v19/calculator.wasm'))};
vm.runInNewContext(readFileSync('vendor/live-v19/live-v19-worker.js','utf8')+'\nready',context);
while (!events.length) await new Promise(resolve=>setTimeout(resolve,5));
assert.equal(events.pop().type,'ready');
const summary=Array.from({length:4},()=>({scores:0,failed:0,midpoint:0,invalid:0,worst:0,skipped:0}));
let maps=0;
const modList=[[],['HD','HR'],['DT'],['EZ','HT'],['HD','FL'],['NF'],['CL'],['HD','CL','DT']];
for (const file of readdirSync(directory).filter(x=>x.endsWith('.osu')).sort().slice(0,+limit)){
  const osuFile=readFileSync(join(directory,file),'utf8');
  const field=(key,fallback=5)=>Number(osuFile.match(new RegExp('^'+key+':\\s*([\\d.]+)','m'))?.[1]??fallback);
  maps++;
  for (let mode=0;mode<4;mode++) {
    const report=summary[mode];
    const sets=mode===0 ? [...modList,['RX'],['AP'],['SO'],['TC'],['BL'],['CL','V2'],['NC']] : modList;
    for (const mods of sets) {
      await context.onmessage({data:{type:'calculate',requestId:'1',osuFile,ruleset:mode,mods}});
      const message=events.pop();
      if(message.type!=='result'){report.skipped++;continue}
      const a=message.attributes;
      const size=[a.hit_circle_count+a.slider_count+a.spinner_count,a.max_combo,a.fruit_count,a.object_count][mode];
      if (!size) {report.skipped++;continue}
      const beatmap={max_combo:a.max_combo,count_circles:a.hit_circle_count,count_sliders:a.slider_count,
        count_spinners:a.spinner_count,accuracy:field('OverallDifficulty'),ar:field('ApproachRate',field('OverallDifficulty')),
        drain:field('HPDrainRate'),cs:field('CircleSize'),convert:a.is_convert};
      for(const loss of [0,0.02,0.13]) {
        const miss=Math.floor(size*loss/4), ok=mode===2?0:Math.floor(size*loss);
        const meh=mode===2?0:Math.floor(ok/4);
        const perfect=mode===3 ? Math.floor(size/2) : 0;
        const statistics={great:size-ok-meh-miss-perfect,perfect,ok,meh,miss,
          slider_tail_hit:Math.floor((a.slider_count||0)*(1-loss)),large_tick_miss:Math.floor((a.droplet_count||a.slider_count||0)*loss),
          large_tick_hit:Math.floor((a.droplet_count||0)*(1-loss)),small_tick_hit:Math.floor((a.tiny_droplet_count||0)*(1-loss)),
          small_tick_miss:Math.floor((a.tiny_droplet_count||0)*loss)};
        const score={ruleset_id:mode,beatmap,statistics,accuracy:1-loss,mods,max_combo:Math.floor(a.max_combo*(1-loss*4))};
        for(const pp_system of ['live-v19','legacy']){
          const input={...score,pp_system};
          const before=old.PpCalc.buildScore(input,a), after=current.buildScore(input,a);
          const left=[before?.calculator.pp,before?.calculator_fc.pp,before?.fc_statistics.accuracy];
          const right=[after?.calculator.pp,after?.calculator_fc.pp,after?.fc_statistics.accuracy];
          if(!right.every(Number.isFinite)) throw Error('nonfinite new result');
          if(!left.every(Number.isFinite)){report.invalid++;continue}
          const diff=Math.max(...left.map((x,i)=>Math.abs(x-right[i])));
          const d=before.difficulty;
          if(diff>0.001 && ((d.overall_difficulty===5 && (mode===0 || (mode===1 && pp_system==='legacy'))) ||
              (d.approach_rate===5 && (mode===0 && mods.includes('TC') || mode===2 && !a.time_preempt)))) {
            const fixed=corrected.PpCalc.buildScore(input,a);
            const expected=[fixed.calculator.pp,fixed.calculator_fc.pp,fixed.fc_statistics.accuracy];
            if(expected.every((x,i)=>Math.abs(x-right[i])<=0.001)) {report.midpoint++; continue;}
          }
          report.scores++;
          report.worst=Math.max(report.worst,diff);
          if(diff>0.001 && ++report.failed<=2)console.log({mode,mods,loss,pp_system,left,right,od:d.overall_difficulty,ar:d.approach_rate,gw:before.calculator.greatHitWindow,aim:before.calculator.aim,aim2:after.calculator.aim});
        }
      }
    }
  }
}
console.log({maps,summary});
if(summary.some(x=>x.failed || !x.scores))process.exitCode=1;

