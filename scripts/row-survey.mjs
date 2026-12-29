// G1 street row survey: GIS layers, image catalog (build/adjust/verification split),
// measurements, surface x capture matrix, reshoot route, versions and review state.
// Usage: node scripts/row-survey.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import proj4 from 'proj4';

const ROOT='cities/laphu/row';
const WGS='EPSG:4326';
const registry=JSON.parse(fs.readFileSync('public/cities/index.json','utf8'));
const entry=registry.cities.find(c=>c.id==='laphu');
const PROJ=entry.projection;
const proj=proj4(WGS,PROJ);
const toLocal=(lon,lat)=>{const [x,y]=proj.forward([lon,lat]);return [x,-y];};
const toLonLat=(x,z)=>{const [lon,lat]=proj.inverse([x,-z]);return [+lon.toFixed(7),+lat.toFixed(7)];};
const r4=n=>+n.toFixed(4), r2=n=>+n.toFixed(2), r6=n=>+n.toFixed(6);
const sha=buf=>crypto.createHash('sha256').update(buf).digest('hex');
const fileSha=f=>fs.existsSync(f)?sha(fs.readFileSync(f)):null;
const rel=p=>p.split(path.sep).join('/');
const out=rel=>path.join(ROOT,rel);
const write=(relPath,data)=>{const f=out(relPath);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,typeof data==='string'?data:JSON.stringify(data,null,1)+'\n');return f;};

// ---------- inputs ----------
const ref=JSON.parse(fs.readFileSync('cities/laphu/house-poc/reference.json','utf8'));
const house=JSON.parse(fs.readFileSync('public/cities/laphu/house-poc/house.json','utf8'));
const cands=JSON.parse(fs.readFileSync('data/raw/laphu-house/candidates.json','utf8'));
const views=JSON.parse(fs.readFileSync('data/raw/laphu-house/views.json','utf8'));
const viewsById=Object.fromEntries(views.map(v=>[v.id,v]));
const overture=JSON.parse(fs.readFileSync('data/raw/cities/laphu/laphu-buildings.geojson','utf8'));
const overtureSource=JSON.parse(fs.readFileSync('data/raw/cities/laphu/laphu-buildings.geojson.source.json','utf8'));
const highways=JSON.parse(fs.readFileSync('data/raw/cities/laphu/highways.json','utf8'));
const areas=JSON.parse(fs.readFileSync('data/raw/cities/laphu/areas.json','utf8'));
const mobility=JSON.parse(fs.readFileSync('public/cities/laphu/mobility.json','utf8'));
const recon=JSON.parse(fs.readFileSync('public/cities/laphu/reconstruction.json','utf8'));
const reconObs=JSON.parse(fs.readFileSync('cities/laphu/reconstruction-observations.json','utf8'));
const redId='442ccd1e-ec93-44c2-b100-90792dd9c6e2';

// ---------- geometry helpers ----------
const d2=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const norm2=v=>{const l=Math.hypot(v[0],v[1])||1;return [v[0]/l,v[1]/l];};
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
function polyArea(ring){let s=0;for(let i=0;i<ring.length-1;i++)s+=ring[i][0]*ring[i+1][1]-ring[i+1][0]*ring[i][1];return s/2;}
function centroid(ring){const pts=ring.slice(0,-1);const n=pts.length;return [pts.reduce((s,p)=>s+p[0],0)/n,pts.reduce((s,p)=>s+p[1],0)/n];}
function nearestOnPolyline(poly,pt){
 let best={dist:Infinity,chainage:0,seg:0,segT:0,segDir:[1,0]};let acc=0;
 for(let i=0;i<poly.length-1;i++){const a=poly[i],b=poly[i+1];const ab=sub(b,a);const L=Math.hypot(ab[0],ab[1]);if(L<1e-9)continue;
  const t=Math.max(0,Math.min(1,((pt[0]-a[0])*ab[0]+(pt[1]-a[1])*ab[1])/(L*L)));const q=[a[0]+ab[0]*t,a[1]+ab[1]*t];const d=d2(pt,q);
  if(d<best.dist)best={dist:d,chainage:acc+t*L,seg:i,segT:t,segDir:[ab[0]/L,ab[1]/L],nearest:q};
  acc+=L;}
 best.total=acc;return best;
}
function quadFromPatch(p){return p.xyz.map(p=>p.slice(0,3));}
function planeOfQuad(q,center){
 const a=q[0],b=q[1],c=q[2];const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
 let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const l=Math.hypot(...n)||1;n=n.map(x=>x/l);
 const mid=[0,1,2].map(i=>q.reduce((s,p)=>s+p[i],0)/q.length);
 const out=[mid[0]-center[0],0,mid[2]-center[1]];
 if(n[0]*out[0]+n[2]*out[2]<0)n=n.map(x=>-x);
 return {mid,normal:n};
}

// ---------- street ----------
const osmNodes=new Map(highways.elements.filter(e=>e.type==='node').map(n=>[n.id,[n.lon,n.lat]]));
const wayLocal=w=>w.nodes.map(id=>{const ll=osmNodes.get(id);return ll?toLocal(ll[0],ll[1]):null;}).filter(Boolean);
const mainWay=highways.elements.find(e=>e.type==='way'&&e.tags?.name==='Ngõ 311 Đường La Phù');
const branchWays=highways.elements.filter(e=>e.type==='way'&&['896411685','897885082'].includes(String(e.id))||e.type==='way'&&['Ngách 279/36 Đường La Phù'].includes(e.tags?.name));
const street=wayLocal(mainWay);
const streetLen=street.slice(1).reduce((s,p,i)=>s+d2(street[i],p),0);
const junctions=branchWays.map(w=>{const pts=wayLocal(w);let best={dist:Infinity};for(const p of pts){const n=nearestOnPolyline(street,p);if(n.dist<best.dist)best={dist:n.dist,point:p,chainage:n.chainage};}
 return {wayId:String(w.id),name:w.tags?.name||null,attachedAtLocal:best.point.map(r2),attachedChainageM:r2(best.chainage||0),points:pts.map(p=>p.map(r2))};});

// ---------- Overture row selection ----------
const overturePolys=overture.features.map(f=>{
 const geom=f.geometry||{};let ring=null;
 if(geom.type==='Polygon')ring=geom.coordinates[0];else if(geom.type==='MultiPolygon')ring=geom.coordinates[0]?.[0];
 if(!ring)return null;
 const local=ring.map(([lon,lat])=>toLocal(lon,lat));const cen=centroid(local);const near=nearestOnPolyline(street,cen);
 let osmid=null;const z=areas.elements.find(e=>e.type==='way'&&e.tags?.building&&e.geometry);
 return {id:f.id,type:geom.type,ringLonLat:ring,ringLocal:local.map(p=>p.map(r2)),centroidLocal:cen.map(r2),areaM2:r4(Math.abs(polyArea(local))),chainageM:near.chainage,distM:near.dist,side:cross(near.segDir,sub(cen,near.nearest))<0?'north':'south',props:f.properties||{}};
}).filter(Boolean)
 .filter(f=>f.distM<=14&&f.chainageM>=55&&f.chainageM<=165)
 .sort((a,b)=>a.chainageM-b.chainageM);
if(overturePolys.length<10)throw new Error(`Row selection expected >=10 houses, got ${overturePolys.length}`);
// order convention: west→east (increasing chainage), red house must be on north side
if(overturePolys.find(f=>f.id===redId).side!=='north')throw new Error('Unexpected side convention for red house');
const row=overturePolys.map((f,i)=>{
 const bid='lp-row-'+String(i+1).padStart(2,'0');
 const src=f.props.sources?.[0]||{};
 return {buildingId:bid,overtureId:f.id,side:f.side,chainageM:r2(f.chainageM),distanceToStreetM:r2(f.distM),
  footprintOverture:{source:'Overture Maps 2026-12-16.0 / Google Open Buildings',license:src.license||'ODbL-1.0',recordId:src.record_id||null,confidence:src.confidence??null,updateTime:src.update_time??null,areaM2:f.areaM2,localRing:f.ringLocal,lonLatRingWgs84:f.ringLonLat.map(([a,b])=>[+a.toFixed(7),+b.toFixed(7)])},
  centroidLocal:f.centroidLocal,overtureClass:f.props.class??f.props.subtype??null,heightM:f.props.height??null,numFloors:f.props.num_floors??null,roofColor:f.props.roof_color??null,
  role:f.id===redId?'target-house (G2)':'row-context house',
  identityConfidence:f.id===redId?'provisional: matched by previous spatial join; Overture roofprint offset from measured shell (see findings)':'provisional: Overture footprint only',
  evidenceLevel:f.id===redId?'multi-view triangulated + parametric reconstruction (house-poc)':'Overture footprint + row context imagery only',
  surfaces:[]};
});
const redRow=row.find(r=>r.overtureId===redId);
const redBid=redRow.buildingId;

// ---------- red house measurements ----------
const te=house.trackEvidence;
const leftPier=te.left_pier_ground.xyz,rightPier=te.right_pier_ground.xyz;
const alcove=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2]);
const gate={leftPierGround:leftPier,rightPierGround:rightPier,widthPlanM:r4(d2([leftPier[0],leftPier[2]],[rightPier[0],rightPier[2]])),width3dM:r4(alcove(leftPier,rightPier)),
 leftPierHeightM:r4(te.gate_pier_left_cap.xyz[1]-leftPier[1]),rightPierHeightM:r4(te.right_pier_cap.xyz[1]-rightPier[1]),
 outwardNormal:[-0.4051,0.9143],midpoint:[r4((leftPier[0]+rightPier[0])/2),r4((leftPier[2]+rightPier[2])/2)],
 residualPx:{leftPier:te.left_pier_ground.rmsPixels,rightPier:te.right_pier_ground.rmsPixels,leftCap:te.gate_pier_left_cap.rmsPixels,rightCap:te.right_pier_cap.rmsPixels}};
const collision=house.collision;
const meas={gate};
const collisionBox={minX:Math.min(...collision.map(p=>p[0])),maxX:Math.max(...collision.map(p=>p[0])),minZ:Math.min(...collision.map(p=>p[1])),maxZ:Math.max(...collision.map(p=>p[1]))};
const measuredCenter=[(collisionBox.minX+collisionBox.maxX)/2,(collisionBox.minZ+collisionBox.maxZ)/2];
const frontEdge={from:[50.09,72.33],to:[59.1,68.88]};
const frontLen=d2(frontEdge.from,frontEdge.to);
const redOverture=overturePolys.find(f=>f.id===redId);
const offset={dLocalX:r2(measuredCenter[0]-redOverture.centroidLocal[0]),dLocalZ:r2(measuredCenter[1]-redOverture.centroidLocal[1]),distanceM:r2(d2(measuredCenter,redOverture.centroidLocal)),overtureCentroid:redOverture.centroidLocal,measuredCenter:measuredCenter.map(r2)};
const overExtent=redOverture.ringLocal.slice(0,-1);
const overtureExtent={widthM:r2(d2(overExtent[0],overExtent[1])),depthM:r2(d2(overExtent[1],overExtent[2])),areaM2:redOverture.areaM2};
const measuredExtent={widthM:r2(collisionBox.maxX-collisionBox.minX),depthM:r2(collisionBox.maxZ-collisionBox.minZ)};

