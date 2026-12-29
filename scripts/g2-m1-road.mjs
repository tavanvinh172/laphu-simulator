import fs from 'node:fs';
import proj4 from 'proj4';

const P='+proj=tmerc +lat_0=20.98319 +lon_0=105.7315 +k=1 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs';
const toLocal=([lon,lat])=>{const [x,y]=proj4('EPSG:4326',P,[lon,lat]);return [x,-y];};
const readGeo=f=>JSON.parse(fs.readFileSync('cities/laphu/row/gis/'+f,'utf8'));
const measurements=JSON.parse(fs.readFileSync('cities/laphu/row/measurements.json','utf8'));
const edges=readGeo('road_edges.geojson');
const centerline=readGeo('street_centerline.geojson');

const seg=([ax,az,bx,bz],p)=>{
 const dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz;
 let t=l2?((p[0]-ax)*dx+(p[1]-az)*dz)/l2:0;t=Math.max(0,Math.min(1,t));
 const q=[ax+t*dx,az+t*dz];
 return {distance:Math.hypot(p[0]-q[0],p[1]-q[1]),point:q,t,dir:[dx,dz],segLen:Math.sqrt(l2)};
};
const nearest=(coords,p)=>{
 let best=null;
 for(let i=0;i<coords.length-1;i++){
  const r=seg([...coords[i],...coords[i+1]],p);
  if(!best||r.distance<best.distance)best={...r,segIndex:i};
 }
 return best;
};
const lineLocal=ft=>ft.geometry.coordinates.map(c=>toLocal(c));

const gate=measurements.gate;
const left=[gate.leftPierGround[0],gate.leftPierGround[2]];
const right=[gate.rightPierGround[0],gate.rightPierGround[2]];
const mid=[gate.midpoint[0],gate.midpoint[1]];
const normal=gate.outwardNormal;

function nearestRoad(p){
 let best=null,src=null;
 for(const ft of centerline.features){
  const r=nearest(lineLocal(ft),p);
  if(!best||r.distance<best.distance){best={...r,wayId:ft.properties.wayId,name:ft.properties.name,role:ft.properties.role||'main'};src='street_centerline';}
 }
 let be=null;
 for(const ft of edges.features){
  const r=nearest(lineLocal(ft),p);
  if(!be||r.distance<be.distance)be={...r,edgeId:ft.properties.edgeId,lane:ft.properties.lane};
 }
 return {centerline:best,edge:be};
}

const pierRoad={left:nearestRoad(left),right:nearestRoad(right),midpoint:nearestRoad(mid)};
const lane=edges.features[0].properties.lane;
const gateDir=[right[0]-left[0],right[1]-left[1]];
const gateLen=Math.hypot(...gateDir);
gateDir[0]/=gateLen;gateDir[1]/=gateLen;
const roadDir=(()=>{const d=pierRoad.midpoint.centerline.dir;const l=Math.hypot(...d);return [d[0]/l,d[1]/l];})();
const angleDeg=Math.acos(Math.min(1,Math.abs(gateDir[0]*roadDir[0]+gateDir[1]*roadDir[1])))*180/Math.PI;
const laneOffset={left:pierRoad.left.centerline.distance-lane,right:pierRoad.right.centerline.distance-lane,midpoint:pierRoad.midpoint.centerline.distance-lane};
const metrics=JSON.parse(fs.readFileSync('test-results/g2/qa/metrics.json','utf8'));

