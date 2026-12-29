import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Texture} from 'three';
import {createCivic,civicLayout} from '../src/laphu-civic.js';
import {collisionBuildings,SpatialIndex} from '../src/geo.js';
import {shouldShipPublic} from '../scripts/public-build.mjs';
import {CARRIED} from '../scripts/city-build-tools.mjs';

const root='public/cities/laphu/';
const spec=JSON.parse(fs.readFileSync(root+'civic/scene.json'));
const layout=civicLayout(spec);
const city=JSON.parse(gunzipSync(fs.readFileSync(root+'city.pack')));
const civic=createCivic(spec,new Texture());
const hidden=new Set();
const prior=city.buildings.slice();
civic.install(city,hidden);
const walls=new SpatialIndex(city.buildings),collision=new SpatialIndex(collisionBuildings(city));

test('La Phù civic survey includes the supplied panorama and two opposite, offset portals',()=>{
 assert.equal(spec.images[0].id,'1076488206700812');
 assert.equal(new Set(spec.images.map(i=>i.id)).size,15);
 for(const i of spec.images)assert.ok(i.author&&i.captured.startsWith('2023-11-15'));
 assert.ok(layout.hall.x>0&&layout.school.x<0);
 assert.ok(Math.abs(layout.school.z-layout.hall.z-15.5)<.2);
 assert.throws(()=>civicLayout({...spec,gates:{school:spec.gates.hall,hall:spec.gates.school}}));
 for(const {x,z} of layout.starts){
  const [a,b]=layout.world(...layout.local(x,z));
  assert.ok(Math.hypot(x-a,z-b)<1e-6);
  assert.equal(collision.at(x,z),undefined);
 }
});

test('active building and camera indexes agree with the walkable entrances',()=>{
 assert.equal(hidden.size,8);
 assert.ok([...hidden].every(id=>prior.some(b=>b.id===id)));
 assert.ok(collisionBuildings(city).every(b=>!hidden.has(b.id)));
 const {world,hall,school}=layout;
 for(const index of [walls,collision]){
  assert.equal(index.at(...world(hall.x,hall.z)),undefined);
  assert.ok(index.at(...world(school.x,school.z)));
  for(const g of [hall,school])for(const sign of [-1,1])assert.ok(index.at(...world(g.x,g.z+sign*g.half)));
 }
 for(let x=0;x<=24;x+=.25)assert.equal(collision.at(...world(x,hall.z)),undefined);
});

test('the complete 52 m road surface is free of overlapping buildings and walk obstacles',()=>{
 const road=new SpatialIndex(city.roads);
 for(let z=4.05;z<56;z+=.3)for(let x=-4.54;x<=4.54;x+=.12){
  const p=layout.world(x,z);
  assert.ok(road.at(...p));
  assert.equal(walls.at(...p),undefined);
  assert.equal(collision.at(...p),undefined);
 }
 assert.ok(civic.trees.every(t=>Math.abs(layout.local(...t.p)[0])>4.55));
 assert.ok(!civic.keepFurniture({x:layout.starts[0].x,z:layout.starts[0].z}));
 assert.ok(civic.keepFurniture({x:48.6,z:71.1}));
});

test('batched scene geometry and UVs are finite, fallback works without photos',()=>{
 assert.equal(civic.group.children.length,5);
 for(const child of civic.group.children){
  if(child.isInstancedMesh)assert.ok(child.instanceMatrix.array.every(Number.isFinite));
  for(const a of Object.values(child.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
 }
 const uv=civic.group.getObjectByName('Facade observations').geometry.attributes.uv.array;
 assert.ok(uv.every(v=>v>=0&&v<=1));
 civic.update({x:1000,z:1000});assert.equal(civic.group.visible,false);
 civic.update(civic.starts[1]);assert.ok(civic.group.visible);
 const fallback=createCivic(spec,null);
 assert.deepEqual(fallback.solids,civic.solids);
 assert.equal(fallback.snapshot().atlas,false);
});

test('civic assets survive a rebuild and ship with attribution, without API URLs or secrets',()=>{
 assert.ok(CARRIED.includes('civic'));
 assert.ok(shouldShipPublic('cities/laphu/civic/facades.jpg'));
 assert.deepEqual(fs.readdirSync(root+'civic').filter(n=>!n.startsWith('.')).sort(),['facades.jpg','scene.json']);
 assert.doesNotMatch(JSON.stringify(spec),/access_token|MLY\||thumb_original_url|fbcdn/i);
 assert.match(spec.license,/by-sa/);
});