const patchByName=Object.fromEntries(house.patches.map(p=>[p.name,p]));
const redSurfaces=[
 {role:'entrance-gate',label:'Folding metal entrance gate',kind:'vertical',patchNames:['Left folded metal gate leaf','Right folded metal gate leaf'],method:'A',tracks:['left_pier_ground','right_pier_ground','right_pier_cap','gate_pier_left_cap'],geometry:{kind:'parametric',basis:'triangulated',trackIds:['left_pier_ground','right_pier_ground'],setbackM:0.28,setbackBasis:'estimated'},appearance:{gateType:'folding-metal',basis:'observed'},reason:null,occluders:['gate-bars','awning-shadow','interior-motorbike'],verificationDimension:['gateWidthM','gateHeightM','gatePlacementVsRoadEdge'],customQuad:()=>[[leftPier[0],0,leftPier[2]],[rightPier[0],0,rightPier[2]],[rightPier[0],2.78,rightPier[2]],[leftPier[0],2.78,leftPier[2]]]},
 {role:'pier-left',label:'Left red-trim gate pier',kind:'solid',patchNames:['Left red-trim pier'],method:'A',tracks:['left_pier_ground','gate_pier_left_cap'],appearance:{material:'painted masonry',basis:'observed'},occluders:[],verificationDimension:['pierWidthM','pierHeightM','pierCapProfile']},
 {role:'pier-right',label:'Right red-trim gate pier',kind:'solid',patchNames:['Right red-trim pier'],method:'A',tracks:['right_pier_ground','right_pier_cap'],appearance:{material:'painted masonry',basis:'observed'},occluders:[],verificationDimension:['pierWidthM','pierHeightM','pierCapProfile']},
 {role:'front-wall',label:'Front plaster wall with red-framed infill and notice board',kind:'vertical',patchNames:['Front plaster and red-framed infill','Attached notice board'],method:'A',tracks:['front_grille_floor','plinth_top_left','board_tl','board_tr','board_br','board_bl'],appearance:{material:'painted plaster + red trim',basis:'observed'},occluders:['bougainvillea-tree'],verificationDimension:['frontageWidthM','panelLayout','trimDepthM']},
 {role:'front-grille',label:'Upper front steel grille and transom',kind:'vertical',patchNames:['Front metal grille','Grille transom above entrance'],method:'A',tracks:['front_grille_upper_left'],appearance:{material:'stainless steel',basis:'observed'},occluders:['grille-bars','bougainvillea-tree','hanging-lantern'],verificationDimension:['grilleWidthM','grilleHeightM','barPattern']},
 {role:'front-right-wall',label:'Right plaster wall with side shutter',kind:'vertical',patchNames:['Right plaster wall with side shutter'],method:'B',tracks:[],appearance:{material:'painted plaster',basis:'observed'},methodNote:'observed pixel plane locked; right-hand shutter edge outside build coverage',occluders:['bougainvillea-tree'],verificationDimension:['rightWallWidthM','shutterPosition']},
 {role:'awning',label:'Sheet-metal awning and fascia above gate',kind:'horizontal',patchNames:['Sheet-metal awning underside'],method:'B',tracks:['awning_tip_left','front_grille_upper_left'],appearance:{material:'painted sheet metal, dark soffit',basis:'observed'},methodNote:'soffit observed; outer fascia corners estimated from single triangulated tip',occluders:['overhead-wires'],verificationDimension:['awningDepthM','awningTipHeightM','awningWidthM','fasciaProfile']},
 {role:'threshold',label:'Terracotta tiled threshold / recess',kind:'horizontal',patchNames:['Terracotta tiled threshold','Recess visible through the gate','Concrete at the street threshold'],method:'A',tracks:['left_pier_ground','right_pier_ground'],appearance:{material:'terracotta tile + concrete',basis:'observed'},occluders:['gate-bars'],verificationDimension:['thresholdWidthM','recessDepthM','tilePitch']},
 {role:'west-wall-base',label:'West alley wall base, painted panels and metal lattice',kind:'vertical',patchNames:['West side painted base','West side metal lattice'],method:'A',tracks:['left_pier_ground','side_join_grille_base','side_join_upper'],appearance:{material:'painted plaster + steel lattice',basis:'observed'},occluders:['overhead-wires','bougainvillea-tree'],verificationDimension:['westWallLengthM','latticeHeightM','joinResidualPx']},
 {role:'west-wall-upper',label:'West wall plaster, louver and upper flank',kind:'vertical',patchNames:['West wall plaster and louver','West upper wall above the cornice'],method:'A',tracks:['side_join_upper'],appearance:{material:'painted plaster',basis:'observed'},occluders:['overhead-wires'],verificationDimension:['westWallHeightM','louverPositionM','joinResidualPx']},
 {role:'upper-arches',label:'Upper loggia: twin arches, twin windows, decorated eaves',kind:'vertical',patchNames:['Upper arches, twin windows and decorated eaves'],method:'B',tracks:['gable_ridge','gable_left_cap'],appearance:{material:'painted plaster + timber eaves',basis:'observed'},methodNote:'plane arch-wall is a translate offset of the front plane; upper recess depth estimated',occluders:['bougainvillea-tree','overhead-wires','flags'],verificationDimension:['upperFloorHeightM','archSpacingM','upperSetbackM']},
 {role:'upper-veranda-recess',label:'Recessed upper veranda wall',kind:'vertical',patchNames:['Recessed upper veranda wall','Veranda junction and balcony sill'],method:'B',tracks:['front_grille_upper_left'],appearance:{material:'painted plaster',basis:'observed'},methodNote:'recess plane offset estimated 0.95 m',occluders:['bougainvillea-tree'],verificationDimension:['verandaDepthM','sillWidthM']},
 {role:'veranda-column',label:'Upper veranda column',kind:'solid',patchNames:['Upper veranda column'],method:'B',tracks:[],appearance:{material:'white painted round column',basis:'observed'},methodNote:'layout inferred from the single view through the grille',occluders:['grille-bars'],verificationDimension:['columnDiameterM','columnHeightM','columnCount']},
 {role:'gable',label:'Tiled gable with floral medallion and moulded cornice',kind:'vertical',patchNames:['Tiled gable and decorative medallion'],method:'A',tracks:['gable_ridge','gable_emblem','gable_left_cap'],appearance:{material:'painted plaster + roof tile',basis:'observed'},occluders:['hanging-lantern','overhead-wires'],verificationDimension:['gableRidgeHeightM','gableWidthM','medallionPresent']},
 {role:'main-roof',label:'Main roof (front/back slopes, hips)',kind:'sloped',patchNames:['Estimated main roof front slope','Estimated main roof back slope','Estimated main roof west hip','Estimated main roof east hip'],method:'C',tracks:[],appearance:{material:'procedural tile color sampled from photo',basis:'procedural'},methodNote:'no unobstructed view of roof slopes; footprint + gable ridge module',occluders:[],verificationDimension:['ridgeHeightM','eaveOverhangM']},
 {role:'rear-wall',label:'Main rear wall',kind:'vertical',patchNames:['Estimated main rear wall'],method:'C',tracks:[],appearance:{material:'neutral procedural plaster',basis:'procedural'},methodNote:'unobserved; no capture faces the rear',occluders:[],verificationDimension:['buildingDepthM']},
 {role:'east-wall',label:'Main east wall (toward neighbour)',kind:'vertical',patchNames:['Estimated main east wall'],method:'C',tracks:[],appearance:{material:'neutral procedural plaster',basis:'procedural'},methodNote:'unobserved; no capture faces the east side',occluders:[],verificationDimension:['buildingWidthM']},
 {role:'veranda-wing',label:'Veranda wing roof and walls',kind:'sloped',patchNames:['Estimated veranda wing roof west slope','Estimated veranda wing roof east slope','Estimated veranda wing west wall','Estimated veranda wing east wall','Estimated veranda backing wall'],method:'C',tracks:[],appearance:{material:'neutral procedural plaster + tile sample',basis:'procedural'},methodNote:'only oblique fragments through tree and grille; enclosure estimated',occluders:['bougainvillea-tree','grille-bars'],verificationDimension:['wingWidthM','wingDepthM','wingEaveHeightM']},
 {role:'interior-recess',label:'Recessed entry interior visible through gate',kind:'vertical',patchNames:['Recess visible through the gate'],method:'B',tracks:['left_pier_ground','right_pier_ground'],appearance:{material:'dark plaster + inner arches',basis:'observed'},methodNote:'visible depth only; plane offset estimated 1.2 m',occluders:['gate-bars','interior-motorbike'],verificationDimension:['recessDepthM','innerArchCount']}
];

