// Offline after the first fetch. Never persist the client token or temporary CDN URLs.
import fs from 'node:fs';
import {env} from './env.mjs';
import {request,atomicWrite,readJson,writeJson} from './reconstruction-io.mjs';
import {cameraMatrix,imageRecord} from './reconstruction-imagery.mjs';
import {localFrame} from './mapillary-features.mjs';
import {chromium} from 'playwright';
const ids=['1076488206700812','1085384079120735','874257137616964','238950642368617','1123250295708001','365032862634300','341884322036510','7011831855564127','201329213016458','3584703098463143','900381735005573','708934261296693','1055939995553501','1453908438526416','397573769359400'];
const dir='data/raw/laphu-civic';
fs.mkdirSync(dir,{recursive:true});
const origin=readJson('cities/laphu/city.json').origin;
const frame=localFrame(origin,`+proj=tmerc +lat_0=${origin[1]} +lon_0=${origin[0]} +k=1 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs`);
const token=env('MAPILLARY_TOKEN');
const browser=await chromium.launch({headless:true});
try{
const page=await browser.newPage();
const records=[];
for (const [i,id] of ids.entries()){
 const jpg=dir+'/'+id+'.jpg',meta=dir+'/'+id+'.json';
 if(!fs.existsSync(meta)||!fs.existsSync(jpg)){
  if(!token) throw Error('Set MAPILLARY_TOKEN for missing local captures');
  const fields='id,width,height,creator,camera_type,computed_geometry,computed_compass_angle,computed_rotation,captured_at,thumb_original_url,sequence,exif_orientation';
  const response=await request('https://graph.mapillary.com/'+id+'?fields='+fields,'Mapillary '+id,{headers:{Authorization:'OAuth '+token}});
  const raw=await response.json();
  const image=imageRecord(raw,frame);
  if(image?.id!==id||!image.rotation||image.camera!=='spherical') throw Error('Unexpected camera '+id);
  if(!fs.existsSync(jpg)){
   const url=new URL(raw.thumb_original_url);
   if(url.protocol!=='https:')throw Error('Unexpected image URL');
   const photo=await request(url,'Panorama '+id);
   if(!photo.headers.get('content-type')?.startsWith('image/jpeg')) throw Error('Expected JPEG');
   atomicWrite(jpg,Buffer.from(await photo.arrayBuffer()));
  }
  writeJson(meta,image);
 }
 const rec=readJson(meta);
 records.push(rec);
 const matrix=cameraMatrix(rec).elements;
 for(const [side,heading] of [['east',97],['west',277]]){
  const file=dir+'/'+i+'-'+side+'.jpg';
  if(fs.existsSync(file))continue;
  const view=await page.evaluate(async({data,m,h})=>{
   const img=new Image();img.src='data:image/jpeg;base64,'+data;await img.decode();
   const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
   const w=c.width=img.width,l=c.height=img.height;ctx.drawImage(img,0,0);
   const src=ctx.getImageData(0,0,w,l).data;
   const W=c.width=960,H=c.height=560,F=380,output=ctx.createImageData(W,H);
   const angle=h*Math.PI/180,s=Math.sin(angle),t=Math.cos(angle);
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const right=(x-W/2)/F,e=s+right*t,n=t-right*s,u=(H/2+42-y)/F;
    const X=e*m[0]+n*m[4]+u*m[8],Y=e*m[1]+n*m[5]+u*m[9],Z=e*m[2]+n*m[6]+u*m[10];
    const a=(.5+Math.atan2(X,Z)/(Math.PI*2))*w,b=(.5+Math.atan2(Y,Math.hypot(X,Z))/Math.PI)*l;
    const j=(y*W+x)*4,ax=Math.floor(a),by=Math.floor(b),fx=a-ax,fy=b-by;
    for(let k=0;k<3;k++){
     const left=(by*w+ax%w)*4+k,right=(by*w+(ax+1)%w)*4+k;
     output.data[j+k]=(1-fy)*((1-fx)*src[left]+fx*src[right])+fy*((1-fx)*src[left+4*w]+fx*src[right+4*w]);
    }
    output.data[j+3]=255;
   }
   ctx.putImageData(output,0,0);return c.toDataURL('image/jpeg',.96).split(',')[1];
  },{data:fs.readFileSync(jpg).toString('base64'),m:matrix,h:heading});
  atomicWrite(file,Buffer.from(view,'base64'));
 }
 console.log(i,id,rec.xy,rec.captured);
}
writeJson(dir+'/survey.json',records);
}finally{await browser.close()}

