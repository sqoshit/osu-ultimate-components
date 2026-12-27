// SPDX-License-Identifier: MIT
// Original scalable fallback artwork. Keep the old loader keys for existing preferences.
import {createRequire} from 'node:module';
import {mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
const {assetUrls}=require('../extension/beatmap-viewer/aristia-skin.js');

function sprite(key,scale) {
  const ring=(r,color,width,fill='none') =>
    `<circle cx="64" cy="64" r="${r}" stroke="${color}" stroke-width="${width}" fill="${fill}"/>`;
  const ice='#70e6ff', peach='#ff8963', pure='#fff', ink='#11233e';
  const tint=/key2|note2|grape|blue|kat/.test(key)?ice:/banana|keys|notes/.test(key)?'#ffda64':peach;
  let width=128,height=128,art='';
  const label=(text,size,color)=>`<text x="64" y="64" text-anchor="middle" dy=".34em" font-family="sans-serif" font-weight="bold" font-size="${size}" stroke="${ink}" stroke-width="4" paint-order="stroke" fill="${color}">${text}</text>`;
  const rect=(w,h,c,r=6)=>`<rect x="${64-w/2}" y="${64-h/2}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
  if (/^digit/.test(key)) {
    width=41; height=60;
    art=label(key.slice(-1),110,pure);
  } else if (/^(mania-|taiko-)?hit\d/.test(key)) {
    const score=key.match(/hit(\d+)/)[1];
    art=label(score==='0'?'×':score,score==='0'?90:54,score==='0'?peach:score==='300'?ice:'#ffe575');
  } else if (/^(sliderEndCircle|followPoint|spinnerBackground)$/.test(key)) {
    // These layers are deliberately transparent.
  } else if (/^mania-(note|key|stage)/.test(key)) {
    height=/note/.test(key)?32:128;
    art=rect(122,120,/key.*d$/.test(key)?pure:tint)+rect(104,73,ink);
  } else if (/reverseArrow/.test(key)) {
    art='<path d="M9 64L63 13V43H116V85H63V115Z" fill="#fff" stroke="#11233e" stroke-width="5"/>';
  } else if (/cursor/i.test(key)) {
    width=height=/trail/i.test(key)?22:38;
    art=ring(49,pure,10,ice)+ring(21,ink,7,pure);
  } else if (/overlay|approach|followcircle|spinner/i.test(key)) {
    art=ring(59,pure,5)+ring(54,ice,1.5);
  } else if (/^lighting/.test(key)) {
    const i=Number(key.split('-')[1])||0;
    art=`<g opacity="${Math.max(0,1-i/12)}">${ring(20+3*i,ice,5)}</g>`;
  } else if (/^fruit-/.test(key)) {
    art=ring(49,pure,5,tint)+ring(28,ink,4);
  } else if (/^taiko/i.test(key)) {
    art=ring(56,ink,6,tint)+ring(49,pure,5);
  } else {
    width=height=/ScorePoint/.test(key)?16:/Ball/.test(key)?118:128;
    art=ring(59,ink,3,pure);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width*scale}" height="${height*scale}" viewBox="0 0 128 128" preserveAspectRatio="none">${art}</svg>`;
}

function tone(key) {
  const hz=44100;
  const duration=key==='combobreak'?0.28:/finish|whistle/.test(key)?0.12:0.062;
  const frames=Math.floor(hz*duration), wav=Buffer.alloc(44+2*frames);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(hz,24); wav.writeUInt32LE(2*hz,28); wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(2*frames,40);
  const root=key==='combobreak'?146:key.startsWith('drum')?235:key.startsWith('soft')?555:415;
  const pitch=root*(/whistle/.test(key)?2.7:/clap/.test(key)?1.6:/tick/.test(key)?2:1);
  for(let i=0;i<frames;i++) {
    const t=i/hz, phase=2*Math.PI*pitch*t;
    const sample=(Math.sin(phase)+0.32*Math.sin(2.03*phase))*Math.exp(-8*t/duration)*Math.min(1,i/38);
    wav.writeInt16LE(Math.round(sample*11000),44+i*2);
  }
  return wav;
}

export function generate(viewer) {
  const dir=join(viewer,'assets/skins/orbit');
  mkdirSync(join(dir,'audio'),{recursive:true});
  function put(key,url) {
    if(!url.startsWith('./assets/skins/orbit/')) {
      if(!existsSync(join(viewer,url))) throw Error('Missing asset '+url);
      return;
    }
    const sound=url.endsWith('.wav');
    if(!sound && !url.endsWith('.svg')) throw Error('Unexpected file '+url);
    writeFileSync(join(viewer,url),sound?tone(key):sprite(key,url.includes('@2x')?2:1));
  }
  for(const [key,url] of Object.entries(assetUrls)) {
    if(typeof url==='string') put(key,url);
  }
  assetUrls.digits.forEach((url,i)=>put('digit'+i,url));
  for(const [key,url] of Object.entries(assetUrls.hitsounds)) put(key,url);
}