// classify status per contract
const allTracks=Object.keys(te);
const rmsList=allTracks.map(k=>te[k].rmsPixels).sort((a,b)=>a-b);
const buildSet=house.sources.map(s=>s.id);
for(const s of redSurfaces){
 s.surfaceId=`${redBid}/${s.role}`;s.buildingId=redBid;
 const trackEv=(s.tracks||[]).filter(t=>te[t]).map(t=>({trackId:t,rmsPx:te[t].rmsPixels,xyz:te[t].xyz,images:te[t].images}));
 const maxRms=trackEv.length?Math.max(...trackEv.map(t=>t.rmsPx)):null;
 const patches=(s.patchNames||[]).map(n=>patchByName[n]).filter(Boolean);
 let quad=null;
 if(s.customQuad)quad=s.customQuad();
 else if(patches[0]?.xyz)quad=quadFromPatch(patches[0]);
 const plane=quad?planeOfQuad(quad,measuredCenter):null;
 const evidenceCaptures=[...new Set([...trackEv.flatMap(t=>t.images),...patches.map(p=>p.photo).filter(Boolean)])];
 let status,statusReason;
 if(s.method==='A'){
  if(maxRms!=null&&maxRms>10){status='needs-review';statusReason=`key-point residual ${maxRms} px > 10 px M2 cap`;}
  else if(s.role==='entrance-gate'){status='needs-review';statusReason='gate leaf fold angle and 0.28 m leaf setback are estimates (folded leaves, not closed state)';}
  else{status='accepted';statusReason=maxRms!=null?`triangulated tracks; max key-point residual ${maxRms} px (<=10 px); build-set median ${median(rmsList)} px`:'triangulated plane from multi-view tracks';}
 }else if(s.method==='B'){status='needs-review';statusReason=s.methodNote||'method B: single-direction or bounded-depth estimate';}
 else{status='draft';statusReason='method C: unobserved / footprint+module estimate; scheduled for reshoot';}
 s.methodReason=s.method==='A'?'>=3 capture centres with overlapping geometry and useful intersection angles; triangulated key points + fitted plane (method A)'
  :s.method==='B'?'partial or single-direction coverage with identifiable plane and architectural cues; visible part locked, depth bounded (method B)'
  :'no licensed image of this face; aggregated from footprint and local module distribution, flagged estimate (method C)';
 s.status=status;s.statusReason=statusReason;delete s.methodNote;
 const g0=s.geometry||{};
 s.geometry={kind:'parametric',basis:g0.basis||(s.method==='A'?'triangulated':s.method==='B'?'observed-plane':'footprint-estimate'),...g0,plane,quad:quad?quad.map(p=>p.map(v=>+v.toFixed(4))):null};
 s.source={patches:s.patchNames||[],tracks:trackEv,captures:evidenceCaptures};
 s.tracks=trackEv;
 s.evidence={captures:evidenceCaptures,trackIds:trackEv.map(t=>t.trackId),maxRmsPx:maxRms,buildSetCaptures:evidenceCaptures.filter(c=>buildSet.includes(c))};
 s.review={status,reason:statusReason,releaseAllowed:false};
 delete s.patchNames;delete s.tracks;
}
function median(a){const m=a.length>>1;return a.length?+(a.length%2?a[m]:(a[m-1]+a[m])/2).toFixed(2):null;}
// order surfaces: street-facing first sorted by role priority
const roleOrder=['entrance-gate','pier-left','pier-right','front-wall','front-grille','front-right-wall','awning','threshold','interior-recess','west-wall-base','west-wall-upper','upper-arches','upper-veranda-recess','veranda-column','gable','main-roof','rear-wall','east-wall','veranda-wing'];
redSurfaces.sort((a,b)=>roleOrder.indexOf(a.role)-roleOrder.indexOf(b.role));
redRow.surfaces=redSurfaces.map(s=>({surfaceId:s.surfaceId,role:s.role,kind:s.kind,method:s.method,methodReason:s.methodReason,status:s.status,statusReason:s.statusReason,appearance:s.appearance,source:s.source,occluders:s.occluders,verificationDimension:s.verificationDimension,review:s.review}));
// other row houses: single provisional front surface each
for(const r of row){
 if(r.buildingId===redBid)continue;
 const ring=r.footprintOverture.localRing;
 let edge=null;
 for(let i=0;i<ring.length-1;i++){const a=ring[i],b=ring[i+1];const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];const near=nearestOnPolyline(street,mid);if(!edge||near.dist<edge.dist){const dir=norm2(sub(b,a));let n=[-dir[1],dir[0]];if(n[0]*(mid[0]-r.centroidLocal[0])+n[1]*(mid[1]-r.centroidLocal[1])<0)n=[-n[0],-n[1]];edge={a,b,mid,dist:near.dist,normal:n,chainage:near.chainage};}}
 r.front={from:edge.a.map(r2),to:edge.b.map(r2),midpoint:edge.mid.map(r2),outwardNormal:edge.normal.map(r4),widthM:r2(d2(edge.a,edge.b)),chainageM:r2(edge.chainage)};
 r.surfaces=[{surfaceId:`${r.buildingId}/front`,role:'street-front',kind:'vertical',method:'C',methodReason:'no per-house surface evidence yet; footprint + row context only',status:'draft',statusReason:'method C: Overture footprint edge, not yet verified against imagery or cadastral data',geometry:{kind:'footprint-edge',plane:{mid:[edge.mid[0],0,edge.mid[1]],normal:[edge.normal[0],0,edge.normal[1]]}},appearance:{basis:'unknown'},source:{patches:[],tracks:[],captures:[]},evidence:{captures:[]},occluders:[],verificationDimension:['frontageWidthM','heightM','entrancePosition'],review:{status:'draft',reason:'row-context only; needs surface pass',releaseAllowed:false}}];
}

// ---------- row-level findings / unresolved / review ----------
const findings=[
 {id:'F1',severity:'high',subject:'Overture roofprint for red house',detail:`Overture centroid ${redOverture.centroidLocal} vs measured shell centre ${measuredCenter.map(r2)}: offset (${offset.dLocalX} m X, ${offset.dLocalZ} m Z) = ${offset.distanceM} m. Extent ${overtureExtent.widthM}×${overtureExtent.depthM} m (area ${overtureExtent.areaM2} m²) vs measured collision bbox ${measuredExtent.widthM}×${measuredExtent.depthM} m; single Google Open Buildings source (confidence 0.7936, ODbL-1.0). If the roofprint were overlaid on imagery, it sits ~${offset.distanceM} m north of the measured shell centre.`,impact:'Building identity/spatial join is provisional; do not use the Overture ring for geometry or colliders.',action:'Keep measured footprint as authoritative for ${redBid}; flag Overture offset in GIS; acquire cadastral/survey reference before mapping Overture identity to other row houses.'},
 {id:'F2',severity:'high',subject:'West side join residuals',detail:`Track side_join_grille_base RMS ${te.side_join_grille_base.rmsPixels} px (${te.side_join_grille_base.images.length} views), side_join_upper RMS ${te.side_join_upper.rmsPixels} px; front_grille_upper_left ${te.front_grille_upper_left.rmsPixels} px. Two side-join key points exceed the 10 px M2 cap.`,impact:'West side plane/junction is not acceptable for M2 until refit or verified from new angles.',action:'Reshoot west alley side (stops C/D) and refit side plane (G2).'},
 {id:'F3',severity:'medium',subject:'Row footprint provenance is single-source',detail:`OSM building footprints covering the row: ${osmBuildingsInRow()}; all 13 row houses come from Overture/Google Open Buildings only. Footprints are roofprints (eaves), not wall lines.`,impact:'No independent footprint cross-check for 12 pending row houses.',action:'Digitise fascia/wall line in next survey pass; use OSM cadence for cross-check if available.'},
 {id:'F4',severity:'medium',subject:'Imagery is single-pass, single-day, single-author',detail:`All ${cands.length} captures: author bemaps2_hn, 2023-11-15, 2 sequences, 360° spherical only; none shows rear/north or east side of red house; build set (${buildSet.length}) and verification set (${cands.length-buildSet.length}) split by capture id, zero overlap.`,impact:'No multi-date change detection; rear/east/roof unobserved.',action:'Reshoot route (see reshoot.json); schedule another date/season for change check.'},
 {id:'F5',severity:'medium',subject:'Occluders persistent on street frontage',detail:'Every street-front capture has overhead wires across the upper facade; bougainvillea tree occludes the east part of the front/right wall; hanging lantern in front of the gable; street sign pole in front of the right framed panel; foreground people/motorbikes/cyclist in several captures.',impact:'Upper front/grille patches are partially occluded; verification silhouettes must mask occluders.',action:'Use occlusion flags in surface matrix; consider capture from inside/close or different height; reweight patch evidence away from occluded pixels.'},
 {id:'F6',severity:'low',subject:'Licensing/privacy',detail:'All imagery (c) bemaps2_hn via Mapillary, CC BY-SA 4.0 (attribution + share-alike). Faces/plates blurred in source views; two captures show foreground people. Raw images stay private in data/raw/laphu-house; only derived atlas pixels in public build with attribution.',impact:'Redistribution of raw imagery requires CC BY-SA compliance; derived texture is a derivative.',action:'Keep raw data private; credit source in attribution; no raw image redistribution.'}
];
function osmBuildingsInRow(){
 let n=0;
 for(const e of areas.elements){if(e.type!=='way'||!e.tags?.building||!e.geometry)continue;
  const pts=e.geometry.map(g=>toLocal(g.lon,g.lat));const c=centroid([...pts,pts[0]]);
  if(c[0]>=30&&c[0]<=125&&c[1]>=45&&c[1]<=95)n++;}
 return n;
}

