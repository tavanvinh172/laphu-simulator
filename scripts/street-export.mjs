// Optional offline tool. Use Lemo's installed validator without making the game depend on it.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {streetMesh} from '../src/laphu-street.js';

const root=path.resolve(process.env.LEMO_ROOT||'../lemo-opuscar');
const modulePath='framework/lemo-animation/integrations/environment/import.mjs';
const entry=path.join(root,modulePath);
if(!fs.existsSync(entry))throw Error('Set LEMO_ROOT to a local lemo-opuscar checkout with the environment dependencies installed.');
const {checkGLB}=await import(pathToFileURL(entry));
const {Document,NodeIO}=createRequire(entry)('@gltf-transform/core');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const src='public/cities/laphu/house-poc',out='test-results/laphu-street';
const raw=fs.readFileSync(src+'/house.json'),model=JSON.parse(raw);
const atlas=fs.readFileSync(path.join(src,model.atlas));
const manifest=JSON.parse(fs.readFileSync(src+'/street.json'));
assert.equal(sha(raw),manifest.modelSha256,'Rebuild the street before exporting');
assert.equal(sha(atlas),manifest.atlasSha256,'Rebuild the street before exporting');
const source=streetMesh(model,manifest.fit);
const doc=new Document(), buffer=doc.createBuffer(), scene=doc.createScene('La Phù');
doc.getRoot().setDefaultScene(scene);
const sources=model.sources.map(({author,id,captured})=>({author,id,captured,url:'https://www.mapillary.com/app/?pKey='+id}));
const provenance={sources,textureLicense:'https://creativecommons.org/licenses/by-sa/4.0/',
  changes:'Rectified and combined into a masked photo atlas',modelId:manifest.modelId,
  placement:'Provisional. La Phu local metres, Y up, ground at Y=0',anchor:model.anchor,collision:manifest.fit.collision,fit:manifest.fit.basis};
const mesh=doc.createMesh(model.name).setExtras(provenance);
scene.addChild(doc.createNode(model.name).setMesh(mesh));
const texture=doc.createTexture('Mapillary CC BY-SA 4.0').setImage(new Uint8Array(atlas)).setMimeType('image/png');
for(const child of source.children) {
  const {geometry,name}=child;
  geometry.computeVertexNormals();
  const {position,normal,uv,color}=geometry.attributes;
  const material=doc.createMaterial(name).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true);
  const prim=doc.createPrimitive().setMaterial(material);
  const attribute=(key,data,type='VEC3')=>prim.setAttribute(key,doc.createAccessor().setType(type).setArray(data).setBuffer(buffer));
  attribute('POSITION',position.array);
  attribute('NORMAL',normal.array);
  if(uv){
    material.setBaseColorTexture(texture).setAlphaMode('MASK').setAlphaCutoff(.48);
    attribute('TEXCOORD_0',uv.array.map((v,i)=>i%2?1-v:v),'VEC2');
  }else attribute('COLOR_0',color.array);
  mesh.addPrimitive(prim);
}
const bytes=await new NodeIO().writeBinary(doc);
const {doc:checked,report}=await checkGLB(bytes);
const prims=checked.getRoot().listMeshes()[0].listPrimitives();
assert.equal(prims.length,source.children.length);
assert.equal(sha(checked.getRoot().listTextures()[0].getImage()),sha(atlas));
for(const [i,p] of prims.entries()){
  const {position,uv,color}=source.children[i].geometry.attributes;
  assert.deepEqual(p.getAttribute('POSITION').getArray(),position.array);
  if(uv){
    assert.equal(p.getMaterial().getAlphaMode(),'MASK');
    assert.deepEqual(p.getAttribute('TEXCOORD_0').getArray(),uv.array.map((v,i)=>i%2?1-v:v));
  }else assert.deepEqual(p.getAttribute('COLOR_0').getArray(),color.array);
}
let revision=null;
try{revision=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}
const result={...provenance,lemo:{revision,modulePath,sha256:sha(fs.readFileSync(entry)),function:'checkGLB'},
  sha256:sha(bytes),atlasSha256:sha(atlas),modelSha256:sha(raw),bytes:bytes.length,
  triangles:prims.reduce((n,p)=>n+p.getAttribute('POSITION').getCount()/3,0),issues:report.issues};
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(out+'/house.glb',bytes);
fs.writeFileSync(out+'/house.glb.json',JSON.stringify(result,null,2));
console.log(out+'/house.glb',result.bytes,'bytes',result.triangles,'triangles',report.issues.numErrors,'errors',report.issues.numWarnings,'warnings');
