// A repair is an immutable, bounded source-space patch. Only its key and
// two adjustable mixing amounts enter undo/redo snapshots. A pixel holds
// [alpha target, matte weight, red, green, blue, colour weight].
const repairStride=6,repairBudget=96*1024*1024;
const patchIds=item=>item.extra?[item.key,...item.extra]:[item.key];
function repairKeys(doc){
  return new Set(doc.layers.flatMap(l=>(l.repairs||[]).flatMap(patchIds)));
}
function repairBytes(keys){
  let n=0;
  for(const key of keys)n+=repairStore.get(key)?.bytes.byteLength||0;
  return n;
}
function repairSum(bytes){
  let sum=0xffffffff;
  for(let i=0;i<bytes.length;i++)sum=(sum>>>8)^repairCrc[(sum^bytes[i])&255];
  return (sum^0xffffffff)>>>0;
}
const repairCrc=Uint32Array.from({length:256},(_,x)=>{
  for(let i=0;i<8;i++)x=x&1?0xedb88320^(x>>>1):x>>>1;
  return x>>>0;
});
function repairValid(b){
  return b&&[b.x,b.y,b.w,b.h,b.srcW,b.srcH,b.size,b.checksum].every(Number.isSafeInteger)&&
    b.w>0&&b.h>0&&b.x>=0&&b.y>=0&&b.srcW>0&&b.srcH>0&&
    b.x+b.w<=b.srcW&&b.y+b.h<=b.srcH&&b.srcW<=1000000&&b.srcH<=1000000&&
    repairStride*b.w*b.h<=repairBudget&&b.size>0&&
    (b.codec==='runs'?b.size<repairStride*b.w*b.h:b.codec===undefined&&b.size===repairStride*b.w*b.h);
}
function assertRepairLinks(d,photos,store){
  const used=repairKeys(d);
  if(used.size!==store.size)throw Error('精修文件数量与清单不一致');
  for(const l of d.layers)for(const item of l.repairs||[])for(const key of patchIds(item)){
    const b=store.get(key),a=photos.get(l.key);
    if(!b||!a||a.w!==b.srcW||a.h!==b.srcH||b.photo!==l.key)throw Error('局部精修缺失或对应的原片尺寸不符，已保留当前作品');
  }
}
function downRepair(b){
  if(b.small)return b.small;
  const w=Math.ceil(b.w/2),h=Math.ceil(b.h/2),data=new Uint8ClampedArray(w*h*6),raw=b.bytes;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let sum=0,n=0,a=0,c=0,r=0,g=0,blue=0;
    for(let i=2*y;i<Math.min(b.h,y*2+2);i++)for(let j=2*x;j<Math.min(b.w,x*2+2);j++){
      const p=6*(i*b.w+j),s=raw[p+1],f=raw[p+5];
      a+=s;sum+=s*raw[p];c+=f;r+=raw[p+2]*f;g+=raw[p+3]*f;blue+=raw[p+4]*f;n++;
    }
    const p=(y*w+x)*6;
    if(a){data[p]=sum/a;data[p+1]=a/n}
    if(c){data[p+2]=r/c;data[p+3]=g/c;data[p+4]=blue/c;data[p+5]=c/n}
  }
  return b.small={w,h,bytes:data};
}
function overlayRepair(t,l,p,coverage,patch,amount,clean){
  if(!patch||!amount&&!clean)return;
  const {srcW,srcH,x,y,w,h}=patch;
  const region=bounds(frameCorners(l,{x:x/srcW,y:y/srcH,w:w/srcW,h:h/srcH}));
  if(!inTile(region,t))return;
  const x0=Math.max(0,Math.floor(region.x*t.sx-t.ox)),x1=Math.min(t.w,Math.ceil((region.x+region.w)*t.sx-t.ox));
  const y0=Math.max(0,Math.floor(region.y*t.sy-t.oy)),y1=Math.min(t.h,Math.ceil((region.y+region.h)*t.sy-t.oy));
  let b=patch,step=1;
  while(srcW/(l.w*t.sx)>step*1.8&&b.w>=4&&b.h>=4){b=downRepair(b);step*=2}
  const data=b.bytes,base=toUnit(l,pt((t.ox+.5)/t.sx,(t.oy+.5)/t.sy));
  const dx=minus(toUnit(l,pt((t.ox+1.5)/t.sx,(t.oy+.5)/t.sy)),base);
  const dy=minus(toUnit(l,pt((t.ox+.5)/t.sx,(t.oy+1.5)/t.sy)),base);
  const fa=amount/25500,fc=clean/25500;
  for(let iy=y0;iy<y1;iy++){
    const u0=base.x+dy.x*iy,v0=base.y+dy.y*iy;
    for(let ix=x0,i=iy*t.w+x0;ix<x1;ix++,i++){
      const j=i*4;if(!p[j+3])continue;
      const u=(u0+dx.x*ix)*srcW-x,v=(v0+dx.y*ix)*srcH-y;
      if(u<0||u>=w||v<0||v>=h)continue;
      const tx=clamp(u/step-.5,0,b.w-1),ty=clamp(v/step-.5,0,b.h-1);
      const cx=Math.floor(tx),cy=Math.floor(ty),fx=tx-cx,fy=ty-cy;
      const start=(cy*b.w+cx)*6;
      let da=0,dr=0,dg=0,db=0;
      // Interpolate weighted deltas. A zero-weight neighbour has no colour
      // or opacity contribution, even when its target happens to be zero.
      for(let m=0;m<4;m++){
        const s=(m&1?fx:1-fx)*(m&2?fy:1-fy);
        if(s<1e-8)continue;
        const z=start+(m&1?6:0)+(m&2?6*b.w:0);
        da+=s*data[z+1]*(data[z]/255-coverage[i]);
        if(clean&&data[z+5]){
          const f=s*data[z+5];
          dr+=f*(data[z+2]-p[j]);dg+=f*(data[z+3]-p[j+1]);db+=f*(data[z+4]-p[j+2]);
        }
      }
      if(amount)coverage[i]+=da*fa;
      if(clean){p[j]+=dr*fc;p[j+1]+=dg*fc;p[j+2]+=db*fc}
    }
  }
}
function applyRepairs(t,l,p,coverage,local){
  for(const r of l.repairs||[])for(const k of patchIds(r))overlayRepair(t,l,p,coverage,repairStore.get(k),r.amount,r.clean);
  if(local)for(const r of local.results)if(r.on)for(const b of r.patches)overlayRepair(t,l,p,coverage,b,local.amount,local.clean);
}
function repairedHit(l,uv,alpha){
  for(const r of l.repairs||[])for(const k of patchIds(r)){
    const b=repairStore.get(k);if(!b)continue;
    const x=Math.floor(uv.x*b.srcW)-b.x,y=Math.floor(uv.y*b.srcH)-b.y;
    if(x<0||y<0||x>=b.w||y>=b.h)continue;
    const i=(y*b.w+x)*6;
    alpha+=(b.bytes[i]-alpha)*b.bytes[i+1]*r.amount/25500;
  }
  return alpha;
}