// ---------- image catalog ----------
const AUDIT={
 '3634175706844496':{scene:'red-house front elevation from street',target:'red',occluders:['overhead-wires','hanging-lantern','bougainvillea-tree','flags'],privacyBlurObserved:false},
 '1032166334733908':{scene:'red-house front + west neighbour, street level',target:'red',occluders:['overhead-wires','hanging-lantern','flags','bougainvillea-tree','street-sign-pole','person-foreground'],privacyBlurObserved:true},
 '1041426900431907':{scene:'red-house front from WSW with west neighbour',target:'red',occluders:['overhead-wires','hanging-lantern','flags','bougainvillea-tree','street-sign-pole','person-foreground'],privacyBlurObserved:true},
 '347087154635886':{scene:'red-house front-left oblique close, gate + upper grille',target:'red',occluders:['overhead-wires','hanging-lantern','bougainvillea-tree','street-sign-pole','bucket'],privacyBlurObserved:false},
 '308046602061256':{scene:'red-house front-right upper grille + framed panels',target:'red',occluders:['overhead-wires','bougainvillea-tree','hanging-lantern'],privacyBlurObserved:false},
 '881304290241660':{scene:'red-house west end of grille + framed panel close-up',target:'red',occluders:['overhead-wires','bougainvillea-tree'],privacyBlurObserved:false},
 '7026511420742354':{scene:'red-house gate + piers + awning underside close-up',target:'red',occluders:['gate-bars','awning-shadow','interior-motorbike','overhead-wires'],privacyBlurObserved:true},
 '1063484284806251':{scene:'red-house west side wall + lattice from alley',target:'red',occluders:['overhead-wires','bougainvillea-tree','flags'],privacyBlurObserved:false},
 '1410822449858628':{scene:'red-house front from street with right wall and notice board',target:'red',occluders:['overhead-wires','hanging-lantern','flags','bougainvillea-tree','street-sign-pole'],privacyBlurObserved:false},
 '6878686365543355':{scene:'red-house west side wall from alley, oblique',target:'red',occluders:['overhead-wires','bougainvillea-tree'],privacyBlurObserved:false},
 '361895486201905':{scene:'red-house front elevation wide with east neighbour (pink house) context',target:'red',occluders:['overhead-wires','bougainvillea-tree','person-foreground'],privacyBlurObserved:true},
 '249848458097020':{scene:'red-house front elevation from street',target:'red',occluders:['overhead-wires','bougainvillea-tree'],privacyBlurObserved:false},
 '899341835241466':{scene:'red-house gate, left piers, awning underside and grille',target:'red',occluders:['overhead-wires','parked-truck','interior-motorbike','gate-bars'],privacyBlurObserved:true},
 '337419198931532':{scene:'red-house gate close-up, piers, awning underside, interior',target:'red',occluders:['overhead-wires','interior-motorbike','gate-bars','person-foreground','bougainvillea-tree'],privacyBlurObserved:true},
 '358673096644114':{scene:'red-house front grille close-up above framed panel',target:'red',occluders:['grille-bars','awning-shadow'],privacyBlurObserved:false},
 '773610431448793':{scene:'west-row ornate white house close (row neighbour context)',target:'row-neighbour-west',occluders:['window-reflection','shutter'],privacyBlurObserved:false},
 '362177889560712':{scene:'west-row ornate white house close with dark-marble neighbour',target:'row-neighbour-west',occluders:['window-reflection'],privacyBlurObserved:false},
 '925689798974587':{scene:'west-row white house + grey roller-shutter neighbour with motorbikes',target:'row-neighbour-west',occluders:['interior-motorbike','parked-bicycle','parked-car'],privacyBlurObserved:true},
 '375805434890582':{scene:'west-row ornate white house close-up (medallion + window)',target:'row-neighbour-west',occluders:['window-reflection'],privacyBlurObserved:false},
 '1578290136275277':{scene:'west-row grey shutters + ornate white house',target:'row-neighbour-west',occluders:['parked-bicycle','interior-motorbike'],privacyBlurObserved:false},
 '1008501783782887':{scene:'west-row front perspective along street',target:'row-neighbour-west',occluders:['overhead-wires','parked-bicycle'],privacyBlurObserved:false},
 '372664001878393':{scene:'west-row shutter house + street perspective',target:'row-neighbour-west',occluders:['overhead-wires','parked-bicycle','parked-car','flags','wall-mural','temple-roof'],privacyBlurObserved:false},
 '1096607824673692':{scene:'west-row white house close + street perspective',target:'row-neighbour-west',occluders:['overhead-wires','parked-bicycle','parked-car','flags','wall-mural'],privacyBlurObserved:false},
 '200344136454032':{scene:'west-row white house oblique + street perspective',target:'row-neighbour-west',occluders:['overhead-wires','parked-bicycle','parked-car','flags','wall-mural'],privacyBlurObserved:false}
};
function rowImages(){
 const build=new Set(buildSet);
 const perPatch={};
 for(const p of house.patches){if(!p.photo)continue;perPatch[p.photo]=(perPatch[p.photo]||0)+1;}
 const sorted=[...cands].sort((a,b)=>new Date(a.captured)-new Date(b.captured));
 // near-duplicate clusters: same sequence & consecutive gap <= 3 s
 const cluster=new Map();let cid=0,prev=null;
 for(const c of sorted){const t=new Date(c.captured).getTime();
  if(!prev||prev.sequence!==c.sequence||t-prev.t>3000)cid++;
  cluster.set(c.id,'seq-'+String(cid).padStart(2,'0'));prev=c;}
 const gateMid=gate.midpoint;
 return sorted.map(c=>{
  const v=viewsById[c.id]||{};
  const audit=AUDIT[c.id]||{scene:'uninspected',target:'unknown',occluders:[],privacyBlurObserved:false};
  const role=build.has(c.id)?'build':'verification';
  const pos=c.xy||toLocal(c.position[0],c.position[1]);
  const nearRow=row.map(r=>({id:r.buildingId,d:d2(pos,r.centroidLocal)})).sort((a,b)=>a.d-b.d);
  return {captureId:c.id,viewId:c.id,role,adjustSet:false,
   inBuildSources:build.has(c.id),usedByAtlasPatches:perPatch[c.id]||0,
   sensor:{camera:c.camera,width:c.width,height:c.height,orientation:c.orientation,viewWidth:v.width||null,viewHeight:v.height||null,hFovDeg:v.hfov??null},
   geometry:{positionWgs84:c.position,positionLocal:c.xy,headingCamDeg:r4(c.heading),viewHeadingDeg:v.heading!=null?r4(v.heading):null,targetLocal:c.target,rotation:c.rotation},
   captured:c.captured,sequence:c.sequence,sequenceGroup:cluster.get(c.id),author:c.author,license:'CC BY-SA 4.0 (Mapillary)',attribution:'© bemaps2_hn / Mapillary, CC BY-SA 4.0',
   positionSource:c.positionSource,headingSource:c.headingSource,
   distances:{toAnchorM:r2(d2(pos,house.anchor)),toGateM:r2(d2(pos,gateMid))},
   scene:audit.scene,target:audit.target,nearestRowHouses:nearRow.slice(0,2).map(n=>({buildingId:n.id,centroidM:r2(n.d)})),
   occluders:audit.occluders,occlusionFlags:audit.occluders.length?['partially-occluded']:['clear'],
   occlusionAudit:'visual-image-audit',privacyBlurObserved:audit.privacyBlurObserved,
   rawFile:`data/raw/laphu-house/${c.id}.jpg`,viewFile:`data/raw/laphu-house/${c.id}-view.jpg`,
   sha256:{raw:fileSha(`data/raw/laphu-house/${c.id}.jpg`),view:fileSha(`data/raw/laphu-house/${c.id}-view.jpg`)}};
 });
}
const catalog=rowImages();
const buildIds=catalog.filter(i=>i.role==='build').map(i=>i.captureId);
const verIds=catalog.filter(i=>i.role==='verification').map(i=>i.captureId);
const overlap=[...new Set(buildIds.filter(id=>verIds.includes(id)))];
if(overlap.length)throw new Error('Build/verification image overlap: '+overlap.join(','));
const imagesDoc={schemaVersion:1,generatedBy:'scripts/row-survey.mjs',targetDate:'2023-11-15',
 license:{name:'CC BY-SA 4.0',source:'Mapillary',author:'bemaps2_hn',attribution:'© bemaps2_hn / Mapillary, CC BY-SA 4.0',requirements:['credit author + Mapillary + licence link','indicate changes (derived extracts/atlas)','share-alike for adaptations'],rawRedistribution:'not cleared for public build; raw JPGs remain local under data/raw/laphu-house'},
 split:{build:{count:buildIds.length,captureIds:buildIds,rule:'member of house.json sources and/or reference patches'},
  adjust:{count:0,captureIds:[],rule:'reserved for detector/threshold calibration; none used because geometry is track-derived and thresholds are uncallibrated in G1'},
  verification:{count:verIds.length,captureIds:verIds,rule:'never referenced by house.json sources, reference patches or atlas',primaryRedHouseVerification:['361895486201905','249848458097020'],detailRedHouseVerification:['899341835241466','337419198931532','358673096644114'],rowContextVerification:['773610431448793','362177889560712','925689798974587','375805434890582','1578290136275277','1008501783782887','372664001878393','1096607824673692','200344136454032']}},
 overlapCheck:{buildVsVerification:overlap,adjustVsAny:[],pass:overlap.length===0},
 captures:catalog};
write('images.json',imagesDoc);

// ---------- surface x capture matrix ----------
function captureRelation(pos,s){
 const d=d2(pos,s.mid);const v=norm2(sub(pos,s.mid));const cos=v[0]*s.normal[0]+v[1]*s.normal[1];
 const clamp=Math.max(-1,Math.min(1,cos));const angle=+(Math.acos(clamp)*180/Math.PI).toFixed(1);
 let visibility;
 if(cos<0.15)visibility='behind';
 else if(angle<=45&&d<=20)visibility='direct';
 else if(angle<=65&&d<=35)visibility='oblique';
 else if(angle<=85&&d<=50)visibility='grazing';
 else visibility='outside';
 return {distanceM:r2(d),angleToNormalDeg:angle,frontFacing:cos>=0.15,visibility};
}
const matrixSurfaces=[
 ...redSurfaces.filter(s=>['entrance-gate','pier-left','pier-right','front-wall','front-grille','front-right-wall','awning','threshold','west-wall-base','west-wall-upper','upper-arches','upper-veranda-recess','veranda-column','gable'].includes(s.role)).map(s=>{const q=s.geometry.quad;const p=s.geometry.plane;const xs=q.map(v=>v[0]),zs=q.map(v=>v[2]);return {surfaceId:s.surfaceId,buildingId:redBid,role:s.role,mid:[p.mid[0],p.mid[2]],normal:[p.normal[0],p.normal[2]],status:s.status};}),
 ...row.filter(r=>r.buildingId!==redBid).map(r=>({surfaceId:`${r.buildingId}/front`,buildingId:r.buildingId,role:'street-front',mid:r.front.midpoint,normal:r.front.outwardNormal,status:'draft'}))
];
const matrix={schemaVersion:1,note:'surface row midpoints/normals in La Phu local metres (x east, z south); camera positions from Mapillary SfM candidates.json; occluder flags come from images.json visual audit',rows:matrixSurfaces.map(s=>({surfaceId:s.surfaceId,buildingId:s.buildingId,role:s.role,midpointLocal:[r2(s.mid[0]),r2(s.mid[1])],outwardNormal:[r4(s.normal[0]),r4(s.normal[1])],status:s.status,captures:Object.fromEntries(catalog.map(c=>{const rel=captureRelation(c.geometry.positionLocal||toLocal(c.geometry.positionWgs84[0],c.geometry.positionWgs84[1]),s);return [c.captureId,{...rel,role:c.role,occluders:c.occluders}];}))}))};
write('surface-matrix.json',matrix);

// ---------- measurements ----------
const measurementRows=[];for(const p of house.patches){if(!p.xyz)continue;const q=p.xyz;const e=[];for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length];e.push(r4(alcove(a,b)));}
 const px=p.outline?{uMin:Math.min(...p.outline.map(v=>v[0])),uMax:Math.max(...p.outline.map(v=>v[0])),vMin:Math.min(...p.outline.map(v=>v[1])),vMax:Math.max(...p.outline.map(v=>v[1]))}:null;
 measurementRows.push({patch:p.name,plane:p.plane,confidence:p.confidence,photo:p.photo||null,pixelBox:px,worldQuadEdgeLengthsM:e,worldBboxM:{width:r4(Math.max(...q.map(v=>v[0]))-Math.min(...q.map(v=>v[0]))),height:r4(Math.max(...q.map(v=>v[1]))-Math.min(...q.map(v=>v[1]))),depth:r4(Math.max(...q.map(v=>v[2]))-Math.min(...q.map(v=>v[2])))}});}
const measurementsDoc={schemaVersion:1,units:'metres, La Phu local x east / y up / z south; angles degrees',
 coordinateFrame:{proj4:PROJ,localOriginWgs84:entry.origin,note:'local x = proj x, local z = -proj y'},
 gate,gateGroundCheck:{distanceToStreetCenterlineM:{leftPier:r2(nearestOnPolyline(street,[leftPier[0],leftPier[2]]).dist),rightPier:r2(nearestOnPolyline(street,[rightPier[0],rightPier[2]]).dist)}},
 overall:{collisionRingLocal:collision,collisionBbox:Object.fromEntries(Object.entries(collisionBox).map(([k,v])=>[k,r2(v)])),measuredCenterLocal:measuredCenter.map(r2),measuredExtentM:measuredExtent,overtureExtentM:overtureExtent,overtureOffset:offset,frontEdgeM:r4(frontLen),frontEdgeEndpoints:frontEdge,gableRidgeY:te.gable_ridge.xyz[1],gableEmblemY:te.gable_emblem.xyz[1],upperRoofRightY:te.upper_roof_right.xyz[1]},
 independentLengthCheck:{requiredFor:'confirm metre scale with unused verification captures',status:'pending-g2',plan:'reproject gate pier ground track points into verification views 361895486201905 and 249848458097020 through the runtime house frame and compare rendered pixel distance with manually read pixel distance; also compare gate width with street-frontage pixel scale in 249848458097020',targetTolerancePct:5},
 trackResiduals:Object.fromEntries(Object.entries(te).map(([k,v])=>[k,{rmsPx:v.rmsPixels,xyz:v.xyz,images:v.images}]).sort((a,b)=>a[0].localeCompare(b[0]))),
 patchMeasurements:measurementRows,
 uncertainty:house.uncertainty};
