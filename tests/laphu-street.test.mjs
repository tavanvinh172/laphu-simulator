import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {Texture} from 'three';
import {decodeReconstructionTile} from '../src/reconstruction-tile.js';
import {collisionBuildings,SpatialIndex} from '../src/geo.js';
import {createStreet} from '../src/laphu-street.js';
import {partKey,prepareFrontages,streetBoxes} from '../src/laphu-frontage.js';
import {clearance} from '../scripts/laphu-street.mjs';
import {shouldShipPublic} from '../scripts/public-build.mjs';

const root='public/cities/laphu/';
const read=p=>fs.readFileSync(root+p);
const model=JSON.parse(read('house-poc/house.json'));
const manifest=JSON.parse(read('house-poc/street.json'));
const id=manifest.modelId;
const city=JSON.parse(gunzipSync(read('city.pack')));
const sample=()=>({buildings:city.buildings.slice(),collision:city.collision,landmarks:city.landmarks.slice()});
const tileParts=file=>{
  const b=gunzipSync(read(file));
  return decodeReconstructionTile(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)).parts;
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('street package names the exact source images, model, tiles and survey cohort',()=>{
  for(const [file,key] of [['house.json','modelSha256'],[model.atlas,'atlasSha256']])
    assert.equal(createHash('sha256').update(read('house-poc/'+file)).digest('hex'),manifest[key]);
  assert.equal(Object.keys(manifest.tiles).length,JSON.parse(read('buildings3d-index.json')).tiles.length);
  assert.equal(manifest.summary.buildings,city.buildings.length);
  assert.equal(manifest.rows.length,14);
  assert.equal(new Set(manifest.rows.map(r=>r.id)).size,14);
  assert.equal(manifest.rows.filter(r=>r.mode==='photo-model').length,1);
  assert.equal(manifest.rows.filter(r=>r.mode==='photo-features').length,1);
});

test('the village has one solid for the red gate, a clear approach, and a solid rear',()=>{
  const data=sample(),before=collisionBuildings(data);
  const street=createStreet(data,model,manifest,{});
  const after=collisionBuildings(data), index=new SpatialIndex(after);
  assert.equal(after.filter(b=>b.id===id).length,1);
  assert.deepEqual(after.filter(b=>b.id!==id),before.filter(b=>b.id!==id));
  assert.equal(index.at(50,62)?.id,id);
  assert.equal(index.at(49,69)?.id,id);
  assert.equal(index.at(48.6,71.5),undefined);
  assert.equal(index.at(street.start.x,street.start.z),undefined);
  assert.equal(street.keepFurniture({x:48.53,z:71.63}),false);
  assert.equal(street.keepFurniture({x:41.31,z:74.74}),true);
  assert.equal(data.landmarks.at(-1),street.start);
  assert.equal(street.group.children.length,2);
  for(const mesh of street.group.children)assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  // Local mobility segment between the two junctions stays passable.
  for(let t=0;t<=1;t+=.01)assert.notEqual(index.at(46.29+t*21.4,76.01-t*4.76)?.id,id);
});

test('a stale model never removes the existing house or registers a spawn',()=>{
  const data=sample(),entry=data.buildings.find(b=>b.id===id);
  assert.throws(()=>createStreet(data,{...model,overture:{id:'unknown'}},manifest,{}),/Stale/);
  assert.equal(data.buildings.find(b=>b.id===id),entry);
  assert.equal(data.collision,city.collision);
  assert.deepEqual(data.landmarks,city.landmarks);
});

test('atlas streaming discards stale loads, unloads beyond 85 m and falls back on failure',async t=>{
  const pending=[];
  const street=createStreet(sample(),model,manifest,{loadTexture:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))});
  const near=street.start,far={x:900,z:100},paint=street.group.getObjectByName('house-atlas').material;
  const texture=new Texture();
  let releases=0;
  texture.addEventListener('dispose',()=>releases++);
  street.update(near);street.update(near);await tick();
  assert.equal(pending.length,1);
  street.update(far);pending[0].resolve(texture);await tick();
  assert.equal(releases,1);assert.equal(paint.map,null);
  street.update(near);await tick();pending[1].resolve(texture);await tick();
  street.update({x:model.anchor[0]+75,z:model.anchor[1]});
  assert.equal(paint.map,texture);
  street.update(far);assert.equal(releases,2);assert.equal(street.group.visible,false);
  t.mock.method(console,'warn',()=>{});
  street.update(near);await tick();pending[2].reject(Error('offline'));await tick();street.update(near);
  assert.equal(street.snapshot().state,'fallback');assert.ok(paint.vertexColors);
  assert.equal(pending.length,3);
});

test('depth masks are deterministic, respect observed houses, and fail closed on stale tiles',()=>{
  const street=createStreet(sample(),model,manifest,{});
  let detailed=0,expanded=0;
  for(const file of new Set(manifest.rows.map(r=>r.tile))){
    const parts=tileParts(file);
    assert.equal(partKey(parts),manifest.tiles[file].key);
    const stale=structuredClone(parts);stale[0].id+='-stale';
    prepareFrontages({file},stale,street);
    assert.ok(stale.every(p=>!p.streetDepth));
    prepareFrontages({file},parts,street);
    for(const p of parts){
      const row=street.byId.get(p.id);
      if(row?.mode!=='procedural'){assert.equal(p.streetDepth,undefined);continue;}
      const boxes=streetBoxes(p);
      assert.ok(boxes.length>8);detailed++;
      assert.deepEqual(boxes,streetBoxes(p));
      const [x,z,,nx,nz]=row.front;
      for(const b of boxes) {
        const depth=(b.x-x)*nx+(b.z-z)*nz;
        assert.ok(depth+b.depth/2<=row.depth+.002);
      }
    }
    const all=tileParts(file);
    prepareFrontages({file},all,{...street,expand:true});
    expanded+=all.filter(p=>p.streetDepth).length;
    assert.ok(all.every(p=>!(p.features?.length||p.provenance?.appearance==='photo')||!p.streetDepth));
  }
  assert.equal(detailed,8);assert.ok(expanded>detailed);
});

test('clearance rejects party walls and clips overhangs before a road',()=>{
  const front=[0,0,0,0,1,5], empty={at:()=>null};
  assert.equal(clearance(front,empty,empty),1);
  assert.equal(clearance(front,{at:()=>true},empty),0);
  assert.equal(clearance(front,empty,{at:(x,z)=>x>1&&z>=.6}),.5);
});

test('the street ships without raw or gated source assets',()=>{
  for(const rel of ['cities/laphu/furniture.json','data/raw/cache.jpg','cities/.laphu.previous/city.pack','branding/bind-logo.svg','media/worldhood-tour.mp4'])
    assert.equal(shouldShipPublic(rel),false);
  assert.equal(shouldShipPublic('cities/laphu/house-poc/street.json'),true);
});
