// What a public build may ship from public/: never macOS sidecars or editor leftovers,
// and never locally cached furniture exports that are not cleared for redistribution
// (see NOTICE.md; gitignore alone does not keep files out of Vite's dist).
import fs from 'node:fs';
import path from 'node:path';

export const GATED_PUBLIC_EXCEPTIONS=new Set(['cities/copenhagen-1760/furniture.json']);
const relOf=p=>p.split(path.sep).join('/');

export function shouldShipPublic(rel,{allow=GATED_PUBLIC_EXCEPTIONS}={}){
 const p=relOf(rel).replace(/^\/+/,'');
 if(!p||p.split('/').some(s=>s==='..'||s==='.env'||s.startsWith('.env.')))return false;
 if(/^(?:cities\/\.[^/]+\.(?:staging|previous)\/|data\/raw\/|branding\/(?:bind-logo\.svg|source\.json)$|media\/worldhood-tour\.mp4$)/.test(p))return false;
 if(p.split('/').some(s=>s.startsWith('._')||s==='.DS_Store'||s==='Thumbs.db'||s==='desktop.ini'))return false;
 if(/\.(state|tmp|bak|log)$/i.test(p))return false;
 if(/^cities\/[^/]+\/furniture\.json$/.test(p)&&!allow.has(p))return false;
 return true;
}

const DROP_ATTRIBUTION={furniture:/^Street furniture (positions|detected)/,reconstruction:/^Facade observations inferred/};

// Remove unwanted files from a built public tree and repair the city registry so it no
// longer offers an asset that was removed (a missing optional asset stays optional).
export function prunePublicDir(dir,{registry='cities/index.json',allow=GATED_PUBLIC_EXCEPTIONS,io=fs}={}){
 const removed=[];const walk=d=>{if(!io.existsSync(d))return;for(const e of io.readdirSync(d,{withFileTypes:true})){
  const p=path.join(d,e.name),rel=relOf(path.relative(dir,p));
  if(e.isDirectory()){if(e.name.startsWith('._')){io.rmSync(p,{recursive:true,force:true});removed.push(rel);continue;}walk(p);
   if(io.readdirSync(p).length===0)io.rmdirSync(p);}
  else if(!shouldShipPublic(rel,{allow})){io.rmSync(p,{force:true});removed.push(rel);}
 }};walk(dir);
 const regFile=path.join(dir,registry),patched=[];
 if(io.existsSync(regFile)){
  const reg=JSON.parse(io.readFileSync(regFile,'utf8')),gone=new Set(removed);
  for(const city of reg.cities||[]){
   const base=String(city.dataRoot||'').replace(/^\/+/,'');
   for(const key of ['furniture','housePoc','reconstruction']){
    if(typeof city[key]!=='string')continue;
    const rel=`${base}/${city[key]}`.replace(/^\/+/,'');
    if(!gone.has(rel)&&shouldShipPublic(rel,{allow}))continue;
    delete city[key];if(city.counts&&key in city.counts)delete city.counts[key];
    if(typeof city.attribution==='string'&&DROP_ATTRIBUTION[key])
     city.attribution=city.attribution.split(/(?<=\.) (?=\p{Lu})/u).filter(s=>!DROP_ATTRIBUTION[key].test(s)).join(' ').trim();
    patched.push(`${city.id}:${key}`);
   }
  }
  if(patched.length){
   // Writing a file on this exFAT volume creates its AppleDouble sidecar; remove it at once.
   io.writeFileSync(regFile,JSON.stringify(reg,null,1));
   io.rmSync(path.join(path.dirname(regFile),'._'+path.basename(regFile)),{force:true});
  }
 }
 return {removed:removed.sort(),patched};
}

export function publicFilterPlugin(){
 let outDir;
 return {name:'laphu-public-filter',apply:'build',enforce:'post',
  configResolved(config){outDir=path.resolve(config.root,config.build.outDir);},
  closeBundle(){if(fs.existsSync(path.join(outDir,'index.html')))prunePublicDir(outDir);}};
}