write('measurements.json',measurementsDoc);

// ---------- identifying features (red house) ----------
const features=[
 {id:'rf-01',feature:'Two red-trimmed gate piers with white inset panels and stepped red caps',evidence:[{captureId:'3634175706844496',region:'left/right of gate opening'},{captureId:'1032166334733908',region:'gate foreground'},{captureId:'337419198931532',region:'both piers and caps close-up'},{captureId:'249848458097020',region:'full front'}],measured:{widthTrack:'gate.widthPlanM',heightTracks:['gate_pier_left_cap','right_pier_cap'],widthM:gate.widthPlanM,heightM:[gate.leftPierHeightM,gate.rightPierHeightM]},verificationDimension:['gateWidthM','gateHeightM','pierCapProfile'],basis:'triangulated'},
 {id:'rf-02',feature:'Folding stainless-steel gate leaves, vertical bars, leaves folded open against piers',evidence:[{captureId:'1032166334733908',region:'gate opening'},{captureId:'337419198931532',region:'gate opening close-up'},{captureId:'899341835241466',region:'left leaf and interior'}],measured:{pierToPierM:gate.widthPlanM,leafSetbackM:0.28},verificationDimension:['gateType','leafCount','barPitch'],basis:'observed (fold angle estimated)'},
 {id:'rf-03',feature:'Upper front steel grille band with diamond-point pickets, perforated lower mesh panels and transom',evidence:[{captureId:'358673096644114',region:'grille close-up'},{captureId:'881304290241660',region:'west end of grille'},{captureId:'308046602061256',region:'grille + framed panels'},{captureId:'347087154635886',region:'grille from west oblique'}],measured:{upperLeftTrack:te.front_grille_upper_left.xyz},verificationDimension:['grilleWidthM','grilleHeightM','barPattern'],basis:'triangulated+observed'},
 {id:'rf-04',feature:'Red-framed rectangular plaster panels and red trim banding at the low front/pier faces',evidence:[{captureId:'308046602061256',region:'lower right framed panels'},{captureId:'881304290241660',region:'lower west framed panel'},{captureId:'3634175706844496',region:'front wall lower band'}],measured:{},verificationDimension:['panelLayout','trimDepthM','frontageWidthM'],basis:'observed'},
 {id:'rf-05',feature:'Sheet-metal awning/canopy over gate with dark soffit and white fascia',evidence:[{captureId:'337419198931532',region:'awning soffit above gate'},{captureId:'899341835241466',region:'awning underside'},{captureId:'347087154635886',region:'awning from west'}],measured:{awningTip:te.awning_tip_left.xyz,grilleUpperLeft:te.front_grille_upper_left.xyz},verificationDimension:['awningDepthM','awningTipHeightM','awningWidthM','fasciaProfile'],basis:'partly triangulated'},
 {id:'rf-06',feature:'Upper loggia with twin arched openings, white columns and recessed veranda',evidence:[{captureId:'1032166334733908',region:'upper storey above grille'},{captureId:'1041426900431907',region:'upper storey'},{captureId:'1410822449858628',region:'upper storey'},{captureId:'361895486201905',region:'upper storey with east neighbour'}],measured:{recessOffsetM:0.95},verificationDimension:['upperSetbackM','archCount','upperFloorHeightM','columnCount'],basis:'estimated-depth (method B)'},
 {id:'rf-07',feature:'Tiled gable with white floral medallion and moulded cornice/dentils',evidence:[{captureId:'3634175706844496',region:'gable'},{captureId:'1032166334733908',region:'gable top centre'},{captureId:'1410822449858628',region:'gable'}],measured:{ridgeY:te.gable_ridge.xyz[1],emblem:te.gable_emblem.xyz,leftCap:te.gable_left_cap.xyz},verificationDimension:['gableRidgeHeightM','gableWidthM','medallionPresent'],basis:'triangulated'},
 {id:'rf-08',feature:'Recessed entry with terracotta tiled threshold and twin dark inner arches visible through gate',evidence:[{captureId:'337419198931532',region:'through gate opening'},{captureId:'899341835241466',region:'recess interior'},{captureId:'7026511420742354',region:'gate + interior'}],measured:{recessOffsetM:1.2},verificationDimension:['recessDepthM','thresholdWidthM','innerArchCount'],basis:'observed visible part; depth estimated'}
];
features.forEach(f=>{f.buildingId=redBid;});

// ---------- reshoot route ----------
const stops=[
 {stopId:'S1',priority:1,whereLocal:[50.8,75.9],headingTowardLocal:[50.2,3.8,71.6],targets:['front-wall','front-grille','awning','gable'],purpose:'Clean front elevation at camera height 4-5 m (ladder/monopod) above parked-vehicle line, filling overhead-wire occlusion by shooting from a slight offset/height; capture framing between piers and east corner.',blockers:['overhead-wires'],availability:'public street edge'},
 {stopId:'S2',priority:1,whereLocal:[45.8,71.6],headingTowardLocal:[46.9,3.2,67.2],targets:['west-wall-base','west-wall-upper'],purpose:'West alley side plane close, camera 2–3 m from wall at 2 angles (north-looking and south-looking) to refit side-join residuals 19.53/26.44 px.',blockers:['parked-truck (observed 2023-11-15)','narrow alley'],availability:'side alley (Ngách) - confirm public access and vehicle clearance'},
 {stopId:'S3',priority:2,whereLocal:[43.4,67.5],headingTowardLocal:[46.7,4.0,65.0],targets:['west-wall-upper','main-roof west hip'],purpose:'Oblique west-rear from alley to capture upper west flank, cornice return and roof hip line.',blockers:['tree canopy','walls'],availability:'side alley - confirm sightline'},
 {stopId:'S4',priority:2,whereLocal:[58.2,73.6],headingTowardLocal:[57.0,4.0,70.8],targets:['front-right-wall','awning east end','upper-arches'],purpose:'East-end front-right oblique for right wall/shutter, awning end closure and eaves return; avoids tree shadow if shot closer to facade.',blockers:['bougainvillea-tree'],availability:'public street edge'},
 {stopId:'S5',priority:3,whereLocal:[60.9,61.8],headingTowardLocal:[56.5,4.5,66.0],targets:['east-wall','main-roof east hip'],purpose:'East side/rear oblique if a public path exists behind row; otherwise mark unreachable and keep method C.',blockers:['unknown access behind row','neighbour fence'],availability:'unknown - survey access before scheduling'},
 {stopId:'S6',priority:3,whereLocal:[48.9,73.7],headingTowardLocal:[48.7,2.6,71.9],targets:['entrance-gate','threshold','interior-recess'],purpose:'Close low shot of gate leaves and threshold with leaves in same state as 2023-11-15, plus one frame with gate fully closed if owner permits.',blockers:['gate-bars','owner permission'],availability:'house frontage - ask owner'},
 {stopId:'S7',priority:3,whereLocal:[84.0,70.6],headingTowardLocal:[66.0,4.0,66.0],targets:['row fronts east of red house'],purpose:'Row context elevation chain east of ${redBid} to verify neighbour frontage/entrances.',blockers:[],availability:'public street'},
 {stopId:'S8',priority:3,whereLocal:[35.0,61.4],headingTowardLocal:[52.0,4.0,68.0],targets:['row fronts west of red house'],purpose:'Row context elevation chain west of ${redBid} (ornate white house, shutter houses) for lp-row-01..05 surface pass.',blockers:[],availability:'public street'}
];
const routePath=[[43.0,67.5],[45.8,71.8],[46.3,76.0],[50.8,75.9],[58.2,73.6],[63.5,72.0],[60.9,63.0]].map(p=>toLonLat(p[0],p[1]));
const reshootDoc={schemaVersion:1,goal:'close G1 imagery gaps: west side plane refit, unobstructed upper front/grille, right/east closure, rear access, closed gate state, row frontage pass',
 targetDateWindow:'any dry daytime; overcast preferred for even facade light; avoid 11:30-13:00 harsh sun',
 route:{type:'LineString',coordinates:routePath,localPolyline:routePath.map(([lon,lat])=>toLocal(lon,lat).map(r2))},
 stops:stops.map(s=>({...s,whereWgs84:toLonLat(...s.whereLocal),headingTowardWgs84:null})),
 notes:['Exact road positions are provisional (street-edge estimates), refine on site.','Do not enter private property; stop S5/S6 require access confirmation.','Keep same camera height ~2.3 m for comparison captures plus optional elevated 4-5 m.']};
write('reshoot.json',reshootDoc);

// ---------- versions ----------
const imagesIndexPath='data/raw/cities/laphu/reconstruction/images-105.712263_20.965124_105.750737_21.001253.json';
const imagesIndex=JSON.parse(fs.readFileSync(imagesIndexPath,'utf8'));
const hashes=(files)=>Object.fromEntries(files.map(f=>[f,{bytes:fs.existsSync(f)?fs.statSync(f).size:null,sha256:fileSha(f)}]));
const versionsDoc={schemaVersion:1,capturedAt:new Date().toISOString(),
 targetDate:'2023-11-15',
 coordinateFrame:{localProj4:PROJ,originWgs84:entry.origin,axis:'x east, y up, z south, metres',epsgWgs84:4326},
 sources:{
  osm:{files:hashes(['data/raw/cities/laphu/highways.json','data/raw/cities/laphu/areas.json','data/raw/cities/laphu/nodes.json']),osmBaseTimestamp:highways.osm3s?.timestamp_osm_base,license:'ODbL 1.0',copyright:highways.osm3s?.copyright},
  overture:{release:overtureSource.release,bbox:overtureSource.bbox,fetchedAt:overtureSource.fetchedAt,files:hashes(['data/raw/cities/laphu/laphu-buildings.geojson','data/raw/cities/laphu/laphu-buildings.geojson.source.json']),featureCount:overture.features.length,upstreamSource:'Google Open Buildings via Overture Maps',license:'ODbL-1.0 (per feature sources[].license)'},
  mapillaryHouseViews:{files:hashes(['data/raw/laphu-house/candidates.json','data/raw/laphu-house/views.json']),captureCount:cands.length,author:'bemaps2_hn',dateRange:{from:sortedTimes(cands)[0],to:sortedTimes(cands).at(-1)},license:'CC BY-SA 4.0'},
  reconstructionImageryIndex:{file:imagesIndexPath,bytes:fs.statSync(imagesIndexPath).size,sha256:fileSha(imagesIndexPath),fetchedAt:imagesIndex.fetchedAt,bbox:imagesIndex.bbox,images:imagesIndex.images?.length??null,eligibleViews:recon.imagery?.coverage?.eligibleViews??null,analyzedViews:recon.imagery?.analyzedViews??null,reviewedViews:recon.imagery?.reviewedViews??null,detections:recon.imagery?.detections??null,matchedBuildings:recon.imagery?.matchedBuildings??null},
  reconstructionCache:{files:hashes(['cities/laphu/reconstruction-observations.json','data/raw/cities/laphu/reconstruction/observations.json','data/raw/cities/laphu/reconstruction/reviewed-observations.json','data/raw/cities/laphu/reconstruction/matching.json','public/cities/laphu/reconstruction.json']),observations:Array.isArray(reconObs)?reconObs.length:reconObs.views?.length??null,note:'G1 uses cached reviewed observations only; no network calls (no Mapillary/OpenAI tokens in .env.local)'},
  terrain:{file:'public/cities/laphu/terrain.pack',zoom:entry.terrain?.zoom,sha256:fileSha('public/cities/laphu/terrain.pack'),source:entry.terrain?.source},
  buildingModel:{version:'v1 (frozen before G2)',files:hashes(['public/cities/laphu/house-poc/house.json','cities/laphu/house-poc/reference.json','public/cities/laphu/house-poc/photo-atlas.png'])},
  registryEntrySha256:sha(JSON.stringify(entry))
 },
 tooling:{script:'scripts/row-survey.mjs',node:process.version,proj4:JSON.parse(fs.readFileSync('node_modules/proj4/package.json','utf8')).version}
};
function sortedTimes(list){return list.map(c=>c.captured).sort();}
write('versions.json',versionsDoc);

