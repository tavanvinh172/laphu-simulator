import earcut from 'earcut';
import polygonClipping from 'polygon-clipping';
import {pointInPolygon, segmentDistance} from '../src/geo.js';
import {inBounds} from './overture-buildings.mjs';
import {polygonArea} from './city-footprints.mjs';
import {hexColor} from './reconstruction-vision.mjs';

const WALLS = ['#c1b9a9', '#e4ddc9', '#a8a398', '#cfc5ad', '#d5d4ca', '#d3c0ac', '#beb9ad', '#babdaa', '#dad3c7', '#ccba9c'];
const ROOFS = ['#626668', '#8d6054', '#827e74', '#616c72', '#90897e', '#707e7a', '#795b50', '#8b8980'];
const MATERIAL_COLOR = {brick: '#a06551', glass: '#697e86', metal: '#727b7e', stone: '#a9a49a', timber: '#876f55', concrete: '#b3afa6', tile: '#a97664'};
const NAMED_COLORS = {white: '#e3dfd5', grey: '#8a8a85', gray: '#8a8a85', red: '#9d493b', brown: '#8e6852',
  blue: '#43647b', green: '#5d7666', black: '#343634', beige: '#c7b79b', silver: '#a9aaa5', yellow: '#d8c581'};
const color = value => hexColor(value) || NAMED_COLORS[String(value).toLowerCase()] || null;
const shape = value => ['flat', 'gabled', 'hipped', 'shed'].includes(value) ? value : null;
const rgb = hex => [1, 3, 5].map(i => +(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4));
const seedFor = id => [...String(id)].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const round = v => +v.toFixed(2);

export function outlineProfile(building, evidence) {
  const seed = seedFor(building.id), mapped = building.mapped || {}, fields = evidence?.fields || {};
  const industrial = /warehouse|industrial|manufacture|factory/.test(building.kind);
  const small = /garage|shed|hut|kiosk/.test(building.kind) || polygonArea(building.rings) < 21;
  const levels = fields.levels?.value ?? mapped.levels ?? Math.max(1, Math.round(building.height / 3.25));
  const mappedHeight = building.heightSource?.endsWith('-height');
  const wallHeight = !mappedHeight && fields.levels ? Math.min(80, Math.max(3, levels * 3.25 + .2)) : building.height;
  const material = fields.material?.value || building.material || 'render';
  const roofMaterial = fields.roofMaterial?.value || mapped.roofMaterial || 'estimated';
  const wall = fields.wallColor?.value || color(mapped.wallColor) || MATERIAL_COLOR[material] || WALLS[seed % WALLS.length];
  const roofColor = fields.roofColor?.value || color(mapped.roofColor) || MATERIAL_COLOR[roofMaterial] || ROOFS[(seed >>> 16) % ROOFS.length];
  const defaultShape = industrial ? 'shed' : small ? 'flat' : seed % 10 < 5 ? 'flat' : seed % 10 < 9 ? 'gabled' : 'hipped';
  const roof = fields.roof?.value || shape(mapped.roof) || defaultShape;
  const fieldsFrom = {};
  for (const [name, tag] of Object.entries({wallColor: color(mapped.wallColor), roofColor: color(mapped.roofColor),
    roof: shape(mapped.roof), levels: mapped.levels, material: building.material, roofMaterial: mapped.roofMaterial})) {
    fieldsFrom[name] = fields[name] ? 'photo' : tag ? building.footprintSource : 'estimated';
  }
  return {wallHeight, color: rgb(wall), roofColor: rgb(roofColor), roof, material, roofMaterial, levels,
    heightSource: !mappedHeight && fields.levels ? 'photo-levels-estimated-metres' : building.heightSource || 'estimated',
    fieldsFrom};
}

const areaSign = ring => ring.slice(1).reduce((sum, point, i) => sum + ring[i][0] * point[1] - point[0] * ring[i][1], 0);

function roofPlan(rings, desired, height) {
  if (desired === 'flat' || polygonArea(rings) < 12) return null;
  const ring = rings[0];
  const edges = ring.slice(1).map((b, i) => [b[0] - ring[i][0], b[1] - ring[i][1]]);
  edges.sort((a, b) => Math.hypot(...b) - Math.hypot(...a));
  const length = Math.hypot(...edges[0]);
  if (length < 1) return null;
  const [x, z] = edges[0].map(n => n / length), [ox, oz] = ring[0];
  const toRoof = ([a, b]) => [(a - ox) * x + (b - oz) * z, -(a - ox) * z + (b - oz) * x];
  const fromRoof = ([a, b]) => [ox + a * x - b * z, oz + a * z + b * x];
  const local = rings.map(r => r.map(toRoof));
  const [us, vs] = [0, 1].map(i => local[0].map(p => p[i]));
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const width = v1 - v0, long = u1 - u0;
  if (width < 1.5) return null;
  const middle = (v0 + v1) / 2, rise = Math.min(2.8, height * .27, width * (desired === 'shed' ? .15 : .23));
  const rect = (a, b) => [[[u0 - 1, a], [u1 + 1, a], [u1 + 1, b], [u0 - 1, b], [u0 - 1, a]]];
  const at = p => {
    const [, v] = toRoof(p);
    return desired === 'shed' ? rise * (v - v0) / width : Math.max(0, rise * (1 - 2 * Math.abs(v - middle) / width));
  };
  const profile = (a, b) => {
    const v = toRoof(a)[1], end = toRoof(b)[1], t = (middle - v) / (end - v);
    return desired !== 'shed' && t > 1e-6 && t < 1 - 1e-6
      ? [a, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], b] : [a, b];
  };
  if (desired === 'hipped' && rings.length === 1 && ring.length === 5 && polygonArea(rings) / (width * long) > .998) {
    const inset = Math.min(long / 2 - .02, width / 2);
    const points = [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0 + inset, middle], [u1 - inset, middle]].map(fromRoof);
    return {kind: 'hipped', rise, at: () => 0, profile: (a, b) => [a, b],
      hip: [[0, 1, 5], [0, 5, 4], [1, 2, 5], [2, 3, 4], [2, 4, 5], [3, 0, 4]]
        .map(face => face.map(i => [...points[i], i >= 4 ? rise : 0]))};
  }
  const polys = desired === 'shed' ? [rings] : [rect(v0 - 1, middle), rect(middle, v1 + 1)]
    .flatMap(clip => polygonClipping.intersection(local, clip).map(poly => poly.map(r => r.map(fromRoof))));
  return {kind: desired === 'shed' ? 'shed' : 'gabled', rise, at, profile, polys};
}

