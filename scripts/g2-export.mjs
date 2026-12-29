import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import proj4 from 'proj4';

const srcDir='public/cities/laphu/house-poc';
const rowDir='cities/laphu/row';
const outDir='cities/laphu/house-poc/export';
fs.mkdirSync(outDir,{recursive:true});
const P='+proj=tmerc +lat_0=20.98319 +lon_0=105.7315 +k=1 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs';
const toWgs84=([x,z])=>proj4(P,'EPSG:4326',[x,-z]).map(v=>+v.toFixed(9));
const sha256=b=>crypto.createHash('sha256').update(b).digest('hex');
const writeJson=(name,data)=>{fs.writeFileSync(path.join(outDir,name),JSON.stringify(data,null,1));};

const model=JSON.parse(fs.readFileSync(path.join(srcDir,'house.json'),'utf8'));
const atlas=fs.readFileSync(path.join(srcDir,'photo-atlas.png'));
const measurements=JSON.parse(fs.readFileSync(path.join(rowDir,'measurements.json'),'utf8'));
const catalog=JSON.parse(fs.readFileSync(path.join(rowDir,'images.json'),'utf8'));
const metrics=JSON.parse(fs.readFileSync('test-results/g2/qa/metrics.json','utf8'));
const atlasW=atlas.readUInt32BE(16),atlasH=atlas.readUInt32BE(20);

// 1) editable model + atlas (verbatim runtime artefacts)
fs.copyFileSync(path.join(srcDir,'house.json'),path.join(outDir,'house.json'));
fs.copyFileSync(path.join(srcDir,'photo-atlas.png'),path.join(outDir,'photo-atlas.png'));

// 2) materials
writeJson('materials.json',{
 schemaVersion:2,
 coordinateFrame:measurements.coordinateFrame,
 atlas:{file:'photo-atlas.png',widthPx:atlasW,heightPx:atlasH,sha256:sha256(atlas),source:'derived from CC BY-SA 4.0 Mapillary build-set views; raw imagery not redistributed'},
 materials:model.materials,
 usage:'color materials are MeshBasicMaterial flat sRGB fills for depth blocks; atlas material carries photo pixels; leaf is an atlas tile repeated on volumetric canopy clusters',
});

// 3) surface record (patches = photo/neutral planes, parts = depth blocks)
const donorSet=new Set();
for(const p of model.patches)if(p.photo)donorSet.add(p.photo);
writeJson('surfaces.json',{
 schemaVersion:2,
 counts:{patches:model.patches.length,parts:model.parts.length,groups:[...new Set([...model.patches,...model.parts].map(x=>x.group))]},
 patches:model.patches.map(p=>({name:p.name,plane:p.plane,group:p.group,basis:p.basis,confidence:p.confidence,neutral:!!p.neutral,retainSourceAtGaps:!!p.retainSourceAtGaps,material:p.material,photo:p.photo||null,
  vertices:Array.isArray(p.xyz)?p.xyz.length:0,triangles:Array.isArray(p.xyz)?Math.max(0,p.xyz.length-2):0,xyz:p.xyz})),
 parts:model.parts.map(p=>({name:p.name,group:p.group,material:p.material,basis:p.basis,op:p.op,neutral:!!p.neutral,sourcePatch:p.sourcePatch||null,
  vertices:Array.isArray(p.xyz)?p.xyz.length:0,triangles:Array.isArray(p.indices)?p.indices.length/3:0,clusters:p.clusters||null})),
 diagnostics:model.diagnostics,
 trackEvidence:model.trackEvidence,
 uncertainty:model.uncertainty,
});

