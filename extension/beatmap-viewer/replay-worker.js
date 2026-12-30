/* Dedicated bounded decoder; closing/replacing a replay terminates this worker. */
importScripts("vendor/lzma-d.js","replay.js?v=6");
self.onmessage=async event=>{
 try{
  const replay=VipReplay.header(new Uint8Array(event.data.bytes ?? event.data),event.data.scoreMapId);
  const decode=(bytes,limit)=>new Promise((resolve,reject)=>{
   self.__VIP_LZMA_MAX_OUTPUT_BYTES=limit;
   LZMA.decompress(bytes,(text,error)=>error?reject(error):resolve(text));
  });
  const parsed=VipReplay.frames(await decode(replay.compressed,VipReplay.limits.decoded),replay.mode);
  if(replay.compressedScoreInfo)VipReplay.scoreInfo(replay,await decode(replay.compressedScoreInfo,VipReplay.limits.scoreInfo));
  delete replay.compressed;delete replay.compressedScoreInfo;
  self.postMessage({replay:VipReplay.finish(replay,parsed)});
 }catch(e){self.postMessage({error:e.message||"Некоректний .osr"});}
};