export function buildingMesh(building, profile) {
  const rings = building.rings.map((r, i) => (i === 0) === (areaSign(r) > 0) ? [...r].reverse() : r);
  const h = profile.wallHeight, top = h + .12;
  const plan = roofPlan(rings, profile.roof, h);
  const roofAt = plan?.at || (() => 0);
  const verts = [];
  for (const ring of rings) {
    let s = 0;
    for (let i = 1; i < ring.length; i++) {
      const row = plan?.profile(ring[i - 1], ring[i]) || [ring[i - 1], ring[i]];
      for (let j = 1; j < row.length; j++) {
        const a = row[j - 1], b = row[j], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < .01) continue;
        const ya = top + roofAt(a), yb = top + roofAt(b);
        const bottomA = [a[0], .12, a[1], s / 4, 0], bottomB = [b[0], .12, b[1], (s + len) / 4, 0];
        const topA = [a[0], ya, a[1], s / 4, ya / 4], topB = [b[0], yb, b[1], (s + len) / 4, yb / 4];
        verts.push(...bottomA, ...bottomB, ...topB, ...bottomA, ...topB, ...topA);
        s += len;
      }
    }
  }
  const addRoof = ([a, b, c]) => {
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) [b, c] = [c, b];
    for (const p of [a, b, c]) verts.push(p[0], top + (p[2] ?? roofAt(p)), p[1], p[0] / 8, p[1] / 8);
  };
  if (plan?.hip) for (const face of plan.hip) addRoof(face);
  else for (const poly of plan?.polys || [rings]) {
    const flat = [], holes = [];
    poly.forEach((r, i) => {if (i) holes.push(flat.length / 2); for (const p of r.slice(0, -1)) flat.push(...p);});
    const tri = earcut(flat, holes, 2);
    for (let i = 0; i < tri.length; i += 3) addRoof([tri[i], tri[i + 1], tri[i + 2]].map(j => [flat[j * 2], flat[j * 2 + 1]]));
  }
  return {verts, height: h + (plan?.rise || 0), roof: plan?.kind || 'flat'};
}

export function facadeInstances(building, profile, evidence) {
  const ring = building.rings[0];
  return (evidence?.faces || []).flatMap(({edge, elements}) => {
    const a = ring[edge - 1], b = ring[edge], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    const tx = dx / length, tz = dz / length;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const flip = pointInPolygon(mx - tz * .1, mz + tx * .1, building.rings) ? -1 : 1;
    const yaw = Math.atan2(-tz, tx);
    return elements.flatMap(e => {
      const w = Math.min(e.w, 2 * length * Math.min(e.s, 1 - e.s)), y = e.type === 'door' && e.y < 1.1 ? .12 : e.y;
      const h = Math.min(e.h, profile.wallHeight - y - .12);
      if (w < .18 || h < .16) return [];
      const x = a[0] + dx * e.s, z = a[1] + dz * e.s;
      return [{type: e.type, x: round(x), z: round(z), y: round(y), w: round(w), h: round(h),
        yaw: round(yaw), n: [round(-tz * flip), round(tx * flip)], dimensions: e.dimensions, ...(e.color ? {color: e.color} : {}),
        ...(e.text ? {text: e.text} : {})}];
    });
  });
}

// In an unobserved residential building, only sketch openings on a plausible street-facing wall.
export function estimatedFrontage(building, profile, roads) {
  const ring = building.rings[0];
  if (!['yes', 'house', 'detached', 'residential', 'apartments', 'semidetached_house', 'terrace'].includes(building.kind) ||
      profile.wallHeight < 3.1 || profile.wallHeight > 20 || polygonArea(building.rings) < 24) return null;
  let best;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 3.4 || length > 30) continue;
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, tx = dx / length, tz = dz / length;
    const flip = pointInPolygon(x - tz * .1, z + tx * .1, building.rings) ? -1 : 1;
    const nx = -tz * flip, nz = tx * flip;
    const reach = 9, candidates = inBounds(roads, [x - reach, z - reach, x + reach, z + reach]);
    const toward = [x + nx * 2, z + nz * 2];
    let distance = Infinity;
    for (const road of candidates) {
      const [x0, z0, x1, z1] = road.bbox;
      if (x0 > x + reach || x1 < x - reach || z0 > z + reach || z1 < z - reach) continue;
      for (const edge of road.rings) for (let k = 1; k < edge.length; k++) {
        const d = segmentDistance(x, z, edge[k - 1], edge[k]);
        if (d > reach || d >= distance || segmentDistance(...toward, edge[k - 1], edge[k]) >= d) continue;
        distance = d;
      }
    }
    if (distance < (best?.distance ?? Infinity)) best = {distance, values: [
      x, z, Math.atan2(-tz, tx), nx, nz, length, profile.wallHeight, Math.min(5, Math.max(1, Math.round(profile.levels)))
    ].map(round)};
  }
  return best?.values || null;
}