// 4) collision (local ring + WGS84 + GeoJSON)
const ring=model.collision.map(([x,z])=>[x,z]);
const wgs=ring.map(toWgs84);
if(JSON.stringify(wgs[0])!==JSON.stringify(wgs[ring.length-1]))wgs.push(wgs[0]);
writeJson('collision.json',{
 schemaVersion:1,
 coordinateFrame:measurements.coordinateFrame,
 projection:P,
 ringLocalPlanM:ring,
 ringWgs84:wgs,
 gateRecess:'ring follows the open gate pocket between [47.71,71.36],[48.12,69.99],[49.62,70.65],[49.48,72.15]; inner line is the walk-in stop',
 spawn:model.spawn,
 anchor:model.anchor,
 unchangedFromV1:JSON.stringify(model.collision)===JSON.stringify(JSON.parse(fs.readFileSync('test-results/g2/v1/house.json','utf8')).collision),
 runtime:'src/house-poc.js builds the collider from house.json collision; PlayerTravel walk QA in test-results/g2/qa/walk.json',
});
writeJson('collision.geojson',{
 type:'FeatureCollection',
 features:[{
  type:'Feature',
  properties:{id:model.overture.id,name:model.name,housePoc:'laphu-house-poc',source:'photo-measured footprint; collision ring',collisionVersion:'g2',license:'ODbL 1.0 (Overture id only)'},
  geometry:{type:'Polygon',coordinates:[wgs]},
 }],
});

// 5) light shell vs near detail
const shell=model.patches.filter(p=>p.basis==='B-estimated-enclosure'||p.neutral).map(p=>p.name);
const observed=model.patches.filter(p=>!(p.basis==='B-estimated-enclosure'||p.neutral)).map(p=>p.name);
const partsByGroup={};
for(const p of model.parts)(partsByGroup[p.group]??=[]).push(p.name);
const triOfParts=model.parts.reduce((n,p)=>n+(p.indices?.length||0)/3,0);
const triOfPatches=model.patches.reduce((n,p)=>n+Math.max(0,(p.xyz?.length||0)-2),0);
writeJson('shell.json',{
 schemaVersion:1,
 lightShell:{description:'estimated enclosure walls/roofs and neutral fills; safe for far views, labelled estimated, no invented openings',patches:shell,trianglesApprox:model.patches.filter(p=>shell.includes(p.name)).reduce((n,p)=>n+Math.max(0,p.xyz.length-2),0)},
 nearDetail:{description:'depth blocks (gate piers/caps/leaves/transom, awning slab/fascia, arch facade/cornice/ledge, balcony slab, veranda column, volumetric canopy) + observed photo planes',partsByGroup,observedPatches:observed,trianglesApprox:Math.round(triOfParts+triOfPatches)},
 totals:{patchTriangles:Math.round(triOfPatches),partTriangles:Math.round(triOfParts)},
});

// 6) sources and rights (no private raw paths)
const priv=/\/(raw|blobs?|originals?)\//i;
writeJson('sources.json',{
 schemaVersion:1,
 license:catalog.license,
 generatedBy:catalog.generatedBy,
 donors:model.sources,
 donorIds:[...donorSet].sort(),
 neutralFillSources:model.diagnostics.neutralFillSources,
 verificationUse:{verificationCapturesUsedAsDonors:0,note:'verification captures (5 red-house views) were used only for QA scoring; never atlas donors'},
 captures:catalog.captures.map(c=>({
  captureId:c.captureId,role:c.role,inBuildSources:!!c.inBuildSources,usedByAtlasPatches:c.usedByAtlasPatches||0,
  author:c.author,captured:c.captured,license:c.license,attribution:c.attribution,
  sourceUrl:'https://www.mapillary.com/app/?pKey='+c.captureId,
  positionWgs84:c.geometry?.positionWgs84,positionLocal:c.geometry?.positionLocal,viewHeadingDeg:c.geometry?.viewHeadingDeg,targetLocal:c.geometry?.targetLocal,
  occluders:c.occluders||[],occlusionFlags:c.occlusionFlags||[],
 })),
 rawImagery:{redistributed:false,location:'private local working data (data/raw/laphu-house), not part of public build'},
});

// 7) views for QA / chosen cameras
writeJson('views.json',{
 schemaVersion:1,
 anchor:model.anchor,
 spawn:model.spawn,
 comparisonViews:model.comparisonViews,
 verificationViews:model.verificationViews,
 note:'verification views are independent holds; they are never atlas donors. Eye height 1.617 m; vertical FOV = 2 atan(tan(hFOV/2) * H/W).',
});

