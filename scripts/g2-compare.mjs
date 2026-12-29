import fs from 'node:fs';
import path from 'node:path';
import {chromium} from '@playwright/test';

const base=process.env.GAME_URL||'http://127.0.0.1:5188';
const out='test-results/g2/compare';
fs.mkdirSync(out,{recursive:true});
const views=JSON.parse(fs.readFileSync('data/raw/laphu-house/views.json','utf8'));
const byId=new Map(views.map(v=>[v.id,v]));
const model=JSON.parse(fs.readFileSync('public/cities/laphu/house-poc/house.json','utf8'));
const catalog=JSON.parse(fs.readFileSync('cities/laphu/row/images.json','utf8'));
const roles=new Map(catalog.captures.map(c=>[c.captureId,c.role]));
const ids=[...model.comparisonViews.map(v=>v.id),...model.verificationViews.map(v=>v.id)];
const hide='body *:not(#world){visibility:hidden!important}#world{visibility:visible!important}';
const frame={width:1200,height:900};
const browser=await chromium.launch({headless:true,args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const errors=[];

async function renderAll(version){
 const context=await browser.newContext({viewport:frame,deviceScaleFactor:1});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(version+': '+e.message));
 if(version==='v1'){
  await page.route(/\/cities\/laphu\/house-poc\/house\.json/,r=>r.fulfill({path:'test-results/g2/v1/house.json',contentType:'application/json'}));
  await page.route(/\/cities\/laphu\/house-poc\/photo-atlas\.png/,r=>r.fulfill({path:'test-results/g2/v1/photo-atlas.png',contentType:'image/png'}));
 }
 await page.goto(base+'/?city=laphu');
 await page.waitForFunction(()=>window.openCityDrive?.getState().housePoc||window.helsinkiBootError,null,{timeout:120000});
 const report=await page.evaluate(()=>window.helsinkiBootError||window.openCityDrive.getState());
 if(!report.housePoc)throw Error('boot failed '+JSON.stringify(report));
 await page.addStyleTag({content:hide});
 await page.evaluate(async()=>{await window.openCityDrive.inspectStreaming();});
 const shots={};
 for(const id of ids){
  const v=byId.get(id);
  const pose=await page.evaluate(({v,y})=>{
   const g=window.openCityDrive,[x,z]=v.xy,heading=v.heading*Math.PI/180,pitch=v.pitch*Math.PI/180;
   const eye=[x,y+(v.eyeHeight??1.617),z],target=[x+Math.sin(heading)*40,eye[1]+Math.tan(pitch)*40,z-Math.cos(heading)*40];
   const fov=2*Math.atan(Math.tan(v.hfov*Math.PI/360)*v.height/v.width)*180/Math.PI;
   g.inspectCamera({eye,target,fov});
   return {eye,target,verticalFov:fov};
  },{v,y:report.housePoc.base});
  await page.evaluate(async()=>{for(let i=0;i<8;i++)await new Promise(requestAnimationFrame);});
  const png=await page.locator('#world').screenshot({type:'jpeg',quality:92});
  shots[id]={bytes:png.toString('base64'),pose};
  fs.writeFileSync(path.join(out,`${id}-${version}.jpg`),png);
 }
 await context.close();
 return {shots,housePoc:report.housePoc};
}

try{
 const v1=await renderAll('v1');
 const v2=await renderAll('v2');
 const panel=await browser.newPage({viewport:{width:frame.width*2+12,height:frame.height+64}});
 const meta=[];
 await panel.setContent('<style>body{margin:0;background:#161a18;color:#f2ecdf;font:15px system-ui}main{display:flex;gap:8px;padding:6px}figure{margin:0}figcaption{padding:4px 2px;font-size:13px}</style><main></main>');
 for(const id of ids){
  const v=byId.get(id);
  await panel.evaluate(({a,b,label,sub})=>{
   const main=document.querySelector('main');main.innerHTML='';
   for(const [kind,bytes] of [['v1',a],['v2',b]]){
    const fig=document.createElement('figure'),img=new Image();img.width=1200;img.height=900;img.src='data:image/jpeg;base64,'+bytes;
    const cap=document.createElement('figcaption');cap.textContent=`${kind} / ${label} / ${sub}`;fig.append(img,cap);main.append(fig);
   }
  },{a:v1.shots[id].bytes,b:v2.shots[id].bytes,label:'Mapillary '+id+' ('+v.author+', '+roles.get(id)+')',sub:`${v.pitch}° pitch, ${v.hfov}° hFOV, eye ${v.eyeHeight??1.617} m`});
  await panel.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  await panel.screenshot({path:path.join(out,`${id}-v1-vs-v2.jpg`),type:'jpeg',quality:91});
  meta.push({id,role:roles.get(id)||null,author:v.author,captured:v.captured,heading:v.heading,pitch:v.pitch,hfov:v.hfov,eyeHeight:v.eyeHeight??1.617,
   source:'https://www.mapillary.com/app/?pKey='+id,file:`${id}-v1-vs-v2.jpg`,pose:v2.shots[id].pose});
  console.log('compared',id,roles.get(id));
 }
 await panel.close();
 const summary={base,v1:{schema:v1.housePoc.schema,patches:v1.housePoc.patches,parts:v1.housePoc.parts},v2:{schema:v2.housePoc.schema,patches:v2.housePoc.patches,parts:v2.housePoc.parts},
  views:meta,modelChoice:'parametric v2 (depth blocks + multi-angle patches + neutral fills) meets M1/M2 relative thresholds; multi-image scan not produced offline (no photogrammetry pipeline or GPU in this environment), so parametric v2 is the lowest-cost candidate meeting the criteria',errors};
 fs.writeFileSync('test-results/g2/qa/compare.json',JSON.stringify(summary,null,1));
 console.log('done',ids.length,'views; errors',errors.length);
}finally{await browser.close();}
