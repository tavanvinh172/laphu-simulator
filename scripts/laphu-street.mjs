// Compile the survey against the actual runtime IDs. No credentials or raw imagery required.
import {partKey} from '../src/laphu-frontage.js';
import fs from 'node:fs';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {SpatialIndex, pointInPolygon} from '../src/geo.js';
import {decodeReconstructionTile} from '../src/reconstruction-tile.js';
import {readJson, writeJson} from './reconstruction-io.mjs';

const round = x => +x.toFixed(4);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const readPack = file => gunzipSync(fs.readFileSync(file));

export function rowFrontage(house, building, part) {
  const plane = house.surfaces.find(s => s.role === 'street-front')?.geometry?.plane;
  if (!plane) return null;
  const [x,,z] = plane.mid, [nx,,nz] = plane.normal;
  const ring = building.rings[0];
  for (let i = 1; i < ring.length; i++) {
    const [a,b] = ring[i-1], [c,d] = ring[i];
    if (Math.hypot(x-(a+c)/2,z-(b+d)/2) > .05) continue;
    const length = Math.hypot(c-a,d-b);
    if (length < 3 || Math.abs(Math.hypot(nx,nz)-1) > .01 ||
        Math.abs((c-a)*nx+(d-b)*nz) > .05 || pointInPolygon(x+.1*nx,z+.1*nz,building.rings)) continue;
    // Consistent handedness: local Z always points out of the facade.
    return [x,z,Math.atan2(nx,nz),nx,nz,length,part.frontage?.[6] ?? Math.min(part.height,part.levels*3.25),part.levels].map(round);
  }
  return null;
}

// Trace the whole width before allowing balconies or a canopy. Reject party walls.
export function clearance(front, buildings, roads) {
  const [x,z,,nx,nz,length] = front;
  for (let step = 1; step <= 10; step++) {
    const dist = step / 10;
    const count = Math.ceil(length/.4);
    for (let i=0; i<=count; i++) {
      const along = (i/count-.5)*(length-.18);
      const a=x+nx*dist+nz*along, b=z+nz*dist-nx*along;
      if (buildings.at(a,b) || roads.at(a,b)) return (step-1)/10;
    }
  }
  return 1;
}

export function compileStreet(root='public/cities/laphu', {reportDir,limit=Infinity}={}) {
  const row = readJson('cities/laphu/row/row.json');
  const city = JSON.parse(readPack(path.join(root,'city.pack')));
  const survey = new Map(row.houses.map(h=>[h.overtureId,h]));
  const buildings = new Map(city.buildings.map(b=>[b.id,b]));
  const solids = new SpatialIndex(city.buildings,24), roads = new SpatialIndex(city.roads,24);
  const index = readJson(path.join(root,'buildings3d-index.json'));
  const houseFile = path.join(root,'house-poc/house.json');
  const model = readJson(houseFile);
  const highlight = model.overture.id;
  const fit=readJson('cities/laphu/row/street-fit.json');
  if (fit.overtureId!==highlight || fit.schemaVersion!==model.schemaVersion || fit.anchor.join()!==model.anchor.join())
    throw Error('Recheck the street collision and tree against the new model');
  const collision=[...model.collision.slice(0,-1),...fit.rear,model.collision[0]];
  const rows = [], jobs = [], seen = new Set();
  let supported=0, estimated=0, eligible=0, blocked=0;
  const byTile = [], tiles = {};
  for (const tile of index.tiles) {
    const bytes = readPack(path.join(root,tile.file));
    const {parts} = decodeReconstructionTile(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    let candidates=0, depths='';
    for (const part of parts) {
      const b=buildings.get(part.id);
      if (!b || seen.has(part.id)) throw Error('Unknown or duplicate building '+part.id);
      seen.add(part.id);
      const h=survey.get(b.overtureId), measured=h && h.overtureId===highlight;
      const observed=part.provenance?.appearance==='photo';
      if (observed) supported++; else estimated++;
      const front = measured ? null : h ? rowFrontage(h,b,part) : part.frontage;
      if (h && !measured && !front) throw Error('Recheck survey edge '+h.buildingId);
      const depth = front ? clearance(front,solids,roads) : 0;
      const mode = measured ? 'photo-model' : observed ? 'photo-features' : front && depth>=.2 ? 'procedural' : 'base';
      if (mode==='procedural') {eligible++; candidates++;}
      else if (front && depth<.2) blocked++;
      depths+=Math.round(depth*10).toString(16);
      const job={id:b.id,mode,depth};
      if (h) rows.push({...job,buildingId:h.buildingId,chainage:h.chainageM,front,
        identity:'provisional',bbox:b.bbox,tile:tile.file});
      if (reportDir && (h || front || observed)) jobs.push({...job,tile:tile.file,buildingId:h?.buildingId,
        distanceM:Math.round(Math.hypot(b.bbox[0]-model.anchor[0],b.bbox[1]-model.anchor[1])),
        frontage:front,photos:measured ? model.sources.map(p=>p.id) : part.provenance?.photos?.map(p=>p.id??p.imageId),
        identity:h?'provisional':undefined,source:b.footprintSource});
    }
    tiles[tile.file]={key:partKey(parts),depth:depths};
    byTile.push({file:tile.file,buildings:parts.length,candidates,digest:digest(bytes)});
  }
  const anchor=rows.find(x=>x.mode==='photo-model');
  if (seen.size!==buildings.size || !anchor || rows.length!==survey.size || new Set(rows.map(x=>x.buildingId)).size!==survey.size)
    throw Error('Survey and new map do not match. Review roof assignments before rebuilding.');
  const summary={buildings:seen.size,tiles:index.tiles.length,supported,estimated,eligible,blocked};
  const manifest={schemaVersion:1,fit:{basis:fit.basis,collision,tree:fit.tree,anchor:fit.anchor},street:row.row.streetName,wayId:row.row.streetWayId,
    captured:row.targetDate,modelId:anchor.id,atlasSha256:digest(fs.readFileSync(path.join(root,'house-poc',model.atlas))),
    modelSha256:digest(fs.readFileSync(houseFile)),summary,tiles,rows:rows.sort((a,b)=>a.chainage-b.chainage)};
  if (reportDir) {
    jobs.sort((a,b)=>Number(!!b.buildingId)-Number(!!a.buildingId)||a.distanceM-b.distanceM||a.id.localeCompare(b.id));
    const selected=jobs.slice(0,limit);
    writeJson(path.join(reportDir,'batch.json'),{summary,selected:selected.length,items:selected});
    writeJson(path.join(reportDir,'tiles.json'),byTile);
  }
  return manifest;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const limit=Number(process.argv[2]??150);
  if(!Number.isSafeInteger(limit)||limit<1) throw Error('Expected a positive review batch size');
  const manifest=compileStreet(undefined,{reportDir:'test-results/laphu-street',limit});
  writeJson('public/cities/laphu/house-poc/street.json',manifest);
  console.log(manifest.summary,manifest.rows.map(r=>[r.buildingId,r.mode,r.depth]));
}
