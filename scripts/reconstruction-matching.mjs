import {pointInPolygon, SpatialIndex} from '../src/geo.js';
import {inBounds} from './overture-buildings.mjs';
import {worldRay} from './reconstruction-imagery.mjs';

const MAX_DISTANCE = 65;
const MIN_CONFIDENCE = .57;
const round = (n, digits = 3) => +n.toFixed(digits);
const cross = (x, z, a, b) => x * b - z * a;

export function wallHit(view, u, v, a, b) {
  const [x, z] = view.xy;
  const [dx, dy, dz] = worldRay(view, u, v);
  const [ex, ez] = [b[0] - a[0], b[1] - a[1]];
  const den = cross(dx, dz, ex, ez);
  if (Math.abs(den) < 1e-6) return null;
  const t = cross(a[0] - x, a[1] - z, ex, ez) / den;
  const s = cross(a[0] - x, a[1] - z, dx, dz) / den;
  if (t < 1.5 || t * Math.hypot(dx, dz) > MAX_DISTANCE || s < 0 || s > 1) return null;
  return {t, s, y: view.eyeHeight + t * dy,
    incidence: Math.abs(den) / (Math.hypot(dx, dz) * Math.hypot(ex, ez))};
}

export function viewCandidates(index, view) {
  const [x, z] = view.xy;
  return [...inBounds(index, [x - MAX_DISTANCE, z - MAX_DISTANCE, x + MAX_DISTANCE, z + MAX_DISTANCE])]
    .filter(b => !pointInPolygon(x, z, b.rings));
}

function rayHit(candidates, view, u, v) {
  let first;
  for (const building of candidates) {
    const ring = building.rings[0];
    for (let edge = 1; edge < ring.length; edge++) {
      const hit = wallHit(view, u, v, ring[edge - 1], ring[edge]);
      // A low foreground roof does not hide an elevated wall. Keep a tolerance for height estimates and terrain.
      if (hit && hit.y >= -1.5 && hit.y < building.height + (building.heightSource === 'estimated' ? 4 : 2) &&
          (!first || hit.t < first.t)) first = {...hit, building, edge};
    }
  }
  return first;
}

export function matchFacade(view, facade, candidates) {
  const {left, right, top, bottom} = facade.box;
  const votes = new Map();
  for (const x of [.12, .3, .5, .7, .88]) for (const y of [.50, .72]) {
    const hit = rayHit(candidates, view, left + x * (right - left), top + y * (bottom - top));
    if (!hit) continue;
    const vote = votes.get(hit.building) || [];
    vote.push(hit);
    votes.set(hit.building, vote);
  }
  const [best, competing] = [...votes.values()].sort((a, b) => b.length - a.length);
  if (!best || best.length < 7 || best.length - (competing?.length || 0) < 4) return null;
  const edges = new Map();
  for (const hit of best) {
    if (!edges.has(hit.edge)) edges.set(hit.edge, []);
    edges.get(hit.edge).push(hit);
  }
  const [hits] = [...edges.values()].sort((a, b) => b.length - a.length);
  if (hits.length < 5) return null;
  const hit = hits[Math.floor(hits.length / 2)], length = best.length;
  const poseFactor = view.pose === 'mapillary-sfm' ? 1 : .8;
  const incidence = hits.reduce((n, h) => n + h.incidence, 0) / hits.length;
  const confidence = round((.55 * length / 10 + .2 * hits.length / length + .15 * incidence +
    .1 * Math.max(0, 1 - hit.t / MAX_DISTANCE)) * facade.confidence * poseFactor);
  if (confidence < MIN_CONFIDENCE) return null;
  return {...hit, confidence};
}

