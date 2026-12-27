/* Stable slider reconstruction advances on recorded input frames.
 * Reference behaviour: ppy/osu TestSceneLegacyHitPolicy (frame updates),
 * and danser-go app/rulesets/osu/slider.go (legacy nested judgements).
 * No recorded score totals participate in this simulation. */
(function(global){
 "use strict";
 const histories=new WeakMap(),schedules=new WeakMap();
 const buttons=bits=>(bits&5?1:0)|(bits&10?2:0);
 function lower(array,time,key="time"){let lo=0,hi=array.length;while(lo<hi){const mid=(lo+hi)>>>1;if(array[mid][key]<time)lo=mid+1;else hi=mid;}return lo;}
 function history(replay,offset){
  let cached=histories.get(replay);if(cached?.offset===offset)return cached.frames;
  let current=0,previousChange=0,previousPreviousChange=0;
  const frames=replay.frames.map(frame=>{
   const next=buttons(frame[3]),rising=next&~current;
   if(next!==current){previousPreviousChange=previousChange;previousChange=current;current=next;}
   return {time:(frame[4]??frame[0])+offset,displayTime:frame[0]+offset,x:frame[1],y:frame[2],buttons:next,rising,lastButton:previousChange,lastButton2:previousPreviousChange};
  });
  histories.set(replay,{offset,frames});return frames;
 }
 // Stable carries travelled scoring distance through a reverse span.
 // Tick timestamps round that distance to float32 before integer milliseconds.
 function stableNested(object,rules,start,sampleEnd,spans){
  const rt=object.runtimeStableTiming||object.runtimeTiming,path=object.runtimeStablePath||object.runtimePath;
  if(!(rt?.velocity>0)||!path?.points?.length||rt.tickDistance==null)return null;
  const lengths=[];let curveLength=0;
  for(let index=1;index<path.points.length;index++){
   const from=path.points[index-1],to=path.points[index];
   const dx=Math.fround(Math.fround(to.x)-Math.fround(from.x)),dy=Math.fround(Math.fround(to.y)-Math.fround(from.y));
   const length=Math.fround(Math.sqrt(Math.fround(dx*dx+dy*dy)));
   lengths.push(length);curveLength=Math.fround(curveLength+length);
  }
  let tickDistance=Number(rt.tickDistance);
  if(!Number.isFinite(tickDistance))tickDistance=rt.velocity*rt.beatLength/rt.tickRate;
  if(rt.formatVersion<8)tickDistance=100*rt.multiplier;
  if(curveLength>0&&tickDistance>object.pixelLength)tickDistance=object.pixelLength;
  if(curveLength/tickDistance>32768)tickDistance=curveLength/32768;
  if(!(tickDistance>0)||!Number.isFinite(tickDistance))return null;
  const raw=rules.sliderTickEvents(object),rawSpans=new Map();
  if(raw.length>100000)throw Error("Забагато оцінок у реплеї");
  for(const tick of raw){let list=rawSpans.get(tick.spanIndex);if(!list)rawSpans.set(tick.spanIndex,list=[]);list.push(tick);}
  let carried=0,scoredLength=0,checks=0;const points=[];
  for(let span=0;span<spans;span++){
   let remaining=curveLength,skip=rt.generateTicks===false,rawIndex=0;const spanRaw=rawSpans.get(span)||[];
   for(let step=0;step<lengths.length;step++){
    if(++checks>4000000)throw Error("Мапа й реплей надто щільні для безпечного відтворення");
    carried+=lengths[span%2?lengths.length-step-1:step];
    while(carried>=tickDistance&&!skip){
     scoredLength+=tickDistance;carried-=tickDistance;remaining-=tickDistance;
     skip=remaining<=rt.velocity*10;if(skip)break;
     const time=start+Math.floor(Math.fround(scoredLength)/rt.velocity);
     // Preserve the corresponding raw sound-event key when its clock differs.
     while(rawIndex+1<spanRaw.length&&Math.abs(spanRaw[rawIndex+1].time-time)<Math.abs(spanRaw[rawIndex].time-time))rawIndex++;
     const spanProgress=Math.max(0,Math.min(1,(scoredLength-span*curveLength)/curveLength));
     points.push({time,sampleTime:spanRaw[rawIndex++]?.time??time,kind:"tick",tail:false,spanIndex:span,spanProgress,pathProgress:span%2?1-spanProgress:spanProgress});
     if(points.length>100000)throw Error("Забагато оцінок у реплеї");
    }
   }
   scoredLength+=carried;
   if(span<spans-1)points.push({time:start+Math.floor(Math.fround(scoredLength)/rt.velocity),sampleTime:start+(sampleEnd-start)*(span+1)/spans,kind:"repeat",tail:false,spanIndex:span});
   if(skip)carried=0;else{scoredLength-=tickDistance-carried;carried=tickDistance-carried;}
  }
  return {points,checks};
 }
 // A visual tick schedule belongs to the beatmap, not the consumed replay.
 // Cache the immutable schedule so rendering does not regenerate the native
 // distance accumulator each frame. Seeking or interrupted inputs cannot
 // remove scheduled points, and a new native path/timing invalidates it.
 function schedule(object,rules){
  const start=Number(object.time)||0,sampleEnd=Number(object.endTime)||start;
  const spans=Math.max(1,Math.trunc(Number(object.repeats)||1));
  const path=object.runtimeStablePath||object.runtimePath,rt=object.runtimeStableTiming||object.runtimeTiming,ticks=object.runtimeTicks,pixelLength=object.pixelLength;
  let cached=schedules.get(object);
  if(cached&&cached.rules===rules&&cached.start===start&&cached.sampleEnd===sampleEnd&&cached.spans===spans&&cached.path===path&&cached.rt===rt&&cached.ticks===ticks&&cached.pixelLength===pixelLength)return cached;
  const timing=rules.stableSliderTiming?.(object),end=Number.isFinite(timing?.endTime)?timing.endTime:sampleEnd;
  const points=rules.sliderTickEvents(object).map(tick=>({time:Math.trunc(tick.time),sampleTime:tick.time,kind:"tick",tail:false,spanIndex:tick.spanIndex,pathProgress:tick.pathProgress,spanProgress:tick.spanIndex%2?1-tick.pathProgress:tick.pathProgress}));
  for(let repeat=1;repeat<spans;repeat++){
   const sampleTime=start+(sampleEnd-start)*repeat/spans;
   const time=timing?.spanEndTimes?.[repeat-1]??sampleTime;points.push({time:Math.trunc(time),sampleTime,kind:"repeat",tail:false,spanIndex:repeat-1});
  }
  const generated=stableNested(object,rules,start,sampleEnd,spans);if(generated)points.splice(0,points.length,...generated.points);
  // Stable truncates times before applying its legacy final-tick offset.
  const tailTime=Math.max(Math.trunc(start)+Math.trunc(Math.trunc(end-start)/2),Math.trunc(end)-36);
  // The legacy queue is built in logical order, then only its final point
  // moves 36ms earlier. It must remain last even before a short final repeat.
  points.sort((a,b)=>a.time-b.time);points.push({time:tailTime,sampleTime:sampleEnd,kind:"tail",tail:true,spanIndex:spans-1});
  const events=Object.freeze(points.map(point=>Object.freeze(point)));
  cached={rules,start,sampleEnd,spans,path,rt,ticks,pixelLength,end,tailTime,events,tickEvents:Object.freeze(events.filter(point=>point.kind==="tick")),checks:generated?.checks||0};
  schedules.set(object,cached);return cached;
 }
 function scheduledEvents(object,rules){return schedule(object,rules).events;}
 function tickEvents(object,rules){return schedule(object,rules).tickEvents;}
 // Native's processed window binary-searches EndTime in its StartTime-
 // ordered list. Ends need not be monotonic for overlapping long objects;
 // replacing this legacy search with a geometric lifetime filter changes
 // which parents actually receive a post update. No score totals are used.
 function framePlan(chart,replay,rules,offset=0){
  const frames=history(replay,offset),objects=chart.hitObjects;
  const difficulty=rules.applyStableDifficultyMods(chart.difficulty||{cs:5,od:5,ar:5,hp:5},new Set(replay.mods||[]));
  const preempt=rules.stableApproachPreempt(difficulty.ar),window=rules.stableHitWindows(difficulty.od).meh+.5;
  const ends=objects.map(object=>object.kind==="slider"?rules.stableSliderTiming(object).endTime:Number(object.endTime));
  const parentFrames=new WeakMap(),expireFrames=new WeakMap(),ranges=[],normalUpdates=[];
  for(const object of objects){parentFrames.set(object,Infinity);expireFrames.set(object,Infinity);}
  const range=time=>{
   let lo=0,hi=objects.length-1,found=-1;
   while(lo<=hi){const mid=(lo+hi)>>>1,value=ends[mid]-(time-preempt);
    if(value===0){found=mid;break;}if(value<0)lo=mid+1;else hi=mid-1;
   }
   const first=found<0?lo:found;if(first===objects.length)return Object.freeze([first,first]);
   let last=first;while(last<objects.length-1&&objects[last].time<=time+preempt)last++;
   return Object.freeze([first,last+1]);
  };
  let previous=[0,0],checks=0,normalClock=-Infinity;
  for(const [index,frame]of frames.entries()){
   const time=frame.time,current=range(time);ranges.push(current);
   // Selection precedes window refresh and post completion. A sparse frame
   // can therefore give the old long object one final normal update. A
   // judged long object at its exact end may still own a duplicate frame.
   let selected=null;
   for(let j=previous[0];j<previous[1];j++){
    const object=objects[j];
    if(object.kind==="circle"||ends[j]===object.time||object.time>time)continue;
    if(time<=ends[j]||parentFrames.get(object)>=index){selected=object;break;}
   }
   // Native Normal retains its last accepted clock on backward flow. Post
   // and Relax still run at each raw clock and use the refreshed window.
   if(time<normalClock)selected=null;else normalClock=time;
   normalUpdates.push(selected);previous=current;
   for(let j=current[0];j<current[1];j++){
    if(++checks>4000000)throw Error("Мапа й реплей надто щільні для безпечного відтворення");
    const object=objects[j];
    if(expireFrames.get(object)===Infinity&&time>object.time+window)expireFrames.set(object,index);
    if(parentFrames.get(object)===Infinity&&(object.kind==="spinner"?time>ends[j]:time>=ends[j]))parentFrames.set(object,index);
   }
  }
  return {parentFrames,expireFrames,ranges:Object.freeze(ranges),normalUpdates:Object.freeze(normalUpdates),checks};
 }
 function normalFrames(chart,replay,rules,offset=0,plan=null){return (plan||framePlan(chart,replay,rules,offset)).normalUpdates;}
 function prepare(object,record,replay,rules,mods,radius,offset=0,normalUpdates=null,nativePlan=null){
  const frames=history(replay,offset),scheduled=schedule(object,rules),{start,sampleEnd,end,spans,tailTime}=scheduled,points=scheduled.events;
  const prefix=points.slice(0,-1);
  const first=lower(frames,Math.trunc(start),"displayTime"),endIndex=nativePlan?.parentFrames.get(object)??lower(frames,Math.trunc(end));
  const parentTime=frames[endIndex]?.displayTime??(endIndex===Infinity?Infinity:Math.trunc(end));
  const hitIndex=record.hitTime===null?Infinity:Number.isInteger(record.hitFrame)?record.hitFrame:lower(frames,record.hitTime);
  const missIndex=record.earlyMiss&&record.missTime!=null?(Number.isInteger(record.missFrame)?record.missFrame:lower(frames,record.missTime)):Infinity;
  const expiryIndex=Number.isInteger(record.expireFrame)?record.expireFrame:lower(frames,record.expire);
  const states=[],nested=[];
  let tracking=false,slideStart=Infinity,downButton=0,pointIndex=0,headActionApplied=false,headMissApplied=false,checks=scheduled.checks;
  // Accepted head inputs, including an out-of-window MISS, assign the
  // pressed button before tracking. Automatic expiry follows tracking.
  const missPress=frames[missIndex];
  const pressButton=frame=>frame.rising&1?1:frame.rising&2?2:frame.buttons;
  const missButton=missPress?(record.missKey!=null?1<<record.missKey:pressButton(missPress)):0;
  if(hitIndex<first){downButton=1<<record.key;headActionApplied=true;}
  if(missIndex<first){downButton=missButton;headMissApplied=true;}
  for(let index=first;index<frames.length;index++){
   const frame=frames[index],time=frame.time;
   // Stable processes the parent after this exact frame. A later frame
   // with an identical timestamp must not alter its completed judgement.
   if(index>endIndex)break;
   if(++checks>4000000)throw Error("Мапа й реплей надто щільні для безпечного відтворення");
   if(!headActionApplied&&index>=hitIndex){downButton=1<<record.key;headActionApplied=true;}
   if(!headMissApplied&&index>=missIndex){downButton=missButton;headMissApplied=true;}
   if(!normalUpdates||normalUpdates[index]===object){
   const held=frame.buttons!==0,swap=held&&!(frame.lastButton===3&&frame.lastButton2===frame.buttons);
   let acceptable=false;
   if(held){
    if(downButton===0||(frame.buttons!==3&&swap)){
     downButton=frame.rising&1?1:frame.rising&2?2:frame.buttons;acceptable=true;
    }else if(frame.buttons&downButton)acceptable=true;
   }else downButton=0;
   // Relax holds tracking by cursor position without requiring a physical key.
   acceptable=acceptable||swap||mods.has("RX");
   const position=rules.stableSliderPoint?rules.stableSliderPoint(object,time,mods,radius,true):rules.sliderPoint(object,rules.sliderProgress(object,time),mods,radius);
   const followRadius=Math.fround(Math.fround(radius)*(tracking?Math.fround(2.4):1));
   const dx=frame.x-position.x,dy=frame.y-position.y;
   const distance=rules.stableSquaredDistance?rules.stableSquaredDistance(frame,position):dx*dx+dy*dy;
   const allowable=acceptable&&distance<Math.fround(followRadius*followRadius);
   if(allowable&&!tracking){tracking=true;slideStart=time;}
   // At most one pending nested point is judged in each Stable update.
   let pointsPassed=lower(prefix,time+1e-7);
   if(pointsPassed===prefix.length&&tailTime<=time)pointsPassed++;
   const point=points[pointIndex];
   if(point&&pointIndex<pointsPassed){
    // Legacy scoring classifies by the due prefix, independently of the
    // consumed point's kind and final-point combo policy.
    const scoreKind=pointsPassed===points.length?"tail":pointsPassed%Math.max(1,Math.trunc(points.length/spans))===0?"repeat":"tick";
    nested.push({...point,scoreKind,frameIndex:index,judgementTime:time,hit:Boolean(allowable&&slideStart<=point.time)});pointIndex++;
   }
   if(!allowable&&tracking&&pointIndex<points.length)tracking=false;
   }
   states.push({time:frame.displayTime,frameIndex:index,tracking,slideStart});
   if(!headMissApplied&&record.hitTime===null&&index>=expiryIndex){
    downButton=frame.rising&1?1:frame.rising&2?2:frame.buttons;headMissApplied=true;
   }
  }
  // Interrupted recordings must not manufacture future events.
  const completed=endIndex<frames.length;
  const headHit=Number.isFinite(hitIndex)&&hitIndex<=endIndex;
  const successful=nested.filter(point=>point.hit).length+(headHit?1:0),total=points.length+1;
  let result=successful===total?300:successful>=total/2?100:successful?50:0;
  // ScoreV2 limits a positive parent by its head accuracy, with 50 as
  // the minimum positive result when the head was missed.
  if(replay.mods?.includes("V2")&&result)result=Math.min(result,Math.max(50,headHit?record.result||0:0));
  const at=time=>{const index=lower(states,time+1e-7)-1;return index>=0&&time<=parentTime?states[index].tracking:false;};
  return {nested,states,at,tracking:at,headTime:record.hitTime??record.expire,parentTime,parentFrame:endIndex,headHit,completed,result,successful,total,tailTime,checks};
 }
 const api={prepare,framePlan,normalFrames,scheduledEvents,tickEvents};global.VipStableSlider=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
