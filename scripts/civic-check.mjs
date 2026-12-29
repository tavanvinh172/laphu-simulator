import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {civicLayout} from '../src/laphu-civic.js';
const layout=civicLayout(JSON.parse(fs.readFileSync('public/cities/laphu/civic/scene.json')));
const dir='test-results/civic';
fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1100,height:670}});
 const errors=[];
 page.on('pageerror',e=>{console.log(e.message,e.stack?.slice(0,400));errors.push(e.message)});
 page.on('console',m=>{if(m.type()==='error'||/civic survey/.test(m.text()))console.log(m.text().slice(0,210))});
 const url=new URL(process.env.GAME_URL||'http://127.0.0.1:5173');
 url.search='?city=laphu&village=1&start=uy-ban&row=0';
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.openCityDrive?.getState().ready||window.helsinkiBootError,null,{timeout:200000});
 const state=()=>page.evaluate(()=>window.helsinkiBootError||window.openCityDrive.getState());
 const first=await state();
 console.log(first.civic,first.travel?.mode);
 assert.ok(first.ready&&first.started&&first.civic?.atlas&&!first.housePoc,JSON.stringify(first).slice(0,290));
 assert.equal(first.travel.mode,'walk');
 const shot=async name=>{await page.waitForTimeout(900);await page.screenshot({path:dir+'/'+name+'.jpg',quality:94});console.log(name)};
 await shot('walk');
 const nav=page.locator('.civic-tour button');
 assert.equal(await nav.count(),3);
 for(const [i,stop] of layout.starts.entries()){
  await nav.nth(i).click({timeout:15000});
  const {car,travel}=await state();
  assert.equal(travel.mode,'walk');
  assert.ok(Math.hypot(car.x-stop.x,car.z-stop.z)<.3);
  assert.equal(new URL(page.url()).searchParams.get('start'),stop.id);
  assert.equal(await nav.nth(i).getAttribute('aria-pressed'),'true');
 }
 await nav.first().click();
 await page.addStyleTag({content:'body *:not(#world){visibility:hidden!important}#world{visibility:visible!important}'});
 await shot('hall');
 const {world,hall,school}=layout;
 for(const [name,u,v,x,z,h,y,fov] of [
  ['school',3.95,school.z-1.3,school.x,school.z,1.66,2.74,69],
  ['street',-1.6,13.2,.75,31,1.66,2.6,69],
  ['reverse',1.35,51,-1,33,1.66,2.6,69],
  ['court',10,22,34,17,1.7,4.8,64],
  ['map',0,32,0,31.5,65,0,59]
 ]){
  const eye=world(u,v),dest=world(x,z);
  await page.evaluate(({eye:[a,b],dest:[c,d],h,y,fov})=>{
   const g=window.openCityDrive;
   g.inspectCamera({eye:[a,g.groundAt(a,b)+h,b],target:[c,g.groundAt(c,d)+y,d],fov});
  },{eye,dest,h,y,fov});
  await shot(name);
 }
 await page.evaluate(()=>window.openCityDrive.inspectCamera(null));
 await page.keyboard.down('w');
 await page.waitForFunction(x=>window.openCityDrive.getState().car.x>x+.6,first.car.x,{timeout:20000});
 await page.keyboard.up('w');
 const last=await state();
 assert.deepEqual(errors,[]);
 fs.writeFileSync(dir+'/qa.json',JSON.stringify({civic:first.civic,walked:Math.hypot(last.car.x-first.car.x,last.car.z-first.car.z),errors},null,2));
}finally{await browser.close()}
