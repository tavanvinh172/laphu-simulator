// G0 baseline: lock what the repo was measured on and measure both La Phù experiences
// (house PoC and whole village) on this machine, separately from older saved reports.
// Usage: node scripts/g0-baseline.mjs [outDir]   (default test-results/g0-baseline)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {chromium} from '@playwright/test';
import {shouldShipPublic} from './public-build.mjs';

const out=process.argv[2]||'test-results/g0-baseline';
fs.mkdirSync(out,{recursive:true});
const sha=buf=>crypto.createHash('sha256').update(buf).digest('hex');
const fileSha=f=>sha(fs.readFileSync(f));
const relOf=p=>p.split(path.sep).join('/');
const git=args=>{try{return execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{return null;}};
const pkgVersion=name=>{try{return JSON.parse(fs.readFileSync(path.join('node_modules',name,'package.json'),'utf8')).version;}catch{return null;}};

function walk(dir,base=dir,list=[]){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name.startsWith('._')||e.name==='.DS_Store')continue;
  const p=path.join(dir,e.name);if(e.isDirectory())walk(p,base,list);else list.push({p,rel:relOf(path.relative(base,p))});}
 return list;
}
function hashTree(dir,{filter=()=>true}={}){
 const h=crypto.createHash('sha256');let count=0,bytes=0;
 for(const {p,rel} of walk(dir).sort((a,b)=>a.rel.localeCompare(b.rel))){if(!filter(rel))continue;const b=fs.readFileSync(p);h.update(rel);h.update('\0');h.update(sha(b));count++;bytes+=b.length;}
 return {count,bytes,sha256:h.digest('hex')};
}
function hashFiles(files){
 const items=files.filter(f=>fs.existsSync(f)).sort().map(f=>({path:relOf(f),bytes:fs.statSync(f).size,sha256:fileSha(f)}));
 return {count:items.length,bytes:items.reduce((n,f)=>n+f.bytes,0),sha256:sha(items.map(f=>f.path+'\0'+f.sha256).join('\n')),files:items};
}

