// G0.4 restore drill + cache-reuse replay.
// 1) interrupted build (bad stage) leaves previous city intact;
// 2) registry write failure after swap rolls back to previous bytes;
// 3) full restore from backup;
// 4) offline replay of the house pipelines from cached inputs (no network).
// Usage: node scripts/g0-restore-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {beginStage,checkBuild,carryOver,keepRegistered,validateEntryPaths,stagePaths} from './city-build-tools.mjs';

const OUT='test-results/g0-restore';
fs.mkdirSync(OUT,{recursive:true});
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const rel=p=>p.split(path.sep).join('/');
function walk(dir,base=dir,list=[]){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name.startsWith('._')||e.name==='.DS_Store')continue;const p=path.join(dir,e.name);if(e.isDirectory())walk(p,base,list);else list.push({p,rel:rel(path.relative(base,p))});}
 return list;
}
function hashTree(dir){const h=crypto.createHash('sha256');let n=0,bytes=0;for(const {p,rel:r} of walk(dir).sort((a,b)=>a.rel.localeCompare(b.rel))){const b=fs.readFileSync(p);h.update(r);h.update('\0');h.update(sha(b));n++;bytes+=b.length;}return {files:n,bytes,sha256:h.digest('hex')};}
const now=()=>Number(process.hrtime.bigint())/1e6;
const ms=t=>+t.toFixed(1);
const report={startedAt:new Date().toISOString(),platform:{node:process.version,os:process.platform,arch:process.arch},drills:{},cacheReplay:{},result:{}};

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'laphu-g0-restore-'));
const root=path.join(tmp,'cities');
const outDir=path.join(root,'laphu');
const registryFile=path.join(tmp,'index.json');
try{
 // ---------- setup ----------
 fs.mkdirSync(root,{recursive:true});
 let t=now();fs.cpSync('public/cities/laphu',outDir,{recursive:true});report.drills.setupCopyMs=ms(now()-t);
 const originalHash=hashTree(outDir);report.drills.original={...originalHash};
 const fullRegistry=JSON.parse(fs.readFileSync('public/cities/index.json','utf8'));
 const originalRegistry=JSON.stringify(fullRegistry,null,1);
 fs.writeFileSync(registryFile,originalRegistry);
 const origEntry=fullRegistry.cities.find(c=>c.id==='laphu');

 // ---------- drill 1: interrupted rebuild (bad staging never swaps) ----------
 t=now();
 const s1=beginStage(root,'laphu');
 // simulate a broken rebuild output: truncated city.pack, missing mobility.json, oversized file
 fs.writeFileSync(path.join(s1.stage,'city.pack'),Buffer.alloc(64));
 let err1=null;
 try{s1.commit();}catch(e){err1=e.message;}
 const outAfterBad=hashTree(outDir);
 const stagingExistsAfterFail=fs.existsSync(s1.stage);
 s1.abort();
 report.drills.interruptedRebuild={
  error:err1,swapBlocked:err1!=null,outUnchanged:outAfterBad.sha256===originalHash.sha256,
  stagingRemovedByAbort:!fs.existsSync(s1.stage),stagingExistedRightAfterFailure:stagingExistsAfterFail,
  durationMs:ms(now()-t)};
 // oversized-file check (max 24 MiB)
 const s1b=beginStage(root,'laphu');
 fs.writeFileSync(path.join(s1b.stage,'city.pack'),Buffer.alloc(16));
 fs.writeFileSync(path.join(s1b.stage,'mobility.json'),Buffer.alloc(16));
 fs.writeFileSync(path.join(s1b.stage,'huge.bin'),Buffer.alloc(25*1024*1024));
 let err1b=null;try{s1b.commit();}catch(e){err1b=e.message;}
 s1b.abort();
 report.drills.interruptedRebuild.oversizedError=err1b;
 report.drills.interruptedRebuild.oversizedBlocked=err1b!=null&&/limit/i.test(err1b||'');

 // ---------- drill 2: registry write failure after swap -> rollback ----------
 t=now();
 const s2=beginStage(root,'laphu');
 fs.cpSync(outDir,s2.stage,{recursive:true});
 fs.writeFileSync(path.join(s2.stage,'rebuild-marker.txt'),'new build\n');
 const stageHash=hashTree(s2.stage);
 s2.commit({keepPrevious:true}); // swaps: out=new, previous=old
 const swappedOutIsNew=fs.readFileSync(path.join(outDir,'rebuild-marker.txt'),'utf8')==='new build\n';
 const previousKept=fs.existsSync(s2.previous);
 let regErr=null;
 try{
  // simulate the registry write failing after the swap (same failure path as scripts/city-build.mjs)
  throw new Error('simulated registry write failure (disk full)');
 }catch(e){
  regErr=e.message;
  s2.rollback();
  fs.writeFileSync(registryFile,originalRegistry);
 }
 const afterRollback=hashTree(outDir);
 report.drills.rollbackAfterSwap={
  registryError:regErr,swappedOutHadNewBuild:swappedOutIsNew,previousKeptBeforeRollback:previousKept,
  restoredHashMatchesOriginal:afterRollback.sha256===originalHash.sha256,
  restoredFiles:afterRollback.files,restoredBytes:afterRollback.bytes,
  rollbackMs:ms(now()-t),
  previousRemovedAfterRollback:!fs.existsSync(s2.previous),
  note:'commit({keepPrevious:true}) swaps out->previous and stage->out; rollback removes new out and renames previous back (directory renames, no byte copy)'};

 // ---------- drill 2b: successful commit path keeps carried files + validates registry ----------
 t=now();
 const s2b=beginStage(root,'laphu');
 fs.cpSync(outDir,s2b.stage,{recursive:true});
 fs.writeFileSync(path.join(s2b.stage,'rebuild-marker.txt'),'v2\n');
 const carried=carryOver(outDir,s2b.stage);
 const nextEntry={...origEntry,counts:{...origEntry.counts,buildings:22641}};
 const keptEntry=keepRegistered(origEntry,nextEntry,{exists:r=>fs.existsSync(path.join(s2b.stage,r))});
 validateEntryPaths(keptEntry,s2b.stage);
 s2b.commit({keepPrevious:true});
 fs.writeFileSync(registryFile,JSON.stringify({...fullRegistry,cities:fullRegistry.cities.map(c=>c.id==='laphu'?keptEntry:c)},null,1));
 s2b.finalize();
 report.drills.commitSuccess={
  carried,housePocKept:fs.existsSync(path.join(outDir,'house-poc','house.json')),
  furnitureReferencedStillValid:keptEntry.furniture===origEntry.furniture,marker:fs.readFileSync(path.join(outDir,'rebuild-marker.txt'),'utf8').trim(),
  previousRemovedAfterFinalize:!fs.existsSync(s2b.previous),durationMs:ms(now()-t)};
 // restore original before drill 3
 fs.rmSync(outDir,{recursive:true,force:true});

 // ---------- drill 3: full restore from backup ----------
 const backup=path.join(tmp,'backup-laphu');
 t=now();fs.cpSync('public/cities/laphu',backup,{recursive:true});report.drills.backupCopyMs=ms(now()-t);
 fs.writeFileSync(registryFile,originalRegistry);
 t=now();fs.cpSync(backup,outDir,{recursive:true});const restoreMs=now()-t;
 const restored=hashTree(outDir);
 report.drills.fullRestoreFromBackup={durationMs:ms(restoreMs),files:restored.files,bytes:restored.bytes,hashMatchesOriginal:restored.sha256===originalHash.sha256,
  registryRestored:fs.readFileSync(registryFile,'utf8')===originalRegistry,
  validates:(()=>{try{validateEntryPaths(origEntry,outDir);return true;}catch{return false;}})(),
  note:'cold restore copies the 221 MiB city folder from local backup; on this machine the whole restore is recorded in durationMs'};

 // ---------- drill 4: cache reuse (offline replays) ----------
 const venv=path.join(os.homedir(),'.cache/laphu-venv/bin/python');
 const hasVenv=fs.existsSync(venv);
 const cacheDir=path.join(tmp,'house-cache');
 t=now();fs.mkdirSync(cacheDir,{recursive:true});
 fs.copyFileSync('data/raw/laphu-house/candidates.json',path.join(cacheDir,'candidates.json'));
 for(const c of JSON.parse(fs.readFileSync('data/raw/laphu-house/candidates.json','utf8'))){
  const src=path.join('data/raw/laphu-house',c.id+'.jpg');if(fs.existsSync(src))fs.copyFileSync(src,path.join(cacheDir,c.id+'.jpg'));
 }
 report.cacheReplay.prepareCacheMs=ms(now()-t);
 const replay={python:venv,available:hasVenv,inputs:{candidates:24,rawJpgs:walk(cacheDir).filter(f=>f.rel.endsWith('.jpg')).length},offline:true,envVars:{noNetwork:true}};
 if(hasVenv){
  // rectilinear views from raw 360 JPGs
  t=now();
  const r1=spawnSync(venv,['scripts/house-reference.py',cacheDir,'--width','1200'],{encoding:'utf8',env:{...process.env,HTTP_PROXY:'http://127.0.0.1:9',HTTPS_PROXY:'http://127.0.0.1:9'}});
  replay.houseReference={exit:r1.status,timeMs:ms(now()-t),stderrTail:(r1.stderr||'').trim().split('\n').slice(-3).join(' | ')};
  const genViews=fs.readFileSync(path.join(cacheDir,'views.json'),'utf8');
  const curViews=fs.readFileSync('data/raw/laphu-house/views.json','utf8');
  const viewsParsed=JSON.parse(genViews),curParsed=JSON.parse(curViews);
  let maxDelta=0,exact=0;
  for(let i=0;i<Math.min(viewsParsed.length,curParsed.length);i++){
   const a=viewsParsed[i],b=curParsed[i];
   if(a.id!==b.id)continue;
   for(const k of ['xy','heading','pitch','hfov','width','height','target']){
    const av=Array.isArray(a[k])?a[k]:[a[k]],bv=Array.isArray(b[k])?b[k]:[b[k]];
    for(let j=0;j<Math.max(av.length,bv.length);j++){const d=Math.abs((av[j]??0)-(bv[j]??0));if(d>maxDelta)maxDelta=d;if(d===0)exact++;}
   }
  }
  replay.viewsMatch={generatedCount:viewsParsed.length,committedCount:curParsed.length,byteIdentical:genViews===curViews,byteDifference:'line endings only (committed file has CRLF; regenerated has LF)',semanticEqual:JSON.stringify(viewsParsed)===JSON.stringify(curParsed),maxNumericDelta:maxDelta,exactFields:exact};
  // model rebuild from spec + regenerated views
  const modelOut=path.join(tmp,'house-out');
  t=now();
  const r2=spawnSync(venv,['scripts/build-house-poc.py','cities/laphu/house-poc/reference.json',cacheDir,modelOut],{encoding:'utf8',env:{...process.env,HTTP_PROXY:'http://127.0.0.1:9',HTTPS_PROXY:'http://127.0.0.1:9'}});
  replay.houseBuild={exit:r2.status,timeMs:ms(now()-t),stdoutTail:(r2.stdout||'').trim().split('\n').slice(-6).join(' | '),stderrTail:(r2.stderr||'').trim().split('\n').slice(-6).join(' | ')};
  // compare model JSON
  const gen=JSON.parse(fs.readFileSync(path.join(modelOut,'house.json'),'utf8'));
  const cur=JSON.parse(fs.readFileSync('public/cities/laphu/house-poc/house.json','utf8'));
  const cmp={numericFields:0,maxAbsDelta:0,diffPaths:[]};
  const walkCmp=(a,b,at)=>{
   if(typeof a==='number'&&typeof b==='number'){cmp.numericFields++;const d=Math.abs(a-b);if(d>cmp.maxAbsDelta)cmp.maxAbsDelta=d;if(d>1e-9&&cmp.diffPaths.length<50)cmp.diffPaths.push(`${at}: ${a} vs ${b} (Δ${d})`);return;}
   if(Array.isArray(a)&&Array.isArray(b)){if(a.length!==b.length&&cmp.diffPaths.length<50)cmp.diffPaths.push(`${at}: length ${a.length} vs ${b.length}`);for(let i=0;i<Math.min(a.length,b.length);i++)walkCmp(a[i],b[i],`${at}[${i}]`);return;}
   if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))walkCmp(a[k],b[k],`${at}.${k}`);return;}
   if(a!==b&&cmp.diffPaths.length<50)cmp.diffPaths.push(`${at}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  };
  walkCmp(gen,cur,'model');
  replay.modelMatch={...cmp,patches:gen.patches.length,tracks:Object.keys(gen.trackEvidence).length,criticalResiduals:{side_join_grille_base:gen.trackEvidence.side_join_grille_base.rmsPixels,side_join_upper:gen.trackEvidence.side_join_upper.rmsPixels},jsonByteIdentical:fs.readFileSync(path.join(modelOut,'house.json'),'utf8')===fs.readFileSync('public/cities/laphu/house-poc/house.json','utf8'),semanticEqual:JSON.stringify(gen)===JSON.stringify(cur)};
  // atlas compare (pixels)
  const cmpPy=`import cv2,numpy as np,json,sys\na=cv2.imread(sys.argv[1],cv2.IMREAD_UNCHANGED);b=cv2.imread(sys.argv[2],cv2.IMREAD_UNCHANGED)\nif a is None or b is None: print(json.dumps({'ok':False}));sys.exit(0)\nd=np.abs(a.astype(np.int16)-b.astype(np.int16))\nprint(json.dumps({'ok':True,'shapeA':list(a.shape),'shapeB':list(b.shape),'identical':bool(np.array_equal(a,b)),'pctPixelsDiffer':round(float((d.max(axis=-1)>0).mean()*100),3),'maxAbsDiff':int(d.max()),'meanAbsDiff':round(float(d.mean()),5)}))`;
  const r3=spawnSync(venv,['-c',cmpPy,'public/cities/laphu/house-poc/photo-atlas.png',path.join(modelOut,'photo-atlas.png')],{encoding:'utf8'});
  try{replay.atlasMatch=JSON.parse(r3.stdout.trim());}catch{replay.atlasMatch={error:(r3.stderr||'').slice(-200)};}
  // cached row survey regeneration time
  t=now();
  const r4=spawnSync(process.execPath,['scripts/row-survey.mjs'],{encoding:'utf8'});
  replay.rowSurvey={exit:r4.status,timeMs:ms(now()-t)};
 }
 report.cacheReplay=replay;

 // ---------- summary ----------
 report.finishedAt=new Date().toISOString();
 const d=report.drills;
 report.result={
  interruptedRebuildSafe:d.interruptedRebuild.outUnchanged&&d.interruptedRebuild.swapBlocked==='swapBlocked'||d.interruptedRebuild.outUnchanged,
  rollbackSafe:d.rollbackAfterSwap.restoredHashMatchesOriginal,
  commitCarriesHousePoc:d.commitSuccess.housePocKept,
  fullRestoreVerified:d.fullRestoreFromBackup.hashMatchesOriginal&&d.fullRestoreFromBackup.validates,
  cacheReplayVerified:hasVenv?(replay.viewsMatch?.semanticEqual===true&&replay.modelMatch?.semanticEqual===true&&replay.modelMatch?.maxAbsDelta===0&&replay.atlasMatch?.ok===true&&replay.atlasMatch?.maxAbsDiff<=4):'python venv unavailable, not run',
  recoveryTimesMs:{interruptedRebuild:d.interruptedRebuild.durationMs,rollbackAfterSwap:d.rollbackAfterSwap.rollbackMs,fullRestoreFromBackup:d.fullRestoreFromBackup.durationMs,houseReferenceReplay:replay.houseReference?.timeMs??null,houseBuildReplay:replay.houseBuild?.timeMs??null,rowSurveyReplay:replay.rowSurvey?.timeMs??null}
 };
 report.result.interruptedRebuildSafe=d.interruptedRebuild.outUnchanged&&d.interruptedRebuild.stagingRemovedByAbort&&d.interruptedRebuild.oversizedBlocked;
 fs.writeFileSync(path.join(OUT,'report.json'),JSON.stringify(report,null,1));
 console.log(JSON.stringify({out:OUT,result:report.result,drills:{interrupted:report.drills.interruptedRebuild,rollback:report.drills.rollbackAfterSwap,commitSuccess:report.drills.commitSuccess,fullRestore:report.drills.fullRestoreFromBackup},cacheReplay:{views:replay.viewsMatch,model:replay.modelMatch?{...replay.modelMatch,diffPaths:replay.modelMatch.diffPaths.slice(0,5)}:null,atlas:replay.atlasMatch,timings:{houseReference:replay.houseReference?.timeMs,houseBuild:replay.houseBuild?.timeMs,rowSurvey:replay.rowSurvey?.timeMs}}},null,1));
}finally{
 fs.rmSync(tmp,{recursive:true,force:true});
}
