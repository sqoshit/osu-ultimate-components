/* Seekable input-derived judgements. The recorded .osr summary is kept
 * separately, so opening results never fabricates gameplay hit events. */
(function(global){
 "use strict";
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 if(typeof module!=="undefined"){global.VipStableSlider??=require("./replay-stable-slider.js");global.VipReplaySpinner??=require("./replay-spinner.js");}
 function lower(a,t){let l=0,h=a.length;while(l<h){const m=(l+h)>>>1;if(a[m].time<t)l=m+1;else h=m;}return l;}
 function prepare(chart,replay,rules,rulesets,mods,options={}){
  if(Number(chart.mode)!==replay.mode)throw Error("Реплей записаний у конвертованому режимі. Поки підтримуються реплеї рідного режиму мапи.");
  if(replay.mods.includes("RD"))throw Error("Реплеї Random поки не підтримуються: .osr не зберігає готове розташування нот.");
  const inputReplay=replay;replay={...replay,frames:replay.mode===0&&global.VipReplay.scoring(replay).client==="stable"?global.VipReplay.stableFrames(replay):global.VipReplay.clockFrames(replay)};
  const mode=replay.mode,offset=Number(chart.formatVersion)<5?24:0;
  const clientRules=global.VipReplay.scoring(replay),stable=mode===0&&clientRules.client==="stable",modern=mode===0&&clientRules.client==="lazer",sliderAccuracy=modern&&clientRules.sliderAccuracy;
  const relax=stable&&mods.has("RX");
  const difficulty=(stable&&rules.applyStableDifficultyMods?rules.applyStableDifficultyMods:rules.applyDifficultyMods)(chart.difficulty,mods,1),radius=(stable&&rules.stableCircleRadius?rules.stableCircleRadius:rules.circleRadius)(difficulty.cs),keys=clamp(Math.round(chart.difficulty.cs),1,20);
  if(stable&&rules.applyStableStackingForMods)rules.applyStableStackingForMods(chart,mods);
  const noteLock=["stable","lazer"].includes(options.noteLock)?options.noteLock:clientRules.noteLock,windows=mode===0&&clientRules.client==="stable"&&rules.stableHitWindows?rules.stableHitWindows(difficulty.od):rules.hitWindows(difficulty.od);
  const taikoGood=(difficulty.od<=5?120-8*difficulty.od:110-6*difficulty.od)-.5;
  const window=mode===1?taikoGood:mode===3?Math.max(80,188-3*difficulty.od):windows.meh;
  const records=new WeakMap(),presses=[],hits=[],spinners=new WeakMap(),sliderSamples=new WeakMap(),sliderTracks=new WeakMap();
  const alwaysPlayTail=clientRules.client==="stable" || clientRules.classic && replay.modSettings?.find(mod=>mod.acronym==="CL")?.settings?.always_play_tail_sample!==false;
  const relaxButtons=relax?new Uint8Array(replay.frames.length):null,automatedPresses=relax?[]:null;
  let previous=0,checks=0;
  if(!relax)for(const [frameIndex,frame] of replay.frames.entries()){const bits=mode===3?(Math.trunc(frame[1])&1048575):frame[3]&15;
   const grouped=mode===0?((bits&5?1:0)|(bits&10?2:0)):bits;
   const rising=grouped&~previous;previous=grouped;
   if(!rising)continue;
   for(let key=0;key<(mode===3?keys:mode===0?2:4);key++)if(rising&(1<<key)){ presses.push({frameIndex,time:(frame[4]??frame[0])+offset,x:frame[1],y:frame[2],key,used:false}); if(presses.length>400000)throw Error("У реплеї забагато одночасних натискань"); }
  }
  // Legacy Relax records cursor frames without its automatic key events.
  // Generate candidates at those same recorded frames; physical key bits
  // are unrelated to Relax judgements and must not drive this simulation.
  // Native-compatible reference: danser-go app/dance/input/relax.go.
  // Modern lazer RX records its generated actions and stays on the raw path.
  if(relax)for(const [frameIndex,frame]of replay.frames.entries()){
   presses.push({relax:true,frameIndex,time:(frame[4]??frame[0])+offset,x:frame[1],y:frame[2],key:0,used:false});
   if(presses.length>400000)throw Error("У реплеї забагато кадрів Relax");
  }
  const frameTimes=replay.frames.map(frame=>({time:(frame[4]??frame[0])+offset}));
  const nativePlan=stable?global.VipStableSlider.framePlan(chart,replay,rules,offset):null;
  const normalUpdates=nativePlan?.normalUpdates??null;
  const sample=time=>time>replay.frames.at(-1)[0]+offset?null:global.VipReplay.sampleAt(replay,time,offset);
  const column=object=>{const n=clamp(Math.floor(object.x*keys/512),0,keys-1);return mods.has("MR")?keys-1-n:n;};
  const held=(object,time)=>{
   const at=sample(time);if(!at)return false;
   if(mode===3)return Boolean(at.columns&(1<<column(object)));
   if(mode===0){if(object.kind==="slider"&&sliderTracks.has(object))return time<=(stable?rules.stableSliderTiming(object).endTime:object.endTime)&&sliderTracks.get(object).at(time);if(!(at.buttons&15))return false;const position=object.kind==="slider"?rules.sliderPoint(object,rules.sliderProgress(object,time),mods,radius):rules.objectPosition(object,mods,radius);
    return Math.hypot(at.x-position.x,at.y-position.y)<=radius*(object.kind==="slider"?2.4:1);}
   return Boolean(at.buttons&15);
  };
  const groupedButtons=at=>((at?.buttons&5?1:0)|(at?.buttons&10?2:0));
  const sliderTracking=(object,record,eventTimes)=>{
   const headTime=record.hitTime??record.expire,end=Number(object.endTime)||object.time;
   const position=time=>rules.sliderPoint(object,rules.sliderProgress(object,time),mods,radius);
   const inRange=(time,multiplier)=>{const at=sample(time),p=position(time);return at&&Math.hypot(at.x-p.x,at.y-p.y)<=radius*multiplier;};
   // Lazer can catch up passed ticks after a late head; Stable cannot.
   // A late head can catch up passed ticks only if every passed position
   // remains in its expanded follow area. Regular reacquisition uses radius 1.
   const atHead=sample(headTime),passed=eventTimes.filter(time=>time<=headTime);
   const catchUp=modern&&record.hitTime!==null&&atHead&&inRange(headTime,2.4)&&passed.every(time=>{const p=position(time);return Math.hypot(atHead.x-p.x,atHead.y-p.y)<=radius*2.4;});
   const times=[object.time,headTime,...eventTimes,...replay.frames.slice(lower(frameTimes,object.time),lower(frameTimes,Math.max(end,headTime)+1e-7)).map(frame=>frame[0]+offset)].sort((a,b)=>a-b);
   const states=[];let tracking=false,acceptAny=false,previousButtons=groupedButtons(sample(object.time-1));
   for(const time of new Set(times)){
    if(++checks>4000000)throw Error("Мапа й реплей надто щільні для безпечного відтворення");
    const buttons=groupedButtons(sample(time)),afterHead=record.hitTime!==null&&time>=headTime,headBit=1<<record.key;
    if(afterHead&&!(previousButtons&(headBit===1?2:1)))acceptAny=true;
    const valid=Boolean(afterHead&&!acceptAny?buttons&headBit:buttons);
    tracking=valid&&inRange(time,tracking?2.4:1);
    if(time===headTime&&catchUp)tracking=valid&&inRange(time,2.4);
    states.push({time,tracking});previousButtons=buttons;
   }
   return {headTime,catchUp,at:time=>time<states[0]?.time?false:states[Math.max(0,lower(states,time+1e-7)-1)]?.tracking||false};
  };
  // Stable advances judgement expiry after input on each recorded frame.
  // Preserve the frame index as several frames can share an integer timestamp.
  const missDeadline=time=>mode===0&&clientRules.client==="stable"?(frameTimes[lower(frameTimes,time+1e-7)]?.time??time):time;
  for(const object of chart.hitObjects){const deadline=object.time+window+(mode===0&&clientRules.client==="stable"?.5:0),expireFrame=stable?nativePlan.expireFrames.get(object):lower(frameTimes,deadline+1e-7),expire=stable?(frameTimes[expireFrame]?.time??Infinity):missDeadline(deadline);records.set(object,{hitTime:null,missTime:null,expire,expireFrame,column:mode===3?column(object):null});}
  let blockedPresses=0;
  if(mode===0){
   // Dispatch inputs in time order. Object-first matching wrongly lets a later
   // circle steal a press while a previous note still owns the input lock.
   // Policies follow ppy/osu LegacyHitPolicy and StartTimeOrderedHitPolicy;
   // Classic also keeps judged slider heads as input receptors until slider end.
   const objects=chart.hitObjects,preempt=Math.max(windows.miss,(stable&&rules.stableApproachPreempt?rules.stableApproachPreempt:rules.approachPreempt)(difficulty.ar)),positions=new WeakMap();
   // Original legacy RX fixtures establish a different phase boundary:
   // automatic input sees the current frame's expired heads and completed
   // slider bodies; recorded manual input runs before that frame's post phase.
   // Retain frame indices so duplicate timestamps do not collapse either order.
   const headJudged=(object,time,frameIndex)=>{const r=records.get(object);return r.hitTime!==null&&(r.hitFrame!=null&&frameIndex!=null?r.hitFrame<=frameIndex:r.hitTime<=time)||r.missTime!==null&&(r.missFrame!=null&&frameIndex!=null?r.missFrame<=frameIndex:r.missTime<=time)||(clientRules.client==="stable"&&frameIndex!=null?(relax?r.expireFrame<=frameIndex:r.expireFrame<frameIndex):r.expire<time);};
   const parentEnd=object=>stable&&object.kind==='slider'?rules.stableSliderTiming(object).endTime:Number(object.endTime)||object.time;
   const parentJudged=(object,time,frameIndex)=>object.kind==='circle'?headJudged(object,time,frameIndex):stable?(relax?frameIndex>=nativePlan.parentFrames.get(object):frameIndex>nativePlan.parentFrames.get(object)):time>=parentEnd(object)&& (object.kind==='spinner'||headJudged(object,time,frameIndex));
   const position=object=>{let p=positions.get(object);if(!p){p=(stable&&rules.stableObjectPosition?rules.stableObjectPosition:rules.objectPosition)(object,mods,radius);positions.set(object,p);}return p;};
   // Native receptors use the processed window, including judged rows.
   // Manual key callbacks precede the refresh; Relax runs after that frame's
   // post phase. Keeping judged rows preserves the immediate predecessor.
   let next=0,active=[],relaxKey=0;
   for(const framePress of presses){
    const time=framePress.time,frameIndex=framePress.frameIndex;
    if(stable){
     const range=nativePlan.ranges[Math.max(0,frameIndex-(relax?0:1))];
     active=objects.slice(range[0],range[1]);
    }else while(next<objects.length&&objects[next].time-preempt<=time)active.push(objects[next++]);
    // A short slider can finish its body before its unclicked head expires.
    // Relax still observes that pending head, but the completed body no
    // longer receives clicks or locks later objects. These lifecycles differ.
    if(!stable)active=active.filter(object=>!parentJudged(object,time,frameIndex)||relax&&!headJudged(object,time,frameIndex));
    // Native Relax calls the input dispatcher for each still-pending object.
    // Several attempts may occur on one original frame, without inserting
    // additional cursor samples or advancing the song clock. Recheck each
    // candidate after earlier attempts have changed head state on this frame.
    for(const candidate of (relax?active.slice():[null])){
    const press=relax?{...framePress}:framePress;
    if(relax){
     // Stable's automatic press begins strictly inside the 12ms leniency.
     // Input then uses the same hover and notelock dispatcher as normal play.
     // Legacy automatic expiry precedes Relax generation on that frame;
     // manual replay inputs retain their separate input-before-post policy.
     if(candidate.kind==="spinner"||headJudged(candidate,time,frameIndex)||frameIndex>=records.get(candidate).expireFrame||time<=candidate.time-12)continue;
     press.key=(relaxKey++)%2;relaxButtons[frameIndex]=press.key===0?5:10;
     automatedPresses.push(press);if(automatedPresses.length>400000)throw Error("У реплеї забагато автоматичних натискань Relax");
    }
    for(let index=0;index<active.length;index++){
     if(++checks>4000000)throw Error("Мапа й реплей надто щільні для безпечного відтворення");
     const object=active[index],record=records.get(object);
     if(object.kind==='spinner'||stable&&object.kind==='slider'&&parentJudged(object,time,frameIndex))continue;
     const judged=headJudged(object,time,frameIndex);
     if(judged&&(noteLock==='lazer'||object.kind!=='slider'))continue;
     // Native Stable's head hit area closes after the integer Hit50 window,
     // independently of the body/parent lifetime. In particular, a judged
     // long-slider head cannot consume later presses until the slider ends.
     // The deadline itself is inclusive; a press there may still grade MISS.
     if(stable&&time>object.time+window+.5)continue;
     const p=position(object);if(stable&&rules.stableSquaredDistance?rules.stableSquaredDistance(press,p)>Math.fround(radius*radius):Math.hypot(press.x-p.x,press.y-p.y)>radius)continue;
     // A hovered receptor consumes the key even when it shakes or has an
     // already-judged Classic slider head. The input cannot fall through.
     press.used=true;
     if(judged){blockedPresses++;break;}
     const error=Math.abs(time-object.time);
     let blocked=noteLock==='stable'?error>=windows.miss:error>windows.miss;
     if(noteLock==='stable'){
      const previous=active[index-1];
      if((!stable||object.kind==='circle')&&previous?.stackHeight>0&&!parentJudged(previous,time,frameIndex))blocked=true;
      for(let prior=0;!blocked&&prior<index;prior++)if(!parentJudged(active[prior],time,frameIndex)&&parentEnd(active[prior])+3<object.time)blocked=true;
     }else{
      let blocking=null;
      for(let prior=0;prior<index;prior++){
       const earlier=active[prior];if(earlier.time>=object.time)break;
       if(earlier.kind==='spinner')continue;
       blocking={time:earlier.time,judged:headJudged(earlier,time)};
       // Slider tails are hit circles too in lazer, unlike ticks/repeats.
       if(earlier.kind==='slider'&&earlier.endTime<object.time){
        const tail=Math.max(earlier.time+(earlier.endTime-earlier.time)/2,earlier.endTime-36);
        blocking={time:earlier.endTime,judged:time>=earlier.endTime||time>=tail&&headJudged(earlier,time)&&held(earlier,tail)};
       }
      }
      if(blocking&&!blocking.judged&&time<blocking.time)blocked=true;
     }
     if(blocked){blockedPresses++;break;}
     if(noteLock==='lazer')for(let prior=0;prior<index;prior++){
      const earlier=active[prior];if(earlier.time>=object.time)break;
      if(earlier.kind!=='spinner'&&!headJudged(earlier,time)){const r=records.get(earlier);r.expire=Math.min(r.expire,time);r.missTime=time;}
     }
     if(error>window){record.expire=time;record.expireFrame=frameIndex;record.missTime=time;record.missFrame=frameIndex;record.missKey=press.key;record.earlyMiss=true;break;}
     record.hitTime=time;record.hitFrame=frameIndex;record.error=time-object.time;record.side=0;record.key=press.key;
     record.result=error<=windows.great?300:error<=windows.ok?100:50;
     hits.push({time:stable&&replay.nativeFrames?replay.frames[frameIndex][0]+offset:time,kind:"hit",hitSound:object.hitSound||0,object,side:0,result:record.result});break;
    }
   }
   }
  }else for(const object of chart.hitObjects){const record=records.get(object);
   if(mode===2||object.kind==="spinner"||mode===1&&object.kind!=="circle")continue;
   for(let index=lower(presses,object.time-window);index<presses.length&&presses[index].time<=object.time+window;index++){
    if(++checks>4000000)throw Error("Мапа й реплей надто щільні для безпечного відтворення");
    const press=presses[index];if(press.used)continue;
    if(mode===3&&press.key!==record.column)continue;
    if(mode===1&&Boolean(press.key%2)!==Boolean(object.hitSound&10))continue;
    press.used=true;record.hitTime=press.time;record.error=press.time-object.time;record.side=press.key>=2?1:0;
    const error=Math.abs(record.error);
    record.result=mode===3?(error<=16.5?320:error<=64-3*difficulty.od+.5?300:error<=97-3*difficulty.od+.5?200:error<=127-3*difficulty.od+.5?100:error<=151-3*difficulty.od+.5?50:0)
      :(error<=50-3*difficulty.od-.5?300:100);
    hits.push({time:press.time,kind:"hit",hitSound:object.hitSound||0,object,side:record.side,result:record.result});break;
   }
  }
  if(relax)replay={...replay,frames:replay.frames.map((frame,index)=>[frame[0],frame[1],frame[2],(frame[3]&16)|relaxButtons[index],...(frame.length>4?[frame[4]]:[])])};
  if(mode===1){
   const rolls=chart.hitObjects.filter(o=>o.kind!=="circle");let first=0;
   for(const press of presses){if(press.used)continue;while(first<rolls.length&&rolls[first].endTime<press.time)first++;
    const object=rolls[first];if(!object||press.time<object.time||press.time>object.endTime)continue;
    hits.push({time:press.time,kind:object.kind==="slider"?"sliderTick":"hit",hitSound:press.key%2?2:0,object,side:press.key>=2?1:0,result:300});
   }
  }
  // Normal selection is indexed by the complete native stream. Spinner
  // physics must receive that same sequential frame list, retaining original
  // keys and excluding any extrapolated failure-clock suffix.
  const spinnerReplay=stable&&inputReplay.nativeFrames?{...inputReplay,frames:global.VipReplay.stableFrames(inputReplay).slice(0,inputReplay.nativeFrames.length)}:inputReplay;
  if(mode===0)for(const [objectIndex,object]of chart.hitObjects.entries())if(object.kind==="spinner")spinners.set(object,global.VipReplaySpinner.prepare(object,spinnerReplay,{od:difficulty.od,offset,client:clientRules.client,normalUpdates,nativePlan,objectIndex}));
  const spinnerAngle=(object,time)=>spinners.get(object)?.angle(time)||0;
  const spinnerRotation=(object,time)=>spinners.get(object)?.rotation(time)||0;
  const catcher=time=>{const at=sample(time),before=sample(time-20),dx=(at?.x??256)-(before?.x??256);return{x:clamp(at?.x??256,0,512),dash:Boolean(at?.buttons&1),hyperdash:false,direction:dx<0?-1:1,moving:Math.abs(dx)>.1};};
  // Catch hit area follows the legacy catcher's half width, not the fruit PNG.
  const caught=event=>Math.abs(catcher(event.time).x-event.x)<=106.75*(rules.circleRadius(difficulty.cs)/64)*.8;
  const soundEvents=events=>{
   if(mode===1)return hits.map(event=>({...event})).sort((a,b)=>a.time-b.time);
   const output=[];
   for(const event of events){if(event.time>replay.frames.at(-1)[0]+offset)continue;const object=event.object,record=records.get(object);
    if(mode===2){const point=object.kind==="slider"?rules.sliderPoint(object,rules.sliderProgress(object,event.time),mods,radius):{x:object.x};if(caught({...event,x:point.x}))output.push({...event});continue;}
    if(mode===3&&event.time>object.time){if(record?.hitTime!==null&&held(object,event.time-1))output.push({...event});continue;}
    if(event.kind==="hit"&&event.time===object.time){if(record?.hitTime!=null && record.result>0)output.push({...event,time:stable&&replay.nativeFrames?replay.frames[record.hitFrame][0]+offset:record.hitTime});}
    else if(mode===0&&object.kind==="slider"){
     const samples=sliderSamples.get(object),tail=event.kind==="sliderEdge"&&Math.abs(event.time-object.endTime)<1e-6;
     const judgement=samples?.nested.get(event.time);
     // Tail input is judged with leniency before EndTime, but its sample plays
     // at EndTime. Moving on to the next slider must not silence a judged hit.
     // Stable / Classic may play a missed tail when the parent slider was hit:
     // https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Mods/OsuModClassic.cs
     if(judgement?.hit || tail&&alwaysPlayTail&&samples?.parentHit){
      const time=tail?event.time:Math.max(event.time,judgement?.time??event.time);
      if(time<=replay.frames.at(-1)[0]+offset)output.push({...event,time});
     }
    }
    else if(held(object,event.time))output.push({...event});
   }return output.sort((a,b)=>a.time-b.time);
  };
  // Build once. Prefix snapshots make seeking reversible without incrementing
  // counters again or walking all map objects on every rendered frame.
  const timeline=[],judgements=[],lastTime=replay.frames.at(-1)[0]+offset;
  const emit=(event)=>{
   if(stable&&replay.nativeFrames){
    const record=records.get(event.object);let frameIndex=event.frameIndex;
    if(frameIndex==null&&event.object?.kind==='circle')frameIndex=record.hitFrame??record.missFrame??record.expireFrame;
    if(frameIndex==null&&event.object?.kind==='spinner')frameIndex=nativePlan.parentFrames.get(event.object);
    if(Number.isInteger(frameIndex)){event.frameIndex=frameIndex;event.time=replay.frames[frameIndex][0]+offset;}
   }
   if(event.time>lastTime)return;if(timeline.length>=400000)throw Error("Забагато оцінок у реплеї");timeline.push(event);if(event.result!=null)judgements.push(event);};
  const grade=(object,time,result,combo=result?1:-1,extra={})=>emit({object,time,result,combo,...extra});
  const releases=Array.from({length:keys},()=>[]);
  if(mode===3){let previous=0;for(const frame of replay.frames){const bits=Math.trunc(frame[1])&1048575;for(let key=0;key<keys;key++)if((previous&~bits)&(1<<key))releases[key].push({time:(frame[4]??frame[0])+offset});previous=bits;}}
  for(const object of chart.hitObjects){const record=records.get(object),end=Number(object.endTime)||object.time;
   if(mode===2)continue;
   if(mode===1){if(object.kind==='circle')grade(object,record.hitTime??record.expire,record.hitTime===null?0:record.result);continue;}
   if(mode===3){
    if(end<=object.time){grade(object,record.hitTime??record.expire,record.hitTime===null?0:record.result);continue;}
    // Legacy hold results combine the head and release; early releases cannot
    // silently keep an autoplay hold alive. This remains input reconstruction.
    if(record.hitTime===null){grade(object,end+window,0);continue;}
    emit({object,time:record.hitTime,combo:record.result?1:-1});
    const release=releases[record.column][lower(releases[record.column],record.hitTime)]?.time;
    const error=release==null?Infinity:Math.abs(release-end);
    const dropped=release!=null&&release<end-(151-3*difficulty.od);
    const tail=dropped?0:held(object,end-1)?record.result:error<=64-3*difficulty.od+.5?300:error<=97-3*difficulty.od+.5?200:error<=127-3*difficulty.od+.5?100:error<=151-3*difficulty.od+.5?50:0;
    grade(object,Math.max(end,Math.min(end+window,release??end+window)),Math.min(record.result,tail));continue;
   }
   if(object.kind==='spinner'){const time=stable?(frameTimes[nativePlan.parentFrames.get(object)]?.time??Infinity):end;grade(object,time,spinners.get(object)?.grade??0);continue;}
   if(object.kind!=='slider'){grade(object,record.hitTime??record.expire,record.hitTime===null?0:record.result);continue;}
   if(clientRules.client==="stable"){
    const profile=global.VipStableSlider.prepare(object,record,replay,rules,mods,radius,offset,normalUpdates,nativePlan);checks+=profile.checks;
    if(checks>4000000)throw Error("Мапа й реплей надто щільні для безпечного відтворення");
    sliderTracks.set(object,profile);
    const headHit=profile.headHit;
    emit({object,time:record.hitTime??record.expire,combo:headHit?1:-1,sliderBreak:!headHit,nestedKind:"head",nestedHit:headHit,frameIndex:record.hitFrame??record.missFrame??record.expireFrame});
    for(const point of profile.nested)emit({object,time:point.judgementTime,combo:point.tail?(point.hit?1:0):point.hit?1:-1,sliderBreak:!point.hit&&!point.tail,nestedKind:point.kind,scoreKind:point.scoreKind??point.kind,nestedHit:point.hit,frameIndex:point.frameIndex});
    sliderSamples.set(object,{parentHit:profile.successful>0,nested:new Map(profile.nested.map(point=>[point.sampleTime,{hit:point.hit,time:point.judgementTime}]))});
    if(profile.completed)grade(object,profile.parentTime,profile.result,profile.result?0:-1,{sliderResult:true,frameIndex:profile.parentFrame});
    continue;
   }
   const nested=[{time:object.time,hit:record.hitTime!==null,head:true}],ticks=rules.sliderTickEvents(object);
   for(const tick of ticks)nested.push({time:tick.time,sampleTime:tick.time,hit:held(object,tick.time)});
   const spans=Math.max(1,object.repeats||1);
   for(let edge=1;edge<spans;edge++){const time=object.time+(end-object.time)*edge/spans;nested.push({time,sampleTime:time,hit:held(object,time)});}
   const tailTime=Math.max(object.time+(end-object.time)/2,end-36);
   let tailHit=held(object,tailTime),tailJudgeTime=tailTime;
   if(!modern){
    // Holding anywhere inside the expanded follow circle is insufficient after
    // tracking breaks. Reacquire inside the slider ball, then retain radius 2.4.
    // Replay frames also record brief releases and excursions between ticks.
    const tracking=sliderTracking(object,record,[...nested.slice(1).map(event=>event.time),tailTime]);
    sliderTracks.set(object,tracking);
    for(const event of nested.slice(1))event.hit=tracking.at(event.time);
    tailHit=tracking.at(tailTime);
   }
   if(modern){
    const headTime=record.hitTime??record.expire,lastNested=Math.max(object.time,...nested.slice(1).map(event=>event.time));
    const earliest=Math.max(tailTime,lastNested,headTime);
    const times=earliest<=end?[earliest,...replay.frames.slice(lower(frameTimes,earliest),lower(frameTimes,end+1e-7)).map(frame=>frame[0]+offset),end]:[headTime];
    const tracking=sliderTracking(object,record,[...nested.slice(1).map(event=>event.time),...times]);
    for(const event of nested.slice(1)){
     event.hit=event.time<headTime?tracking.catchUp:tracking.at(event.time);
     event.time=Math.max(event.time,headTime);
    }
    tailHit=false;tailJudgeTime=Math.max(end,headTime);
    for(const time of times)if(tracking.at(time)){tailHit=true;tailJudgeTime=time;break;}
   }
   nested.push({time:tailJudgeTime,sampleTime:end,hit:tailHit,tail:true});
   sliderSamples.set(object,{parentHit:nested.some(event=>event.hit),nested:new Map(nested.slice(1).map(event=>[event.sampleTime,{hit:event.hit,time:event.time}]))});
   nested.sort((a,b)=>a.time-b.time);
   if(sliderAccuracy){
    grade(object,record.hitTime??record.expire,record.hitTime===null?0:record.result);
    for(const event of nested.slice(1))emit({object,time:event.time,combo:event.hit?1:-1,sliderBreak:!event.hit,
     statistic:event.tail&&event.hit?"slider_tail_hit":event.hit?"large_tick_hit":"large_tick_miss",maximumStatistic:event.tail?"slider_tail_hit":"large_tick_hit"});
   }else{
    for(const [index,event] of nested.entries())emit({object,time:index===0?(record.hitTime??record.expire):event.time,
     // A stable tail miss lowers the slider result, but cannot break combo.
     // lazer Classic tails are small ticks; its parent supplies final combo.
     combo:event.tail?(modern?0:event.hit?1:0):event.hit?1:-1,sliderBreak:!event.hit&&!event.tail,
     ...(modern?{statistic:event.tail?(event.hit?"small_tick_hit":"small_tick_miss"):event.hit?"large_tick_hit":"large_tick_miss",maximumStatistic:event.tail?"small_tick_hit":"large_tick_hit"}:{})});
    // A short Stable slider can still receive a late head press, but its
    // already-finished parent result cannot include that future input.
    const success=nested.filter(event=>event.hit&&(modern||!event.head||record.hitTime<=end)).length;
    const result=success===nested.length?300:success>=nested.length/2?100:success?50:0;
    grade(object,end,result,modern?(result?1:-1):0,{sliderResult:true});
   }
  }
  if(mode===2){for(const event of rulesets.catchEvents(chart,rules,mods)){if(event.kind==='banana')continue;const hit=caught(event);
   if(event.kind==='tiny')grade(event.object,event.time,hit?50:-1,0,{x:event.x,tiny:true});
   else grade(event.object,event.time,hit?(event.kind==='droplet'?100:300):0,hit?1:-1,{x:event.x});
  }}
  const eventOrder=(a,b)=>a.time-b.time||(stable&&replay.nativeFrames?(a.frameIndex??Infinity)-(b.frameIndex??Infinity):0);
  timeline.sort(eventOrder);judgements.sort(eventOrder);
  const zero=Object.freeze({index:0,combo:0,maxCombo:0,sliderBreaks:0,counts:Object.freeze({count300:0,count100:0,count50:0,countMiss:0,countGeki:0,countKatu:0}),accuracy:100,
   ...(modern?{statistics:Object.freeze({}),maximumStatistics:Object.freeze({great:0,large_tick_hit:0,small_tick_hit:0,slider_tail_hit:0})}:{})});
  const progressStates=[zero],breakEvents=[];let current=zero;
  for(const event of timeline){const counts={...current.counts};
   if(event.result!=null)counts[event.result===320?'countGeki':event.result===200||event.result===-1?'countKatu':event.result===0?'countMiss':'count'+event.result]++;
   if(event.combo<0 && current.combo>=20)breakEvents.push(Object.freeze({time:event.time,kind:"comboBreak"}));
   const combo=event.combo<0?0:current.combo+(event.combo||0);
   let nestedStats={};
   if(modern){
    const statistics={...current.statistics},maximumStatistics={...current.maximumStatistics};
    const statistic=event.statistic||(event.result!=null?({300:"great",100:"ok",50:"meh",0:"miss"}[event.result]):null),maximumStatistic=event.maximumStatistic||(event.result!=null?"great":null);
    if(statistic)statistics[statistic]=(statistics[statistic]||0)+1;
    if(maximumStatistic)maximumStatistics[maximumStatistic]=(maximumStatistics[maximumStatistic]||0)+1;
    nestedStats={statistics:Object.freeze(statistics),maximumStatistics:Object.freeze(maximumStatistics)};
   }
   current=Object.freeze({index:progressStates.length,combo,maxCombo:Math.max(current.maxCombo,combo),sliderBreaks:current.sliderBreaks+(event.sliderBreak?1:0),counts:Object.freeze(counts),...nestedStats,
    accuracy:Object.values(counts).some(Boolean)||modern&&Object.values(nestedStats.statistics).some(Boolean)?global.VipReplay.accuracy({mode,mods:replay.mods,counts,client:clientRules.client,...nestedStats}):100});progressStates.push(current);
  }
  // Stable UR is 10 * population standard deviation in beatmap milliseconds.
  // Successful circle and slider-head presses have timing offsets. Ticks,
  // spinners, misses and catch position errors do not. Keep seekable prefixes.
  const timingHits=hits.filter(event=>event.result>0 && Number.isFinite(records.get(event.object)?.error)).map(event=>Object.freeze({time:event.time,error:records.get(event.object).error,result:event.result})).sort((a,b)=>a.time-b.time);
  const timingStates=[Object.freeze({count:0,mean:0,ur:null})];let mean=0,m2=0;
  for(const [index,event] of timingHits.entries()){const count=index+1,delta=event.error-mean;mean+=delta/count;m2+=delta*(event.error-mean);timingStates.push(Object.freeze({count,mean,ur:count>1?10*Math.sqrt(Math.max(0,m2/count)):null}));}
  const timing=time=>timingStates[lower(timingHits,time+1e-7)];
  const recentTiming=(time,lifetime=5000)=>{const end=lower(timingHits,time+1e-7);return timingHits.slice(Math.max(lower(timingHits,time-lifetime),end-80),end);};
  // An .osr stores authoritative final totals, not individual judgements.
  // Keep reconstruction intact while playing. At completion expose a separate
  // recorded summary; never redistribute guesses over the object timeline.
  const countKeys=Object.keys(zero.counts),validTotals=Number.isSafeInteger(replay.maxCombo)&&replay.maxCombo>=0&&countKeys.every(key=>Number.isSafeInteger(replay.counts?.[key])&&replay.counts[key]>=0);
  const recordedResult=validTotals?Object.freeze({...current,index:progressStates.length,source:"osr",combo:replay.maxCombo,maxCombo:replay.maxCombo,counts:Object.freeze({...replay.counts}),accuracy:global.VipReplay.accuracy(replay),...(modern?{statistics:replay.statistics,maximumStatistics:replay.maximumStatistics}:{})}):null;
  const progress=(time,completed=false)=>completed&&recordedResult?recordedResult:progressStates[lower(timeline,time+1e-7)];
  const recentJudgements=(time,lifetime=600)=>judgements.slice(Math.max(lower(judgements,time-lifetime),lower(judgements,time+1e-7)-32),lower(judgements,time+1e-7));
  return {mode,automatedInputs:relax,client:clientRules.client,classic:clientRules.classic,sliderAccuracy,noteLock,blockedPresses,replay:inputReplay,records,presses:automatedPresses||presses,breakEvents:Object.freeze(breakEvents),progress,recentJudgements,timing,recentTiming,hits:hits.sort((a,b)=>a.time-b.time),window,sample,held,column,catcher,caught,soundEvents,spinnerAngle,spinnerRotation};
 }
 global.VipReplayPlayback={prepare};if(typeof module!=="undefined")module.exports=global.VipReplayPlayback;
})(typeof window!=="undefined"?window:globalThis);
