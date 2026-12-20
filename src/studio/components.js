// Separate disconnected objects detected in one automatic pass. The original
// alpha map is always the first option, including any fine disconnected detail.
function separatedOptions(m){
  const {w,h,alpha}=m,n=w*h,labels=new Int32Array(n),queue=new Int32Array(n),regions=[];
  let serial=0;
  function neighbors(i,visit){
    const x=i%w,y=(i/w)|0;
    for(let b=Math.max(0,y-1);b<=Math.min(h-1,y+1);b++)
      for(let a=Math.max(0,x-1);a<=Math.min(w-1,x+1);a++)visit(b*w+a);
  }
  for(let seed=0;seed<n;seed++){
    if(labels[seed]||alpha[seed]<105)continue;
    labels[seed]=++serial;let count=1;queue[0]=seed;
    for(let j=0;j<count;j++)neighbors(queue[j],k=>{
      if(!labels[k]&&alpha[k]>=105){labels[k]=serial;queue[count++]=k}
    });
    if(count>=15)regions.push({label:serial,count});
  }
  if(regions.length<2)return [m];
  const keep=regions.sort((a,b)=>b.count-a.count).slice(0,12);
  const valid=new Set(keep.map(r=>r.label));
  // Restore soft fringes around each core without merging nearby objects.
  let write=0;
  for(let i=0;i<n;i++)if(valid.has(labels[i]))queue[write++]=i;else labels[i]=0;
  let from=0;
  for(let k=0;k<6;k++){
    const end=write;
    for(;from<end;from++){
      const index=queue[from];
      neighbors(index,i=>{if(!labels[i]){labels[i]=labels[index];queue[write++]=i}});
    }
  }
  const opts=keep.map((r,j)=>{
    const part=new Uint8ClampedArray(n);
    for(let i=0;i<n;i++)if(labels[i]===r.label)part[i]=alpha[i];
    return {w,h,alpha:part,rect:m.rect,label:'主体 '+(j+1)};
  });
  return [{...m,label:'全部主体'},...opts];
}
function candidateAt(items,u,displayW,displayH,radius){
  let index=-1,value=65;
  items.forEach((m,i)=>{
    if(m.kind?m.kind!=='individual':!i)return;
    const {rect,w,h}=m;
    const dx=Math.max(1e-8,rect.w*displayW/w),dy=Math.max(1e-8,rect.h*displayH/h);
    const x=Math.floor((u.x-rect.x)*w/rect.w),y=Math.floor((u.y-rect.y)*h/rect.h);
    // Prefer direct hits. The halo is in screen pixels and cannot grow
    // when the photo is rotated or a tiny animal has its own local crop.
    const rx=Math.ceil(radius/dx),ry=Math.ceil(radius/dy);
    for(let v=Math.max(0,y-ry);v<=Math.min(h-1,y+ry);v++){
      for(let t=Math.max(0,x-rx);t<=Math.min(w-1,x+rx);t++){
        const a=m.alpha[v*w+t];if(a<=65)continue;
        const d=Math.hypot((t-x)*dx,(v-y)*dy);
        const score=!d?256+a:66+(1-d/radius)*150+a*.14;
        if(d<=radius&&score>value){index=i;value=score}
      }
    }
  });
  return index;
}
function selectCandidate(p){
  if(!draftAI?.options?.[0]?.label||draftAI.busy)return;
  const l=active(),k=unit(),radius=matchMedia('(pointer:coarse)').matches?10:5;
  const index=candidateAt(draftAI.options,toUnit(l,p),l.w*k,l.h*k,radius);
  if(index>=0)actions.variant(index);
}
const subjectCache=new WeakMap();
function subjectThumb(l,preview=null){
  const m=preview?.mask||maskStore.get(l.mask),pic=picStore.get(l.key);if(!pic||!m)return pic;
  if((l.repairs?.length||l.strokes.length||preview?.local)&&!preview?.clean)return editedThumb(l,pic,m,preview);
  if(m.thumb&&m.pic===pic)return {thumb:m.thumb,subjectBox:m.subjectBox};
  const {rect,w,h}=m;
  let left=w,top=h,right=0,bottom=0;
  for(let i=0;i<m.alpha.length;i++){
    if(m.alpha[i]<110)continue;
    const x=i%w,y=Math.floor(i/w);
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
  }
  if(left>=right||top>=bottom)return pic;
  const x=rect.x+left*rect.w/w,y=rect.y+top*rect.h/h;
  const ww=(right-left)*rect.w/w,hh=(bottom-top)*rect.h/h;
  m.subjectBox={x,y,w:ww,h:hh};
  const size=112,k=(size-8)/Math.max(pic.w*ww,pic.h*hh),tw=pic.w*ww*k,th=pic.h*hh*k;
  const c=buffer(size,size),g=c.getContext('2d'),src=pic.preview;
  g.imageSmoothingQuality='high';
  g.drawImage(src,x*src.width,y*src.height,ww*src.width,hh*src.height,(size-tw)/2,(size-th)/2,tw,th);
  const img=g.getImageData(0,0,size,size);
  for(let iy=0;iy<size;iy++)for(let ix=0;ix<size;ix++){
    const tx=left+Math.floor((ix-(size-tw)/2)/tw*(right-left)),ty=top+Math.floor((iy-(size-th)/2)/th*(bottom-top));
    img.data[4*(iy*size+ix)+3]*=tx>=0&&tx<w&&ty>=0&&ty<h?m.alpha[ty*w+tx]/255:0;
  }
  g.putImageData(img,0,0);
  m.thumb=c.toDataURL();m.pic=pic;c.width=1;return {thumb:m.thumb,subjectBox:m.subjectBox};
}
// Copies can share a base mask while their brush paths and local corrections
// diverge. Cache the derived thumbnail and label extent per layer.
function editedThumb(l,pic,m,preview){
  const key=JSON.stringify([l.strokes.length,l.detail,l.grow,l.feather,l.fringe,l.repairs]);
  const prior=subjectCache.get(l);
  if(!preview&&prior?.mask===m&&prior.key===key&&prior.last===l.strokes.at(-1))return prior;
  const scale=512/Math.max(pic.w,pic.h);
  const w=Math.max(1,Math.round(pic.w*scale)),h=Math.max(1,Math.round(pic.h*scale));
  const c=buffer(w,h),g=c.getContext('2d');g.drawImage(pic.preview,0,0,w,h);
  const rgba=g.getImageData(0,0,w,h);
  const t={ox:0,oy:0,sx:w/pic.w,sy:h/pic.h,w,h};
  const source={...l,x:pic.w/2,y:pic.h/2,w:pic.w,h:pic.h,r:0,flipX:false,flipY:false};
  applyMask(t,source,rgba.data,preview);
  if(t.ac)t.ac.width=1;
  g.putImageData(rgba,0,0);
  let x=w,y=h,r=0,b=0;
  for(let i=0;i<w*h;i++)if(rgba.data[4*i+3]>64){
    const u=i%w,v=Math.floor(i/w);
    x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u+1);b=Math.max(b,v+1);
  }
  const size=112,thumb=buffer(size,size),result={key,mask:m,last:l.strokes.at(-1)};
  if(x<r&&y<b){
    result.subjectBox={x:x/w,y:y/h,w:(r-x)/w,h:(b-y)/h};
    const fit=(size-8)/Math.max(r-x,b-y),tw=(r-x)*fit,th=(b-y)*fit;
    thumb.getContext('2d').drawImage(c,x,y,r-x,b-y,(size-tw)/2,(size-th)/2,tw,th);
  }
  result.thumb=thumb.toDataURL();c.width=thumb.width=1;
  if(!preview)subjectCache.set(l,result);
  return result;
}
