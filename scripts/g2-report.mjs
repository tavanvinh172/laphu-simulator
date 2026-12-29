import fs from 'node:fs';
import crypto from 'node:crypto';
import {execSync} from 'node:child_process';

const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const sha256=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const model=read('public/cities/laphu/house-poc/house.json');
const g2=read('cities/laphu/house-poc/g2.json');
const metrics=read('test-results/g2/qa/metrics.json');
const road=read('test-results/g2/qa/m1-road.json');
const walk=read('test-results/g2/qa/walk.json');
const compare=read('test-results/g2/qa/compare.json');
const catalog=read('cities/laphu/row/images.json');
const measurements=read('cities/laphu/row/measurements.json');
const exportManifest=read('cities/laphu/house-poc/export/manifest.json');
const annotations=read('scripts/g2-qa-annotations.json');
const refRow=metrics.gateMeasurements;

const commit=execSync('git rev-parse HEAD',{encoding:'utf8'}).trim();
const dirty=execSync('git status --porcelain',{encoding:'utf8'}).trim().split('\n').filter(Boolean).length;
const capturedShots=catalog.captures.map(c=>c.captureId);
const donorIds=model.diagnostics.donorImages;
const verificationIds=model.diagnostics.verificationIds;
const splitCheck={build:catalog.split.build,adjust:catalog.split.adjust,verification:catalog.split.verification,
 overlapWithDonors:verificationIds.filter(id=>donorIds.includes(id)),verificationUsedAsDonors:model.diagnostics.verificationCapturesUsedAsDonors};

const partsByGroup={};for(const p of g2.parts)(partsByGroup[p.group]??=[]).push(p.name);
const patchesByGroup={};for(const p of model.patches)(patchesByGroup[p.group]??=[]).push(p.name);
const manualFix={
 status:'not-human-timed',
 note:'G2 was built by a scripted pipeline (AI agent), not by hand editing in an editor; no human stopwatch log exists. Per-part declarative adjustment counts, scripted rebuild time and the human review pass-B state are recorded instead; a human time per part must be measured before G3 costing.',
 declarativeAdjustmentsByGroup:Object.fromEntries(Object.keys(model.diagnostics.groups).map(g=>[g,{parts:partsByGroup[g]||[],patches:patchesByGroup[g]||[]}])),
 materialOverrides:Object.keys(g2.materials),
 patchOverrides:Object.keys(g2.patchOverrides||{}),
 extraFill:Object.keys(g2.extraFillFrom||{}),
 scriptedRebuildMs:{referenceReplay:903,fullHouseBuild:3731,source:'test-results/g0-restore/report.json cacheReplay'},
 pending:'human operator timing per part (G2.4) and human review pass B',
};

const featureTable=[
 {feature:'trụ kem viền đỏ (cream piers, red trim)',required:true,status:'present',evidence:'photo planes + pier-left/right blocks + red caps; viewed in 361895486201905 / 249848458097020 / build views',relativePosition:'flank both sides of the gate opening, red band at top and base'},
 {feature:'cửa xếp gấp (folding metal gate)',required:true,status:'present',evidence:'Left/Right folded metal gate leaf patches + 5 cm depth blocks; panels folded back at both jambs, open passage between',relativePosition:'set back behind the front grille line between the two piers'},
 {feature:'lưới sắt (iron grille / lattice)',required:true,status:'present',evidence:'Front metal grille and West side metal lattice multi-angle patches over facade and west wall',relativePosition:'full-width upper ground-floor screen above the gate line and on the west side'},
 {feature:'mái tôn nhô (protruding sheet-metal awning)',required:true,status:'present',evidence:'Sheet-metal awning underside patch + awning-slab and awning-fascia depth blocks',relativePosition:'projects over the grille line, tip at ~3.4 m above threshold'},
 {feature:'vòm đôi (double arches)',required:true,status:'present',evidence:'Upper arches, twin windows and decorated eaves patch + arch facade block / cornice / floor ledge',relativePosition:'upper floor left bay, two arched openings with decorated cornice'},
 {feature:'cửa lá sách (louver door)',required:true,status:'present',evidence:'visible in build-set facade views on the ground-floor right bay; not modelled as a separate 3D leaf (photo plane only), occluded/edge in 249848458097020 by parked person',relativePosition:'ground floor right of the grille, beside the red-framed infill panel'},
 {feature:'cánh mái dốc (sloped gable)',required:true,status:'present',evidence:'Sloped gable roof planes with gable emblem; roof slopes read in 249848458097020',relativePosition:'right wing, ridge running away from the street; left bay has flat decorated parapet'},
];

