import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {housePocActive} from '../src/house-mode.js';
import {beginStage,carryOver,keepRegistered,validateEntryPaths} from '../scripts/city-build-tools.mjs';
import {shouldShipPublic,prunePublicDir,GATED_PUBLIC_EXCEPTIONS} from '../scripts/public-build.mjs';

const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'laphu-g0-'));
const fill=(root,files)=>{for(const [rel,body] of Object.entries(files)){const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,body);}};

test('the house PoC opens by default and the whole village with ?village=1',()=>{
 const laphu={id:'laphu',housePoc:'house-poc/house.json'};
 assert.equal(housePocActive(laphu,''),true);
 assert.equal(housePocActive(laphu,'?city=laphu'),true);
 assert.equal(housePocActive(laphu,'?city=laphu&village=0'),true);
 assert.equal(housePocActive(laphu,'?city=laphu&village=1'),false);
 assert.equal(housePocActive(laphu,'?village=1&city=laphu'),false);
 assert.equal(housePocActive({id:'oulu'},''),false,'a city without a house PoC always loads the city');
 assert.equal(housePocActive(null,'?village=1'),false);
});

test('a rebuild carries the house PoC folder forward and only keeps registry references that exist',()=>{
 const root=tmp();
 fill(path.join(root,'x'),{'city.pack':'old','mobility.json':'{}','house-poc/house.json':'{"atlas":"photo-atlas.png"}','house-poc/photo-atlas.png':'png','extensions/index.json':'{}','places/x/photo.png':'p'});
 const stage=beginStage(root,'x');
 assert.deepEqual(carryOver(path.join(root,'x'),stage.stage),['extensions','places','house-poc']);
 fill(stage.stage,{'city.pack':'new','mobility.json':'{}'});
 stage.commit();stage.abort();
 assert.ok(fs.existsSync(path.join(root,'x','house-poc','photo-atlas.png')));
 assert.deepEqual(fs.readdirSync(root),['x']);

 const prev={id:'laphu',counts:{buildings:10,furniture:{placed:5}},housePoc:'house-poc/house.json',furniture:'furniture.json',placeCount:1};
 const next={id:'laphu',counts:{buildings:11},attribution:'Map data.'};
 const kept=keepRegistered(prev,next,{exists:rel=>rel==='house-poc/house.json'});
 assert.equal(kept.housePoc,'house-poc/house.json');
 assert.equal(kept.furniture,undefined,'a furniture file that is not in the new folder is not registered');
 assert.equal(kept.counts.furniture,undefined);
 assert.equal(kept.placeCount,1,'non-path metadata is still kept');
 fs.rmSync(path.join(root,'x','house-poc','photo-atlas.png'));
 assert.throws(()=>validateEntryPaths({housePoc:'house-poc/house.json'},path.join(root,'x')),/housePoc atlas/);
 fs.rmSync(root,{recursive:true});
});

test('validateEntryPaths rejects a registry that points at a missing file',()=>{
 const root=tmp();fill(root,{'house-poc/house.json':'{"atlas":"photo-atlas.png"}','house-poc/photo-atlas.png':'png','terrain.pack':'t'});
 assert.doesNotThrow(()=>validateEntryPaths({housePoc:'house-poc/house.json',terrain:{file:'terrain.pack'}},root));
 assert.throws(()=>validateEntryPaths({terrain:{file:'missing.pack'}},root),/terrain: missing\.pack/);
 assert.throws(()=>validateEntryPaths({furniture:'furniture.json'},root),/furniture: furniture\.json/);
 fill(root,{'house-poc/house.json':'{bad'});
 assert.throws(()=>validateEntryPaths({housePoc:'house-poc/house.json'},root),/housePoc unreadable/);
 fs.rmSync(root,{recursive:true});
});

test('a failure after the folder swap restores the previous city and registry',()=>{
 const root=tmp();fill(path.join(root,'x'),{'city.pack':'old','mobility.json':'{}'});
 const stage=beginStage(root,'x');fill(stage.stage,{'city.pack':'new','mobility.json':'{}'});
 const regFile=path.join(root,'index.json');fs.writeFileSync(regFile,'{"cities":[{"id":"x","ver":1}]}');
 const oldRegistry=fs.readFileSync(regFile,'utf8');
 stage.commit({keepPrevious:true});
 assert.equal(fs.readFileSync(path.join(root,'x/city.pack'),'utf8'),'new');
 assert.ok(fs.existsSync(path.join(root,'.x.previous')),'the old version is kept until the registry is written');
 // Registry write fails after the directory has changed: roll back and restore the index.
 let failed=false;
 try{fs.writeFileSync(regFile+'.tmp','{"cities":[]}');throw Error('ENOSPC');}catch{fs.rmSync(regFile+'.tmp',{force:true});stage.rollback();fs.writeFileSync(regFile,oldRegistry);failed=true;}
 assert.equal(failed,true);
 assert.equal(fs.readFileSync(path.join(root,'x/city.pack'),'utf8'),'old');
 assert.equal(fs.readFileSync(regFile,'utf8'),oldRegistry);
 assert.deepEqual(fs.readdirSync(root).sort(),['index.json','x']);
 stage.abort();
 fs.rmSync(root,{recursive:true});
});

