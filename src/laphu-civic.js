import * as T from 'three';
import {bounds} from './geo.js';
import {groundAt} from './terrain.js';

// Scene coordinates in metres: x across the street (+ east), z along it (+ south).
// These particular roofs cover the portals, the road, or the replacement wings.
const superseded=new Set([
 'osm-way-1296054209',
 'overture-065ea5cc-ab10-4873-8d1c-4f10d22e2439-0',
 'overture-5c1cbf58-9e3a-4f95-a3e9-3365c071b2fd-0',
 'overture-5d3eb391-9698-48fe-b7d4-911ff6ffe2c7-0',
 'overture-84842aa2-bb0c-44aa-8bcb-54bc7da71377-0',
 'overture-9340911a-d2fc-486d-95a6-7212546adfe0-0',
 'overture-05477577-f0d3-43f1-804f-12e8aba06e10-0',
 'overture-ed7bb345-b5c4-4143-ad43-364e89ffa5d0-0'
]);
const cream='#f2e5bd',ivory='#fff6e4',butter='#e8ce93',iron='#62686a',wine='#874639',roof='#ab5440';
const mid=([a,b])=>({x:(a.x+b.x)/2,z:(a.z+b.z)/2,half:Math.abs(b.z-a.z)/2});
export function civicLayout(spec){
 if(spec.version!==1 || !Number.isFinite(spec.x0+spec.theta))throw Error('Unsupported civic survey');
 const c=Math.cos(spec.theta),s=Math.sin(spec.theta);
 const world=(x,z)=>[spec.x0+x*c+z*s,-x*s+z*c];
 const local=(x,z)=>[(x-spec.x0)*c-z*s,(x-spec.x0)*s+z*c];
 const hall=mid(spec.gates.hall),school=mid(spec.gates.school);
 if(!(hall.x>6 && school.x< -6 && hall.half>2 && school.half>2 && school.z-hall.z>10))
   throw Error('Recheck gate registration');
 function start(id,name,u,v,target,pitch){
   const [x,z]=world(u,v), [a,b]=world(target.x,target.z);
   return {id,name,x,z,heading:Math.atan2(x-a,z-b),pitch,street:'Đường La Phù',district:'La Phù',civic:true};
 }
 const starts=[start('uy-ban','UBND xã La Phù',-3.95,hall.z+1.4,hall,.105),
   start('tieu-hoc','Trường Tiểu học La Phù',3.95,school.z-1.3,school,.095),
   start('truong-va-uy-ban','Đường La Phù · Hai cổng',-1.6,13.2,{x:.75,z:31},.052)];
 return {world,local,hall,school,starts};
}

