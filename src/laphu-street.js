import * as THREE from 'three';
import {pointInPolygon} from './geo.js';
import {buildHousePhotoMesh, housePlacement} from './house-poc.js';

// Preserve city coordinates, UV seams and triangle order. Group by material so the
// full photo reconstruction takes two draws, even with the atlas unloaded.
export function streetMesh(model,fit) {
  const source=buildHousePhotoMesh(model,null);
  const group=new THREE.Group(), materials=new Set();
  group.name='Ngõ 311';
  const paint={position:[],uv:[],color:[]}, solid={position:[],color:[]};
  const palette={tree:'#46603a',gate:'#90483b',awning:'#576865',balcony:'#dac8ae'};
  source.traverse(mesh=>{
    if (!mesh.isMesh) return;
    materials.add(mesh.material);
    const g=mesh.geometry, {position,uv}=g.attributes;
    const target=mesh.material.name==='house-atlas'?paint:solid;
    const tint=target===paint ? new THREE.Color(palette[mesh.userData.partGroup]||'#d4c4a6') : mesh.material.color;
    // The village already supplies the ground and road surface.
    if (mesh.userData.partGroup!=='context') for (const i of g.index.array) {
      target.position.push(position.getX(i),position.getY(i),position.getZ(i));
      target.color.push(tint.r,tint.g,tint.b);
      if(target===paint) target.uv.push(uv.getX(i),uv.getY(i));
    }
    g.dispose();
  });
  for(const material of materials) material.dispose();
  // Procedural trunk and branches use the solid batch, never the source photos.
  const bark=new THREE.Color('#624c39');
  for(const [a,b,r0,r1] of fit.tree){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b);
    const axis=end.clone().sub(start);
    const branch=new THREE.CylinderGeometry(r1,r0,axis.length(),8);
    branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()));
    branch.translate(...start.lerp(end,.5).toArray());
    const p=branch.attributes.position;
    for(const i of branch.index.array) {
      solid.position.push(p.getX(i),p.getY(i),p.getZ(i));
      solid.color.push(bark.r,bark.g,bark.b);
    }
    branch.dispose();
  }
  for(const bucket of [paint,solid]) {
    if (!bucket.position.length) continue;
    const geometry=new THREE.BufferGeometry();
    for(const [key,array] of Object.entries(bucket))
      geometry.setAttribute(key,new THREE.Float32BufferAttribute(array,key==='uv'?2:3));
    const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false,alphaTest:bucket===paint ? .48 : 0});
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=bucket===paint?'house-atlas':'house-solid';
    group.add(mesh);
  }
  return group;
}

export function createStreet(data,model,manifest,{expand=false,loadTexture}={}) {
  const id=manifest.modelId, index=data.buildings.findIndex(b=>b.id===id);
  const byId=new Map(manifest.rows.map(r=>[r.id,r]));
  const row=byId.get(id), original=data.buildings[index];
  if(manifest.schemaVersion!==1 || !manifest.tiles || row?.mode!=='photo-model' ||
     !original || original.overtureId!==model.overture.id || original.bbox.join()!==row.bbox.join() ||
     !model.patches?.length || !model.collision?.length || !model.sources?.length)
    throw Error('Stale Ngõ 311 survey or model');
  const fit=manifest.fit;
  if (model.anchor.join()!==fit?.anchor?.join() || !(fit.collision?.length>=4) || !Array.isArray(fit.tree))
    throw Error('Missing or stale street placement');
  const {start,building}=housePlacement({...model,collision:fit.collision});
  Object.assign(start,{id:'ngo-311',name:'Ngõ 311 · Nhà trụ đỏ',street:manifest.street});
  const group=streetMesh(model,fit);
  const paint=group.getObjectByName('house-atlas').material;
  const [x,z]=model.anchor;
  let state='far',generation=0;
  function use(texture) {
    paint.map?.dispose();
    paint.map=texture;
    paint.vertexColors=!texture;
    paint.needsUpdate=true;
  }
  function update(focus) {
    const distance=Math.hypot(focus.x-x,focus.z-z);
    group.visible=distance<550;
    if(distance>85 && state!=='far') {
      generation++;
      if(paint.map) use(null);
      state='far';
    }
    if(distance>65 || state!=='far') return;
    state='loading';
    const ticket=++generation;
    Promise.resolve().then(loadTexture).then(texture=>{
      if(ticket!==generation) return texture.dispose();
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.anisotropy=4;
      use(texture);
      state='ready';
    }).catch(error=>{
      if(ticket!==generation) return;
      state='fallback';
      console.warn('Ngõ 311 atlas unavailable',error);
    });
  }
  // Only commit after validation. The same ring must reach walking, vehicles and camera.
  const c=data.collision;
  if(c?.replaced?.includes(id)) data.collision={...c,replaced:c.replaced.filter(v=>v!==id),
    buildings:c.buildings.filter(b=>b.id!==id)};
  data.buildings[index]={...original,...building,id};
  data.landmarks.push(start);
  // Some triangulated posts coincide with the reconstructed gate or sit inside walls.
  const keepFurniture=({x:px,z:pz})=>Math.hypot(px-x,pz-z)>1.9 && !pointInPolygon(px,pz,building.rings);
  return {model,manifest,byId,start,expand,group,update,keepFurniture,
    snapshot:()=>({id,state,visible:group.visible,draws:group.children.length,expand,
      rows:byId.size,procedural:manifest.rows.filter(r=>r.mode==='procedural').length})};
}
