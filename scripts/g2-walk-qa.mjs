import fs from 'node:fs';
import path from 'node:path';
import {chromium} from '@playwright/test';

const base=process.env.GAME_URL||'http://127.0.0.1:5188';
const out='test-results/g2/qa';
const frame={width:1200,height:900};
fs.mkdirSync(out,{recursive:true});

// Gate geometry from cities/laphu/row/measurements.json (local planar metres).
const L=[47.266,71.077],R=[50.085,72.326],M=[48.6755,71.7015];
const N=[-0.4051,0.9143];             // outward facade normal (toward street)
const T=[0.9143,0.4051];              // facade tangent (left pier -> right pier)
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k];
const neg=v=>[-v[0],-v[1]];
const headingFor=f=>Math.atan2(-f[0],-f[1]); // actor forward is (-sin h, -cos h)
const r3=v=>[+v[0].toFixed(3),+v[1].toFixed(3)];

const A=[47.25,71.12],B=[46.4,68.3];  // west side wall, south -> north
const wl=Math.hypot(B[0]-A[0],B[1]-A[1]),D=[(B[0]-A[0])/wl,(B[1]-A[1])/wl];
const WN=[D[1],-D[0]];                 // west-pointing normal of the west wall
if(WN[0]>0){WN[0]*=-1;WN[1]*=-1;}
const wallMid=[(A[0]+B[0])/2,(A[1]+B[1])/2];
const sideOffset=add(wallMid,WN,1.4);

const model=JSON.parse(fs.readFileSync('public/cities/laphu/house-poc/house.json','utf8'));

const cases=[
 {name:'pillar_left',start:r3(add(L,N,3.5)),heading:+headingFor(neg(N)).toFixed(5),keys:['KeyW'],seconds:4,expect:'blocked'},
 {name:'pillar_right',start:r3(add(R,N,3.5)),heading:+headingFor(neg(N)).toFixed(5),keys:['KeyW'],seconds:4,expect:'blocked'},
 {name:'facade_parallel_we',start:r3(add(add(M,N,1.3),T,-2.5)),heading:+headingFor(T).toFixed(5),keys:['KeyW'],seconds:3,expect:'free'},
 {name:'facade_parallel_ew',start:r3(add(add(M,N,1.3),T,2.5)),heading:+headingFor(neg(T)).toFixed(5),keys:['KeyW'],seconds:3,expect:'free'},
 {name:'gate_recess_covered',start:r3(add(M,N,2.5)),heading:+headingFor(neg(N)).toFixed(5),keys:['KeyW'],seconds:4,expect:'blocked'},
 {name:'side_alley_north',start:r3(add(sideOffset,D,-2.2)),heading:+headingFor(D).toFixed(5),keys:['KeyW'],seconds:3,expect:'free'},
 {name:'side_alley_south',start:r3(add(sideOffset,D,2.5)),heading:+headingFor(neg(D)).toFixed(5),keys:['KeyW'],seconds:3,expect:'free'},
 {name:'street_walk_speed',start:r3(add(add(M,N,2.6),T,-3.0)),heading:+headingFor(T).toFixed(5),keys:['KeyW'],seconds:3,expect:'free'},
 {name:'street_sprint_speed',start:r3(add(add(M,N,2.6),T,-3.0)),heading:+headingFor(T).toFixed(5),keys:['KeyW','ShiftLeft'],seconds:2.5,expect:'free'},
];