// ---------- coordinate round-trip checks ----------
const rtPoints=[
 {name:'anchor',local:[house.anchor[0],house.anchor[1]]},
 {name:'left_pier_ground',local:[leftPier[0],leftPier[2]]},
 {name:'right_pier_ground',local:[rightPier[0],rightPier[2]]},
 {name:'collision_min',local:[collisionBox.minX,collisionBox.minZ]},
 {name:'collision_max',local:[collisionBox.maxX,collisionBox.maxZ]},
 {name:'red_overture_centroid',local:redOverture.centroidLocal},
 {name:'street_junction',local:[46.29,76.01]}
];
const rt=rtPoints.map(pt=>{const ll=toLonLat(pt.local[0],pt.local[1]);const back=toLocal(ll[0],ll[1]);const err=d2(pt.local,[back[0],back[1]]);return {name:pt.name,localM:pt.local.map(r4),wgs84:ll,roundTripLocalM:back.map(r6),errorM:+err.toFixed(6)};});
const roundTrip={maxErrorM:+Math.max(...rt.map(p=>p.errorM)).toFixed(6),limitM:0.02,pass:Math.max(...rt.map(p=>p.errorM))<0.02,points:rt,
 overtureRawCheck:(()=>{const src=overture.features.find(f=>f.id===redId).geometry.coordinates[0].map(([lon,lat])=>toLocal(lon,lat));const loc=redOverture.ringLocal;const err=src.map((p,i)=>d2(p,loc[i]));return {maxErrorM:+Math.max(...err).toFixed(4),note:'Overture geojson round-trip against stored local ring (rounding to 2 decimals expected)'};})()};
if(!roundTrip.pass)throw new Error('Coordinate round-trip exceeded 2 cm');
write('row.json',{
 schemaVersion:1,generatedBy:'scripts/row-survey.mjs',targetDate:'2023-11-15',ratingSystem:{A:'>=3 capture centres, overlapping geometry and useful intersection angles; triangulation + plane fit',B:'partial/single-direction coverage with identifiable plane and architectural cues; visible part locked, depth bounded',C:'no licensed image of the face; footprint + local module distribution, flagged estimate; schedule reshoot'},
 row:{name:'Đường La Phù / Ngõ 311 frontage chain near house 442ccd1e',streetName:mainWay.tags?.name,streetWayId:String(mainWay.id),streetPolylineLocal:street.map(p=>p.map(r2)),streetLengthM:r2(streetLen),junctions,boundsLocal:{minX:38,maxX:112,minZ:52,maxZ:84},houseCount:row.length,consecutiveRule:'Overture roofprints within 14 m of the street centerline, chainage 55–165 m, consecutive along the north and south frontages; every roofprint has its own stable buildingId (lp-row-01..N). '+overturePolys.length+' roofprints selected; no minimum-street-order filtering beyond chainage window',redHouseBuildingId:redBid,redHouseOvertureId:redId},
 roundTrip,
 houses:row,
 redHouse:{
  buildingId:redBid,overtureId:redId,measuredShell:{collisionRing:collision,collisionBbox:Object.fromEntries(Object.entries(collisionBox).map(([k,v])=>[k,r2(v)]))},
  gate,surfaces:redSurfaces.map(s=>({surfaceId:s.surfaceId,role:s.role,label:s.label,kind:s.kind,method:s.method,methodReason:s.methodReason,status:s.status,statusReason:s.statusReason,geometry:s.geometry,appearance:s.appearance,evidence:s.evidence,occluders:s.occluders,verificationDimension:s.verificationDimension,review:s.review})),
  identifyingFeatures:features,
  frontageReference:{measuredFrontFrom:frontEdge.from,measuredFrontTo:frontEdge.to,frontEdgeLengthM:r4(frontLen),overtureFrontEdge:'see footprintOverture.localRing (offset north by ~7.2 m)'}
 },
 findings,unresolved:null,review:null
});

// ---------- unresolved / review ----------
const unresolved=[
 {id:'U1',topic:'West side join residuals',detail:'side_join_grille_base 26.44 px (5 obs), side_join_upper 19.53 px exceed M2 key-point cap 10 px.',blocks:['M2','surface west-wall-base/west-wall-upper accepted'],next:'refit with reshoot stops S2/S3 + multi-angle projection in G2',
  relatedSurfaces:['west-wall-base','west-wall-upper']},
 {id:'U2',topic:'Overture roofprint offset and identity',detail:`Overture centroid offset ${offset.distanceM} m (${offset.dLocalX}, ${offset.dLocalZ}) and extent mismatch ${overtureExtent.widthM}×${overtureExtent.depthM} vs measured ${measuredExtent.widthM}×${measuredExtent.depthM}; no cadastral cross-check.`,blocks:['row identity mapping'],next:'survey reference / cadastral check'},
 {id:'U3',topic:'Row houses beyond red house lack surface evidence',detail:'lp-row-01..03,05..14 have only Overture footprint edges (method C) and row-context photos (mostly west neighbour white/shutter houses). No per-house entrance/door survey.',blocks:['row surface contract completeness'],next:'row frontage pass + driveway/door registration'},
 {id:'U4',topic:'Unobserved rear/east/roof',detail:'No capture faces rear, east wall or main roof slopes; all method C estimates.',blocks:['rear/east/roof accuracy'],next:'check rear access (stop S5) or accept method C with neutral texture'},
 {id:'U5',topic:'Occluders on all front captures',detail:'overhead wires, bougainvillea tree, hanging lantern, street sign pole, parked truck/bicycles/motorbikes, foreground people; grille bars self-occlude upper veranda.',blocks:['clean texture for upper front/right wall'],next:'reshoot route stops S1/S4/S6'},
 {id:'U6',topic:'Gate state and fold angle',detail:'gate leaves photographed folded open; no photo with leaves closed; leaf setback 0.28 m estimated.',blocks:['gate fidelity','M1 gate placement detail'],next:'stop S6 (with owner permission) or accept observed state'},
 {id:'U7',topic:'G2 independent length check pending',detail:'Gate width 3.076 m comes from SfM triangulation; independent pixel-scale check using unused verification captures 361895486201905 and 249848458097020 is scheduled in G2 QA.',blocks:['G2 independent check'],next:'scripts/house-poc-g2-qa.mjs'},
 {id:'U8',topic:'GIS project not opened in QGIS',detail:'No QGIS/GDAL installed on this machine; laphu-row.qgz is generated from GeoJSON + QGIS XML schema and only checked for well-formedness; GeoPackage conversion untested.',blocks:['GIS QA in desktop QGIS'],next:'open in QGIS 3.28+; optionally convert to GeoPackage'},
 {id:'U9',topic:'OSM coverage of row footprints',detail:`OSM building ways near row bbox: ${osmBuildingsInRow()} (OSM city-wide 1671 buildings); all row footprints are single-source Overture/Google Open Buildings.`,blocks:['independent footprint cross-check'],next:'OSM survey or cadastral overlay'},
 {id:'U10',topic:'Independent human review pass pending',detail:'Pass A (single operator automated + visual audit) complete; Pass B by an independent reviewer has not happened.',blocks:['independent review requirement'],next:'assign second reviewer to images/measurements/GIS'},
 {id:'U11',topic:'Row imagery split coverage',detail:'Verification captures (14) mostly show red house front and the west row neighbour houses; the east row (lp-row-06..14) is covered only by build-time oblique/background views, not by dedicated verification captures.',blocks:['row verification'],next:'stops S7/S8'}
];
write('unresolved.json',{schemaVersion:1,items:unresolved,count:unresolved.length});

const review={
 schemaVersion:1,
 passA:{name:'automated+visual single-operator audit',reviewer:'agent (Qoder) — not independent',completedAt:new Date().toISOString(),status:'complete',
  scope:['parsed OSM/Overture/Mapillary/reconstruction caches and house model evidence','audited all 24 rectified views (visual inspection of JPEG views)','cross-checked build vs verification sets for zero overlap','computed gate width/height and Overture offset numerically','built GIS layers and round-trip checks'],
  checks:{imageOverlap:overlap.length===0,roundTripMaxErrorM:roundTrip.maxErrorM,buildImages:buildIds.length,verificationImages:verIds.length,rowHouses:row.length,gateWidthM:gate.widthPlanM,overtureOffsetM:offset.distanceM,unresolvedCount:unresolved.length}},
 passB:{name:'independent human review',reviewer:null,scheduledFor:null,status:'pending',reason:'No second independent reviewer available in this environment; G1 requirement of two independent review passes is NOT yet satisfied.',checklist:['re-inspect 24 views and occluder flags','recompute gate measurements from tracks/pixels','confirm Overture offset finding','validate GIS layers in QGIS','sign off unresolved items or add new ones']},
 independentReviewComplete:false,
 note:'Honest pending state: only pass A has been performed; do not publish or accept surfaces until pass B completes.'};
write('review.json',review);
const rowDoc=JSON.parse(fs.readFileSync(out('row.json'),'utf8'));rowDoc.unresolved=unresolved;rowDoc.review=review;write('row.json',rowDoc);

