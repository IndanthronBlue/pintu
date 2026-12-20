// Coordinates are in the upright source image, independent of the canvas,
// its zoom level and the pose of the layer. The surrounding context is for
// inference only. Points beyond the solid frame are paused, never clamped.
const fullPhoto=()=>({x:0,y:0,w:1,h:1});
function frameCorners(l,b){
  const {x,y,w,h}=b;
  return [pt(x,y),pt(x+w,y),pt(x+w,y+h),pt(x,y+h)].map(p=>fromUnit(l,p));
}
function clipFrame(b){
  const x=clamp(b.x,0,1),y=clamp(b.y,0,1);
  return {x,y,w:clamp(b.x+b.w,0,1)-x,h:clamp(b.y+b.h,0,1)-y};
}
function searchFrame(l,p,q){
  return clipFrame(bounds([p,q,pt(p.x,q.y),pt(q.x,p.y)].map(v=>toUnit(l,v))));
}
function validFrame(b,a){return b&&b.w*a.w>=6-1e-8&&b.h*a.h>=6-1e-8}
function inputRect(frame){
  if(!frame)return fullPhoto();
  const {x,y,w,h}=frame;
  return clipFrame({x:x-.1*w,y:y-.1*h,w:w*1.2,h:h*1.2});
}
// An individual is analysed in its own local crop. Compose that crop with
// the photographer's frame before any comparison, retouching or saving.
function animalOptions(candidates,rect){
  return candidates.map(({crop,...mask})=>{
    if(!crop)return {...mask,rect};
    const region=clipFrame({x:rect.x+crop.x*rect.w,y:rect.y+crop.y*rect.h,
      w:crop.w*rect.w,h:crop.h*rect.h});
    return {...mask,rect:region};
  });
}
function changeFrame(frame,delta,handle){
  const {x,y,w,h}=frame;
  if(handle==='move')return {x:clamp(x+delta.x,0,1-w),y:clamp(y+delta.y,0,1-h),w,h};
  const left=handle.includes('l')?clamp(x+delta.x,0,x+w):x;
  const top=handle.includes('t')?clamp(y+delta.y,0,y+h):y;
  const right=handle.includes('r')?clamp(x+w+delta.x,x,1):x+w;
  const bottom=handle.includes('b')?clamp(y+h+delta.y,y,1):y+h;
  return {x:left,y:top,w:right-left,h:bottom-top};
}
const insideFrame=(p,b)=>!b||p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h;
function projectedPoints(points,frame,rect=inputRect(frame)){
  return points.filter(p=>insideFrame(p,frame)).map(p=>({
    x:(p.x-rect.x)/rect.w,y:(p.y-rect.y)/rect.h,label:p.label
  }));
}
// A high IoU prediction is not a guarantee of matching the photographer's
// intent. Check the actual mask at each click before using the model's order.
function maskAgreement(m,previous,points=[]){
  if(!previous)return {overlap:0,stable:0};
  const {w,h,alpha,rect}=m,old=previous.rect;
  const sx=rect.w*previous.w/(w*old.w),sy=rect.h*previous.h/(h*old.h);
  const ox=(rect.x-old.x)*previous.w/old.w,oy=(rect.y-old.y)*previous.h/old.h;
  let intersection=0,current=0,farBoth=0,farEither=0;
  const last=points.at(-1);
  for(let y=0;y<h;y++){
    const py=Math.floor(oy+(y+.5)*sy);
    for(let x=0;x<w;x++){
      const px=Math.floor(ox+(x+.5)*sx);
      const a=alpha[y*w+x]>=128;
      const b=px>=0&&px<previous.w&&py>=0&&py<previous.h&&previous.alpha[py*previous.w+px]>=128;
      if(!a&&!b)continue;
      if(a)current++;
      if(a&&b)intersection++;
      if(!last||((x+.5)/w-last.x)**2+((y+.5)/h-last.y)**2>.13**2){
        if(a&&b)farBoth++;
        farEither++;
      }
    }
  }
  const original=maskArea(previous)*w*h/(rect.w*rect.h);
  const overlap=intersection/Math.max(1,current+original-intersection);
  return {overlap,stable:farEither?farBoth/farEither:overlap};
}
function pointOptions(candidates,points,rect,previous=null){
  return candidates.map(({w,h,alpha,score,coverage})=>{
    const missed=[];
    for(const [i,p] of points.entries()){
      const x=clamp(Math.floor(p.x*w),0,w-1),y=clamp(Math.floor(p.y*h),0,h-1);
      if((alpha[y*w+x]>=128)!==!!p.label)missed.push(i);
    }
    const candidate={w,h,alpha,rect,score:Number.isFinite(score)?score:0,coverage,missed};
    // Break close ties in favour of retaining the existing subject away
    // from the newest edit. Matching every mark always takes precedence.
    const {overlap,stable}=maskAgreement(candidate,previous,points);
    candidate.rank=candidate.score+.08*overlap+.08*stable;
    return candidate;
  }).sort((a,b)=>a.missed.length-b.missed.length||b.rank-a.rank);
}
function maskArea(m){
  if(!m)return 0;
  if(m.coverage!=null)return m.coverage*m.rect.w*m.rect.h;
  let n=0;
  for(const a of m.alpha)if(a>=128)n++;
  return n*m.rect.w*m.rect.h/(m.w*m.h);
}
function resetRetouch(l){
  l.strokes=[];l.grow=l.feather=l.fringe=0;l.detail=55;
  delete l.repairs;
}
function hasRetouch(l){
  return !!(l.strokes.length||l.grow||l.feather||l.fringe||l.detail!==55||l.repairs?.length);
}
