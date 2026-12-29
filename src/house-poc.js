import * as THREE from 'three';
import earcut from 'earcut';
import {bounds} from './geo.js';

function meshFromPatch(patch, material) {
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
  surface.userData.partGroup = patch.group || 'walls';
  surface.userData.basis = patch.basis || null;
  surface.userData.neutral = !!patch.neutral;
  return surface;
}

function meshFromPart(part, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.xyz.flat(), 3));
  if (part.uv?.length) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv.flatMap(([u, v]) => [u, 1 - v]), 2));
  geometry.setIndex(part.indices);
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = part.name;
  mesh.userData.partGroup = part.group;
  mesh.userData.part = part.op;
  mesh.userData.basis = part.basis;
  mesh.userData.neutral = !!part.neutral;
  return mesh;
}

export function buildHousePhotoMesh(model, atlas) {
  const group = new THREE.Group();
  group.name = 'La Phu / reconstructed house';
  const atlasMaterial = new THREE.MeshBasicMaterial({map: atlas, toneMapped: false, alphaTest: .48, side: THREE.DoubleSide});
  atlasMaterial.name = 'house-atlas';
  const materialFor = key => {
    if (!key || key === 'atlas') return atlasMaterial;
    if (model.materials?.[key]?.color && !model.materials[key].atlasTile) {
      return new THREE.MeshBasicMaterial({color: new THREE.Color(model.materials[key].color), toneMapped: false, side: THREE.DoubleSide});
    }
    return atlasMaterial;
  };
  const buckets = new Map();
  const bucket = name => {
    if (!buckets.has(name)) {
      const g = new THREE.Group();
      g.name = 'house-' + name;
      buckets.set(name, g);
      group.add(g);
    }
    return buckets.get(name);
  };
  if (model.schemaVersion === 1) {
    for (const patch of model.patches) group.add(meshFromPatch(patch, atlasMaterial));
    return group;
  }
  for (const patch of model.patches) bucket(patch.group || 'walls').add(meshFromPatch(patch, materialFor(patch.material)));
  for (const part of model.parts || []) bucket(part.group || 'parts').add(meshFromPart(part, materialFor(part.material)));
  return group;
}

export async function loadHousePoc(json, url, file) {
  const model = await json(url(file));
  if (![1, 2].includes(model.schemaVersion) || !model.patches?.length) throw Error('The house PoC model is missing its photo surfaces.');
  const folder = file.split('/').slice(0, -1).join('/');
  const atlas = await new THREE.TextureLoader().loadAsync(url(folder + '/' + model.atlas));
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  return {group:buildHousePhotoMesh(model,atlas), ...housePlacement(model), model};
}

export function housePlacement(model) {
  const ring = [...model.collision];
  if (ring.at(-1)[0]!==ring[0][0] || ring.at(-1)[1]!==ring[0][1]) ring.push(ring[0]);
  const rings = [ring], id = 'laphu-house-poc';
  const [x, z] = [model.spawn.x, model.spawn.z], [cx, cy, cz] = model.spawn.target;
  const start = {id, name:model.name, district:'La Phù', street:'', x, z,
    heading: Math.atan2(x - cx, z - cz), pitch: Math.atan2(cy - 1.66, Math.hypot(cx - x, cz - z))};
  const building = {id, name:model.name, rings, bbox:bounds(rings),
    height:Math.max(...model.patches.flatMap(p => p.xyz.map(v => v[1])), ...(model.parts || []).flatMap(p => p.xyz.map(v => v[1])))};
  return {start, building};
}