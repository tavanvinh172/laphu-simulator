import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from '@playwright/test';
import {readJson,writeJson,run} from './reconstruction-io.mjs';

const out=process.argv[2]||'test-results/laphu-house-poc';
const cache='data/raw/laphu-house';
const model=readJson('public/cities/laphu/house-poc/house.json');
const base=process.env.GAME_URL||'http://127.0.0.1:5173';
const frame={width:1200,height:900};
const browser=await chromium.launch({channel:process.env.PW_CHANNEL||'chrome',headless:true,
 args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const defects=[];
const hide='body *:not(#world){visibility:hidden!important}#world{visibility:visible!important}';
const cases=[];
const files=new Set();
fs.mkdirSync(path.join(out,'originals'),{recursive:true});fs.mkdirSync(path.join(out,'frames'),{recursive:true});

async function game(suffix=''){
 const page=await browser.newPage({viewport:frame,deviceScaleFactor:1});
 page.on('pageerror', error=>defects.push(error.message));
 await page.goto(base+'/'+suffix);
 await page.waitForFunction(()=>window.openCityDrive?.getState().housePoc||window.helsinkiBootError,null,{timeout:120000});
 const report=await page.evaluate(()=>window.helsinkiBootError||window.openCityDrive.getState());
 assert.ok(report.housePoc,JSON.stringify(report));
 await page.addStyleTag({content:hide});
 await page.evaluate(async()=>{await window.openCityDrive.inspectStreaming();});
 return {page,report};
}

async function comparison(page, shot, baseElevation){
 const pose=await page.evaluate(({v,y})=>{
  const g=window.openCityDrive,[x,z]=v.xy,heading=v.heading*Math.PI/180,pitch=v.pitch*Math.PI/180;
  const eye=[x,y+v.eyeHeight,z],target=[x+Math.sin(heading)*40,eye[1]+Math.tan(pitch)*40,z-Math.cos(heading)*40];
  const fov=2*Math.atan(Math.tan(v.hfov*Math.PI/360)*v.height/v.width)*180/Math.PI;
  g.inspectCamera({eye,target,fov});
  return {eye,target,verticalFov:fov};
 },{v:shot,y:baseElevation});
 await page.evaluate(async()=>{for(let i=0;i<8;i++)await new Promise(requestAnimationFrame);});
 const gameImage=await page.locator('#world').screenshot({path:path.join(out,shot.id+'-game.jpg'),type:'jpeg',quality:94});
 const file=path.join(cache,shot.id+'-view.jpg'), picture=fs.readFileSync(file);
 fs.copyFileSync(path.join(cache,shot.id+'.jpg'),path.join(out,'originals',shot.id+'-360.jpg'));files.add(shot.id);
 const panel=await browser.newPage({viewport:{width:frame.width*2+24,height:frame.height+100}});
 try {
  await panel.setContent('<style>body{margin:0;background:#202421;color:#f6f1e5;font:18px system-ui}main{display:flex;gap:12px;padding:6px}figure{margin:0}figcaption{padding:8px 0}a{color:#bbd5e7}</style><main></main>');
  await panel.evaluate(({left,right,shot,pose})=>{
   for(const [kind,bytes] of [['source',left],['game',right]]){
    const figure=document.createElement('figure'),image=new Image();image.width=shot.width;image.height=shot.height;image.src='data:image/jpeg;base64,'+bytes;
    const caption=document.createElement('figcaption');
    if(kind==='source'){
     const link=document.createElement('a');link.href='https://www.mapillary.com/app/?pKey='+shot.id;link.textContent='Mapillary '+shot.id;
     caption.append(link,' / '+shot.author+' / '+shot.captured.slice(0,10)+' / CC BY-SA 4.0 / reprojected 360°');
    }else caption.textContent='Worldhood / '+shot.position.map(n=>n.toFixed(6)).join(', ')+' / heading '+shot.heading.toFixed(1)+'° / pitch '+shot.pitch+'° / vertical FOV '+pose.verticalFov.toFixed(1)+'°';
    figure.append(image,caption);document.querySelector('main').append(figure);
   }
  },{left:picture.toString('base64'),right:gameImage.toString('base64'),shot,pose});
  await panel.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  await panel.screenshot({path:path.join(out,shot.id+'-compare.jpg'),type:'jpeg',quality:93});
 } finally {await panel.close();}
 cases.push({id:shot.id,author:shot.author,source:'https://www.mapillary.com/app/?pKey='+shot.id,
   original:'originals/'+shot.id+'-360.jpg',heading:shot.heading,pitch:shot.pitch,horizontalFov:shot.hfov,...pose});
}

try {
 const {page,report}=await game();
 assert.equal(report.started,true);
 assert.equal(report.travel.mode,'walk');
 assert.equal(report.counts.buildings,1);
 const isRoad=await page.evaluate(()=>{const g=window.openCityDrive,{x,z}=g.getState().car;return g.surfaceAt(x,z).road;});
 assert.equal(isRoad,true,'Default spawn should be on an OSM road');
 await page.locator('#world').screenshot({path:path.join(out,'spawn.jpg'),type:'jpeg',quality:94});
 await page.keyboard.down('KeyW');
 try {
  await page.waitForFunction(start=>{const actor=window.openCityDrive.getState().car;return Math.hypot(actor.x-start.x,actor.z-start.z)>2;},report.car,{timeout:12000});
  await page.waitForFunction(()=>{const g=window.openCityDrive,s=g.getState(),p=s.car;
   return p.distance>2&&Math.abs(p.speed)<.01&&g.world().collisionBuildings.at(p.x-Math.sin(p.heading)*.46,p.z-Math.cos(p.heading)*.46)?.id==='laphu-house-poc';
  },null,{timeout:12000});
 } finally {await page.keyboard.up('KeyW');}
 const stop=await page.evaluate(()=>{const g=window.openCityDrive,p=g.getState().car;return {x:p.x,z:p.z,distance:p.distance,speed:p.speed,inside:!!g.world().collisionBuildings.at(p.x,p.z)};});
 assert.equal(stop.inside,false);
 console.log('Spawn and real walking collision verified',stop);
 for(const shot of model.comparisonViews){await comparison(page,shot,report.housePoc.base);console.log('Matched camera comparison',shot.id);}
 await page.close();
 const {page:film,report:filmState}=await game('?city=laphu&houseFilm=1');
 const route=[[47.8,77.5],[45.3,75.0],[43.4,72.4],[42.4,69.5],[41.8,66.2]];
 let idx=0,here={...filmState.car},previousHeading=here.heading;
 const frames=295;
 for(let n=0;n<frames;n++){
  const [x,z]=route[Math.min(idx,route.length-1)];
  const walking=n>=18&&idx<route.length;
  const goal=Math.atan2(here.x-x,here.z-z);
  if(walking)previousHeading+=Math.atan2(Math.sin(goal-previousHeading),Math.cos(goal-previousHeading))*.34;
  const progress=Math.min(idx,route.length-1)/(route.length-1);
  const follow={x:here.x-1.7-progress*.7,z:here.z+3.4-progress*2.0};
  here=await film.evaluate(({p,heading,walking,progress})=>{
   const g=window.openCityDrive,y=g.groundAt(p.x,p.z);
   return g.houseFrame({heading,moving:walking,eye:[p.x,y+2.32,p.z],target:[50.7-progress*1.3,3.6,69.6-progress*1.9],fov:66});
  },{p:follow,heading:previousHeading,walking,progress});
  if(walking&&Math.hypot(here.x-x,here.z-z)<.30)idx++;
  await film.locator('#world').screenshot({path:path.join(out,'frames',String(n).padStart(4,'0')+'.jpg'),type:'jpeg',quality:87,timeout:20000});
  if(n%100===0)console.log('Walkthrough frame',n,'/',frames);
 }
 await film.close();
 assert.ok(here.distance>9,'Walkthrough should use the actual walk controller along the corner');
 const mp4=path.join(out,'laphu-house-walkthrough.mp4');
 await run(process.env.FFMPEG||'ffmpeg',['-y','-v','error','-framerate','24','-i',path.join(out,'frames','%04d.jpg'),
  '-vf','scale=1200:900:flags=lanczos','-c:v','libx264','-crf','18','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart','-an',mp4],{timeout:120000});
 writeJson(path.join(out,'report.json'),{house:report.housePoc,spawn:report.spawn,isRoad,collision:stop,comparisons:cases,
   walkthrough:{file:path.basename(mp4),frames,duration:frames/24,distance:here.distance,waypointsReached:idx,walkController:'Worldhood PlayerTravel'},errors:defects});
 assert.deepEqual(defects,[]);
 console.log('Finished',mp4);
} finally {await browser.close();}