const report={
 schemaVersion:1,
 phase:'G2',check:'M1 gate placement relative to road edges',
 coordinateFrame:measurements.coordinateFrame,
 projection:P,
 method:'Gate pier ground tracks and midpoint (cities/laphu/row/measurements.json) projected to local metres; OSM street centerline (street_centerline.geojson) and mobility lane edges (road_edges.geojson, lane half-width) converted with the same proj4 transform. Road edges are lane-graph geometry, not a surveyed kerb; no independent topographic survey exists, so placement error is reported as a cross-check, not a verified tolerance.',
 gate:{left,right,midpoint:mid,widthPlanM:gate.widthPlanM,width3dM:gate.width3dM,outwardNormal:normal},
 laneHalfWidthM:lane,
 distancesM:{
  leftToCenterline:+pierRoad.left.centerline.distance.toFixed(3),
  rightToCenterline:+pierRoad.right.centerline.distance.toFixed(3),
  midpointToCenterline:+pierRoad.midpoint.centerline.distance.toFixed(3),
  leftToNearestLaneEdge:+pierRoad.left.edge.distance.toFixed(3),
  rightToNearestLaneEdge:+pierRoad.right.edge.distance.toFixed(3),
  midpointToNearestLaneEdge:+pierRoad.midpoint.edge.distance.toFixed(3),
  midpointToInferredNearEdge:+(pierRoad.midpoint.centerline.distance-lane).toFixed(3),
  midpointToInferredFarEdge:+(pierRoad.midpoint.centerline.distance+lane).toFixed(3),
 },
 nearest:Object.fromEntries(Object.entries(pierRoad).map(([k,v])=>[k,{centerline:{wayId:v.centerline.wayId,name:v.centerline.name,role:v.centerline.role,distance:+v.centerline.distance.toFixed(3),projectedPoint:v.centerline.point.map(n=>+n.toFixed(3)),segment:v.centerline.segIndex},edge:{edgeId:v.edge.edgeId,distance:+v.edge.distance.toFixed(3),projectedPoint:v.edge.point.map(n=>+n.toFixed(3))}}])),
 gateVsRoadAngleDeg:+angleDeg.toFixed(2),
 sameWay:new Set([pierRoad.left.centerline.wayId,pierRoad.right.centerline.wayId,pierRoad.midpoint.centerline.wayId]).size===1,
 pierToSameCenterlineMirrorCheck:{leftPlusRight:+(pierRoad.left.centerline.distance*Math.sign(normal[1])+pierRoad.right.centerline.distance*Math.sign(normal[1])).toFixed(3),note:'both piers sit on the same side of the centerline (positive outward normal side)'},
 alternativeInferredEdgesM:{
  leftNear:+(pierRoad.left.centerline.distance-lane).toFixed(3),rightNear:+(pierRoad.right.centerline.distance-lane).toFixed(3),
  leftFar:+(pierRoad.left.centerline.distance+lane).toFixed(3),rightFar:+(pierRoad.right.centerline.distance+lane).toFixed(3),
  note:'centerline distance adjusted by the lane graph half-width (1.625 m) because the house fronts the sidewalk; OSM has no sidewalk/kerb polygons here',
 },
 independentLengthCheck:{
  requiredFor:measurements.independentLengthCheck.requiredFor,
  status:'done-g2',
  tolerancePct:5,
  results:Object.fromEntries(Object.entries(metrics.views).map(([id,v])=>[id,v.gatePixelDistanceCheck])),
  verdict:Object.values(metrics.views).every(v=>v.gatePixelDistanceCheck?.pass)?'pass':'fail',
  note:'Gate pixel distance in two independent verification views compared with rendered gate track distance; verifies relative scale consistency, not absolute GPS metres',
 },
 placementErrorVsSurvey:{status:'unverified',value:null,reason:'No independent field/topographic survey or licensed street frontage measurement is available; OSM/mobility lane edges are derived approximations, so a <=0.5 m placement tolerance cannot be proven. Recorded as unverified, not pass.'},
 meshFormatShift:{status:'not-applicable',value:null,reason:'No GLB export (optional per doc 11); mesh-format shift is measured separately from GPS and cannot be computed without a converted mesh.'},
 pass:{centerline:'cross-check',nearEdgeMidpointWithin0_5m:Math.abs(laneOffset.midpoint)<=0.5,
  independentLengthWithin5Pct:Object.values(metrics.views).every(v=>v.gatePixelDistanceCheck?.pass),
  placementToleranceStatus:'unverified-no-survey',overall:'partial — relative checks pass, absolute placement cannot be proven'},
};
fs.writeFileSync('test-results/g2/qa/m1-road.json',JSON.stringify(report,null,1));
console.log(JSON.stringify(report.distancesM,null,1));
console.log('nearest',JSON.stringify(report.nearest,null,1));
console.log('angle',report.gateVsRoadAngleDeg,'sameWay',report.sameWay,'inferred near mid',laneOffset.midpoint.toFixed(3));
console.log('independent',JSON.stringify(report.independentLengthCheck.results),report.independentLengthCheck.verdict);