test('the public build filter drops AppleDouble sidecars and uncleared furniture, and fixes the registry',()=>{
 assert.equal(shouldShipPublic('cities/laphu/city.pack'),true);
 assert.equal(shouldShipPublic('cities/laphu/._city.pack'),false);
 assert.equal(shouldShipPublic('cities/laphu/._buildings3d/0.pack'),false);
 assert.equal(shouldShipPublic('cities/laphu/.DS_Store'),false);
 assert.equal(shouldShipPublic('cities/laphu/house-poc/photo-atlas.png'),true);
 assert.equal(shouldShipPublic('cities/laphu/furniture.json'),false);
 assert.equal(shouldShipPublic('cities/tampere/furniture.json'),false);
 assert.equal(shouldShipPublic('cities/copenhagen-1760/furniture.json'),true);
 assert.ok(GATED_PUBLIC_EXCEPTIONS.has('cities/copenhagen-1760/furniture.json'));

 const dist=tmp();
 fill(dist,{
  'cities/index.json':JSON.stringify({schemaVersion:1,cities:[
   {id:'laphu',dataRoot:'/cities/laphu',counts:{buildings:2,furniture:{placed:5}},furniture:'furniture.json',reconstruction:'reconstruction.json',housePoc:'house-poc/house.json',
    attribution:'Map data © OSM. Facade observations inferred from Mapillary imagery (image and contributor attribution in building records). Street furniture positions from Mapillary map features (mapillary.com), under Mapillary Terms of Use (mapillary.com/terms). Elevation: Mapterhorn.'},
   {id:'copenhagen-1760',dataRoot:'/cities/copenhagen-1760',counts:{buildings:3,furniture:{placed:2}},furniture:'furniture.json',attribution:'Map data © OSM. Street furniture from Mapillary.'}]}),
  'cities/laphu/city.pack':'pack','cities/laphu/furniture.json':'local only','cities/laphu/._city.pack':'appledouble',
  'cities/laphu/house-poc/house.json':'{"atlas":"photo-atlas.png"}','cities/laphu/house-poc/photo-atlas.png':'png','cities/laphu/house-poc/._house.json':'x',
  'cities/laphu/reconstruction.json':'{}','cities/laphu/buildings3d/._0.pack':'x',
  'cities/copenhagen-1760/city.pack':'pack','cities/copenhagen-1760/furniture.json':'cleared','cities/._index.json':'x'});
 const res=prunePublicDir(dist);
 assert.ok(res.removed.includes('cities/laphu/furniture.json'));
 assert.ok(res.removed.includes('cities/laphu/._city.pack'));
 assert.ok(res.removed.includes('cities/laphu/house-poc/._house.json'));
 assert.ok(res.removed.includes('cities/laphu/buildings3d/._0.pack'));
 assert.ok(!res.removed.includes('cities/copenhagen-1760/furniture.json'));
 assert.ok(fs.existsSync(path.join(dist,'cities/laphu/house-poc/photo-atlas.png')));
 assert.ok(!fs.existsSync(path.join(dist,'cities/laphu/buildings3d')));
 const reg=JSON.parse(fs.readFileSync(path.join(dist,'cities/index.json'),'utf8'));
 const laphu=reg.cities.find(c=>c.id==='laphu'),cop=reg.cities.find(c=>c.id==='copenhagen-1760');
 assert.equal(laphu.furniture,undefined);assert.equal(laphu.counts.furniture,undefined);
 assert.equal(laphu.housePoc,'house-poc/house.json');assert.equal(laphu.reconstruction,'reconstruction.json');
 assert.ok(!/Street furniture/.test(laphu.attribution));assert.match(laphu.attribution,/Map data © OSM\./);
 assert.equal(cop.furniture,'furniture.json');assert.equal(cop.counts.furniture.placed,2);
 assert.deepEqual(res.patched,['laphu:furniture']);
 fs.rmSync(dist,{recursive:true});
});

test('pruning a tree where a gated file is already absent changes nothing',()=>{
 const dist=tmp();fill(dist,{'cities/index.json':JSON.stringify({schemaVersion:1,cities:[{id:'x',dataRoot:'/cities/x',counts:{buildings:1}}]}),'cities/x/city.pack':'pack'});
 const before=fs.readFileSync(path.join(dist,'cities/index.json'),'utf8');
 const res=prunePublicDir(dist);
 assert.deepEqual(res,{removed:[],patched:[]});
 assert.equal(fs.readFileSync(path.join(dist,'cities/index.json'),'utf8'),before);
 fs.rmSync(dist,{recursive:true});
});