// 8) QA summary snapshot
writeJson('qa-summary.json',{
 schemaVersion:1,
 source:'test-results/g2/qa/metrics.json + walk.json (full evidence kept under test-results/g2)',
 buildSetTracks:metrics.buildSetTracks,
 views:Object.fromEntries(Object.entries(metrics.views).map(([id,v])=>[id,{landmarkCount:v.landmarkCount,landmarkStats:v.landmarkStats,silhouetteIoU:v.silhouette.iou,gatePixelDistanceCheck:v.gatePixelDistanceCheck,occluded:v.occluded}])),
 gateMeasurements:metrics.gateMeasurements,
});

// 9) README + manifest with hashes of every exported file
const readme=`# La Phù house PoC — G2 export package

Reproducible export of the improved red-framed pillar house (Overture id ${model.overture.id}) built from private
Mapillary working data; regenerated with \`node scripts/g2-export.mjs\` after the runtime build.

| File | Content |
| --- | --- |
| house.json, photo-atlas.png | Verbatim runtime model (schema ${model.schemaVersion}) and 4096px texture atlas |
| materials.json | Palette, atlas dimensions/hash, colour/material usage notes |
| surfaces.json | 35 photo/neutral patches with geometry, 17 depth-block parts grouped, track evidence, uncertainty |
| collision.json, collision.geojson | Collision ring in local metres and WGS84, spawn, anchor, gate recess note; ring unchanged from v1 |
| shell.json | Light shell (estimated enclosure + neutral fills) versus near-detail parts and observed planes |
| sources.json | Licence/attribution (CC BY-SA 4.0, bemaps2_hn / Mapillary), donors, 24-capture catalogue; raw imagery is NOT included |
| views.json | Anchor, spawn, 4 comparison views and 5 verification views (camera conventions) |
| qa-summary.json | Snapshot of M2 landmark/silhouette metrics and gate measurement cross-checks |
| manifest.json | SHA-256 and byte size of every file, counts, restrictions, GLB status |

Raw Mapillary images remain private under \`data/raw/laphu-house\` and are not redistributed. Any reuse of the atlas or
photo planes must keep attribution "© bemaps2_hn / Mapillary, CC BY-SA 4.0" and share alike. The collision footprint is
photo-measured (Overture id only under ODbL 1.0). No secrets, signed URLs or private caches are present.
GLB was not produced: doc 11 marks it optional, and this offline environment has no Blender/glTF-Blender-IO.
`;
fs.writeFileSync(path.join(outDir,'README.md'),readme);
const files=fs.readdirSync(outDir).filter(f=>f!=='manifest.json'&&!f.startsWith('._')).sort();
const manifest={
 schemaVersion:1,phase:'G2',building:model.name,overture:model.overture.id,anchor:model.anchor,
 generatedBy:'scripts/g2-export.mjs',
 sourceModel:{file:'public/cities/laphu/house-poc/house.json',sha256:sha256(fs.readFileSync(path.join(srcDir,'house.json')))},
 frozenV1:{file:'test-results/g2/v1/house.json',sha256:sha256(fs.readFileSync('test-results/g2/v1/house.json')),note:'kept for old-vs-new comparison'},
 counts:{patches:model.patches.length,parts:model.parts.length,groups:Object.keys(model.diagnostics.groups||{}).length,donorImages:model.diagnostics.donorImages.length,verificationUsedAsDonors:model.diagnostics.verificationCapturesUsedAsDonors},
 files:files.map(f=>{const b=fs.readFileSync(path.join(outDir,f));return {file:f,bytes:b.length,sha256:sha256(b)};}),
 restrictions:['raw Mapillary imagery not included','atlas and photo planes are CC BY-SA 4.0 adaptations: credit bemaps2_hn / Mapillary, link licence, share alike','no tokens, signed URLs or private caches'],
 glb:{produced:false,reason:'doc 11 marks GLB export optional; offline environment has no Blender/glTF-Blender-IO and Lemo GLB pipeline was not extracted. Model/materials/collision/source data are delivered; M1 mesh-format-shift check is therefore N/A.'},
};
writeJson('manifest.json',manifest);
console.log('exported',files.length,'files to',outDir,'atlas',atlasW+'x'+atlasH);
for(const f of manifest.files)console.log(' ',f.file,f.bytes,'bytes',f.sha256.slice(0,12));