// The horizontal pixel of a pier centre gives a bearing. Intersect independent
// bearings by least squares, then translate the two camera tracks together onto OSM.
const shots=readJson(dir+'/survey.json');
const theta=Math.atan2(12.01,96.84),c=Math.cos(theta),s=Math.sin(theta);
const x0=-57.17+30.03*12.01/96.84;
const round=n=>+n.toFixed(3);
function pier(west,measurements){
 const rays=measurements.map(([i,pixel])=>{
  const [x,z]=shots[i].xy,h=(west?277:97)*Math.PI/180,k=(pixel-480)/380;
  const slope=(-Math.cos(h)+k*Math.sin(h))/(Math.sin(h)+k*Math.cos(h));
  return [slope,z-slope*x];
 });
 const mean=fn=>rays.reduce((sum,[k,b])=>sum+fn(k,b),0)/rays.length;
 const K=mean(k=>k),B=mean((k,b)=>b);
 const X=(K*B-mean((k,b)=>k*b))/(mean(k=>k*k)-K*K),Z=K*X+B;
 return {x:round((X-x0)*c-Z*s-4.65),z:round((X-x0)*s+Z*c),rms:round(Math.sqrt(mean((k,b)=>(Z-k*X-b)**2/(1+k*k))))};
}
const gates={
 hall:[pier(false,[[0,207],[1,480],[9,600],[10,158]]),pier(false,[[0,460],[1,680],[9,770],[10,570],[3,200],[4,38]])],
 school:[pier(true,[[6,245],[7,480],[12,257]]),pier(true,[[5,415],[6,646],[7,766],[12,494]])]
};
// Only architectural patches and public artwork. No vehicles, faces or plates.
const samples=[
 ['october','4-east',[323,235,607,248,610,368,321,374],512,248],
 ['safety','5-west',[584,289,837,282,838,430,584,429],448,260],
 ['children','2-west',[119,351,344,347,360,460,120,478],384,192],
 ['earth','2-west',[426,346,615,344,616,443,426,456],384,192],
 ['village','1-west',[1,352,251,354,252,463,1,477],384,192],
 ['city','8-west',[44,352,320,347,321,456,46,474],384,192],
 ['garden','8-west',[361,350,524,347,528,434,364,450],320,168],
 ['town','9-east',[110,266,263,270,263,354,114,360],320,168],
 ['tile','5-west',[389,164,438,166,438,264,389,261],80,160],
 ['granite','0-east',[191,187,220,189,219,299,191,298],64,224],
 ['civicWindow','10-east',[315,265,346,265,346,282,315,282],110,64],
 ['board','4-east',[676,301,743,301,743,359,676,360],144,128],
 ['banner','2-west',[422,276,638,286,638,333,422,332],432,98],
 ['schoolSign','6-west',[298,85,602,119,602,155,298,124],640,84]
];
const sources=Object.fromEntries([...new Set(samples.map(a=>a[1]))].map(name=>[name,fs.readFileSync(dir+'/'+name+'.jpg').toString('base64')]));
const runner=await chromium.launch({headless:true});
try{
 const page=await runner.newPage();
 const {atlas,rects}=await page.evaluate(async({sources,samples})=>{
  const W=2048,H=1536,make=(w,h)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas.getContext('2d')};
  const ctx=make(W,H),pixels={},rects={};
  for(const [name,src] of Object.entries(sources)){
    const img=new Image();img.src='data:image/jpeg;base64,'+src;await img.decode();
    const input=make(960,560);input.drawImage(img,0,0);pixels[name]=input.getImageData(0,0,960,560).data;
  }
  let x=4,y=4,line=0;
  function put(name,w,h){
   if(x+w+4>W){x=4;y+=line+8;line=0}
   if(y+h+4>H)throw Error('Civic atlas full');
   const pos=[x,y];rects[name]=[(x+1)/W,(y+1)/H,(w-2)/W,(h-2)/H];x+=w+8;line=Math.max(line,h);return pos;
  }
  for(const [name,file,q,w,h] of samples){
   const [X,Y]=put(name,w,h),image=ctx.createImageData(w,h),src=pixels[file];
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5)/w,v=(j+.5)/h;
    const sample=k=>(q[k]*(1-u)+q[k+2]*u)*(1-v)+(q[k+6]*(1-u)+q[k+4]*u)*v;
    const a=sample(0),b=sample(1),p=(Math.floor(b)*960+Math.floor(a))*4,fx=a%1,fy=b%1;
    for(let k=0;k<3;k++)image.data[(j*w+i)*4+k]=(1-fy)*((1-fx)*src[p+k]+fx*src[p+4+k])+fy*((1-fx)*src[p+3840+k]+fx*src[p+3844+k]);
    image.data[(j*w+i)*4+3]=255;
   }
   ctx.putImageData(image,X,Y);
  }
  // Retype lettering that is unreadable at the captured panorama resolution.
  function panel(name,w,h,bg,ink,lines){
   const [X,Y]=put(name,w,h);
   ctx.save();ctx.translate(X,Y);ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
   ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.strokeRect(6,6,w-12,h-12);
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=ink;
   for(const [label,cy,size] of lines){
    ctx.font='bold '+size+'px Arial';ctx.fillText(label,w/2,cy,w-24);
   }
   ctx.restore();
  }
  panel('hallName',480,284,'#764536','#ffe4a1',[['TRỤ SỞ',49,31],['ỦY BAN NHÂN DÂN',112,43],['XÃ LA PHÙ',180,57],['HOÀI ĐỨC – HÀ NỘI',244,22]]);
  panel('houseNumber',128,76,'#17477e','#eeeef7',[['311',40,48]]);
  panel('noParking',216,148,'#ede9da','#83332a',[['CẤM ĐỖ',43,38],['TRƯỚC CỔNG',98,28]]);
  panel('school',960,136,'#102c53','#ffe6a1',[['ỦY BAN NHÂN DÂN HUYỆN HOÀI ĐỨC',29,20],['TRƯỜNG TIỂU HỌC LA PHÙ',78,57],['XÃ LA PHÙ, HOÀI ĐỨC, HÀ NỘI',116,16]]);
  return {atlas:ctx.canvas.toDataURL('image/jpeg',.96).split(',')[1],rects};
 },{sources,samples});
 const dest='public/cities/laphu/civic';
 atomicWrite(dest+'/facades.jpg',Buffer.from(atlas,'base64'));
 writeJson(dest+'/scene.json',{version:1,x0,theta,gates,rects,images:shots.map(({id,author,captured})=>({id,author,captured})),
    license:'https://creativecommons.org/licenses/by-sa/4.0/',changes:'Mapillary spherical projections, selected and rectified facade details, redrawn signs. Dimensions and registration estimated.'});
 console.log(gates);
}finally{await runner.close()}