// ---------- GeoJSON layers (WGS84) ----------
const gj=(name,features,meta)=>write('gis/'+name,{type:'FeatureCollection',name,metadata:meta||{},features});
const lineFromLocal=pts=>({type:'LineString',coordinates:pts.map(p=>toLonLat(p[0],p[1]))});
const ringFromLocal=ring=>({type:'Polygon',coordinates:[ring.map(p=>toLonLat(p[0],p[1]))]});
gj('street_centerline.geojson',[
 {type:'Feature',properties:{wayId:String(mainWay.id),name:mainWay.tags?.name,highway:mainWay.tags?.highway,surface:mainWay.tags?.surface,lengthM:r2(streetLen),source:'OSM highways.json'},geometry:lineFromLocal(street)},
 ...junctions.map(j=>({type:'Feature',properties:{wayId:j.wayId,name:j.name,role:'branch way',attachedChainageM:j.attachedChainageM,source:'OSM highways.json'},geometry:lineFromLocal(j.points)}))
],{crs:'EPSG:4326',note:'OSM street centerlines; branch ways 896411685 and 897885082'});
// mobility road edges near row
const rowBox={minX:35,maxX:125,minZ:45,maxZ:95};
const edges=mobility.roads.edges.filter(e=>e.points.some(p=>p[0]>=rowBox.minX&&p[0]<=rowBox.maxX&&p[1]>=rowBox.minZ&&p[1]<=rowBox.maxZ));
gj('road_edges.geojson',edges.map((e,i)=>({type:'Feature',properties:{edgeId:i,from:e.from,to:e.to,lengthM:r2(e.length),lane:e.lane,crossing:!!e.crossing,signal:e.signal,source:'mobility.json roads.edges (lane graph, not surveyed kerb)'},geometry:lineFromLocal(e.points)})),{crs:'EPSG:4326',count:edges.length,note:'Mobility lane-graph edges inside row corridor bbox; these are the road edges used by runtime/placement checks, not kerb lines'});
gj('footprints_overture.geojson',row.map(r=>({type:'Feature',properties:{buildingId:r.buildingId,overtureId:r.overtureId,side:r.side,chainageM:r.chainageM,distanceToStreetM:r.distanceToStreetM,areaM2:r.footprintOverture.areaM2,source:r.footprintOverture.source,license:r.footprintOverture.license,recordId:r.footprintOverture.recordId,confidence:r.footprintOverture.confidence,role:r.role,identityConfidence:r.identityConfidence},geometry:ringFromLocal(r.footprintOverture.localRing)})),{crs:'EPSG:4326',note:'Original Overture/Google Open Buildings roofprints (unmodified); red house roofprint is offset from measured shell (see findings F1)'});
gj('footprints_measured.geojson',[{type:'Feature',properties:{buildingId:redBid,overtureId:redId,source:'house.json collision ring (Mapillary SfM tracks + planar photo projection)',status:'measured-parametric',areaM2:r4(Math.abs(polyArea(collision))),bboxLocal:Object.fromEntries(Object.entries(collisionBox).map(([k,v])=>[k,r2(v)])),note:'measured shell for ${redBid} only; other row houses remain Overture roofprints'},geometry:ringFromLocal(collision)}],{crs:'EPSG:4326'});
gj('surfaces.geojson',redSurfaces.map(s=>{const q=s.geometry.quad;if(!q)return null;const pts=q.map(v=>[v[0],v[2]]);const uniq=[];for(const p of pts){if(!uniq.some(u=>d2(u,p)<0.02))uniq.push(p);}if(uniq.length>=3)uniq.push(uniq[0]);const ys=q.map(v=>v[1]);return {type:'Feature',properties:{surfaceId:s.surfaceId,buildingId:redBid,role:s.role,label:s.label,kind:s.kind,method:s.method,status:s.status,statusReason:s.statusReason,minY:r2(Math.min(...ys)),maxY:r2(Math.max(...ys)),heightM:r2(Math.max(...ys)-Math.min(...ys)),normal:s.geometry.plane?[r4(s.geometry.plane.normal[0]),r4(s.geometry.plane.normal[1]),r4(s.geometry.plane.normal[2])]:null,evidenceCaptures:s.evidence.captures.join(','),occluders:s.occluders.join(',')},geometry:lineFromLocal(uniq)};}).filter(Boolean),{crs:'EPSG:4326',note:'Ground-projected footprints of each red-house surface plane (vertical faces collapse to facade lines); heights and methods in properties'});
gj('entrances.geojson',[{type:'Feature',properties:{buildingId:redBid,surfaceId:`${redBid}/entrance-gate`,type:'pedestrian gate',widthM:gate.widthPlanM,heightM:gate.leftPierHeightM,method:'A',status:'needs-review',statusReason:'gate width from triangulated pier-ground track; leaf fold/setback estimated',trackLeft:'left_pier_ground',trackRight:'right_pier_ground'},geometry:lineFromLocal([[leftPier[0],leftPier[2]],gate.midpoint,[rightPier[0],rightPier[2]]])}],{crs:'EPSG:4326'});
gj('occluders.geojson',[
 {type:'Feature',properties:{kind:'bougainvillea-tree',positionBasis:'visual estimate from views, not triangulated',severity:'high',blocks:['right wall','east front','gable east edge'],captures:'1032166334733908,1041426900431907,308046602061256,361895486201905,249848458097020'},geometry:{type:'Point',coordinates:toLonLat(58.5,73.5)}},
 {type:'Feature',properties:{kind:'hanging-lantern',positionBasis:'visual estimate from views (in front of gable)',severity:'medium',blocks:['gable/emblem'],captures:'3634175706844496,1032166334733908,1410822449858628'},geometry:{type:'Point',coordinates:toLonLat(49.2,73.2)}},
 {type:'Feature',properties:{kind:'street-sign-pole',positionBasis:'visual estimate from views',severity:'medium',blocks:['front-right framed panel'],captures:'347087154635886,1032166334733908'},geometry:{type:'Point',coordinates:toLonLat(51.0,73.6)}},
 {type:'Feature',properties:{kind:'parked-truck',positionBasis:'seen in 899341835241466 only; temporary',severity:'medium',blocks:['west alley wall base'],captures:'899341835241466'},geometry:{type:'Point',coordinates:toLonLat(44.0,72.0)}},
 {type:'Feature',properties:{kind:'interior-motorbike',positionBasis:'seen through gate in several views; static',severity:'low',blocks:['interior recess'],captures:'899341835241466,337419198931532,7026511420742354'},geometry:{type:'Point',coordinates:toLonLat(48.6,70.6)}}
],{crs:'EPSG:4326',note:'Occluder positions are visual estimates only (not triangulated); wires and flags are overhead/banner elements not point-located'});
gj('overhead_wires.geojson',[
 {type:'Feature',properties:{kind:'overhead-wires (street frontage bundle)',positionBasis:'visual estimate from views, not triangulated',severity:'high',blocks:['upper front','gable','roof edge'],captures:'all red-house street views (see images.json occluders)'},geometry:lineFromLocal([[43.0,73.5],[50.0,74.2],[58.0,72.5],[61.5,71.0]])},
 {type:'Feature',properties:{kind:'overhead-wires (west alley span)',positionBasis:'visual estimate from views, not triangulated',severity:'medium',blocks:['west upper wall'],captures:'1063484284806251,6878686365543355'},geometry:lineFromLocal([[44.2,74.5],[46.8,66.5]])}
],{crs:'EPSG:4326'});
gj('checkpoints.geojson',catalog.map(c=>({type:'Feature',properties:{captureId:c.captureId,role:c.role,captured:c.captured,sequence:c.sequence,sequenceGroup:c.sequenceGroup,scene:c.scene,target:c.target,occluders:c.occluders.join(','),privacyBlurObserved:c.privacyBlurObserved,license:c.license,attribution:c.attribution},geometry:{type:'Point',coordinates:c.geometry.positionWgs84}})),{crs:'EPSG:4326',note:'24 Mapillary capture positions (SfM); build role=10, verification role=14'});
gj('row_frontage.geojson',row.map(r=>{if(r.buildingId===redBid)return {type:'Feature',properties:{buildingId:r.buildingId,role:'target',source:'measured front edge (tracks)',widthM:r4(frontLen),method:'A'},geometry:lineFromLocal([frontEdge.from,frontEdge.to])};return {type:'Feature',properties:{buildingId:r.buildingId,role:'provisional',source:'Overture street-facing edge (roofprint, not wall line)',widthM:r.front.widthM,method:'C'},geometry:lineFromLocal([r.front.from,r.front.to])};}),{crs:'EPSG:4326',note:'Street-facing frontage segments: ${redBid} measured, others provisional Overture edges'});
gj('reshoot_route.geojson',[{type:'Feature',properties:{route:'reshoot route',stops:stops.map(s=>s.stopId).join(','),note:'provisional street-edge path'},geometry:{type:'LineString',coordinates:routePath}},...stops.map(s=>({type:'Feature',properties:{type:'reshoot stop',stopId:s.stopId,priority:s.priority,purpose:s.purpose,blockers:s.blockers.join('; '),availability:s.availability},geometry:{type:'Point',coordinates:toLonLat(...s.whereLocal)}}))],{crs:'EPSG:4326'});

