import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir='test-results/laphu-street';
fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:960,height:600}});
 const errors=[];
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
 page.on('console',m=>{if(m.type()==='error'||/Ngõ 311/.test(m.text()))console.log(m.text().slice(0,350))});
 const url=new URL(process.env.GAME_URL||'http://127.0.0.1:5173');
 url.search='?city=laphu&village=1&start=ngo-311';
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 const wait=fn=>page.waitForFunction(fn,null,{timeout:240000});
 const state=()=>page.evaluate(()=>window.openCityDrive.getState());
 await wait(()=>window.openCityDrive?.getState().ready||window.helsinkiBootError);
 const bootError=await page.evaluate(()=>window.helsinkiBootError);
 assert.ok(!bootError,JSON.stringify(bootError));
 const initial=await state();
 console.log(initial.street,initial.travel.mode);
 assert.equal(initial.travel.mode,'walk');
 assert.ok(initial.started&&initial.street&&!initial.housePoc);
 await wait(()=>window.openCityDrive.getState().street.state==='ready');
 await page.waitForTimeout(1600);
 const shot=name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:90});
 await shot('walk');
 await page.addStyleTag({content:'body *:not(#world){visibility:hidden!important}#world{visibility:visible!important}'});
 await shot('house');
 const stream=await page.evaluate(async()=>{
   const g=window.openCityDrive;
   let result;
   for(let i=0;i<20;i++) {
     result=await g.inspectStreaming();
     if(!result.loading && !g.tiles().waiting && !g.tiles().inFlight) break;
     await new Promise(resolve=>setTimeout(resolve,200));
   }
   return result;
 });
 const expected=JSON.parse(fs.readFileSync('public/cities/laphu/house-poc/street.json')).rows.filter(r=>r.mode==='procedural').map(r=>r.id);
 console.log('detail',stream.streetFronts.length,stream.near);
 assert.deepEqual(stream.streetFronts.sort(),expected.sort());
 for(const [name,x,z,tx,tz] of [['west',15,62,24,69],['east',94,72,105,72],['side',56,77,49,70]]){
  await page.evaluate(([x,z,tx,tz])=>{
   const game=window.openCityDrive;
   const y=game.groundAt(x,z);
   game.inspectCamera({eye:[x,y+1.66,z],target:[tx,y+3.5,tz],fov:67});
  },[x,z,tx,tz]);
  await page.waitForTimeout(900);
  await shot(name);
 }
 await page.evaluate(()=>window.openCityDrive.inspectCamera(null));
 await page.keyboard.down('w');
 await wait(()=>window.openCityDrive.getState().car.z<78.9);
 await page.keyboard.up('w');
 const walked=await state();
 console.log('walked',walked.car.z);
 await page.evaluate(()=>window.openCityDrive.teleport(270,150));
 await wait(()=>window.openCityDrive.getState().street.state==='far');
 await page.evaluate(()=>window.openCityDrive.teleport(50,79));
 await wait(()=>window.openCityDrive.getState().street.state==='ready');
 const reloaded=await state();
 assert.equal(reloaded.street.draws,2);
 console.log('reloaded',reloaded.street.state);
 fs.writeFileSync(dir+'/smoke.json',JSON.stringify({street:reloaded.street,stream,start:initial.car,walked:walked.car,errors},null,2));
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