// Sparse images often contain only a few thin edges. Each token describes
// 1..32768 pixels, either transparent padding or literal six-byte records.
// Prefer raw bytes when run coding would make the project larger.
function packRepair(bytes){
  const packed=new Uint8Array(bytes.length);
  let i=0,pos=0;
  while(i<bytes.length){
    const from=i,literal=!!(bytes[i+1]||bytes[i+5]);
    do{i+=6}while(i<bytes.length&&i-from<32768*6&&!!(bytes[i+1]||bytes[i+5])===literal);
    const token=(literal?32768:0)+((i-from)/6-1);
    if(pos+2+(literal?i-from:0)>=packed.length)return bytes;
    packed[pos++]=token&255;packed[pos++]=token>>>8;
    if(literal){packed.set(bytes.subarray(from,i),pos);pos+=i-from}
  }
  return packed.subarray(0,pos);
}
function unpackRepair(input,size){
  const out=new Uint8ClampedArray(size);
  const fail=()=>{throw Error('精修块数据不完整，当前作品已保留')};
  let pos=0,i=0;
  while(pos<input.length){
    if(pos+2>input.length)fail();
    const token=input[pos++]|(input[pos++]<<8),n=((token&32767)+1)*6;
    if(i+n>size)fail();
    if(token&32768){if(pos+n>input.length)fail();out.set(input.subarray(pos,pos+n),i);pos+=n}
    i+=n;
  }
  if(i!==size)fail();
  return out;
}
