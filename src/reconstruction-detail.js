import {streetBoxes} from './laphu-frontage.js';
import * as THREE from 'three';

const defaults = {window: '#52646a', door: '#565a56', balcony: '#8b8980', sign: '#424c4d'};
const trim = '#c6c0b5';

function boxesFor(part, f) {
  const base = (part.base ?? 0) + f.y;
  const box = (w, h, depth, y, distance, color, glazed = false) => ({
    x: f.x + f.n[0] * distance, y: base + y, z: f.z + f.n[1] * distance,
    yaw: f.yaw, w, h, depth, color, glazed
  });
  const color = f.color || defaults[f.type];
  if (f.type === 'balcony') return [
    box(f.w, .15, .66, .02, .28, '#a8a49c'),
    box(f.w, Math.min(.82, f.h), .055, Math.min(.82, f.h) / 2 + .10, .57, color, true),
    box(f.w, .065, .075, Math.min(.82, f.h) + .12, .57, trim)
  ];
  if (f.type === 'sign') return [box(f.w, f.h, .05, f.h / 2, .065, color)];
  return [
    box(f.w + .08, f.h + .06, .07, f.h / 2, .035, trim),
    box(f.w, f.h, .035, f.h / 2, .075, color, f.type === 'window'),
    ...(f.w > .85 ? [box(.028, f.h, .027, f.h / 2, .105, trim)] : [])
  ];
}

function atlasSigns(signs) {
  if (!signs.length) return null;
  const canvas = document.createElement('canvas');
  const width = 256, height = 64, columns = Math.min(4, signs.length), rows = Math.ceil(signs.length / columns);
  canvas.width = columns * width; canvas.height = rows * height;
  const ctx = canvas.getContext('2d'), positions = [], uvs = [];
  ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [i, {part, f}] of signs.entries()) {
    const px = i % columns * width, py = Math.floor(i / columns) * height;
    ctx.fillStyle = f.color || defaults.sign; ctx.fillRect(px, py, width, height);
    ctx.fillStyle = '#f7f5eb'; ctx.fillText(f.text, px + width / 2, py + height / 2, width - 16);
    const dx = Math.cos(f.yaw), dz = -Math.sin(f.yaw), facing = f.n[0] * Math.sin(f.yaw) + f.n[1] * Math.cos(f.yaw);
    const x = f.x + f.n[0] * .103, z = f.z + f.n[1] * .103, y = (part.base ?? 0) + f.y;
    for (const [u, v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
      const s = (u - .5) * f.w * Math.sign(facing || 1);
      positions.push(x + s * dx, y + v * f.h, z + s * dz);
      uvs.push((px + 1 + (width - 2) * u) / canvas.width, 1 - (py + 1 + (height - 2) * (1 - v)) / canvas.height);
    }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({map: texture, roughness: .85, side: THREE.DoubleSide}));
  mesh.name = 'Photo-inferred shop signs';
  return {mesh, texture};
}

function estimatedOpenings(frontage) {
  if (!frontage) return [];
  const [x, z, yaw, nx, nz, length, height, levels] = frontage;
  const result = [{type: 'door', x, z, yaw, n: [nx, nz], y: .12, w: Math.min(2, length * .42), h: Math.min(2.4, height * .7)}];
  const columns = Math.min(7, Math.max(1, Math.floor(length / 2.75))), rowHeight = height / levels;
  for (let row = 1; row < levels; row++) for (let col = 0; col < columns; col++) {
    const along = ((col + .5) / columns - .5) * length;
    result.push({type: 'window', x: x + Math.cos(yaw) * along, z: z - Math.sin(yaw) * along,
      yaw, n: [nx, nz], y: row * rowHeight + rowHeight * .25, w: Math.min(1.45, length / columns * .55), h: rowHeight * .48});
  }
  return result;
}

export function buildReconstructionDetails(parts) {
  const painted = [], glazed = [], signs = [];
  for (const part of parts) {
    const street = part.streetDepth && !part.features?.length ? streetBoxes(part) : [];
    if (street.length) {
      for (const box of street) (box.glazed ? glazed : painted).push(box);
      continue;
    }
    for (const feature of part.features || estimatedOpenings(part.frontage)) {
      for (const box of boxesFor(part, feature)) (box.glazed ? glazed : painted).push(box);
      if (feature.type === 'sign' && feature.text && signs.length < 96) signs.push({part, f: feature});
    }
  }
  const matrix = new THREE.Object3D();
  const meshes = [painted, glazed].flatMap((boxes, i) => {
    if (!boxes.length) return [];
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({roughness: i ? .32 : .82, metalness: i ? .15 : .03}), boxes.length);
    mesh.name = i ? 'Instanced facade glazing' : 'Instanced facade details';
    for (const [j, b] of boxes.entries()) {
      matrix.position.set(b.x, b.y, b.z); matrix.rotation.set(b.pitch || 0, b.yaw, 0, 'YXZ'); matrix.scale.set(b.w, b.h, b.depth);
      matrix.updateMatrix(); mesh.setMatrixAt(j, matrix.matrix); mesh.setColorAt(j, new THREE.Color(b.color));
    }
    mesh.computeBoundingBox(); mesh.computeBoundingSphere(); mesh.receiveShadow = true;
    mesh.userData.box = mesh.boundingBox;
    return [mesh];
  });
  const atlas = atlasSigns(signs);
  if (atlas) {
    atlas.mesh.userData.box = atlas.mesh.geometry.boundingBox;
    meshes.push(atlas.mesh);
  }
  for (const mesh of meshes) mesh.userData.facadeDistance = true;
  return {meshes, textures: atlas ? [['facade-signs', atlas.texture]] : [], instances: painted.length + glazed.length};
}