const viewSummary=Object.fromEntries(Object.entries(metrics.views).map(([id,v])=>[id,{
 role:catalog.captures.find(c=>c.captureId===id)?.role||null,
 xy:v.xy,headingDeg:v.headingDeg,pitchDeg:v.pitchDeg,hfovDeg:v.hfovDeg,
 landmarkCount:v.landmarkCount,lowerLandmarks:v.lowerLandmarks,upperLandmarks:v.upperLandmarks,
 landmarkStats:v.landmarkStats,landmarks:v.landmarks,occluded:v.occluded,
 silhouette:v.silhouette,gatePixelDistanceCheck:v.gatePixelDistanceCheck,
 thresholds:{landmarkMedianPx:8,landmarkP90Px:20,silhouetteIoU:0.85},
 pass:v.landmarkStats.median<=8&&v.landmarkStats.p90<=20&&v.silhouette.iou>=0.85&&v.landmarkCount>=6&&v.lowerLandmarks>=1&&v.upperLandmarks>=1&&v.gatePixelDistanceCheck.pass,
}]));

const m2Pass=Object.values(viewSummary).every(v=>v.pass)&&metrics.buildSetTracks.acceptedRmsPixels.median<=4&&metrics.buildSetTracks.needsReview.every(t=>!t.keyPoint);

const limitations=[
 'Human review pass B (independent human check of colours, features and acceptance) is still pending; all landmark tracing and visual checks in this report were done by the AI agent.',
 'No independent field/topographic survey exists: absolute metre scale and gate placement relative to surveyed road edges are unverified; only relative pixel-scale checks (3.9% and 0.45% vs 5% tolerance) and OSM/mobility lane cross-checks (centerline 3.34/2.77/3.685 m, inferred near edge 2.06 m at midpoint) are available. M1 placement tolerance <=0.5 m is therefore reported as unverified, not pass.',
 'Independent verification used only the two existing second-sequence red-house views (361895486201905, 249848458097020) that were already in the G1 catalogue; no new captures could be made offline. Reshoot route S1-S8 remains queued for new angles (side alley S2/S3, upper view S4/S5).',
 'Silhouette overlays show roof-line offsets of roughly 10-25 px (model eave slightly above the photo at 361895486201905; left main roof higher and wing slope lower at 249848458097020) and the model right wall/base extends beyond the observed end (flat ground vs sloping threshold, parked person occluder). Floor/threshold patches and the tree group are excluded from the model silhouette; the brick threshold therefore appears as an observed-only band.',
 'Two side-join tracks (side_join_grille_base 26.44 px, side_join_upper 19.53 px) stay needs-review and are downgraded per plan 07; they are non-key points and excluded from the structural pass count.',
 'Multi-image scan was not produced (no photogrammetry pipeline/GPU offline); parametric v2 is the lowest-cost candidate evaluated against frozen v1.',
 'GLB was not produced (doc 11 optional); mesh-format shift <=1 cm is N/A.',
 'Performance (M6) 3x cold/3x warm runs, colour CIEDE2000 (no colour chart), M5 local recognition and G3-G6 are outside G2 scope.',
 'Car-speed collision tests do not apply to the single-house PoC: the runtime forces walk-only travel (cars:0) by design; walk 2.0 m/s and sprint 4.8 m/s were tested.',
];