function placeElements(view, elements, match) {
  const ring = match.building.rings[0], a = ring[match.edge - 1], b = ring[match.edge];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return elements.flatMap(element => {
    const {left, top, right, bottom} = element.box;
    const mid = (left + right) / 2, y = (top + bottom) / 2;
    const lo = wallHit(view, left, y, a, b), hi = wallHit(view, right, y, a, b);
    const upper = wallHit(view, mid, top, a, b), lower = wallHit(view, mid, bottom, a, b);
    if (!upper || !lower) return [];
    const height = upper.y - lower.y;
    if (height < .14) return [];
    const limits = {door: [5.5, 3.4], window: [3.4, 2.65], balcony: [7, 1.8], sign: [10, 2.1]}[element.type];
    // Map footprints can sit behind awnings or image-visible front additions. Normalize an inflated
    // projection to plausible dimensions, while preserving which edge, type, position and colour were seen.
    const projectedWidth = lo && hi ? Math.abs(hi.s - lo.s) * length : null;
    const scale = Math.min(1, limits[1] / height, projectedWidth ? limits[0] / projectedWidth : 1);
    if (scale < .28) return [];
    const width = projectedWidth ? projectedWidth * scale : Math.min(limits[0], height * scale * (element.type === 'sign' ? 2.5 : .8));
    if (width < .22) return [];
    const groundDoor = element.type === 'door' && lower.y < 1.6;
    const y0 = view.eyeHeight + (lower.y - view.eyeHeight) * scale;
    return [{...element, s: round(upper.s), y: round(groundDoor ? .12 : Math.max(.08, y0)),
      w: round(width), h: round(height * scale), dimensions: scale < .999 || !projectedWidth ? 'estimated' : 'photo-projection'}];
  });
}

function strongest(records, field) {
  const byValue = new Map();
  for (const record of records) {
    const value = record.facade[field];
    if (value == null) continue;
    const votes = byValue.get(value) || new Map();
    votes.set(record.view.imageId, Math.max(votes.get(record.view.imageId) || 0, record.match.confidence));
    byValue.set(value, votes);
  }
  const ranks = [...byValue].map(([value, votes]) => [value, [...votes.values()].reduce((sum, n) => sum + n, 0), votes]);
  ranks.sort((a, b) => b[1] - a[1]);
  if (!ranks.length || (ranks[1] && ranks[1][1] > ranks[0][1] * .85)) return null;
  const [value, weight, votes] = ranks[0];
  return {value, confidence: round(Math.min(.98, weight / votes.size + .04 * (votes.size - 1))), photos: [...votes.keys()]};
}

export function fuseFacades(buildings, observations) {
  const index = new SpatialIndex(buildings);
  const byBuilding = new Map();
  const matches = [];
  let rejected = 0, detections = 0;
  for (const {view, facades, observer} of observations) {
    const candidates = viewCandidates(index, view);
    for (const facade of facades) {
      detections++;
      const match = matchFacade(view, facade, candidates);
      if (!match) {
        rejected++;
        continue;
      }
      const records = byBuilding.get(match.building) || [];
      records.push({view, facade, match, observer});
      byBuilding.set(match.building, records);
      matches.push({view: view.id, id: match.building.id, confidence: match.confidence,
        overtureId: match.building.overtureId || match.building.overtureAliases?.[0] || null, edge: match.edge, box: facade.box});
    }
  }
  const result = new Map();
  for (const [building, records] of byBuilding) {
    records.sort((a, b) => b.match.confidence - a.match.confidence || b.view.captured.localeCompare(a.view.captured));
    const fields = Object.fromEntries(['wallColor', 'roofColor', 'roof', 'levels', 'material', 'roofMaterial']
      .map(field => [field, strongest(records.filter(r => r.view.captured.slice(0, 7) >= records[0].view.captured.slice(0, 7) ||
        r.view.captured.slice(0, 4) === records[0].view.captured.slice(0, 4)), field)]).filter(([, value]) => value));
    const faces = new Map();
    for (const record of records) {
      const {edge} = record.match;
      if (faces.has(edge)) continue;
      const elements = placeElements(record.view, record.facade.elements, record.match);
      if (elements.length) faces.set(edge, {edge, elements, photo: record.view.imageId, confidence: record.match.confidence});
    }
    const photos = [...new Map(records.map(({view, observer, match}) => [view.imageId, {id: view.imageId,
      author: view.author, captured: view.captured, confidence: match.confidence, observer}])).values()];
    result.set(building, {fields, faces: [...faces.values()], photos, confidence: records[0].match.confidence});
  }
  return {byBuilding: result, matches, detections, rejected};
}
