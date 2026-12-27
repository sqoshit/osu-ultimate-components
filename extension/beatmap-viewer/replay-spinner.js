/* Seekable osu! spinner mechanics. Formula references:
 * ppy/osu: Spinner, SpinnerSpinHistory, SpinnerRotationTracker (MIT).
 * Stable phase order, half-turn clamp and double angle estimator were also
 * checked against the installed native build. This independent event/prefix
 * simulation never loads or executes native client code.
 * It reconstructs replay inputs; it never reads recorded result totals. */
(function(global){
 "use strict";
 const TAU=2*Math.PI,FRAME=1000/60,f32=Math.fround,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const halfTurnsPerSecond=od=>{od=f32(od);return od<5?3+.4*od:2.5+.5*od;};
 function requirements(duration,od,client="stable"){
  const seconds=Math.max(0,Number(duration)||0)/1000;
  if(client==="lazer"){
   const required=Math.floor(seconds*halfTurnsPerSecond(od)/2+.0001),completeRpm=od<5?250+26*od:330+10*od;
   return {required,bonusStart:required+2,maxBonus:Math.max(0,Math.floor(seconds*completeRpm/60+.0001)-required-2)};
  }
  const required=Math.floor(seconds*halfTurnsPerSecond(od));return {required,bonusStart:required+3};
 }
 function oldScoring(version){return Number(version)>0&&Number(version)<20190510;}
 function stableGradeHalfTurns(halfTurns,duration,od,version=20190513){
  const {required}=requirements(duration,od),old=oldScoring(version);
  if(!old&&required===0||halfTurns>=required+(old?2:1))return 300;
  if(halfTurns>=required+(old?1:-1))return 100;
  return halfTurns>=(old?required:Math.floor(required/4))?50:0;
 }
 function stableGrade(rotation,duration,od,version=20190513){return stableGradeHalfTurns(Math.floor(Math.max(0,rotation)/Math.PI),duration,od,version);}
 function lazerGrade(rotation,duration,od){
  const {required}=requirements(duration,od,"lazer");if(required===0)return 300;
  const progress=f32(f32(f32(rotation*180/Math.PI)/360)/required);
  return progress>=1?300:progress>.9?100:progress>.75?50:0;
 }
 function spinHistory(){
  let total=0,completed=0,completionRotation=0,partialMax=0;
  return {add(delta){
   total=f32(total+delta);let partial=f32(total-completionRotation);
   partialMax=Math.max(partialMax,Math.abs(partial));
   while(partialMax>=360){completionRotation=f32(completionRotation+Math.sign(partial)*360);completed++;partial=f32(total-completionRotation);partialMax=Math.abs(partial);}
   return f32(360*completed+partialMax);
  },value:()=>f32(360*completed+partialMax),completed:()=>completed};
 }
 function modRate(replay){
  const configured=replay.modSettings?.find(mod=>["DT","NC","HT","DC"].includes(mod.acronym))?.settings?.speed_change;
  return Number.isFinite(configured)&&configured>0?configured:replay.mods?.some(mod=>mod==="DT"||mod==="NC")?1.5:replay.mods?.some(mod=>mod==="HT"||mod==="DC")?.75:1;
 }
 function prepare(object,replay,options={}){
  const start=Number(object.time)||0,end=Math.max(start,Number(object.endTime)||start),duration=end-start;
  const client=options.client||(replay.client||(Number(replay.version)>=30000000?"lazer":"stable"));
  const modern=client==="lazer",old=oldScoring(replay.version),od=Number.isFinite(options.od)?options.od:5,offset=Number(options.offset)||0;
  const rate=Number.isFinite(options.rate)&&options.rate>0?options.rate:modRate(replay),mods=new Set(replay.mods||[]),automatic=mods.has("SO"),autopilot=mods.has("AP"),relax=mods.has("RX");
  const limits=requirements(duration,od,client),history=spinHistory(),states=[],bonusEvents=[];
  const maxAcceleration=.00008+Math.max(0,(5000-duration)/2000000);
  let angle=0,rotation=0,velocity=0,targetVelocity=0,variance=FRAME,zeros=0,lastAngle=0,initialised=false,halfAccumulator=0,halfInteger=0,creditedHalfTurns=0,priorTime=0,completed=0,bonusScore=0,priorRaw=0,normalClock=-Infinity;
  const addState=time=>states.push(Object.freeze({time,angle,rotation,velocity,halfTurns:creditedHalfTurns,completedSpins:modern?history.completed():Math.floor(creditedHalfTurns/2),bonusScore}));
  addState(start);
  for(const [frameIndex,frame]of (replay.frames||[]).entries()){
   const time=frame[0]+offset,elapsed=priorTime===0?FRAME:Math.max(0,time-priorTime);priorTime=time;
   const dx=f32(f32(frame[1])-256),dy=f32(f32(frame[2])-192),pressed=Boolean(frame[3]&15)||relax;
   if(!modern){
    const raw=(frame[4]??frame[0])+offset;
    const globalElapsed=raw-priorRaw,inputElapsed=priorRaw<=0?FRAME:raw-priorRaw;priorRaw=raw;
    const parentFrame=options.nativePlan?.parentFrames.get(object)??Infinity;
    if(frameIndex>parentFrame)break;
    const accepted=raw>=normalClock;if(accepted)normalClock=raw;
    const normal=raw>=start&&accepted&&(!options.normalUpdates||options.normalUpdates[frameIndex]===object);
    // Native Normal: estimator and scoring use the PREVIOUS post accumulator.
    if(normal&&inputElapsed>=0){
     const currentAngle=Math.atan2(dy,dx);
     if(!initialised&&!old)lastAngle=currentAngle;initialised=true;
     let delta=currentAngle-lastAngle;if(delta>Math.PI)delta-=TAU;if(delta< -Math.PI)delta+=TAU;
     const decay=Math.pow(.999,inputElapsed);variance=decay*variance+(1-decay)*inputElapsed;
     if(delta===0){zeros++;targetVelocity=zeros<2?targetVelocity/3:0;}
     else{zeros=0;if(!pressed||raw<start||raw>end)delta=0;targetVelocity=Math.abs(delta)<Math.PI?(variance/rate>17.333332697550457?(inputElapsed>0?delta/(inputElapsed/rate):0):delta/FRAME):0;}
     lastAngle=currentAngle;
     const integer=Math.trunc(halfAccumulator);
     if(integer!==halfInteger){creditedHalfTurns++;halfInteger=integer;
      const score=creditedHalfTurns>limits.bonusStart&&(creditedHalfTurns-limits.bonusStart)%2===0?1100:creditedHalfTurns>1&&creditedHalfTurns%2===0?100:0;
      if(score){bonusScore+=score;bonusEvents.push(Object.freeze({time,score,kind:score===1100?'spinnerBonus':'spinnerPoints'}));}
     }
    }
    const range=options.nativePlan?.ranges[frameIndex];
    const post=!range||range[0]<=options.objectIndex&&options.objectIndex<range[1];
    // Native Post: all unfinished spinners in the refreshed window.
    if(post&&raw>start&&raw<end&&globalElapsed>0){
     if(automatic||autopilot)velocity=.03;
     else{const difference=targetVelocity-velocity,multiplier=relax&&difference*velocity<0?.25:1;velocity+=clamp(difference,-maxAcceleration*globalElapsed/rate*multiplier,maxAcceleration*globalElapsed/rate*multiplier);}
     velocity=clamp(velocity,-.05,.05);
     const addition=f32(velocity*globalElapsed);angle=f32(angle+f32(addition/rate));
     halfAccumulator=f32(halfAccumulator+Math.min(1,Math.abs(f32(addition/Math.PI))));rotation=halfAccumulator*Math.PI;
    }
    if(normal||post&&raw>=start)addState(time);
    if(frameIndex===parentFrame||!options.nativePlan&&raw>end)break;
    continue;
   }
   if(time<start){
    // Lazer tracks cursor angles even while the spinner is not yet spinnable.
    if(modern){lastAngle=f32(-f32(f32(Math.atan2(dx,dy))*f32(180/Math.PI)));initialised=true;}
    continue;
   }
   if(time>=end)break;
   if(modern){
    const currentAngle=f32(-f32(f32(Math.atan2(dx,dy))*f32(180/Math.PI)));
    let delta=initialised?f32(currentAngle-lastAngle):0;initialised=true;lastAngle=currentAngle;
    if(delta>180)delta=f32(delta-360);if(delta< -180)delta=f32(delta+360);
    if(automatic){rotation=duration?clamp((time-start)/duration,0,1)*limits.required*1.01*TAU:0;angle=rotation;}
    else if(pressed){delta=f32(delta*rate);angle+=delta*Math.PI/180;rotation=history.add(delta)*Math.PI/180;}
    const fullSpins=automatic?Math.floor(rotation/TAU):history.completed(),maximum=limits.bonusStart+limits.maxBonus;
    while(completed<fullSpins){const index=completed++;if(index<maximum){const score=index<limits.bonusStart?10:50;bonusScore+=score;bonusEvents.push(Object.freeze({time,score,kind:index<limits.bonusStart?"spinnerPoints":"spinnerBonus"}));}}
   }
   addState(time);
  }
  if(modern&&automatic){angle=rotation=limits.required*1.01*TAU;addState(end);}
  const state=time=>{
   if(time<start)return Object.freeze({time,angle:0,rotation:0,velocity:0,halfTurns:0,completedSpins:0,bonusScore:0});
   let lo=0,hi=states.length;while(lo<hi){const mid=(lo+hi)>>>1;if(states[mid].time<=time)lo=mid+1;else hi=mid;}
   return states[Math.max(0,lo-1)];
  };
  const grade=modern?lazerGrade(state(end).rotation,duration,od):stableGradeHalfTurns(state(end).halfTurns,duration,od,replay.version);
  return {client,requirements:Object.freeze(limits),fidelity:modern?"lazer-frame-reconstruction":"stable-inertia-frame-reconstruction",grade,states:Object.freeze(states),bonusEvents:Object.freeze(bonusEvents),state,
   angle:time=>state(time).angle,rotation:time=>state(time).rotation};
 }
 const api={requirements,stableGrade,stableGradeHalfTurns,lazerGrade,spinHistory,modRate,prepare};global.VipReplaySpinner=api;
 if(typeof module!=="undefined")module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
