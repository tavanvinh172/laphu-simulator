import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Mobility} from '../src/mobility.js';
import {SpatialIndex} from '../src/geo.js';
import {overtureFootprints} from '../scripts/overture-buildings.mjs';
import {fuseFacades, matchFacade} from '../scripts/reconstruction-matching.mjs';
import {buildingMesh, facadeInstances, outlineProfile} from '../scripts/reconstruction-buildings.mjs';
import {analyzeView, validateVision} from '../scripts/reconstruction-vision.mjs';
import {encodeReconstructionTile, decodeReconstructionTile} from '../src/reconstruction-tile.js';

const ring = ([x0,z0,x1,z1]) => [[x0,z0],[x1,z0],[x1,z1],[x0,z1],[x0,z0]];
const building = (id, bbox, other={}) => ({id,bbox,rings:[ring(bbox)],kind:'house',height:7,footprintSource:'osm',heightSource:'estimated',...other});
const feature = (id, bbox) => ({id,properties:{sources:[{dataset:'Google Open Buildings',confidence:.84}]},geometry:{type:'Polygon',coordinates:[ring(bbox)]}});
const clip = [ring([-200,-200,200,200])];

test('Overture adds nearby distinct houses and retains the original OSM footprint', () => {
  const existing = [building('osm-1',[0,0,8,8])];
  const collection = {type:'FeatureCollection',features:[
    feature('duplicate',[.2,.2,7.8,7.8]),feature('next-door',[7.5,0,16,8]),feature('within-overture',[7.6,.15,16,8]),
    feature('outside',[230,230,240,240])
  ]};
  const result = overtureFootprints(collection,{project:(x,z)=>[x,z],clip,existing});
  assert.equal(result.duplicates,2);
  assert.deepEqual(existing[0].overtureAliases,['duplicate']);
  assert.equal(result.buildings[0].overtureId,'next-door');
  assert.equal(result.buildings[0].confidence,.84);
  assert.equal(result.buildings.length,1);
});

const view = {id:'501-0',imageId:'501',xy:[0,0],heading:0,hfov:86,width:896,height:672,eyeHeight:2.3,pose:'mapillary-sfm',captured:'2025-03-01'};
const facade = {box:{left:.35,top:.25,right:.65,bottom:.72},confidence:.95,
  roof:'gabled',wallColor:'#a9babb',levels:2,elements:[{type:'door',box:{left:.46,top:.50,right:.55,bottom:.67}}]};

test('rays choose a foreground facade and reject a detection split across two houses', () => {
  const near = building('near',[-5,-11,5,-6]), far = building('far',[-5,-21,5,-16]);
  const hit = matchFacade(view,facade,[far,near]);
  assert.equal(hit.building,near);
  assert.ok(hit.confidence > .7);
  const left = building('left',[-8,-11,0,-6]), right = building('right',[0,-11,8,-6]);
  assert.equal(matchFacade(view,facade,[left,right]),null);
});

test('photo matches preserve geometry sources and map openings onto the actual wall edge', () => {
  const near = building('near',[-5,-11,5,-6],{heightSource:'osm-height',overtureAliases:['gers-1']});
  const result = fuseFacades([near],[{view,facades:[facade],observer:'test'}]);
  assert.equal(result.matches[0].overtureId,'gers-1');
  const evidence = result.byBuilding.get(near);
  assert.deepEqual(evidence.fields.levels.photos,['501']);
  const profile = outlineProfile(near,evidence);
  const [door] = facadeInstances(near,profile,evidence);
  assert.equal(profile.wallHeight,7);
  assert.equal(profile.fieldsFrom.levels,'photo');
  assert.equal(profile.heightSource,'osm-height');
  assert.equal(door.z,-6);
  assert.ok(door.n[1] > .9);
});

test('geometry adds an upward pitched roof and preserves finite coordinates after pack round trip', () => {
  const house = building('b',[-3,-12,3,-4],{rings:[ring([-3,-12,3,-4]),ring([-1,-9,1,-7])]});
  const profile = outlineProfile(house,{fields:{roof:{value:'gabled'}}});
  const mesh = buildingMesh(house,profile);
  assert.equal(mesh.roof,'gabled');
  assert.ok(mesh.height > profile.wallHeight);
  assert.ok(mesh.verts.every(Number.isFinite));
  assert.ok(mesh.verts.length > 100);
  const parts = [{id:house.id,start:0,count:mesh.verts.length/5,provenance:{footprint:'osm',appearance:'estimated'}}];
  const vertices = Float32Array.from(mesh.verts), bytes = encodeReconstructionTile(parts,vertices);
  assert.deepEqual(decodeReconstructionTile(bytes.buffer),{parts,array:vertices});
  assert.throws(()=>decodeReconstructionTile(bytes.buffer.slice(0,9)),/length/);
});

test('Vision validation rejects invalid regions and strips unrequested private text and invalid attributes', () => {
  const result = validateVision({facades:[
    {...facade,levels:200,wallColor:'aaa',elements:[{type:'door',box:facade.box,text:'ignored'}]},
    {...facade,box:{left:-1,top:0,right:.8,bottom:.8}}
  ]});
  assert.equal(result.length,1);
  assert.equal(result[0].wallColor,null);
  assert.equal(result[0].levels,null);
  assert.equal(result[0].elements[0].text,'');
});

test('Vision submits a strict image response request and reuses it by content without a key', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'laphu-vision-'));
  const file=path.join(dir,'view.jpg');
  fs.writeFileSync(file,Buffer.from([255,216,255,217]));
  try {
    const fetch=t.mock.method(globalThis,'fetch',async (url,options)=>{
      assert.equal(url,'https://api.openai.com/v1/responses');
      const body=JSON.parse(options.body);
      assert.equal(body.text.format.strict,true);
      assert.equal(body.store,false);
      assert.equal(body.input[0].content[0].type,'input_image');
      assert.match(body.input[0].content[0].image_url,/^data:image\/jpeg;base64,/);
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({facades:[facade]})}]}]});
    });
    const result=await analyzeView(file,{dir,key:'test-placeholder',model:'test-model'});
    assert.equal(result.observer,'openai:test-model');
    assert.equal(result.facades[0].levels,2);
    assert.deepEqual(await analyzeView(file,{dir,model:'test-model'}),result);
    assert.equal(fetch.mock.callCount(),1);
  } finally {
    fs.rmSync(dir,{recursive:true,force:true});
  }
});

test('dense-city traffic waits after failed spawns and keeps the retry budget during warmup', t => {
  const graph=()=>({nodes:[],edges:[]});
  const index=()=>new SpatialIndex([]);
  const sim=new Mobility({roads:graph(),walks:graph(),signals:[]},
    {buildings:index(),roads:index(),pavement:index()},
    {cars:1,people:2,spawnBudget:1,spawnAttempts:2,spawnRetrySeconds:1});
  const player={x:0,z:0,heading:0};
  sim.reset(player);
  assert.equal(sim.cars[0].retryAt,1);
  const check=t.mock.method(sim,'spawn');
  sim.step(.1,player);
  assert.equal(check.mock.callCount(),0);
  sim.step(1.2,player);
  assert.equal(check.mock.callCount(),1);
});
