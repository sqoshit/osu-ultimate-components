/* Local .osr decoding and replay input timeline. No replay bytes leave the browser. */
(function(global){
 "use strict";
 const LIMITS=Object.freeze({file:32*1024*1024,decoded:64*1024*1024,frames:600000,dictionary:32*1024*1024,scoreInfo:1024*1024});
 const workerUrl=typeof document!=="undefined"?new URL("replay-worker.js?v=2",document.currentScript?.src||location.href).href:null;
 const workers=new Set();
 const MODS=[[1,"NF"],[2,"EZ"],[4,"TD"],[8,"HD"],[16,"HR"],[32,"SD"],[64,"DT"],[128,"RX"],[256,"HT"],[512,"NC"],[1024,"FL"],[2048,"AT"],[4096,"SO"],[8192,"AP"],[16384,"PF"],[32768,"4K"],[65536,"5K"],[131072,"6K"],[262144,"7K"],[524288,"8K"],[1048576,"FI"],[2097152,"RD"],[4194304,"CN"],[8388608,"TP"],[16777216,"9K"],[33554432,"CO"],[67108864,"1K"],[134217728,"3K"],[268435456,"2K"],[536870912,"V2"],[1073741824,"MR"]];
 function md5(input){
  const bytes=typeof input==="string"?new TextEncoder().encode(input):new Uint8Array(input.buffer||input,input.byteOffset||0,input.byteLength??input.length);
  const buffer=new Uint8Array(Math.ceil((bytes.length+9)/64)*64);buffer.set(bytes);buffer[bytes.length]=128;
  const d=new DataView(buffer.buffer);d.setUint32(buffer.length-8,(bytes.length*8)>>>0,true);d.setUint32(buffer.length-4,Math.floor(bytes.length/536870912),true);
  const h=[0x67452301,0xefcdab89,0x98badcfe,0x10325476],s=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  for(let off=0;off<buffer.length;off+=64){let[a,b,c,e]=h;
   for(let i=0;i<64;i++){const group=i>>>4;let f,g;
    if(group===0){f=(b&c)|(~b&e);g=i;}else if(group===1){f=(e&b)|(~e&c);g=(5*i+1)%16;}else if(group===2){f=b^c^e;g=(3*i+5)%16;}else{f=c^(b|~e);g=7*i%16;}
    const sum=(a+f+Math.floor(Math.abs(Math.sin(i+1))*4294967296)+d.getUint32(off+g*4,true))|0,shift=s[group*4+i%4];
    a=e;e=c;c=b;b=(b+((sum<<shift)|(sum>>>(32-shift))))|0;
   }h[0]=(h[0]+a)|0;h[1]=(h[1]+b)|0;h[2]=(h[2]+c)|0;h[3]=(h[3]+e)|0;
  }return h.map(n=>[0,8,16,24].map(k=>((n>>>k)&255).toString(16).padStart(2,"0")).join("")).join("");
 }
 function header(input,scoreMapId=null){
  const bytes=input instanceof Uint8Array?input:new Uint8Array(input);if(!bytes.length||bytes.length>LIMITS.file)throw Error("Порожній або завеликий .osr (максимум 32 МБ)");
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let p=0;
  const ensure=n=>{if(n<0||p+n>bytes.length)throw Error("Обрізаний файл .osr");};
  const byte=()=>{ensure(1);return d.getUint8(p++);};
  const short=()=>{ensure(2);const n=d.getUint16(p,true);p+=2;return n;};
  const int=()=>{ensure(4);const n=d.getInt32(p,true);p+=4;return n;};
  const long=()=>{ensure(8);const n=d.getBigInt64(p,true).toString();p+=8;return n;};
  const string=()=>{const marker=byte();if(marker===0)return "";if(marker!==11)throw Error("Некоректний рядок .osr");let length=0,shift=0,b;
   do{b=byte();length+=(b&127)*2**shift;shift+=7;if(shift>35||length>1048576)throw Error("Завеликий рядок .osr");}while(b&128);ensure(length);const s=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(p,p+length));p+=length;return s;
  };
  const mode=byte(),version=int();if(mode>3)throw Error("Невідомий режим реплею");
  const beatmapHash=string().toLowerCase(),playerName=string().slice(0,96),replayHash=string().toLowerCase();
  const missingHash=!beatmapHash||/^0{32}$/.test(beatmapHash);
  if(missingHash?!/^[1-9]\d{0,9}$/.test(String(scoreMapId)):!/^[a-f0-9]{32}$/.test(beatmapHash))throw Error("У реплеї немає коректного MD5 мапи");
  const counts={};for(const key of["count300","count100","count50","countGeki","countKatu","countMiss"])counts[key]=short();
  const totalScore=int()>>>0,maxCombo=short(),perfect=Boolean(byte()),legacyMods=int()>>>0,lifeBar=string(),timestampTicks=long(),length=int();
  const compressedData=(length,limit)=>{
   if(length<=0)throw Error("Порожні стиснуті дані .osr");ensure(length);const value=bytes.slice(p,p+length);p+=length;
   if(value.length<13)throw Error("Обрізані дані LZMA");const cd=new DataView(value.buffer,value.byteOffset,value.byteLength);
   if(cd.getUint32(1,true)>LIMITS.dictionary)throw Error("Завеликий словник LZMA");
   const size=cd.getBigUint64(5,true);if(size!==18446744073709551615n&&size>BigInt(limit))throw Error("Розпакований реплей завеликий");
   return value;
  };
  if(length<=0)throw Error("Цей .osr не містить запису рухів і натискань");
  const compressed=compressedData(length,LIMITS.decoded);
  const onlineId=version>=20140721&&bytes.length-p>=8?long():version>=20121008&&bytes.length-p>=4?String(int()):"-1";
  // lazer appends a separate LZMA LegacyReplaySoloScoreInfo block. The
  // legacy mod bitmask alone loses Classic settings and nested judgements.
  const compressedScoreInfo=version>=30000001?compressedData(int(),LIMITS.scoreInfo):null;
  const mods=MODS.filter(([bit])=>legacyMods&bit).map(([,name])=>name);if(mods.includes("NC")&&!mods.includes("DT"))mods.push("DT");
  return {format:"osr",mode,version,client:version>=30000000?"lazer":"stable",beatmapHash,playerName,replayHash,counts,totalScore,maxCombo,perfect,legacyMods,mods,lifeBar,timestampTicks,onlineId,compressed,compressedScoreInfo};
 }
 const statisticKeys=["perfect","great","good","ok","meh","miss","large_tick_hit","large_tick_miss","small_tick_hit","small_tick_miss","slider_tail_hit","ignore_hit","ignore_miss","small_bonus","large_bonus","legacy_combo_increase"];
 function scoreInfo(replay,text){
  if(typeof text!=="string"||text.length>LIMITS.scoreInfo)throw Error("Завеликі дані скору lazer");
  const info=JSON.parse(text);
  if(!info||typeof info!=="object"||Array.isArray(info)||!Array.isArray(info.mods)||info.mods.length>64)throw Error("Некоректні дані скору lazer");
  const statistics=value=>{
   if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Некоректні оцінки lazer");
   return Object.fromEntries(statisticKeys.filter(key=>Object.hasOwn(value,key)).map(key=>{
    const n=value[key];if(!Number.isSafeInteger(n)||n<0||n>LIMITS.frames)throw Error("Некоректний лічильник lazer");return[key,n];
   }));
  };
  const modSettings=info.mods.map(mod=>{
   if(!mod||!/^([A-Z0-9]{1,4})$/.test(mod.acronym))throw Error("Некоректний мод lazer");
   const settings={};
   if(mod.settings!=null){
    if(typeof mod.settings!=="object"||Array.isArray(mod.settings)||Object.keys(mod.settings).length>32)throw Error("Некоректні налаштування моду lazer");
    for(const [key,value] of Object.entries(mod.settings)){
     if(!/^[a-z][a-z0-9_]{0,63}$/.test(key)||!(["boolean","number","string"].includes(typeof value))||typeof value==="number"&&!Number.isFinite(value)||typeof value==="string"&&value.length>96)throw Error("Некоректні налаштування моду lazer");
     settings[key]=value;
    }
   }
   return {acronym:mod.acronym,...(Object.keys(settings).length?{settings}:{})};
  });
  replay.statistics=statistics(info.statistics);replay.maximumStatistics=statistics(info.maximum_statistics);
  replay.modSettings=modSettings;replay.mods=modSettings.map(mod=>mod.acronym);if(replay.mods.includes("NC")&&!replay.mods.includes("DT"))replay.mods.push("DT");
  replay.soloScoreId=Number.isSafeInteger(info.online_id)&&info.online_id>0?String(info.online_id):null;
  replay.clientVersion=typeof info.client_version==="string"?info.client_version.slice(0,96):null;
  replay.rank=/^(SS|SSH|S|SH|A|B|C|D|F)$/.test(info.rank)?info.rank:null;
  const fields=replay.mode===3?["great","ok","meh","perfect","good","miss"]:replay.mode===2?["great","large_tick_hit","small_tick_hit","perfect","small_tick_miss","miss"]:["great","ok","meh","perfect","good","miss"];
  for(const [i,key] of ["count300","count100","count50","countGeki","countKatu","countMiss"].entries())replay.counts[key]=replay.statistics[fields[i]]||0;
  return replay;
 }
 function scoring(replay){
  const client=replay.client||(Number(replay.version)>=30000000?"lazer":"stable");
  const classic=replay.modSettings?.find(mod=>mod.acronym==="CL")||replay.mods?.includes("CL")&&{settings:{}};
  return {client,classic:Boolean(classic),sliderAccuracy:client==="lazer"&&(!classic||classic.settings?.no_slider_head_accuracy===false),noteLock:client==="stable"||classic&&classic.settings?.classic_note_lock!==false?"stable":"lazer"};
 }
 function frames(text,mode=0){
  if(typeof text!=="string"||text.length>LIMITS.decoded)throw Error("Некоректні або завеликі дані реплею");
  const output=[];let time=0,seed=null,start=0;
  for(let end=0;end<=text.length;end++){if(end!==text.length&&text[end]!==",")continue;
   const parts=text.slice(start,end).split("|");start=end+1;if(parts.length<4)continue;
   const [delta,x,y,buttons]=parts.map(Number);if(delta===-12345){seed=buttons;continue;}
   if(![delta,x,y,buttons].every(Number.isFinite)||!Number.isInteger(buttons)||Math.abs(delta)>86400000)throw Error("Некоректний кадр реплею");
   // Legacy coordinates are parsed as float32 before their range check.
   // Mania encodes its twenty key bits in X; Y retains the normal limit.
   const frameX=Math.fround(x),frameY=Math.fround(y),xLimit=mode===3?1048575:131072;
   if(!Number.isFinite(frameX)||!Number.isFinite(frameY)||Math.abs(frameX)>xLimit||Math.abs(frameY)>131072)throw Error("Некоректний кадр реплею");
   const value=Number.isInteger(delta)?delta:Math.fround(delta),floor=Math.floor(value),fraction=value-floor;
   const integral=fraction===.5?(floor%2===0?floor:floor+1):Math.round(value);
   time+=integral;if(Math.abs(time)>86400000)throw Error("Тривалість реплею перевищує добу");output.push([time,frameX,frameY,buttons&31]);
   if(output.length>LIMITS.frames)throw Error("У реплеї забагато кадрів");
  }
  if(output.length>=2&&output[1][0]<output[0][0]){output[1][0]=output[0][0];output[0][0]=0;}
  if(output.length>=3&&output[0][0]>output[2][0])output[0][0]=output[1][0]=output[2][0];
  if(output[1]?.[1]===256&&output[1]?.[2]===-500)output.splice(1,1);if(output[0]?.[1]===256&&output[0]?.[2]===-500)output.shift();
  let last=-Infinity;const monotonic=output.filter(frame=>frame[0]>=last?(last=frame[0],true):false);
  if(!monotonic.length)throw Error("Реплей не містить кадрів");
  // Keep the original sequential clock for native Stable phases. The normal
  // cursor timeline retains the official decoder's monotonic approximation;
  // dropping backward frames from scoring loses genuine Relax attempts.
  return {frames:monotonic,seed,frameCount:monotonic.length,durationMs:monotonic.at(-1)[0],
   ...(monotonic.length<output.length?{nativeFrames:output}:{} )};
 }
 // Life-bar graph points retain observed song-clock times independently of
 // cursor capture. A terminal zero-HP sample can extend a failed play's clock.
 // The graph does not specify the exact failure-animation or score cutoff.
 function endTime(replay){
  const inputEnd=Number(replay.frames?.at(-1)?.[0]??replay.inputDurationMs??replay.durationMs)||0;
  if(scoring(replay).client!=="stable"||!replay.lifeBar)return inputEnd;
  const point=replay.lifeBar.split(",").filter(Boolean).at(-1)?.split("|").map(Number);
  return point?.length===2&&Number.isFinite(point[0])&&point[1]===0&&point[0]>inputEnd&&point[0]-inputEnd<=10000?point[0]:inputEnd;
 }
 function finish(replay,parsed){Object.assign(replay,parsed);replay.inputDurationMs=parsed.durationMs;replay.durationMs=endTime(replay);return replay;}
 function clockFrames(replay){
  const last=replay.frames.at(-1),end=endTime(replay);if(!last||end<=last[0])return replay.frames;
  const output=replay.frames.slice(),count=Math.ceil((end-last[0])/(1000/60));
  for(let index=1;index<=count;index++)output.push([Math.min(end,last[0]+index*1000/60),last[1],last[2],0]);
  return output;
 }
 // Separate presentation clock from native raw song clock on backward flow.
 // The fifth coordinate is only an internal phase clock, never another input.
 function stableFrames(replay){
  if(!replay.nativeFrames?.length)return clockFrames(replay);
  let peak=-Infinity;
  const output=replay.nativeFrames.map(frame=>{peak=Math.max(peak,frame[0]);return [peak,frame[1],frame[2],frame[3],frame[0]];});
  // Retain the existing observed failure-clock policy, without changing any
  // original frame. Its exact animation/scoring cutoff remains unverified.
  for(const frame of clockFrames(replay))if(frame[0]>peak)output.push(frame);
  return output;
 }
 function read(input,signal,scoreMapId=null){return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(new DOMException("Імпорт скасовано","AbortError"));
  // Validate and unpack only once, off the playback thread.
  if(!input?.byteLength||input.byteLength>LIMITS.file)return reject(Error("Порожній або завеликий .osr (максимум 32 МБ)"));
  const worker=new Worker(workerUrl);workers.add(worker);let timer;
  const finish=(error,value)=>{clearTimeout(timer);signal?.removeEventListener("abort",abort);workers.delete(worker);worker.terminate();error?reject(error):resolve(value);};
  const abort=()=>finish(new DOMException("Імпорт скасовано","AbortError"));signal?.addEventListener("abort",abort,{once:true});
  timer=setTimeout(()=>finish(Error("Розпакування реплею перевищило 20 секунд")),20000);
  worker.onmessage=e=>e.data.error?finish(Error(e.data.error)):finish(null,e.data.replay);
  worker.onerror=e=>finish(Error(e.message||"Не вдалося прочитати реплей"));
  const bytes=new Uint8Array(input);worker.postMessage({bytes:bytes.buffer,scoreMapId},[bytes.buffer]);
 });}
 function sampleAt(replay,time,offset=0){
  const f=replay?.frames;if(!f?.length)return null;const t=time-offset;let lo=0,hi=f.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(f[mid][0]<=t)lo=mid+1;else hi=mid;}if(!lo)return null;
  const index=lo-1,a=f[index],b=f[Math.min(index+1,f.length-1)],dt=b[0]-a[0];const p=dt>0&&dt<250?Math.max(0,Math.min(1,(t-a[0])/dt)):0;
  return {index,time:t,x:replay.mode===3?a[1]:a[1]+(b[1]-a[1])*p,y:a[2]+(b[2]-a[2])*p,buttons:a[3],columns:replay.mode===3?(Math.trunc(a[1])&1048575):0};
 }
 function accuracy(r){const c=r.counts;let n,d;
  if(r.mode===0){
   n=300*c.count300+100*c.count100+50*c.count50;d=300*(c.count300+c.count100+c.count50+c.countMiss);
   if(scoring(r).client==="lazer"&&r.statistics){
    const stats=r.statistics,max=r.maximumStatistics||{};
    n+=30*(stats.large_tick_hit||0)+10*(stats.small_tick_hit||0)+150*(stats.slider_tail_hit||0);
    d+=30*(max.large_tick_hit??((stats.large_tick_hit||0)+(stats.large_tick_miss||0)))+10*(max.small_tick_hit??((stats.small_tick_hit||0)+(stats.small_tick_miss||0)))+150*(max.slider_tail_hit??(stats.slider_tail_hit||0));
   }
  }
  else if(r.mode===1){n=2*c.count300+c.count100;d=2*(c.count300+c.count100+c.countMiss);}
  else if(r.mode===2){n=c.count300+c.count100+c.count50;d=n+c.countKatu+c.countMiss;}
  else{const max=r.mods?.includes("V2")?305:300;n=max*c.countGeki+300*c.count300+200*c.countKatu+100*c.count100+50*c.count50;d=max*(c.countGeki+c.count300+c.countKatu+c.count100+c.count50+c.countMiss);}
  return d?100*n/d:0;
 }
 function grade(r){
  if(r.rank)return r.rank;
  const c=r.counts,acc=accuracy(r),silver=r.mods?.some(m=>m==="HD"||m==="FL"||r.mode===3&&m==="FI");let value;
  if(acc===100 && Object.values(c).some(Boolean))value="SS";
  else if(r.mode===2)value=acc>98?"S":acc>94?"A":acc>90?"B":acc>85?"C":"D";
  else if(r.mode===3)value=acc>95?"S":acc>90?"A":acc>80?"B":acc>70?"C":"D";
  else{
   const total=c.count300+c.count100+c.countMiss+(r.mode===0?c.count50:0),great=total?c.count300/total:0;
   value=great>.9 && !c.countMiss && (r.mode!==0||c.count50/total<=.01)?"S":great>.8&&!c.countMiss||great>.9?"A":great>.7&&!c.countMiss||great>.8?"B":great>.6?"C":"D";
  }
  return value+(silver && (value==="S"||value==="SS")?"H":"");
 }
 function playedAt(r){
  try{const ticks=BigInt(r.timestampTicks),ms=Number((ticks-621355968000000000n)/10000n);return ticks>621355968000000000n && Number.isFinite(ms) && ms<=8640000000000000?new Date(ms):null;}catch{return null;}
 }
 function dispose(){for(const worker of workers)worker.terminate();workers.clear();}
 const api={limits:LIMITS,md5,header,scoreInfo,scoring,frames,endTime,finish,clockFrames,stableFrames,read,sampleAt,accuracy,grade,playedAt,dispose};global.VipReplay=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