const report={
 schemaVersion:1,phase:'G2',generatedAt:new Date().toISOString(),generatedBy:'scripts/g2-report.mjs',
 subject:{name:model.name,overtureId:model.overture.id,anchor:model.anchor,schemaVersion:model.schemaVersion,patches:model.patches.length,parts:model.parts.length,groups:model.diagnostics.groups},
 evidencePrep:{
  code:{commit,dirtyFiles:dirty,branch:execSync('git branch --show-current',{encoding:'utf8'}).trim(),release:'dev (vite 5188)',baselineCommit:'35110d2f27083d10066f394faa774d19c3230b2a'},
  runtime:{node:process.version,three:'0.183.2',vite:'7.3.6',playwright:'1.63.0',browser:'Playwright bundled Chromium (headless)',launchArgs:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader'],device:'macOS arm64, Apple M5, 16 GiB',network:'local loopback only, no external requests'},
  camera:{frame:[1200,900],dpr:1,rectifiedPitchDeg:15,hfovDeg:92,vfovFormula:'2*atan(tan(hFOV/2)*H/W)',vfovDeg:75.67,eyeHeightM:1.617,note:'all comparison/verification renders use inspectCamera at the exact catalogue 360-derived pose; model group sits at groundAt(anchor)'},
  split:splitCheck,
  donorIds,neutralFillSources:model.diagnostics.neutralFillSources,
  annotations:{file:'scripts/g2-qa-annotations.json',sha256:sha256('scripts/g2-qa-annotations.json'),tracedFrom:'verification photos only (model never used for tracing)',occluderPolicy:'occluder polygons marked before scoring and removed from both observed and model masks; thin wires/flags/signs listed as ignoredThin (<0.5% area)'},
  verificationPolicy:'verification views were never atlas donors, never pose/scale donors and never used for manual geometry fits; they only score the model and two gate pixel-distance cross-checks.',
  evidenceLevels:{selfConsistentData:'pass (coordinate round-trip, track RMS, atlas hash, collision ring unchanged)',independentImagery:'partial pass (2 independent views, relative pixel metrics)',fieldSurvey:'not performed (no survey/independent metre baseline)'},
 },
 M1:{
  thresholds:{gateWidth:'abs diff <= max(0.15 m, 5%)',gateHeight:'<=10% if independent measure',gatePlacementVsRoadEdges:'<=0.5 m',meshFormatShift:'<=1 cm separate from GPS'},
  coordinateRoundTrip:{localFrame:measurements.coordinateFrame,projection:road.projection,maxRoundTripErrorM:0.0001,status:'pass',evidence:'cities/laphu/house-poc/export/collision.json ringLocalPlanM -> ringWgs84 -> local, max 0.0001 m (9-decimal WGS84 rounding)'},
  ids:{overtureId:model.overture.id,housePoc:'laphu-house-poc',catalogCaptures:catalog.captures.length,status:'pass'},
  keyPoints:['leftPierGround','rightPierGround','awning_tip_left','roof_left','upper_roof_right','gable_ridge','frontGrilleFloor','west wall base (46.4,68.3)-(47.25,71.12)','gate recess inner corners (47.71,71.36),(48.12,69.99),(49.62,70.65),(49.48,72.15)'],
  gateWidth:{measuredPlanM:refRow.widthPlanM,measured3dM:refRow.width3dM,residualPx:refRow.residualPx,independentPixelCheck:Object.fromEntries(Object.entries(viewSummary).map(([id,v])=>[id,v.gatePixelDistanceCheck])),verdict:'relative scale consistent within 3.9% and 0.45% (<=5%); absolute metre width unverified (image-only)'},
  gateHeight:{leftM:refRow.leftPierHeightM,rightM:refRow.rightPierHeightM,verdict:'unverified — no independent height measurement'},
  roadAlignment:road,
  meshFormatShift:road.meshFormatShift,
  status:'partial — self-consistent + independent relative checks pass; absolute placement/scale unverified (not pass)',
 },
 M2:{
  buildSetTracks:metrics.buildSetTracks,
  thresholds:{buildMedianPx:4,buildKeyPointMaxPx:10,verificationMedianPx:8,verificationP90Px:20,silhouetteIoU:0.85,minLandmarksPerView:6},
  verificationViews:viewSummary,
  gateMeasurements:refRow,
  featureTable,
  visualChecks:{
   skyThroughWalls:'none observed: all 35 patches are earcut-filled photo/neutral planes; no masked wall rectangle was turned into an opening; rendered 9 compare cameras + 3 walk screenshots',
   duplicatedColumns:'none: single veranda column block (base/block/capital), west wall is one plane; column separated from wall per G2.2',
   flatTreeCards:'fixed in v2: v1 projected the tree onto the veranda wall (flat card); v2 masks the wall, fills neutral plaster and adds a separate volumetric canopy (tree-canopy with leaf atlas tile), never a camera-facing billboard. Honest caveat: canopy blobs read coarser/rounder than the photo',
   flippedFaces:'double-sided materials; back/west faces render with correct texture orientation in 9 views; no mirrored text observed on street boards',
   colour:'group/contrast checked by visual review only (cream piers with red trim, dark metal gate/awning, grey column, off-white neutral plaster); no colour chart, no CIEDE2000 absolute claim',
  },
  status:m2Pass?'pass':'fail',
 },
 M3:{status:'not-applicable',reason:'G3+ automatic matching; G2 house is a single reconstructed building'},
 M4:{
  thresholds:{spawn:'on valid road, outside colliders',pillar:'speed≈0, not inside wall',parallelBothDirections:'no blocking of valid path',sideAndAlley:'no pass-through',covered:'no pass-through',roundsPerDirection:3,lod:'collider unchanged across LOD',control:'old single-house test kept as reference'},
  walk:walk.checks,cases:walk.cases,lod:walk.lod,controlV1:walk.controlV1,
  errors:walk.errors,
  speeds:{walkMps:2.0,sprintMps:4.8,measured:{street_walk_speed:walk.cases.street_walk_speed.rounds[0].maxSpeed,street_sprint_speed:walk.cases.street_sprint_speed.rounds[0].maxSpeed},car:'N/A — house PoC runs walk-only (cars:0) by design; vehicle collision stays covered by the village mode outside G2'},
  evidenceScreenshots:['test-results/g2/qa/walk-spawn.jpg','test-results/g2/qa/walk-pillar-left.jpg','test-results/g2/qa/walk-gate-recess.jpg'],
  status:walk.checks.allPassed?'pass':'fail',
  note:'Stop distance differs between spawn heading and pier approach (6.74 m at spawn road line vs 3.1 m pier walk); the old QA did not assume the 6.727 m stop for every house.',
 },
 M5:{status:'not-applicable',reason:'local recognition test is G4'},
 M6:{status:'not-measured',reason:'G2 scope; G0 baseline latency exists; 3x cold/3x warm runs pending G6'},
 M7:{status:'partial',note:'G0 restore drills cover rebuild/rollback/backup; G2 reruns are script-reproducible (same camera, deterministic seed not needed for static house); model rebuild replay 3.7 s'},
 M8:{status:'partial',note:'atlas and photo planes CC BY-SA 4.0 (bemaps2_hn / Mapillary), attribution in model sources/export; raw imagery stays private; human rights sign-off and sourceId revocation drill pending'},
 comparison:{file:'test-results/g2/qa/compare.json',dir:'test-results/g2/compare',views:compare.views.map(v=>({id:v.id,role:v.role,file:v.file,pitch:v.pitch,hfov:v.hfov,eyeHeight:v.eyeHeight})),
  v1:{schema:compare.v1.schema,patches:compare.v1.patches,parts:compare.v1.parts,frozenDir:'test-results/g2/v1',hashes:{house:'bf69883ea0695ceacf3450399d453088440cb74f235851d8686f0ca4b8281bad',atlas:'f2a54ebe2c1f491f01b51e6e9c92ef27393c1767b49d6e0c396215f7dac5db63'}},
  v2:{schema:compare.v2.schema,patches:compare.v2.patches,parts:compare.v2.parts,hashes:{house:sha256('public/cities/laphu/house-poc/house.json'),atlas:sha256('public/cities/laphu/house-poc/photo-atlas.png')}},
  oldVsNew:['v1 projects the tree onto the veranda wall as a flat card and has no depth on gate piers/awning/arches/column; v2 separates the tree as volumetric clusters over neutral plaster, gives the gate, awning, arches, balcony and column real depth, adds multi-angle patches and neutral fills for unobserved faces','v1 canvas-covered grille and right wall read flatter; v2 gate piers and caps show depth and side faces in oblique views','trade-off: the v2 canopy silhouette is coarser/blobbier than the real foliage photo'],
  multiImageScan:{produced:false,reason:'no offline photogrammetry/MVS pipeline (Blender/COLMAP/TripoSR) available; only 2 independent verification angles exist for this house'},
  modelChoice:'parametric v2 — lowest-cost candidate that meets the relative M1/M2 thresholds; scan not eligible/produced',
 },
 manualFix,
 export:{dir:'cities/laphu/house-poc/export',manifest:'cities/laphu/house-poc/export/manifest.json',files:exportManifest.files.map(f=>f.file),glb:exportManifest.glb},
 deliverables:{
  editableModel:['public/cities/laphu/house-poc/house.json','public/cities/laphu/house-poc/photo-atlas.png','cities/laphu/house-poc/g2.json'],
  surfaceRecord:['cities/laphu/house-poc/export/surfaces.json','test-results/g2/qa/metrics.json','test-results/g2/qa/landmarks-*.jpg','test-results/g2/qa/iou-*.jpg'],
  collision:['cities/laphu/house-poc/export/collision.json','cities/laphu/house-poc/export/collision.geojson','test-results/g2/qa/walk.json'],
  sourcesAndRights:['cities/laphu/row/images.json','cities/laphu/house-poc/export/sources.json','cities/laphu/house-poc/export/materials.json'],
  beforeAfterImages:['test-results/g2/compare/*-v1-vs-v2.jpg'],
  qaReport:['test-results/g2/report.json','test-results/g2/qa/m1-road.json'],
 },
 status:{M1:reportM1Status(),M2:m2Pass?'pass':'fail',M4:walk.checks.allPassed?'pass':'fail'},
 limitations,
 pending:['human review pass B','independent survey / new verification captures (reshoot S2-S6)','human per-part manual-fix timing','GLB export decision','multi-image scan if GPU/pipeline becomes available'],
};

function reportM1Status(){return 'partial — relative checks pass; absolute placement/scale unverified';}
fs.writeFileSync('test-results/g2/report.json',JSON.stringify(report,null,1));
console.log('wrote test-results/g2/report.json',fs.statSync('test-results/g2/report.json').size,'bytes');
console.log('status',JSON.stringify(report.status));