// ---------- QGIS project (.qgs + .qgz) ----------
const layerDefs=[
 ['street_centerline','street_centerline.geojson','Ngõ 311 centreline + branches (OSM)'],
 ['road_edges','road_edges.geojson','Mobility road edges (lane graph)'],
 ['footprints_overture','footprints_overture.geojson','Row footprints - Overture (original)'],
 ['footprints_measured','footprints_measured.geojson','Red house measured shell (target house)'],
 ['surfaces','surfaces.geojson','Red house surface ground projections'],
 ['entrances','entrances.geojson','Red house entrance gate'],
 ['row_frontage','row_frontage.geojson','Row frontage segments'],
 ['checkpoints','checkpoints.geojson','Mapillary capture positions (build/verification)'],
 ['occluders','occluders.geojson','Occluders (estimated positions)'],
 ['overhead_wires','overhead_wires.geojson','Overhead wires (estimated spans)'],
 ['reshoot_route','reshoot_route.geojson','Reshoot stops + route']
];
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const layerIds=layerDefs.map(([name])=>'laphu_row_'+name);
const qgs=`<?xml version="1.0" encoding="UTF-8"?>
<qgis projectname="La Phu row survey" version="3.34.0-Prizren" saveUser="laphu-row-survey" saveUserFull="laphu-row-survey">
  <homePath path=""/>
  <title>La Phù row survey (Ngõ 311) — G1</title>
  <projectCrs>
    <spatialrefsys nativeFormat="Wkt">
      <wkt>GEOGCRS["WGS 84",DATUM["World Geodetic System 1984",ELLIPSOID["WGS 84",6378137,298.257223563,LENGTHUNIT["metre",1]]],PRIMEM["Greenwich",0,ANGLEUNIT["degree",0.0174532925199433]],CS[ellipsoidal,2],AXIS["latitude",north,ORDER[1],ANGLEUNIT["degree",0.0174532925199433]],AXIS["longitude",east,ORDER[2],ANGLEUNIT["degree",0.0174532925199433]]]</wkt>
      <proj4>+proj=longlat +datum=WGS84 +no_defs</proj4>
      <srsid>3452</srsid>
      <srid>4326</srid>
      <authid>EPSG:4326</authid>
      <description>WGS 84</description>
      <projectionacronym>longlat</projectionacronym>
      <ellipsoidacronym>EPSG:7030</ellipsoidacronym>
      <geographic>1</geographic>
      <geographicflag>true</geographicflag>
    </spatialrefsys>
  </projectCrs>
  <layer-tree-group>
    <customproperties/>
${layerDefs.map(([id],i)=>`    <layer-tree-layer id="${layerIds[i]}" name="${esc(layerDefs[i][2])}" source="./gis/${id}.geojson" providerKey="ogr" providerEncoding="UTF-8" checked="Qt::Checked" expanded="0">
      <customproperties/>
    </layer-tree-layer>`).join('\n')}
  </layer-tree-group>
  <mapcanvas name="theMapCanvas" annotationsVisible="1">
    <units>meters</units>
    <extent>
      <xmin>105.7315</xmin>
      <ymin>20.9815</ymin>
      <xmax>105.7335</xmax>
      <ymax>20.9830</ymax>
    </extent>
    <rotation>0</rotation>
    <projections>0</projections>
    <destinationsrs>
      <spatialrefsys nativeFormat="Wkt">
        <wkt>GEOGCRS["WGS 84",DATUM["World Geodetic System 1984",ELLIPSOID["WGS 84",6378137,298.257223563,LENGTHUNIT["metre",1]]],PRIMEM["Greenwich",0,ANGLEUNIT["degree",0.0174532925199433]],CS[ellipsoidal,2],AXIS["latitude",north,ORDER[1],ANGLEUNIT["degree",0.0174532925199433]],AXIS["longitude",east,ORDER[2],ANGLEUNIT["degree",0.0174532925199433]]]</wkt>
        <proj4>+proj=longlat +datum=WGS84 +no_defs</proj4>
        <srsid>3452</srsid><srid>4326</srid><authid>EPSG:4326</authid><description>WGS 84</description><projectionacronym>longlat</projectionacronym><ellipsoidacronym>EPSG:7030</ellipsoidacronym><geographic>1</geographic><geographicflag>true</geographicflag>
      </spatialrefsys>
    </destinationsrs>
    <rendermaptile>0</rendermaptile>
  </mapcanvas>
  <legend updateDrawingOrder="true">
${layerDefs.map(([id],i)=>`    <legendlayer drawingOrder="-1" open="true" checked="Qt::Checked" name="${esc(layerDefs[i][2])}">
      <filegroup open="true" hidden="false">
        <legendlayerfile isInOverview="0" layerid="${layerIds[i]}" visible="1"/>
      </filegroup>
    </legendlayer>`).join('\n')}
  </legend>
  <projectlayers>
${layerDefs.map(([id,file,title],i)=>`    <maplayer type="vector" geometry="Unknown" wkbType="Unknown" hasScaleBasedVisibilityFlag="0" minScale="1e+08" maxScale="0" styleCategories="AllStyleCategories" labelsEnabled="0">
      <id>${layerIds[i]}</id>
      <datasource>./gis/${file}</datasource>
      <layername>${esc(title)}</layername>
      <srs><spatialrefsys nativeFormat="Wkt"><proj4>+proj=longlat +datum=WGS84 +no_defs</proj4><srsid>3452</srsid><srid>4326</srid><authid>EPSG:4326</authid><description>WGS 84</description><projectionacronym>longlat</projectionacronym><ellipsoidacronym>EPSG:7030</ellipsoidacronym><geographic>1</geographic><geographicflag>true</geographicflag></spatialrefsys></srs>
      <provider encoding="UTF-8">ogr</provider>
      <customproperties/>
    </maplayer>`).join('\n')}
  </projectlayers>
  <properties>
    <Paths><Absolute type="bool">false</Absolute></Paths>
  </properties>
  <qgis version="3.34.0-Prizren"/>
</qgis>
`;
write('laphu-row.qgs',qgs);
try{
 execFileSync('zip',['-X','-q','laphu-row.qgz','laphu-row.qgs'],{cwd:ROOT,stdio:'ignore'});
}catch{console.warn('zip not available; .qgz not created (open laphu-row.qgs or the GeoJSON files directly)');}

// ---------- README ----------
const readme=`# La Phù row survey (G1)

Generated by \`scripts/row-survey.mjs\` from local caches (no network, no tokens). Target date: **2023-11-15** (all 24 Mapillary captures, author \`bemaps2_hn\`, CC BY-SA 4.0).

## Contents

| File | Purpose |
|---|---|
| \`versions.json\` | Frozen versions + SHA-256 of every source cache (OSM base \`${highways.osm3s?.timestamp_osm_base}\`, Overture \`${overtureSource.release}\` fetched \`${overtureSource.fetchedAt}\`, Mapillary candidates/views, reconstruction image index \`${imagesIndex.images?.length??'?'} images\`, terrain zoom ${entry.terrain?.zoom}, model hashes) |
| \`row.json\` | Row definition: ${row.length} consecutive houses \`lp-row-01..${String(row.length).padStart(2,'0')}\` along \`${mainWay.tags?.name}\` (chainage 58.8–159.9 m), each distinct Overture roofprint; red house \`${redBid}\` = Overture \`${redId}\`; red-house surfaces with contract fields (role/method A-B-C/status/source/reason/evidence/occluders/verificationDimension); 8 identifying features; findings; review |
| \`images.json\` | 24-capture catalog: roles (build ${buildIds.length} / adjust 0 / verification ${verIds.length}), zero-overlap check, positions, sequences, near-duplicate groups, visual-audit occluders, privacy notes, licence/attribution |
| \`measurements.json\` | Gate (width ${gate.widthPlanM} m plan, pier heights ${gate.leftPierHeightM}/${gate.rightPierHeightM} m), collision bbox, Overture offset (${offset.distanceM} m), per-track RMS, per-patch pixel/world sizes, uncertainty |
| \`surface-matrix.json\` | ${matrixSurfaces.length} surfaces × 24 captures: distance, angle to outward normal, front-facing, visibility estimate, occluder flags |
| \`reshoot.json\` | 8 stops + route (LineString) targeting west side join, front/grille occlusion, right/east closure, rear access, closed gate, row frontage west/east |
| \`unresolved.json\` | ${unresolved.length} open items with blockers and next action |
| \`review.json\` | Pass A complete (single operator), Pass B independent review **pending** |
| \`row.json\` \`unresolved\` | Same unresolved list embedded |
| \`gis/*.geojson\` | 11 EPSG:4326 layers (WGS 84), see below |
| \`laphu-row.qgs\` / \`.qgz\` | QGIS project referencing \`./gis/*.geojson\` (relative paths) |

## Coordinate frame

- Local metric frame: \`${PROJ}\`; origin ${JSON.stringify(entry.origin)}; local x = east, y = up, z = south (z = −proj4 y).
- Round-trip local→WGS84→local max error: **${roundTrip.maxErrorM} m** (limit 2 cm, ${roundTrip.pass?'pass':'FAIL'}).
- GeoJSON layers are WGS 84 (EPSG:4326) lon/lat; local coordinates in JSON are metres.

## GIS layers

- \`street_centerline\` — OSM way ${mainWay.id} (${mainWay.tags?.name}, length ${r2(streetLen)} m) + branch ways.
- \`road_edges\` — mobility lane-graph edges in the row corridor (${edges.length} edges; lane graph, not surveyed kerb).
- \`footprints_overture\` — ${row.length} original Overture/Google Open Buildings roofprints (unmodified; red house roofprint is offset, see F1).
- \`footprints_measured\` — red house measured shell (collision ring from SfM tracks).
- \`surfaces\` — ground projections of the 19 red-house surfaces (role/method/status/height/normal).
- \`entrances\` — measured gate line (width ${gate.widthPlanM} m).
- \`row_frontage\` — street-facing frontage: \`${redBid}\` measured, other ${row.length-1} provisional Overture edges.
- \`checkpoints\` — 24 capture positions with roles (build/verification), sequence groups and occluders.
- \`occluders\` — estimated points (tree, lantern, sign pole, truck, interior motorbike); not triangulated.
- \`overhead_wires\` — estimated wire spans across frontage and alley (not triangulated).
- \`reshoot_route\` — 8 reshoot stops + route.

## Open in QGIS

QGIS is **not installed** on the machine that generated this project, so \`laphu-row.qgz\` was generated from the QGIS XML schema and only XML/zip-checked — it has not been opened in QGIS. Standard GeoJSON layers open directly in QGIS/GeoPandas/any GIS. If the project file needs adjustment: Layer → Add Layer → Add Vector Layer → select \`gis/*.geojson\` (EPSG:4326), or open \`laphu-row.qgs\`. Optional GeoPackage conversion in QGIS: right-click layer → Export → Save Features As → GeoPackage.

## Key findings (see \`row.json\`)

- **F1 Overture offset**: red-house Overture centroid is (${offset.dLocalX}, ${offset.dLocalZ}) m = **${offset.distanceM} m** from the measured shell centre; extent ${overtureExtent.widthM}×${overtureExtent.depthM} m vs measured bbox ${measuredExtent.widthM}×${measuredExtent.depthM} m. Single source Google Open Buildings (confidence ${redOverture.props.sources?.[0]?.confidence}). Treat row-to-Overture identity as provisional.
- **F2 side-join residuals**: \`side_join_grille_base\` ${te.side_join_grille_base.rmsPixels} px, \`side_join_upper\` ${te.side_join_upper.rmsPixels} px exceed the 10 px M2 cap; west side surfaces are \`needs-review\`.
- **F3/F9 OSM** has ${osmBuildingsInRow()} building footprints near the row; all row footprints are single-source Overture.
- **F4/F5 occluders**: every street-front capture has overhead wires; tree, lantern, sign pole, vehicles and foreground people recur; rear/east/roof are unobserved (method C).
- **Split**: build ${buildIds.length} / adjust 0 / verification ${verIds.length}, zero overlap. Primary new verification angles for G2: \`361895486201905\`, \`249848458097020\` (+ detail \`899341835241466\`, \`337419198931532\`, \`358673096644114\`).

## Honest status

- Surface contract: every street-facing surface of the red house has status/source/method (A/B/C) and reason. West-side surfaces and gate are \`needs-review\`; unobserved rear/east/roof are method C \`draft\`.
- Independent review pass B is **pending** (see \`review.json\`); G1 acceptance is not claimed as complete.
- G2 independent length check is scheduled (see \`measurements.json\` → \`independentLengthCheck\`).
`;
write('README.md',readme);

write('run-summary.json',{generatedAt:new Date().toISOString(),rowHouses:row.length,redHouseBuildingId:redBid,redHouseOvertureId:redId,buildImages:buildIds.length,verificationImages:verIds.length,adjustImages:0,overlap,unresolved:unresolved.length,surfaces:redSurfaces.length,streetLengthM:r2(streetLen),gateWidthM:gate.widthPlanM,overtureOffsetM:offset.distanceM,roundTripMaxErrorM:roundTrip.maxErrorM,layers:layerDefs.map(([id])=>id)});
console.log(JSON.stringify({out:ROOT,rowHouses:row.length,redBid,redRowIndex:row.findIndex(r=>r.overtureId===redId),build:buildIds.length,verification:verIds.length,overlap,surfaces:redSurfaces.length,unresolved:unresolved.length,roundTripMaxErrorM:roundTrip.maxErrorM,gateWidthM:gate.widthPlanM,overtureOffsetM:offset.distanceM},null,1));
