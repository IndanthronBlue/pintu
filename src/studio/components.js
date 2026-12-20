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
function selectCandidate(p){
  if(!draftAI||!draftAI.options[0]?.label)return;
  const u=toUnit(active(),p),{rect,w,h}=draftAI.options[0];
  const x=Math.floor((u.x-rect.x)*w/rect.w),y=Math.floor((u.y-rect.y)*h/rect.h);
  if(x<0||y<0||x>=w||y>=h)return;
  const index=draftAI.options.findIndex((a,i)=>i>0&&a.alpha[y*w+x]>65);
  if(index>0)actions.variant(index);
}
function subjectThumb(l){
  const m=maskStore.get(l.mask),pic=picStore.get(l.key);if(!pic||!m)return pic;
  if(m.thumb&&m.pic===pic)return {thumb:m.thumb};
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
  m.thumb=c.toDataURL();m.pic=pic;c.width=1;return {thumb:m.thumb};
}