// ---------- Inventory ----------
console.log('Inventory…');
const publicAll=walk('public');
const localOnly=[],shipped=[];
const hAll=crypto.createHash('sha256');let shippedBytes=0;
for(const {p,rel} of publicAll.sort((a,b)=>a.rel.localeCompare(b.rel))){
 if(!shouldShipPublic(rel)){localOnly.push({path:'public/'+rel,bytes:fs.statSync(p).size,sha256:fileSha(p)});continue;}
 shipped.push(rel);const b=fs.readFileSync(p);shippedBytes+=b.length;hAll.update(rel);hAll.update('\0');hAll.update(sha(b));
}
const houseDir='public/cities/laphu/house-poc';
const laphuKey=['city.pack','mobility.json','reconstruction.json','terrain.pack','buildings3d-index.json','surface-index.json','furniture.json'];
const inventory={
 commit:git(['rev-parse','HEAD']),branch:git(['rev-parse','--abbrev-ref','HEAD']),
 dirty:(git(['status','--porcelain'])||'').split('\n').filter(Boolean),
 lockfile:{path:'package-lock.json',sha256:fs.existsSync('package-lock.json')?fileSha('package-lock.json'):null},
 packageJsonSha256:fileSha('package.json'),
 versions:{node:process.version,npm:(()=>{try{return execFileSync('npm',['--version'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{return null;}})(),git:git(['--version']),os:{platform:process.platform,arch:process.arch,release:os.release()},cpu:os.cpus()[0]?.model||null,cores:os.cpus().length,memoryGiB:+(os.totalmem()/1073741824).toFixed(1),
  three:pkgVersion('three'),vite:pkgVersion('vite'),playwright:pkgVersion('@playwright/test'),meshoptimizer:pkgVersion('meshoptimizer'),earcut:pkgVersion('earcut')},
 public:{shippedCount:shipped.length,shippedBytes,sha256:hAll.digest('hex'),localOnly},
 laphu:{
  shipped:hashTree('public/cities/laphu',{filter:rel=>shouldShipPublic('cities/laphu/'+rel)}),
  keyFiles:Object.fromEntries(laphuKey.map(k=>[k,fs.existsSync(path.join('public/cities/laphu',k))?{bytes:fs.statSync(path.join('public/cities/laphu',k)).size,sha256:fileSha(path.join('public/cities/laphu',k))}:null])),
  housePoc:hashTree(houseDir),
  registryEntrySha256:sha(JSON.stringify((JSON.parse(fs.readFileSync('public/cities/index.json','utf8')).cities||[]).find(c=>c.id==='laphu')||null)),
 },
 privateSources:{
  laphuHouse:{candidates:fs.existsSync('data/raw/laphu-house/candidates.json')?{bytes:fs.statSync('data/raw/laphu-house/candidates.json').size,sha256:fileSha('data/raw/laphu-house/candidates.json')}:null,
   images:hashTree('data/raw/laphu-house',{filter:rel=>/\.jpg$/i.test(rel)&&!/-view\.jpg$/i.test(rel)}),
   views:hashTree('data/raw/laphu-house',{filter:rel=>/-view\.jpg$/i.test(rel)})},
  laphuCity:{files:hashFiles(['data/raw/cities/laphu/highways.json','data/raw/cities/laphu/areas.json','data/raw/cities/laphu/nodes.json','data/raw/cities/laphu/laphu-buildings.geojson','data/raw/cities/laphu/laphu-buildings.geojson.source.json','data/raw/cities/laphu/reconstruction/observations.json','data/raw/cities/laphu/reconstruction/features.json','data/raw/cities/laphu/reconstruction/matching.json','data/raw/cities/laphu/reconstruction/reviewed-features.json','data/raw/cities/laphu/reconstruction/images-selected.json'])},
  housePocSource:hashFiles(['cities/laphu/house-poc/reference.json','cities/laphu/city.json','cities/laphu/reconstruction-observations.json']),
  pythonCache:fs.existsSync(path.join(os.homedir(),'.cache/laphu-venv'))?{venv:path.join(os.homedir(),'.cache/laphu-venv'),note:'numpy/scipy/opencv-python-headless outside the repo (exFAT AppleDouble .pth breaks venvs inside the repo)'}:null,
 },
 savedReports:['test-results/laphu-house-poc/report.json','test-results/laphu-reconstruction/report.json'].filter(f=>fs.existsSync(f)).map(f=>({path:f,sha256:fileSha(f)})),
};
fs.writeFileSync(path.join(out,'inventory.json'),JSON.stringify(inventory,null,2));
console.log(`Inventory: ${shipped.length} shipped public files (${(shippedBytes/1048576).toFixed(0)} MiB), ${localOnly.length} local-only (gated/private)`);

// ---------- Dev server + browser measurement ----------
const port=Number(process.env.G0_PORT||5199);
const base=`http://127.0.0.1:${port}`;
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:process.cwd(),stdio:['ignore','pipe','pipe']});
let viteLog='';vite.stdout.on('data',d=>viteLog+=d);vite.stderr.on('data',d=>viteLog+=d);
const waitServer=async()=>{for(let i=0;i<120;i++){try{const r=await fetch(base+'/');if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw Error('Vite dev server did not start:\n'+viteLog.slice(-2000));};

const modes=[{id:'house',label:'Nhà mẫu (mặc định)',suffix:'?city=laphu'},{id:'village',label:'Cả làng (village=1)',suffix:'?city=laphu&village=1'}];
const hide='body *:not(#world){visibility:hidden!important}#world{visibility:visible!important}';
const run=[];
let browser;
try{
 await waitServer();
 console.log('Dev server on',base);
 const launch={headless:true,args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']};
 if(process.env.PW_CHANNEL)launch.channel=process.env.PW_CHANNEL;
 browser=await chromium.launch(launch);
 const browserVersion=browser.version();
 for(const mode of modes){
  console.log('Measuring',mode.id);
  const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});
  const page=await context.newPage();
  const responses=[],failed=[],pageErrors=[],consoleErrors=[];
  page.on('response',r=>{responses.push({url:r.url().replace(base,''),status:r.status(),type:r.request().resourceType()});});
  page.on('requestfailed',r=>failed.push({url:r.url().replace(base,''),error:r.failure()?.errorText||'failed'}));
  page.on('pageerror',e=>pageErrors.push(String(e.message||e)));
  page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
  const t0=Date.now();
  await page.goto(base+'/'+mode.suffix,{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.openCityDrive?.getState().ready||window.helsinkiBootError,null,{timeout:300000});
  const bootMs=Date.now()-t0;
  const bootError=await page.evaluate(()=>window.helsinkiBootError||null);
  if(bootError)throw Error(mode.id+' boot error: '+JSON.stringify(bootError));
  // Let tiles and textures settle before sampling.
  await page.waitForTimeout(6000);
  const state=await page.evaluate(()=>{
   const g=window.openCityDrive,s=g.getState();
   return {ready:s.ready,started:s.started,pixelRatio:s.pixelRatio,quality:s.quality,drawCalls:s.drawCalls,triangles:s.triangles,cpuMs:s.cpuMs,
    counts:s.counts,loadedRoofTiles:s.loadedRoofTiles,loadedPhotoTiles:s.loadedPhotoTiles,
    housePoc:s.housePoc?{name:s.housePoc.name,patches:s.housePoc.patches,base:s.housePoc.base}:null,
    reconstruction:s.reconstruction?{imagery:s.reconstruction.imagery,buildings:s.reconstruction.buildings}:null,
    travel:{mode:s.travel.mode,speed:s.travel.speed},spawn:{x:s.spawn.x,z:s.spawn.z,name:s.spawn.name,district:s.spawn.district},
    car:{x:s.car.x,z:s.car.z,heading:s.car.heading,distance:s.car.distance},
    webgl:(()=>{try{const gl=window.__renderer?.getContext?.();const ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;}catch{return null;}})(),
    hardware:{cores:navigator.hardwareConcurrency,deviceMemory:navigator.deviceMemory||null,dpr:devicePixelRatio,ua:navigator.userAgent}};
  });
  const fps=await page.evaluate(()=>new Promise(resolve=>{
   const samples=[],start=performance.now();let last=start;
   const tick=now=>{samples.push(now-last);last=now;
    if(now-start<3000){requestAnimationFrame(tick);return;}
    const elapsed=now-start,times=[...samples].sort((a,b)=>a-b),sum=samples.reduce((a,b)=>a+b,0);
    resolve({windowMs:+elapsed.toFixed(0),frames:samples.length,avgFps:+(samples.length/(elapsed/1000)).toFixed(1),avgMs:+(sum/samples.length).toFixed(1),medianMs:+times[Math.floor(times.length*.5)].toFixed(1),p95Ms:+times[Math.floor(times.length*.95)].toFixed(1)});};
   requestAnimationFrame(tick);
  }));
  const memory=await page.evaluate(()=>performance.memory?{usedJSHeapMB:+(performance.memory.usedJSHeapSize/1048576).toFixed(1),totalJSHeapMB:+(performance.memory.totalJSHeapSize/1048576).toFixed(1),limitMB:+(performance.memory.jsHeapSizeLimit/1048576).toFixed(0)}:null);
  // Isolated world screenshot (same camera, UI hidden).
  await page.addStyleTag({content:hide});
  await page.locator('#world').screenshot({path:path.join(out,`${mode.id}.jpg`),type:'jpeg',quality:88});
  // Walk forward with the real controller: the house mode should stop at the gate collider;
  // the village mode should actually move through the street.
  const start=await page.evaluate(()=>{const s=window.openCityDrive.getState();return {x:s.car.x,z:s.car.z,heading:s.car.heading};});
  let route;
  if(mode.id==='house'){
   await page.keyboard.down('KeyW');
   try{
    await page.waitForFunction(p=>{const a=window.openCityDrive.getState().car;return Math.hypot(a.x-p.x,a.z-p.z)>2;},start,{timeout:15000});
    await page.waitForFunction(()=>{const g=window.openCityDrive,s=g.getState(),p=s.car;
     return p.distance>2&&Math.abs(p.speed)<.01&&g.world().collisionBuildings.at(p.x-Math.sin(p.heading)*.46,p.z-Math.cos(p.heading)*.46)?.id==='laphu-house-poc';},null,{timeout:15000});
   }finally{await page.keyboard.up('KeyW');}
   route=await page.evaluate(p=>{const g=window.openCityDrive,s=g.getState(),c=s.car;
    return {kind:'walk-until-collision',from:{x:p.x,z:p.z},to:{x:c.x,z:c.z},travelled:+Math.hypot(c.x-p.x,c.z-p.z).toFixed(3),speed:c.speed,inside:!!g.world().collisionBuildings.at(c.x,c.z),
     colliderAhead:g.world().collisionBuildings.at(c.x-Math.sin(c.heading)*.46,c.z-Math.cos(c.heading)*.46)?.id||null};},start);
  }else{
   await page.keyboard.down('KeyW');
   await page.waitForTimeout(4000);
   await page.keyboard.up('KeyW');
   route=await page.evaluate(p=>{const s=window.openCityDrive.getState(),c=s.car;
    return {kind:'walk-4s',from:{x:p.x,z:p.z},to:{x:c.x,z:c.z},travelled:+Math.hypot(c.x-p.x,c.z-p.z).toFixed(3),speed:+c.speed.toFixed(3)};},start);
  }
  const bad=responses.filter(r=>r.status>=400);
  // Comparison panel: the two modes side by side comes from the caller; keep per-mode shots + logs.
  fs.writeFileSync(path.join(out,`${mode.id}-network.json`),JSON.stringify({total:responses.length,responses,failed,bad},null,1));
  run.push({id:mode.id,label:mode.label,url:mode.suffix,bootMs,state,fps,memory,route,
   network:{total:responses.length,failed:failed.length,bad:bad.length,bytes:null},
   pageErrors,consoleErrors,shot:mode.id+'.jpg'});
  await context.close();
  console.log(` ${mode.id}: boot ${bootMs} ms, ${fps.avgFps} fps avg / p95 ${fps.p95Ms} ms, ${state.drawCalls} draw calls, ${state.triangles} triangles, route ${route.travelled} m, bad responses ${bad.length}`);
 }

 // Side-by-side comparison panel for the two modes.
 const images=Object.fromEntries(run.map(r=>[r.id,'data:image/jpeg;base64,'+fs.readFileSync(path.join(out,r.shot)).toString('base64')]));
 const panel=await browser.newPage({viewport:{width:2600,height:980}});
 try{
  await panel.setContent('<style>body{margin:0;background:#1b1f1c;color:#f6f1e5;font:20px system-ui}main{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:14px}figure{margin:0}img{width:100%;border-radius:8px}figcaption{padding:8px 2px;line-height:1.35}small{opacity:.8}</style><main></main>');
  await panel.evaluate(({images,run})=>{
   const main=document.querySelector('main');
   for(const r of run){
    const fig=document.createElement('figure'),img=new Image();img.src=images[r.id];
    const cap=document.createElement('figcaption');
    cap.innerHTML=`<b>${r.label}</b><br>${r.url}<br><small>boot ${r.bootMs} ms · FPS trung bình ${r.fps.avgFps} (p95 ${r.fps.p95Ms} ms) · ${r.state.drawCalls} draw calls · ${r.state.triangles.toLocaleString('en')} tam giác · heap ${r.memory?.usedJSHeapMB??'?'} MB · lộ trình ${r.route.travelled} m</small>`;
    fig.append(img,cap);main.append(fig);
   }
   return Promise.all([...document.images].map(i=>i.decode()));
  },{images,run});
  await panel.screenshot({path:path.join(out,'compare-house-village.jpg'),type:'jpeg',quality:88});
 }finally{await panel.close();}

 const report={measuredAt:new Date().toISOString(),browserVersion,base,out,inventory:{commit:inventory.commit,dirtyCount:inventory.dirty.length,lockfileSha256:inventory.lockfile.sha256,versions:inventory.versions,publicSha256:inventory.public.sha256,shippedFiles:inventory.public.shippedCount,localOnlyFiles:inventory.public.localOnly.length},
  modes:run,comparison:'compare-house-village.jpg',
  savedReportsNotMixed:inventory.savedReports};
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
 console.log('Wrote',path.join(out,'report.json'));
}finally{
 if(browser)await browser.close().catch(()=>{});
 vite.kill('SIGTERM');
 try{fs.writeFileSync(path.join(out,'vite.log'),viteLog);}catch{}
}
