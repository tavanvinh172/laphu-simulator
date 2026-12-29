// Compact per-tile clearance masks follow part order. This fingerprint guards against
// applying a stale mask to a different tile after city:build changes the packing order.
export function partKey(parts) {
  let key=2166136261;
  for (const p of parts) {
    const s=p.id+'|'+p.bbox.join(',')+'|'+(p.frontage||[]).join(',')+';';
    for (let i=0;i<s.length;i++) key=Math.imul(key^s.charCodeAt(i),16777619);
  }
  return (key>>>0).toString(36);
}

export function prepareFrontages(tile,parts,street) {
  const mask=street.manifest.tiles[tile.file];
  if (!mask || mask.key!==partKey(parts) || mask.depth.length!==parts.length) return;
  for (const [i,part] of parts.entries()) {
    const row=street.byId.get(part.id);
    if (part.provenance?.appearance==='photo'||part.features?.length) continue;
    if (row && row.mode!=='procedural') continue;
    if (row?.front) part.frontage=row.front;
    const depth=parseInt(mask.depth[i],16)/10;
    if (part.frontage && depth>=.2 && depth<=1 && (row || street.expand))
      part.streetDepth=depth;
  }
}

// s is along the wall; d is always positive towards the street. Use a common
// material per batch, with opaque front-mounted trim instead of new transparent panes.
export function streetBoxes(part) {
  const [x,z,,nx,nz,width,height,levels]=part.frontage;
  const reach=part.streetDepth, base=part.base||0, result=[];
  if (!(width>=3 && height>=3 && levels>=1 && levels<=5 && reach>=.2)) return result;
  const yaw=Math.atan2(nx,nz);
  const seed=parseInt(partKey([part]),36);
  const frame=['#6d4336','#345349','#45596a','#604d3c'][seed%4];
  const trim=['#e6dac1','#f1ead8','#d4dbd4'][seed%3];
  const metal=['#596663','#506265','#657075','#766b64'][(seed>>>4)%4];
  const roof=['#6d8b8b','#8c5442','#597485'][(seed>>>6)%3];
  const floor=height/levels;
  const add=(s,y,d,w,h,depth,color,glazed=false,pitch=0)=>{
    if(w<=0||h<=0||depth<=0||Math.abs(s)+w/2>width/2+.001||d+depth/2>reach+.001)return;
    result.push({x:x+nz*s+nx*d,z:z-nx*s+nz*d,y:base+y,yaw,pitch,w,h,depth,color,glazed});
  };
  const bays=Math.min(4,Math.max(1,Math.floor(width/3.4)));
  const span=width/bays;
  const gateBay=seed%bays;
  const gateH=Math.min(floor*.78,2.65);
  const overhang=reach*.93;
  for(let i=0;i<bays;i++){
    const s=(i-(bays-1)/2)*span;
    const w=Math.min(span*.82,4.4);
    if(i===gateBay || (width>8 && (seed&1))) {
      // Framed folding gate with stone threshold and a fixed transom.
      add(s,gateH/2,.038,w,gateH,.09,metal);
      add(s,.075,.085,w+.24,.15,.17,'#9f8976');
      for(const side of [-1,1]){
        add(s+side*(w/2+.06),gateH/2,.072,.14,gateH,.15,trim);
        add(s+side*(w/2+.06),gateH,.085,.23,.14,.17,frame);
      }
      for(let j=-3;j<=3;j++)add(s+j*w/8,gateH*.45,.095,.034,gateH*.85,.032,frame);
      add(s,gateH*.865,.108,w,.07,.04,frame);
      add(s,gateH+.09,.073,w+.32,.135,.15,trim);
    }else{
      add(s,1.25,.035,w*.7,1.62,.075,trim);
      add(s,1.25,.083,w*.64,1.47,.035,frame);
      for(const side of [-1,1]) add(s+side*w*.154,1.25,.11,w*.275,1.34,.025,'#53686c',true);
    }
    for(let j=1;j<levels;j++){
      const y=j*floor, mid=y+floor*.5;
      const opening=Math.min(w*.8,2.2);
      add(s,mid,.043,opening+.18,floor*.64,.09,trim);
      add(s,mid,.091,opening,floor*.59,.035,frame);
      for(const side of [-1,1]) add(s+side*opening*.244,mid,.116,opening*.418,floor*.51,.024,'#415865',true);
      add(s,mid-floor*.32,.082,opening+.28,.092,.16,trim);
      if(reach>=.6 && (seed+i+j)%3!==0) {
        const rail=overhang-.06;
        add(s,y+.03,overhang/2,w+.18,.16,overhang,trim);
        add(s,y+.93,rail,w+.12,.07,.065,frame);
        for(let k=-4;k<=4;k++) add(s+k*w/8,y+.5,rail,.038,.85,.038,metal);
        for(const side of [-1,1])add(s+side*w/2,y+.93,rail/2,.05,.07,rail,frame);
      }
    }
  }
  if (reach>=.4){
    const y=gateH+.29;
    add(0,y,overhang/2,width-.1,.075,overhang,roof,false,.18);
    add(0,y-overhang*.09,overhang-.03,width-.1,.11,.065,roof);
  }
  add(0,height-.13,.088,width-.04,.15,.17,trim);
  add(0,height-.26,.05,width-.1,.065,.105,frame);
  return result;
}
