// Suggest source-space tiles only near detected edges. This is an optional
// second pass after the photographer has picked the intended subject.
function autoZones(l,a,m=maskStore.get(l.mask)){
  if(!m)return [];
  const {w,h,rect,alpha}=m,step=368,cells=new Map();
  const {signed,pitch}=guide(m,a);
  const sx=rect.w*a.w/w,sy=rect.h*a.h/h;
  const max=matchMedia('(pointer:coarse)').matches?11:34;
  // Limit work on unusually large imported masks while retaining thin edges.
  const stride=Math.max(1,Math.floor(Math.max(w,h)/1024));
  for(let y=0;y<h;y+=stride)for(let x=0;x<w;x+=stride){
    const i=y*w+x,v=alpha[i];
    if((v<6||v>249)&&Math.abs(signed[i])>pitch*1.1)continue;
    const px=rect.x*a.w+(x+.5)*sx,py=rect.y*a.h+(y+.5)*sy;
    const pad=Math.min(96,Math.max(28,pitch*5));
    const weight=1+(1-Math.abs(2*v/255-1))*3;
    for(let iy=Math.max(0,Math.floor((py-pad)/step));iy*step<=py+pad&&iy*step<a.h;iy++){
      for(let ix=Math.max(0,Math.floor((px-pad)/step));ix*step<=px+pad&&ix*step<a.w;ix++){
        const key=ix+','+iy;
        let c=cells.get(key);
        if(!c){
          const x=ix*step,y=iy*step;
          c={x,y,w:Math.min(step,a.w-x),h:Math.min(step,a.h-y),score:0};cells.set(key,c);
        }
        const direct=px>=c.x&&py>=c.y&&px<c.x+c.w&&py<c.y+c.h;
        c.score+=weight*(direct?1:.22);
      }
    }
  }
  const eligible=[...cells.values()].sort((a,b)=>b.score-a.score).slice(0,max);
  const contains=(x,y)=>eligible.some(s=>s.x===x&&s.y===y);
  return eligible.map(b=>{
    const {x,y,w,h}=b;
    const neighbors=[[-step,0],[step,0],[0,-step],[0,step]].map(([u,v])=>contains(x+u,y+v));
    const pts=[pt(x/a.w,y/a.h),pt((x+w)/a.w,y/a.h),pt((x+w)/a.w,(y+h)/a.h),pt(x/a.w,(y+h)/a.h)];
    return {kind:'edge',b,neighbors,pts,size:1};
  });
}
function autoStencil(d,zone){
  const m=d.input?.mask||maskStore.get(d.owner.mask),a=d.asset,{x,y,w,h}=zone.b;
  const {signed,pitch}=guide(m,a),{rect}=m;
  const gate=new Uint8ClampedArray(w*h),limit=Math.min(160,Math.max(42,pitch*11));
  const [left,right,top,bottom]=zone.path.neighbors;
  const mix=(src,a,b,c,e,fx,fy)=>(src[a]*(1-fx)+src[b]*fx)*(1-fy)+(src[c]*(1-fx)+src[e]*fx)*fy;
  for(let py=0;py<h;py++){
    const v=((y+py+.5)/a.h-rect.y)*m.h/rect.h;
    if(v<0||v>=m.h)continue;
    for(let px=0;px<w;px++){
      const u=((x+px+.5)/a.w-rect.x)*m.w/rect.w;
      if(u<0||u>=m.w)continue;
      const tx=clamp(u-.5,0,m.w-1),ty=clamp(v-.5,0,m.h-1);
      const cx=Math.floor(tx),cy=Math.floor(ty),fx=tx-cx,fy=ty-cy;
      const i=cy*m.w+cx,j=cx+1<m.w?i+1:i,k=cy+1<m.h?i+m.w:i,e=k+j-i;
      const z=mix(signed,i,j,k,e,fx,fy),weight=mix(m.alpha,i,j,k,e,fx,fy);
      const outer=smoothMix(clamp((limit+z)/(limit*.45),0,1));
      const inner=smoothMix(clamp((pitch*2-z)/pitch,0,1));
      const uncertain=smoothMix(clamp(Math.min(weight,255-weight)/5,0,1));
      const fade=Math.max(uncertain,Math.min(outer,inner));
      // No taper between adjacent tiles. Only the outer edge of the
      // selected set is feathered, so no regular grid remains in the photo.
      const border=Math.min(left?32:px,right?32:w-1-px,top?32:py,bottom?32:h-1-py);
      gate[py*w+px]=255*fade*smoothMix(Math.min(1,border/20));
    }
  }
  return gate;
}