const browser=await chromium.launch({headless:true,args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const pageErrors=[],consoleErrors=[];
async function load(suffix='',routeV1=false){
 const context=await browser.newContext({viewport:frame,deviceScaleFactor:1});
 const page=await context.newPage();
 page.on('pageerror',e=>pageErrors.push(e.message));
 page.on('console',msg=>{if(msg.type()==='error')consoleErrors.push(msg.text());});
 if(routeV1){
  await page.route(/\/cities\/laphu\/house-poc\/house\.json/,r=>r.fulfill({path:'test-results/g2/v1/house.json',contentType:'application/json'}));
  await page.route(/\/cities\/laphu\/house-poc\/photo-atlas\.png/,r=>r.fulfill({path:'test-results/g2/v1/photo-atlas.png',contentType:'image/png'}));
 }
 await page.goto(base+'/'+suffix);
 await page.waitForFunction(()=>window.openCityDrive?.getState().housePoc||window.helsinkiBootError,null,{timeout:120000});
 const report=await page.evaluate(()=>window.helsinkiBootError||window.openCityDrive.getState());
 if(report.housePoc===undefined||report.housePoc===null)throw Error('house PoC did not boot: '+JSON.stringify(report));
 await page.evaluate(async()=>{await window.openCityDrive.inspectStreaming();});
 return {page,context,report};
}

async function stepWalk(page,start,heading,keys,seconds){
 return page.evaluate(({start,heading,keys,frames})=>{
  const g=window.openCityDrive,t=g.travel,a=t.actor;
  Object.assign(a,{x:start[0],z:start[1],heading,speed:0,steer:0});delete a.knockdown;
  const set=new Set(keys),dt=1/60;let maxSpeed=0,collided=null,firstCollisionFrame=-1;
  const startPos=[a.x,a.z];
  for(let i=0;i<frames;i++){
   const r=t.step(set,dt,[]);
   maxSpeed=Math.max(maxSpeed,Math.abs(a.speed));
   if(r.collision&&firstCollisionFrame<0){collided=r.collision;firstCollisionFrame=i;}
   else if(r.collision)collided=r.collision;
  }
  const cb=g.world().collisionBuildings;
  const ch=Math.cos(a.heading),sh=Math.sin(a.heading);
  // Same rotated body footprint as travelCollision (offset(p, x, z) in player-travel.js).
  const samples=[[0,0],[-.28,-.28],[.28,-.28],[-.28,.28],[.28,.28]].map(([x,z])=>!!cb.at(a.x+x*ch+z*sh,a.z-x*sh+z*ch));
  return {
   start:[+startPos[0].toFixed(3),+startPos[1].toFixed(3)],end:[+a.x.toFixed(3),+a.z.toFixed(3)],
   moved:+Math.hypot(a.x-startPos[0],a.z-startPos[1]).toFixed(3),
   endSpeed:+a.speed.toFixed(3),maxSpeed:+maxSpeed.toFixed(3),
   collided,firstCollisionFrame,speedAtEndOfCollision:firstCollisionFrame>=0?+a.speed.toFixed(3):null,
   insideAnySample:samples.some(Boolean),insideCenter:samples[0],
   surface:g.surfaceAt(a.x,a.z),onHouseCollider:!!cb.at(a.x,a.z)
  };
 },{start,heading,keys,frames:Math.round(seconds*60)});
}

const results={base,geometry:{leftPier:L,rightPier:R,midpoint:M,outwardNormal:N,tangent:T,westWall:[A,B],westWallNormal:WN,sideOffset},
 expectedBands:model.atlas?.size||null,errors:{pageErrors,consoleErrors},checks:{},cases:{},lod:{},controlV1:{}};

try{
 const {page,context,report}=await load();
 const spawn=report.spawn||report.car;
 const mode=report.travel.mode;
 const spawnInfo=await page.evaluate(()=>{
  const g=window.openCityDrive,s=g.getState(),p=s.car;
  return {x:p.x,z:p.z,heading:p.heading,speed:p.speed,surface:g.surfaceAt(p.x,p.z),insideBuilding:!!g.world().collisionBuildings.at(p.x,p.z)};
 });
 results.checks.mode=mode;
 results.checks.spawn={...spawnInfo,isRoad:!!spawnInfo.surface.road,isClear:!spawnInfo.insideBuilding};
 await page.locator('#world').screenshot({path:path.join(out,'walk-spawn.jpg'),type:'jpeg',quality:92});

 // 1) Real keyboard control walk from spawn (same route as the old single-house test).
 const before=await page.evaluate(()=>{const p=window.openCityDrive.getState().car;return {x:p.x,z:p.z,distance:p.distance};});
 await page.keyboard.down('KeyW');
 let keyboardStop=null;
 try{
  await page.waitForFunction(start=>{const p=window.openCityDrive.getState().car;return Math.hypot(p.x-start.x,p.z-start.z)>2;},before,{timeout:15000});
  await page.waitForFunction(()=>{const g=window.openCityDrive,p=g.getState().car;return Math.abs(p.speed)<.01;},null,{timeout:15000});
  keyboardStop=await page.evaluate(()=>{
   const g=window.openCityDrive,p=g.getState().car,cb=g.world().collisionBuildings;
   const ahead={x:p.x-Math.sin(p.heading)*.46,z:p.z-Math.cos(p.heading)*.46};
   return {x:+p.x.toFixed(3),z:+p.z.toFixed(3),heading:+p.heading.toFixed(4),speed:+p.speed.toFixed(3),
    distance:+p.distance.toFixed(3),moved:+Math.hypot(p.x-50.05,p.z-79.5).toFixed(3),
    inside:!!cb.at(p.x,p.z),aheadCollider:cb.at(ahead.x,ahead.z)?.id||null};
  });
 }finally{await page.keyboard.up('KeyW');}
 results.checks.keyboardSpawnWalk=keyboardStop;

 // 2) Deterministic step walks (3 rounds per case, same start each round).
 for(const c of cases){
  const rounds=[];
  for(let k=0;k<3;k++)rounds.push(await stepWalk(page,c.start,c.heading,c.keys,c.seconds));
  const e=rounds[0].end;
  const identical=rounds.every(r=>Math.abs(r.end[0]-e[0])<1e-6&&Math.abs(r.end[1]-e[1])<1e-6);
  let pass;
  if(c.expect==='blocked')pass=rounds[0].insideAnySample===false&&rounds[0].moved>0.8&&rounds[0].endSpeed===0&&!!rounds[0].collided;
  else pass=rounds[0].insideAnySample===false&&rounds[0].collided===null&&rounds[0].moved>2.5;
  if(c.name==='street_walk_speed')pass=pass&&Math.abs(rounds[0].maxSpeed-2)<0.1;
  if(c.name==='street_sprint_speed')pass=pass&&Math.abs(rounds[0].maxSpeed-4.8)<0.15;
  results.cases[c.name]={...c,rounds,identical,pass};
  console.log(c.name,c.expect,'pass',pass,'moved',rounds[0].moved,'end',rounds[0].end,'speed',rounds[0].endSpeed,'max',rounds[0].maxSpeed,'collided',rounds[0].collided);
 }

 // 3) Collider/LOD invariance: extreme tile LOD bands must not change the collider.
 const bands0=await page.evaluate(()=>window.openCityDrive.tileLod({}));
 const lod0=await stepWalk(page,cases[0].start,cases[0].heading,cases[0].keys,cases[0].seconds);
 const bandsChanged=await page.evaluate(()=>window.openCityDrive.tileLod({near:5,far:8,visible:12}));
 const probeBefore=await page.evaluate(()=>({inside:!!window.openCityDrive.world().collisionBuildings.at(48.7,71.0),street:!!window.openCityDrive.world().collisionBuildings.at(48.7,74.5)}));
 const lod1=await stepWalk(page,cases[0].start,cases[0].heading,cases[0].keys,cases[0].seconds);
 const probeAfter=await page.evaluate(()=>({inside:!!window.openCityDrive.world().collisionBuildings.at(48.7,71.0),street:!!window.openCityDrive.world().collisionBuildings.at(48.7,74.5)}));
 await page.evaluate(b=>window.openCityDrive.tileLod(b),bands0);
 results.lod={bandsBefore:bands0,bandsDuring:bandsChanged,stopBefore:lod0.end,stopDuring:lod1.end,probeBefore,probeAfter,
  unchanged:JSON.stringify(lod0.end)===JSON.stringify(lod1.end)&&JSON.stringify(probeBefore)===JSON.stringify(probeAfter)};

 // 4) Evidence screenshots from a street camera at the stop/along positions.
 async function shot(name,eye,target){
  await page.evaluate(({eye,target})=>window.openCityDrive.inspectCamera({eye,target,fov:62,showActor:true}),{eye,target});
  await page.evaluate(async()=>{for(let i=0;i<8;i++)await new Promise(requestAnimationFrame);});
  await page.locator('#world').screenshot({path:path.join(out,'walk-'+name+'.jpg'),type:'jpeg',quality:92});
  await page.evaluate(()=>window.openCityDrive.inspectCamera(null));
 }
 const pL=results.cases.pillar_left.rounds[0].end,pG=results.cases.gate_recess_covered.rounds[0].end;
 await shot('pillar-left',[pL[0]-2.5,1.7+0.5,pL[1]+3.0],[pL[0],1.2,pL[1]]);
 await shot('gate-recess',[pG[0]+2.6,1.7+0.4,pG[1]+3.2],[pG[0],1.2,pG[1]]);
 await context.close();

 // 5) v1 control: same deterministic pillar walk with the frozen v1 model served instead.
 const v1=await load('',true);
 const v1Stop=await stepWalk(v1.page,cases[0].start,cases[0].heading,cases[0].keys,cases[0].seconds);
 const v1Spawn=await stepWalk(v1.page,[50.05,79.5],v1.report.car?.heading??0,['KeyW'],5);
 results.controlV1={model:{schema:v1.report.housePoc.schema,patches:v1.report.housePoc.patches,parts:v1.report.housePoc.parts},pillarLeftStop:v1Stop.end,spawnWalkStop:v1Spawn.end,collisionRingUnchanged:JSON.stringify(v1Stop.end)===JSON.stringify(results.cases.pillar_left.rounds[0].end)};
 await v1.context.close();

 results.checks.allPassed=Object.values(results.cases).every(c=>c.pass)&&results.checks.spawn.isRoad&&results.checks.spawn.isClear&&results.lod.unchanged&&results.checks.keyboardSpawnWalk&&!results.checks.keyboardSpawnWalk.inside&&results.checks.keyboardSpawnWalk.aheadCollider==='laphu-house-poc';
 results.errors.unclassified=consoleErrors.filter(t=>!/favicon/i.test(t));
 fs.writeFileSync(path.join(out,'walk.json'),JSON.stringify(results,null,1));
 console.log('checks',JSON.stringify(results.checks,null,1));
 console.log('lod unchanged',results.lod.unchanged,'v1 control',JSON.stringify(results.controlV1));
 console.log('page errors',pageErrors.length,'console errors',consoleErrors.length);
}finally{await browser.close();}