export function createCivic(spec,atlas){
 const layout=civicLayout(spec),{hall,school,world,local,starts}=layout;
 const group=new T.Group();
 group.name='La Phù · UBND và trường tiểu học';group.rotation.y=spec.theta;group.position.x=spec.x0;
 const ground=(x,z)=>groundAt(...world(x,z));
 const objects=[],posts=[],solids=[],trees=[],paved=[],roads=[];
 const triangles=[],tints=[],photos=[],uvs=[],surface=[],surfaceUV=[],surfaceColors=[];
 function rect(x,z,w,d){
  const ring=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([a,b])=>world(x+a*w/2,z+b*d/2));
  return {rings:[ring],bbox:bounds([ring])};
 }
 function solid(x,z,w,d,height,name=''){
  solids.push({...rect(x,z,w,d),height,name,id:'civic-'+solids.length});
 }
 function tree(x,z,height,family='oak'){trees.push({p:world(x,z),family,height});}
 function box(x,y,z,w,h,d,color,rotation=0){
  objects.push({x,y,z,w,h,d,color,rotation});
 }
 function pole(a,b,r,color){
  const p=new T.Vector3(...a),q=new T.Vector3(...b),axis=q.clone().sub(p);
  posts.push({position:p.lerp(q,.5),scale:new T.Vector3(r,axis.length(),r),color,
   quaternion:new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize())});
 }
 function quad(a,b,c,d,col){
  const color=new T.Color(col);
  for(const p of [a,b,c,a,c,d]){triangles.push(...p);tints.push(color.r,color.g,color.b);}
 }
 // Facing west (+1) or east (-1). Preserve left-to-right order on both sides of the road.
 function panel(key,side,x,y,z,w,h){
  const [u,v,du,dv]=spec.rects[key];
  for(const [i,j] of [[0,0],[0,1],[1,1],[0,0],[1,1],[1,0]]){
   photos.push(x,y+(.5-j)*h,z+side*(i-.5)*w);uvs.push(u+i*du,1-v-j*dv);
  }
 }
 function hip(x,y,z,w,d,rise){
  const p=(a,b)=>[x+a*w/2,y,z+b*d/2],dx=Math.max(0,w-d)/2,dz=Math.max(0,d-w)/2;
  const a=[x-dx,y+rise,z-dz],b=[x+dx,y+rise,z+dz];
  quad(p(-1,-1),p(1,-1),w>d?b:a,a,'#ae5542');
  quad(p(1,-1),p(1,1),b,w>d?b:a,'#a64a39');
  quad(p(1,1),p(-1,1),w>d?a:b,b,'#b75943');
  quad(p(-1,1),p(-1,-1),a,w>d?a:b,'#914231');
  if(dx+dz>.01)pole(a,b,.065,'#873626');
  for(const i of [-1,1])for(const j of [-1,1])pole(p(i,j),(w>d?i:j)<0?a:b,.044,'#c46a50');
  box(x,y-.09,z,w,.18,d,ivory);
 }
 function groundStrip(x1,x2,z1,z2,lift,color,walk=false){
  const tint=new T.Color(color);
  for(let z=z1;z<z2;z+=1.5){
   const end=Math.min(z2,z+1.5);
   for(let x=x1;x<x2;x+=1.5){
    const r=Math.min(x2,x+1.5);
    for(const [a,b] of [[x,z],[x,end],[r,end],[x,z],[r,end],[r,z]]){
    surface.push(a,ground(a,b)+lift,b);surfaceColors.push(tint.r,tint.g,tint.b);surfaceUV.push(a/5,b/5);
    }
   }
  }
  if(walk)paved.push({...rect((x1+x2)/2,(z1+z2)/2,x2-x1,z2-z1),id:'civic-walk-'+paved.length,kind:'Jalkakäytävä'});
 }
 // Asphalt and set-back sidewalks follow the terrain. Gate openings are flush with the paving.
 const halfRoad=4.55;
 groundStrip(-halfRoad,halfRoad,4,56,.112,'#aba8a3');
 roads.push({...rect(0,30,2*halfRoad,52),id:'civic-road',kind:'Ajorata',name:'Đường La Phù'});
 for(const [side,g] of [[1,hall],[-1,school]]){
  const edge=side*6.35;
  const strip=(a,b,lo,hi,h,color)=>groundStrip(Math.min(a,b),Math.max(a,b),lo,hi,h,color,true);
  strip(side*halfRoad,g.x+side*.7,g.z-5.8,g.z+5.8,.116,'#b3afa6');
  for(const [lo,hi] of [[5,g.z-5.8],[g.z+5.8,55]]){
   strip(side*halfRoad,edge,lo,hi,.172,'#bcae99');
   for(let t=lo;t<hi;t+=.66){
    const len=Math.min(.66,hi-t),z=t+len/2;
    box(side*4.6,ground(side*4.6,z)+.093,z,.16,.172,len-.012,'#a79e8d');
    box(side*5.47,ground(side*5.47,z)+.175,z,1.55,.012,.012,'#908775');
   }
   for(let t=lo;t<hi;t+=1){
    const z=(t+Math.min(hi,t+1))/2;
    for(const x of [5.18,5.75])box(side*x,ground(side*x,z)+.175,z,.012,.01,Math.min(hi-t,1),'#918878');
   }
  }
 }
 groundStrip(6.32,46,6,44,.106,'#c3b9a8');
 groundStrip(-46,-6.3,21,54,.106,'#c2aa93');
 function bars(x,z,w,y,h,color,spacing=.17){
  const count=Math.max(2,Math.round(w/spacing));
  for(let i=0;i<=count;i++){
   const top=h+(spacing<.15?0:.09*Math.cos(i*.63));
   box(x,y+top/2,z+w*(i/count-.5),.054,top,spacing<.15?.035:.093,color);
  }
  for(const dy of [.14,h*.29,h*.78,h-.18])box(x,y+dy,z,.092,.082,w+.04,color);
 }
 function gate(g,isSchool){
  const side=isSchool?-1:1,{x,z,half}=g;
  const y=ground(x,z),mainH=isSchool?5.32:5.68,outer=half+2.2;
  for(const sign of [-1,1]){
   for(const central of [true,false]){
    const t=z+sign*(central?half:outer),w=central?.9:.66,h=central?mainH:3.91;
    const stone=isSchool?'#ad483b':'#823e32';
    solid(x,t,w,w,h);
    box(x,y+h/2-.12,t,w,h+.24,w,stone);
    box(x,y+.14,t,w+.08,.25,w+.08,isSchool?'#a34938':'#6b352c');
    box(x,y+h-.36,t,w+.05,.67,w+.05,isSchool?cream:'#773629');
    for(const level of [h-.7,h-.11])box(x,y+level,t,w+.16,.1,w+.16,isSchool?butter:'#612921');
    if(isSchool)box(x-side*(w/2+.035),y+h-.36,t,.06,.43,w-.12,'#dfdac2');
    const strips=isSchool?(central?3:2):1;
    for(let i=0;i<strips;i++){
     const size=(h-.77)/strips;
     for(const face of [-1,1])panel(isSchool?'tile':'granite',face,x-face*(w/2+.006),y+.11+(i+.5)*size,t,w,size);
    }
   }
   const midZ=z+sign*(half+1.1);
   bars(x,midZ,1.55,y+.08,isSchool?2.8:2.18,isSchool?'#808486':iron);
   solid(x,midZ,.18,1.5,2.6);
   if(isSchool){
    box(x,y+4.01,midZ,1.38,.28,3.65,cream);
    box(x,y+4.19,midZ,1.52,.1,3.75,ivory);
   }else hip(x,y+4.13,midZ,1.97,3.93,.47);
  }
  if(isSchool){
   box(x,y+5.51,z,1.92,.3,7.85,cream);
   box(x,y+5.71,z,2.04,.13,8.05,ivory);
   box(x,y+4.95,z,.49,.83,2*half-.64,'#1b3551');
   panel('school',-1,x+.255,y+4.95,z,2*half-.74,.78);
   bars(x,z,half*2-.82,y+.105,2.91,'#848890');
   solid(x,z,.22,2*half-.83,3);
   box(x+.074,y+1.57,z,.09,.65,.55,'#747982',Math.PI/4);
   panel('schoolSign',1,x-.257,y+4.95,z,2*half-.74,.78);
   for(let i=-3;i<=3;i++){
    const t=z+i*1.04,base=y+5.76,h=i===0?2.32:1.06;
    pole([x,base,t],[x,base+h,t],.018,iron);
    const col=['#bc2434','#43a973','#ffcc1c','#cf2331','#eda01f','#a13689','#d43524'][i+3];
    const width=i===0?1.04:.37;
    quad([x,base+h,t],[x+.12,base+h-.09,t-width],[x+.12,base+h-.83,t-width],[x,base+h-.69,t],col);
    if(i===0)for(let k=0;k<5;k++){
     const star=(a,r)=>[x+.11,base+h-.39+r*Math.cos(a),t-.53+r*Math.sin(a)];
     const a=k*2*Math.PI/5;
     quad(star(a,.206),star(a+.63,.077),star(a,0),star(a-.63,.077),'#ffda25');
    }
   }
  }else{
   hip(x,y+5.9,z,2.54,8.53,.76);
   box(x,y+5.61,z,.65,.38,2*half,ivory);
   box(x,y+5.46,z,2.43,.13,8.16,ivory);
   pole([x,y+5.22,z],[x,y+5.41,z],.126,iron);
   box(x,y+.085,z,.32,.058,half*2,'#c5b09e');
   panel('houseNumber',1,x-.47,y+1.92,z+half,.4,.24);
   panel('noParking',1,x-.47,y+1.35,z+half,.63,.49);
   const t=z+outer+1.73;
   box(x-.34,y+.8,t,.49,1.4,2.35,'#764638');
   box(x-.34,y+.145,t,.78,.25,2.59,'#643a32');
   panel('hallName',1,x-.596,y+.82,t,2.32,1.33);
   solid(x-.34,t,.7,2.5,1.5);
  }
 }
 gate(hall,false);gate(school,true);
 function fence(side,a,b,schoolWall){
  const x=side*6.36, bays=Math.max(1,Math.round((b-a)/3.15)),span=(b-a)/bays;
  solid(x,(a+b)/2,.27,b-a,2.1);
  const murals=['children','earth','village','city','garden'];
  for(let i=0;i<=bays;i++){
   const t=a+i*span,y=ground(x,t);
   box(x,y+1.18,t,.37,2.46,.34,schoolWall?cream:butter);
   box(x,y+2.41,t,.48,.15,.48,cream);
   if(i===bays)continue;
   const z=t+span/2,g=ground(x,z),h=schoolWall?1.58:.65;
   box(x,g+h/2,z,.20,h+.14,span,schoolWall?cream:'#a45a41');
   box(x,g+h+.08,z,.3,.095,span,schoolWall?'#c1ab83':'#734231');
   bars(x,z,span-.23,g+h,2.34-h,'#555952',.139);
   if(schoolWall){
    panel(murals[(b<school.z?bays-i-1:i+3)%murals.length],-1,x+.109,g+.87,z,span-.31,1.41);
   }else for(let j=1;j<6;j++)box(x-.105,g+.1+j*.084,z,.02,.012,span,'#cda58b');
  }
 }
 fence(1,5,17.55,false);fence(1,31.1,54.5,false);
 fence(-1,5,33.30,true);fence(-1,44.14,54.6,true);
 function billboard(key,side,z,center,w,h){
  const x=side*6.06,y=ground(x,z)+center;
  box(x,y,z,.11,h+.08,w+.08,'#76665b');
  panel(key,side,x-side*.065,y,z,w,h);
 }
 billboard('october',1,33.87,2.03,5.56,2.61);
 billboard('board',1,38.08,1.74,1.47,1.36);
 billboard('town',1,14.1,1.93,5.76,2.71);
 billboard('safety',-1,31.08,1.39,4.54,2.54);
 billboard('banner',-1,21.32,2.02,9.52,.77);
 // A U-shaped classroom block, opposite the long cream municipal facade and its annex.
 function wing(x,z,w,d,floors,schoolWing,alongX=false){
  const y=ground(x,z),floor=schoolWing?3.65:3.94,h=floors*floor;
  const width=alongX?d:w,depth=alongX?w:d;
  solid(x,z,width,depth,h,schoolWing?'Trường Tiểu học La Phù':'UBND xã La Phù');
  const add=(l,v,u,b,a,e,color)=>alongX?box(x+u,y+v,z+l,e,a,b,color):box(x+l,y+v,z+u,b,a,e,color);
  const paint=schoolWing?'#eed39b':'#f5dfaa',frame=schoolWing?'#785139':'#f5eee0';
  add(0,h/2-.42,0,w,h+.84,d,paint);
  add(0,.26,0,w+.2,1.12,d+.18,schoolWing?'#a98260':'#ba8459');
  const n=Math.max(2,Math.round(d/3.6)),bay=d/n;
  if(!schoolWing&&!alongX){
   for(const t of [-1,1]){
    const a=z+t*(d/2-2.5);
    hip(x-1,y+h+.54,a,10,6.76,1.45);
    box(x-w/2-1.67,y+h/2,a,2.84,h+.12,5.4,paint);
    for(let j=0;j<3;j++)panel('civicWindow',1,x-w/2-3.107,y+2+j*floor,a,2.71,1.49);
   }
  }
  for(const face of [-1,1]){
   const gallery=schoolWing?(z>50&&alongX?face<0:face>0):face<0;
   const edge=face*w/2;
   for(let j=0;j<floors;j++){
    const sill=j*floor;
    add(edge+face*.09,sill+floor-.16,0,.24,.19,d+.27,ivory);
    if(gallery){
     add(edge+face*.71,sill+.12,0,1.56,.22,d+.22,cream);
     for(let i=0;i<=n;i++){
      const u=-d/2+bay*i;
      add(edge+face*1.28,sill+floor/2,u,.36,floor,.39,paint);
      add(edge+face*1.28,sill+floor-.42,u,.5,.24,.55,ivory);
     }
     if(j){
      add(edge+face*1.28,sill+1.1,0,.12,.11,d,frame);
      add(edge+face*1.28,sill+.65,0,.1,.78,d,schoolWing?'#956348':cream);
      for(let i=0;i<n*6;i++)add(edge+face*1.345,sill+.69,-d/2+i*d/(n*6),.06,.69,.055,frame);
     }
    }
    for(let i=0;i<n;i++){
     const u=(i+.5)*bay-d/2,hh=j===0&&i%3===1?2.54:1.72,ww=bay*.55;
     add(edge+face*.04,sill+2.71-hh/2,u,.12,hh+.22,ww+.26,frame);
     add(edge+face*.118,sill+2.71-hh/2,u,.052,hh,ww,schoolWing?'#473933':'#485863');
     add(edge+face*.156,sill+2.25,u,.034,.05,ww,frame);
     for(const k of [-1,1])add(edge+face*.16,sill+2.71-hh/2,u+k*ww/6,.032,hh,.044,frame);
    }
   }
  }
  for(const end of [-1,1])for(let j=0;j<floors;j++){
   for(let i=-1;i<=1;i++){
    add(i*w*.27,j*floor+1.99,end*(d/2+.05),w*.16,1.62,.11,ivory);
    add(i*w*.27,j*floor+1.99,end*(d/2+.12),w*.14,1.45,.076,'#4c5151');
   }
  }
  add(0,h-.11,0,w+3.02,.32,d+.87,ivory);
  if(schoolWing)add(0,h+.26,0,w+.34,.48,d+.45,cream);
  else hip(x,y+h+.12,z,width+(alongX?1:3),depth+(alongX?3:1),1.85);
 }
 wing(-34,14.4,9.05,47,3,true,true);
 wing(-55,40,10,42,3,true);
 wing(-38,60.2,9.2,21,2,true,true);
 wing(39,14.3,10.4,30.5,3,false);
 wing(26.6,39.9,10.5,25,2,false,true);
 // The central entrance and portico, with a red pediment and paired columns.
 {
  const y=ground(32,14.3);
  for(const t of [10.9,12.1,16.5,17.7]){
   box(31.19,y+5.84,t,.53,11.72,.53,ivory);
   for(const j of [0,1,2])box(31.19,y+3.61+j*3.94,t,.7,.33,.7,cream);
  }
  hip(31.63,y+12.24,14.3,4.63,9.66,1.7);
  for(let j=0;j<4;j++)box(30.4+j*.28,y+.086*j,14.3,.42,.18,7.48,'#aa8669');
  const gy=ground(14,32);
  box(14,gy+1.7,32,5.7,3.81,4.05,ivory);
  solid(14,32,5.7,4.05,3.72);
  box(11.1,gy+2.02,32,.12,1.93,3.61,'#607272');
  box(14,gy+1.9,29.94,4.96,2.21,.12,'#526669');
  for(let i=-4;i<=4;i++)box(14+i*.57,gy+1.93,29.84,.073,2.26,.08,ivory);
  box(14,gy+2.67,29.84,5.24,.075,.08,ivory);
  for(let i=-3;i<=3;i++)box(11.02,gy+2.02,32+i*.52,.072,2.01,.09,cream);
  hip(14,gy+3.78,32,6.12,4.62,.67);
 }
 // Cream stair tower and arched grid at the end of the east annex.
 {
  const x=12.65,z=38.9,y=ground(x,z);
  box(x,y+4.32,z,2.9,9.28,6.7,ivory);
  solid(x,z,2.9,6.7,8.96);
  box(x,y+8.99,z,3.54,.39,7.23,cream);
  for(const t of [z-2.58,z+2.58]){
   box(x-1.54,y+4.47,t,.28,8.88,.29,cream);
   box(x-1.54,y+8.55,t,.45,.43,.48,ivory);
  }
  box(x-1.46,y+4.32,z,.11,5.57,4.21,'#517578');
  for(let j=0;j<16;j++){
   const arch=k=>[x-1.55,y+7.1+.85*Math.sin(k*Math.PI/16),z+2.1*Math.cos(k*Math.PI/16)];
   pole(arch(j),arch(j+1),.088,'#abe1d3');
   quad(arch(j),arch(j+1),[x-1.55,y+7.1,arch(j+1)[2]],[x-1.55,y+7.1,arch(j)[2]],'#567c79');
  }
  for(let i=-3;i<=3;i++)box(x-1.56,y+4.3,z+i*.69,.061,5.62,.079,'#b1d6c1');
  for(let i=0;i<=5;i++)box(x-1.57,y+1.56+i*1.11,z,.083,.081,4.19,'#b1d6c1');
 }
 // Lamppost, hydrant, utility runs and shade trees visible in the street panoramas.
 const hydrant=ground(-4.9,28.35);
 pole([-4.9,hydrant+.09,28.35],[-4.9,hydrant+.91,28.35],.166,'#bc302a');
 pole([-4.9,hydrant+.62,28.09],[-4.9,hydrant+.62,28.61],.09,'#b02a24');
 pole([-4.9,hydrant+.9,28.35],[-4.9,hydrant+1.02,28.35],.18,'#eb9822');
 for(const z of [10,29.4,47.8]){
  const y=ground(-5.16,z);
  pole([-5.16,y,z],[-5.16,y+8.7,z],.107,'#828583');
  pole([-5.16,y+7.73,z],[-3.7,y+8.27,z],.045,iron);
  box(-3.6,y+8.25,z,.71,.13,.3,'#454b4c');
 }
 for(const [a,b] of [[10,29.4],[29.4,47.8]]){
  for(let k=0;k<6;k++){
   const point=t=>[-5.16+.094*(k%3),ground(-5.16,a+t*(b-a))+6.25+k*.13-Math.sin(t*Math.PI)*(.46+k*.06),a+t*(b-a)];
   for(let i=0;i<10;i++)pole(point(i/10),point((i+1)/10),k===0?.044:.018,'#333437');
  }
 }
 for(const [x,z,h] of [[-5.7,12,9],[-5.8,19.4,9.5],[-5.86,26.2,8],[-6.09,45.8,8.5],[-6,53,10],
  [8.8,7.26,12],[9,14.45,8],[9,36.6,12],[8.47,43,11],[8,51,9],[20,15,7],[24,10,9],[27,27,6],
  [-12,31,14],[-16,45,14],[-31,27,12],[-35,47,13],[-13,51,10],[-24,48,11],[24,32,7]]){
  tree(x,z,h,z%2?'maple':'lime');
 }
 for(const z of [18.1,28.3]){
  const y=ground(7,z);
  box(6.9,y+.37,z,.57,.55,.59,'#9b4c36');
  tree(6.9,z,2.53,'maple');
 }
 function batch(name,items,geometry){
  const material=new T.MeshStandardMaterial({roughness:.92});
  const mesh=new T.InstancedMesh(geometry,material,items.length);
  const pose=new T.Object3D();
  for(const [i,b] of items.entries()){
   if(b.position){
    pose.position.copy(b.position);pose.scale.copy(b.scale);pose.quaternion.copy(b.quaternion);
   }else{
    pose.position.set(b.x,b.y,b.z);pose.scale.set(b.w,b.h,b.d);pose.rotation.set(b.rotation,0,0);
   }
   pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,new T.Color(b.color));
  }
  mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh);
 }
 batch('Civic architecture',objects,new T.BoxGeometry());
 batch('Street cables and posts',posts,new T.CylinderGeometry(1,1,1,8));
 function mesh(name,positions,colors,uv,material){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  if(uv)geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(colors)geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const object=new T.Mesh(geometry,material);
  object.name=name;object.receiveShadow=true;group.add(object);
  return object;
 }
 mesh('Tiled roofs and flags',triangles,tints,null,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})).castShadow=true;
 const noise=new Uint8Array(256*256*4);
 let seed=873;
 for(let i=0;i<noise.length;i+=4){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  noise[i]=noise[i+1]=noise[i+2]=204+(seed>>>27);noise[i+3]=255;
 }
 const map=new T.DataTexture(noise,256,256);
 map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
 map.generateMipmaps=true;map.needsUpdate=true;
 mesh('Đường La Phù',surface,surfaceColors,surfaceUV,new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:1}));
 if(atlas){
  atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=8;
  mesh('Facade observations',photos,null,uvs,new T.MeshBasicMaterial({map:atlas,side:T.DoubleSide,toneMapped:false}));
 }
 function keepFurniture(it){
  const [x,z]=local(it.x,it.z);
  return !(Math.abs(x)<8.7 && z>=5 && z<=55);
 }
 function install(data,hidden){
  for(const id of superseded)hidden.add(id);
  const keep=b=>!superseded.has(b.id);
  data.buildings=data.buildings.filter(keep).concat(solids);
  if(data.collision)data.collision={...data.collision,replaced:data.collision.replaced.filter(id=>!superseded.has(id)),
    buildings:data.collision.buildings.filter(keep)};
  data.roads.push(...roads);data.pavement.push(...paved);data.trees.push(...trees);
 }
 function update(focus){group.visible=Math.hypot(focus.x-spec.x0,focus.z-30)<490;}
 return {group,starts,world,local,solids,trees,keepFurniture,install,update,
  snapshot:()=>({hall,school,roadWidth:halfRoad*2,atlas:!!atlas,draws:group.children.length,trees:trees.length,visible:group.visible})};
}
