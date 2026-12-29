import * as THREE from 'three';
import earcut from 'earcut';
import {bounds} from './geo.js';

export function buildHousePhotoMesh(model, atlas) {
  const group = new THREE.Group();
  group.name = 'La Phu / reconstructed house';
  const material = new THREE.MeshBasicMaterial({map: atlas, toneMapped: false, alphaTest: .48, side: THREE.DoubleSide});
  for (const patch of model.patches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(patch.xyz.flat(), 3));
    const uv = patch.uv.flatMap(([u, v]) => [u, 1 - v]);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(earcut(uv));
    geometry.computeBoundingSphere();
    const surface = new THREE.Mesh(geometry, material);
    surface.name = patch.name;
    surface.userData.photo = patch.photo;
    surface.userData.geometryEvidence = patch.confidence;
    group.add(surface);
  }
  return group;
}

export async function loadHousePoc(json, url, file) {
  const model = await json(url(file));
  if (model.schemaVersion !== 1 || !model.patches?.length) throw Error('The house PoC model is missing its photo surfaces.');
  const folder = file.split('/').slice(0, -1).join('/');
  const atlas = await new THREE.TextureLoader().loadAsync(url(folder + '/' + model.atlas));
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  const ring = [...model.collision, model.collision[0]];
  const rings = [ring], id = 'laphu-house-poc';
  const [x, z] = [model.spawn.x, model.spawn.z], [cx, cy, cz] = model.spawn.target;
  const start = {id, name:model.name, district:'La Phù', street:'', x, z,
    heading: Math.atan2(x - cx, z - cz), pitch: Math.atan2(cy - 1.66, Math.hypot(cx - x, cz - z))};
  const building = {id, name:model.name, rings, bbox:bounds(rings),
    height:Math.max(...model.patches.flatMap(p => p.xyz.map(v => v[1])))};
  return {group:buildHousePhotoMesh(model,atlas), start, building, model};
}
