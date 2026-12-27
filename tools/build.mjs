// SPDX-License-Identifier: MIT
// Run from the repository root with Node 22 or later.
import {existsSync,copyFileSync,cpSync,mkdirSync,readFileSync,writeFileSync,readdirSync,renameSync,mkdtempSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,dirname} from 'node:path';
import assert from 'node:assert/strict';
import {generate} from './orbit.mjs';
const require=createRequire(import.meta.url);
const Zip=require('../extension/vendor/jszip.min.js');
const shared=['features/calculator/pp-calculator.js','features/match-cost',
  'content/bridges/match-cost-bridge.js','vendor/live-v19'];
const paths=dir=>readdirSync(dir,{withFileTypes:true,recursive:true})
  .filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(dir.length+1).replaceAll('\\','/')).sort();
const hash=b=>createHash('sha256').update(b).digest('hex');
const sums=[];
mkdirSync('dist',{recursive:true});
for(const browser of ['chrome','firefox']) {
  const dest=join('dist',browser);
  if(existsSync(dest)) throw Error('Choose a clean checkout. Output exists: '+dest);
  const dir=mkdtempSync(join('dist',browser+'-'));
  cpSync('extension',dir,{recursive:true});
  for(const f of shared) {
    const to=join(dir,f);
    assert(!existsSync(to),'Duplicate module '+f);
    mkdirSync(dirname(to),{recursive:true});
    cpSync(f,to,{recursive:true});
  }
  for(const f of ['LICENSE','NOTICE.md']) copyFileSync(f,join(dir,f));
  copyFileSync('tools/manifest-'+browser+'.json',join(dir,'manifest.json'));
  generate(join(dir,'beatmap-viewer'));
  const m=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
  assert.equal(m.manifest_version,3);
  assert.equal(m.version,'3.6.6');
  assert(browser==='chrome'?m.background.service_worker:m.background.scripts?.length);
  const files=paths(dir);
  for(const f of [...Object.values(m.icons),...Object.values(m.action.default_icon),m.action.default_popup,
    ...(m.background.scripts||[m.background.service_worker]),...m.content_scripts.flatMap(x=>x.js),
    ...m.web_accessible_resources.flatMap(x=>x.resources),...shared.filter(x=>x.endsWith('.js')),
    'features/calculator/scorecard.css','features/calculator/scorecard.js','content/content.js',
    'vendor/live-v19/calculator.wasm','vendor/rosu_pp_js_bg.wasm','popup/popup.html','theme/theme-css.js']) {
    if(f.includes('*')) assert(files.some(x=>x.startsWith(f.split('*')[0])&&x.endsWith(f.split('*')[1])),f);
    else assert(files.includes(f),f);
  }
  const zip=new Zip();
  for(const name of files) {
    assert(!/generation-notes|skins\/aristia|(^|\/)\.env|\.pem$/.test(name));
    const bytes=readFileSync(join(dir,name));
    if(name.endsWith('.wasm')) assert(WebAssembly.validate(bytes),name);
    if(name.endsWith('.json')) JSON.parse(bytes);
    if(name.endsWith('.wav')) assert.equal(bytes.toString('ascii',0,4),'RIFF');
    assert(!/[a-z]:[\\/]Users[\\/]|BEGIN (RSA )?PRIVATE KEY|github_pat_|ghp_[a-zA-Z0-9]{30}/i.test(bytes.toString('latin1')),name);
    zip.file(name,bytes,{date:new Date('2026-12-27T00:00:00Z'),createFolders:false});
  }
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:9}});
  const check=await Zip.loadAsync(bytes,{checkCRC32:true});
  assert.deepEqual(Object.keys(check.files).sort(),files);
  const name='osu-ultimate-'+browser+'-3.6.6-oss.1.zip';
  writeFileSync(join('dist',name),bytes);
  sums.push(hash(bytes)+'  '+name);
  renameSync(dir,dest);
  console.log(browser, files.length,'files verified',hash(bytes));
}
writeFileSync('dist/SHA256SUMS.txt',sums.join('\n')+'\n');

