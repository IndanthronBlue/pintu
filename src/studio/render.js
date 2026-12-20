// One renderer for preview, project export and subject-only PNGs. All masks
// and strokes use global coordinates so tile boundaries never define edges.
function buffer(w,h){
  const c=exportCanvas();resizeCanvas(c,w,h);return c;
}
function stageTransform(g,t){
  g.setTransform(t.sx,0,0,t.sy,-t.ox,-t.oy);
}
function photoTransform(g,t,l){
  stageTransform(g,t);g.translate(l.x,l.y);g.rotate(rad(l.r));g.scale(l.w*mirror(l.flipX),l.h*mirror(l.flipY));g.translate(-.5,-.5);
}
function tileOf(c,w,h,ox=0,oy=0,W=w,H=h,opts={}){
  const g=resizeCanvas(c,w,h),sx=W/D.w,sy=H/D.h;
  g.resetTransform();g.globalAlpha=1;g.globalCompositeOperation='source-over';g.clearRect(0,0,w,h);
  return {w,h,g,ox,oy,W,H,sx,sy,cache:new Map(),...opts};
}
const originalFor=(key,t)=>t.sources?.get(key)||picStore.get(key)?.preview;
function inTile(b,t,pad=1){
  return (b.x+b.w)*t.sx+pad>t.ox&&b.x*t.sx-pad<t.ox+t.w&&(b.y+b.h)*t.sy+pad>t.oy&&b.y*t.sy-pad<t.oy+t.h;
}
function maskEdge(t,e){
  if(t.cache.has(e))return t.cache.get(e);
  const {w,h,ox,oy,sx,sy}=t,sk=(sx+sy)/2;
  const {path,poly}=shape(e),c=t.mc??=buffer(w,h),g=c.getContext('2d');
  g.resetTransform();g.clearRect(0,0,w,h);stageTransform(g,t);
  g.fillStyle='#fff';g.fill(path2(poly,true),'evenodd');
  const a=g.getImageData(0,0,w,h).data;
  const values=new Float32Array(w*h),soft=e.mode!=='hard'&&e.width*sk>.7;
  for(let i=0;i<values.length;i++)values[i]=e.inv?1-a[4*i+3]/255:a[4*i+3]/255;
  if(soft){
    // Visit only narrow strips surrounding the flattened contour.
    const span=e.width*sk,bias=e.dir==='inner'?0:e.dir==='outer'?1:.5,lim=span*(bias===.5?.5:1)+1;
    const d2=new Float32Array(w*h);d2.fill(Infinity);
    for(let n=1;n<path.length;n++){
      const ax=path[n-1].x*sx-ox,ay=path[n-1].y*sy-oy,bx=path[n].x*sx-ox,by=path[n].y*sy-oy;
      const dx=bx-ax,dy=by-ay,m=dx*dx+dy*dy;
      if(!m)continue;
      const y0=Math.max(0,Math.floor(Math.min(ay,by)-lim)),y1=Math.min(h,Math.ceil(Math.max(ay,by)+lim));
      if(y0>=y1||Math.max(ax,bx)+lim<0||Math.min(ax,bx)-lim>w)continue;
      const left=Math.max(0,Math.floor(Math.min(ax,bx)-lim)),right=Math.min(w,Math.ceil(Math.max(ax,bx)+lim));
      const outer=lim*Math.sqrt(m)/Math.abs(dy||1);
      for(let y=y0;y<y1;y++){
        const py=y+.5-ay,cx=ax+py*dx/(dy||1),x0=dy?Math.max(left,Math.floor(cx-outer)):left,x1=dy?Math.min(right,Math.ceil(cx+outer)):right;
        for(let x=x0,i=y*w+x0;x<x1;x++,i++){
          const px=x+.5-ax,u=Math.max(0,Math.min(1,(px*dx+py*dy)/m)),rx=px-u*dx,ry=py-u*dy;
          d2[i]=Math.min(d2[i],rx*rx+ry*ry);
        }
      }
    }
    const fn=e.mode==='linear'?linearMix:e.mode==='gaussian'?gaussianMix:smoothMix;
    const multi=e.mode==='multi'&&!t.coarse;
    if(multi){values.high=values.slice();values.mid=values.slice()}
    for(let i=0;i<values.length;i++){
      if(d2[i]===Infinity)continue;
      const v=clamp(bias+(values[i]>=.5?1:-1)*Math.sqrt(d2[i])/span,0,1);
      values[i]=fn(v);
      if(multi){values.mid[i]=narrower(v,2.5);values.high[i]=narrower(v,8)}
    }
  }
  // Shared masks are cached, private cuts can be released after one layer.
  if(findSplit(e.id)&&t.cache.size*w*h<5500000)t.cache.set(e,values);
  return values;
}
function combined(t,list){
  if(!list.length)return null;
  let m=null;
  for(const {e,flip=false} of list){
    const v=maskEdge(t,e);
    if(!m){m=new Float32Array(v.length);m.fill(1)}
    if(v.mid&&!m.mid){m.mid=m.slice();m.high=m.slice()}
    const mid=v.mid||v,high=v.high||v;
    for(let i=0;i<v.length;i++){
      m[i]*=flip?1-v[i]:v[i];
      if(m.mid){m.mid[i]*=flip?1-mid[i]:mid[i];m.high[i]*=flip?1-high[i]:high[i]}
    }
  }
  return m;
}
// Browsers round the sampling grid for a rotated bitmap relative to the
// drawing surface. Use the same small source-aligned surfaces at 100% in
// the inspector and in the isolated PNG, regardless of pan or strip size.
function blitRotatedNative(g,t,l,source){
  if(Math.abs(l.w*t.sx-source.width)>.00001||Math.abs(l.h*t.sy-source.height)>.00001)return false;
  const b=bounds(corners(l)),w=Math.ceil(b.w*t.sx-1e-6),h=Math.ceil(b.h*t.sy-1e-6);
  const left=l.x*t.sx-w/2-t.ox,top=l.y*t.sy-h/2-t.oy;
  const dx=Math.round(left),dy=Math.round(top);
  if(Math.abs(dx-left)>.00001||Math.abs(dy-top)>.00001)return false;
  const step=512,c=t.nativeTile??=buffer(step,step),ctx=c.getContext('2d');
  ctx.imageSmoothingQuality='high';
  const pose={...l,x:w/2,y:h/2,w:source.width,h:source.height};
  g.save();g.resetTransform();
  for(let y=Math.max(0,Math.floor(-dy/step)*step);y<Math.min(h,t.h-dy);y+=step){
    for(let x=Math.max(0,Math.floor(-dx/step)*step);x<Math.min(w,t.w-dx);x+=step){
      ctx.resetTransform();ctx.clearRect(0,0,step,step);
      photoTransform(ctx,{sx:1,sy:1,ox:x,oy:y},pose);
      ctx.drawImage(source,0,0,1,1);
      g.drawImage(c,x+dx,y+dy);
    }
  }
  g.restore();return true;
}
function blit(g,t,l,source){
  if(t.sources&&(t.solo||t.inspect)&&l.r%90&&blitRotatedNative(g,t,l,source))return;
  g.save();photoTransform(g,t,l);
  g.imageSmoothingEnabled=true;g.imageSmoothingQuality=t.sources?'high':'medium';
  g.drawImage(source,0,0,1,1);g.restore();
}
let blurred=null;
function backdrop(t){
  const {g}=t,b=D.bg;
  if(t.fill){g.fillStyle=t.fill;g.fillRect(0,0,t.w,t.h)}
  if(!b.visible||b.type==='transparent')return;
  if(b.type==='photo'&&b.photo){
    const l=b.photo;let a=originalFor(l.key,t);
    if(!a)return;
    if(b.blur>0){
      const key=l.key+'/'+b.blur;
      if(blurred?.key!==key){
        const src=picStore.get(l.key).preview,w=src.width,h=src.height;
        const c=buffer(w,h),ctx=c.getContext('2d'),d=Math.max(1,b.blur*Math.max(w,h)/1800);
        const scaleF=Math.max(1,d/4),ww=Math.max(2,Math.round(w/scaleF)),hh=Math.max(2,Math.round(h/scaleF));
        const s=buffer(ww,hh),gg=s.getContext('2d');gg.drawImage(src,0,0,ww,hh);
        // Repeated separable boxes also work on Safari without ctx.filter.
        const pixels=gg.getImageData(0,0,ww,hh),tmp=new Uint8ClampedArray(pixels.data.length);
        for(let i=0;i<3;i++)blurPixels(pixels.data,tmp,ww,hh,Math.max(1,Math.round(d/scaleF)));
        gg.putImageData(pixels,0,0);ctx.drawImage(s,0,0,w,h);s.width=1;
        blurred={key,c};
      }
      a=blurred.c;
    }
    blit(g,t,l,a);return;
  }
  g.save();stageTransform(g,t);
  if(b.type==='gradient'){
    const v=rot(pt(1,0),b.angle),d=(Math.abs(v.x)*D.w+Math.abs(v.y)*D.h)*.5,p=minus(center(),mul(v,d)),q=plus(center(),mul(v,d));
    const gradient=g.createLinearGradient(p.x,p.y,q.x,q.y);
    gradient.addColorStop(0,b.color);gradient.addColorStop(1,b.end);g.fillStyle=gradient;
  }else g.fillStyle=b.color;
  g.fillRect(0,0,D.w,D.h);g.restore();
}
function blurPixels(data,tmp,w,h,r){
  for(let pass=0;pass<2;pass++){
    const src=pass?tmp:data,dst=pass?data:tmp,n=pass?h:w,count=pass?w:h,step=pass?w*4:4,offset=pass?4:w*4;
    for(let j=0;j<count;j++)for(let c=0;c<4;c++){
      const start=j*offset+c;
      let v=0;
      for(let i=-r;i<=r;i++)v+=src[start+clamp(i,0,n-1)*step];
      for(let i=0;i<n;i++){
        dst[start+i*step]=v/(2*r+1);
        v+=src[start+Math.min(i+r+1,n-1)*step]-src[start+Math.max(i-r,0)*step];
      }
    }
  }
}
function sourceBands(t,l,source,span){
  const k=l.id+'@'+span,cache=t.pyramids??=new Map();
  if(cache.has(k))return cache.get(k);
  const levels=[.045,.23].map(f=>{
    const pitch=Math.max(1/t.sx,f*span,Math.sqrt(l.w*l.h/220000),l.w/1600,l.h/1600);
    const w=clamp(Math.round(l.w/pitch),1,1600),h=clamp(Math.round(l.h/pitch),1,1600);
    const c=buffer(w,h),g=c.getContext('2d');
    g.imageSmoothingQuality='high';g.drawImage(source,0,0,w,h);
    const pixels=g.getImageData(0,0,w,h).data;c.width=1;
    blurPixels(pixels,new Uint8ClampedArray(pixels.length),w,h,1);
    tone(pixels,l);
    return {pixels,w,h,sx:w,sy:h};
  });
  if(cache.size<18)cache.set(k,levels);
  return levels;
}
function tone(p,l){
  if(!l.light&&!l.temp)return;
  const f=Math.pow(2,l.light/100),r=f*(1+l.temp*.003),b=f*(1-l.temp*.003);
  for(let i=0;i<p.length;i+=4){p[i]*=r;p[i+1]*=f;p[i+2]*=b}
}
function paintPhoto(t,l,base=false){
  if(!inTile(bounds(corners(l)),t))return;
  const src=originalFor(l.key,t);
  if(!src)return;
  const check=t.inspect&&(active()===l||t.extra===l);
  const original=check&&showBase==='original',channels=check&&['mask','diff'].includes(showBase);
  const edges=original?[]:[...(t.solo?[]:constraints(l.region)),...l.cuts.map(e=>({e}))];
  const draft=t.live&&check&&draftAI&&(!draftAI.create||t.extra===l||showBase!=='scene')?draftAI:null;
  const preview=draftPreview(draft);
  const matting=!original&&(preview||l.mask||l.strokes.length||l.repairs?.length);
  const opacity=t.solo||original||channels?1:l.opacity/100;
  const {w,h,g}=t;
  if(!edges.length&&!matting&&!l.light&&!l.temp&&!base&&!channels){
    g.globalAlpha=opacity;blit(g,t,l,src);g.globalAlpha=1;return;
  }
  if(!original&&!t.solo&&l.region&&!inTile(areaBox(l.region),t))return;
  const c=t.lc??=buffer(w,h),ctx=c.getContext('2d');
  ctx.resetTransform();ctx.clearRect(0,0,w,h);blit(ctx,t,l,src);
  const raw=ctx.getImageData(0,0,w,h),p=raw.data;
  if(ctx.isContextLost?.())throw Error('图层内存不足，请释放部分内存后重试');
  if(channels){
    const old=showBase==='diff'&&draft?p.slice():null;
    if(old)applyMask(t,l,old,comparisonMask(draft));
    if(matting)applyMask(t,l,p,showBase==='diff'&&draft?.kind==='select'&&draft.options.length?
      {mask:draft.options[draft.index],clean:!draft.keep||draft.raw||draft.create}:showBase==='diff'&&draft?.kind==='local'?{...draft.input,local:draft}:preview);
    inspectChannels(p,old);
  }else{
    if(matting)applyMask(t,l,p,preview);
    if(!original)tone(p,l);
  }
  const a=combined(t,edges);
  if(base||a?.mid){
    const levels=a?.mid?sourceBands(t,l,src,Math.max(...edges.filter(({e})=>e.mode==='multi').map(({e})=>e.width))):null;
    const bands=base?(t.base??=new Float32Array(w*h*4)):new Float32Array(w*h*4);
    for(let i=0,j=0;i<w*h;i++,j+=4){
      const low=a?a[i]:1,alpha=p[j+3]*opacity/255;
      if(!alpha||!low)continue;
      const mid=a?.mid?a.mid[i]:low,high=a?.high?a.high[i]:low;
      const k=alpha*high;
      bands[j]+=p[j]*k;bands[j+1]+=p[j+1]*k;bands[j+2]+=p[j+2]*k;bands[j+3]+=alpha*low;
      if(mid!==high||low!==mid){
        const uv=toUnit(l,pt((t.ox+i%w+.5)/t.sx,(t.oy+Math.floor(i/w)+.5)/t.sy));
        if(mid!==high)addLevel(bands,j,levels[0],uv.x,uv.y,(mid-high)*alpha);
        if(low!==mid)addLevel(bands,j,levels[1],uv.x,uv.y,(low-mid)*alpha);
      }
    }
    if(!base)mergeBase(t,bands);
  }else{
    for(let i=0;i<w*h;i++)p[i*4+3]*=opacity*(a?a[i]:1);
    ctx.putImageData(raw,0,0);g.drawImage(c,0,0);
  }
}
function mergeBase(t,bands){
  if(!bands)return;
  const {w,h,g}=t,c=t.lc??=buffer(w,h),ctx=c.getContext('2d'),img=ctx.createImageData(w,h),p=img.data;
  for(let i=0;i<p.length;i+=4){
    const a=bands[i+3];if(!a)continue;
    p[i]=bands[i]/a;p[i+1]=bands[i+1]/a;p[i+2]=bands[i+2]/a;p[i+3]=255*a;
  }
  ctx.putImageData(img,0,0);g.drawImage(c,0,0);
}
function outline(t,e,key='',l=null){
  if(!e.ink||!e.stroke||!e.alpha)return;
  const g=t.g;g.save();stageTransform(g,t);
  if(key)traceArea(g,key);
  if(l){
    g.clip(path2(corners(l),true));
    for(const cut of l.cuts)if(cut!==e)traceArea(g,'',{e:cut,flip:false});
  }
  g.globalAlpha=e.alpha/100*(l?l.opacity/100:1);g.strokeStyle=e.color;g.lineWidth=e.stroke;g.lineJoin='round';g.lineCap='round';
  g.stroke(path2(shape(e).path));g.restore();
}
function markBox(which){
  const wm=D[which];if(!wm.on)return;
  let w,h;
  if(which==='logo'){
    const a=picStore.get(wm.key);if(!a)return;
    w=Math.min(D.w*wm.size/100,D.h*a.w/a.h);h=w*a.h/a.w;
  }else{
    if(!wm.text)return;
    h=short()*wm.size/100;hitContext.font='600 '+h+'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    w=Math.min(D.w,hitContext.measureText(wm.text).width);
  }
  return {x:(D.w-w)*wm.x/100,y:(D.h-h)*wm.y/100,w,h};
}
function watermarks(t){
  const {g}=t;
  for(const wm of [D.logo,D.text]){
    if(!wm.on)continue;
    g.save();stageTransform(g,t);g.globalAlpha=wm.alpha/100;
    if(wm===D.logo){
      const logo=originalFor(wm.key,t);
      if(logo){
        const w=Math.min(D.w*wm.size/100,D.h*logo.width/logo.height),h=w*logo.height/logo.width;
        g.drawImage(logo,(D.w-w)*wm.x/100,(D.h-h)*wm.y/100,w,h);
      }
    }else if(wm.text){
      const size=short()*wm.size/100;
      g.font='600 '+size+'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
      g.textBaseline='middle';g.fillStyle=wm.color;
      const w=Math.min(D.w,g.measureText(wm.text).width);
      g.fillText(wm.text,(D.w-w)*wm.x/100,(D.h-size)*wm.y/100+size/2,D.w);
    }
    g.restore();
  }
}
// Yield each source just before use. The exporter can evict decoded photos
// from previous layers while the live preview consumes this synchronously.
function* composition(t){
  const check=t.inspect&&active()&&showBase!=='scene';
  try{
    if(t.live&&draftAI?.create&&draftPreview(draftAI)){
      t.extra={...active(),group:'',base:false,cuts:[],region:'',label:undefined};
    }
    if(check||t.solo){
      if(check&&['dark','white','mask','diff'].includes(showBase)){t.g.fillStyle=showBase==='white'?'#ffffff':showBase==='mask'?'#000000':'#25262b';t.g.fillRect(0,0,t.w,t.h)}
      const l=t.solo||t.extra||active();
      if(l.key)yield l.key;
      paintPhoto(t,l);if(t.solo)for(const e of l.cuts)outline(t,e,'',l);return;
    }
    if(D.bg.visible&&D.bg.type==='photo'&&D.bg.photo?.key&&!D.bg.blur)yield D.bg.photo.key;
    backdrop(t);
    if(D.bg.visible&&D.bg.type==='photo')paintLabel(t,D.bg.photo);
    const intersects=l=>l.key&&inTile(bounds(corners(l)),t)&&(!l.region||inTile(areaBox(l.region),t));
    const ordered=D.layers.filter(visible).reverse();
    if(t.extra)ordered.push(t.extra);
    for(const l of ordered)if(l.base&&intersects(l)){yield l.key;paintPhoto(t,l,true)}
    mergeBase(t,t.base);t.base=null;
    for(const l of ordered)if(l.base)for(const e of l.cuts)outline(t,e,l.region,l);
    for(const [k,e] of Object.entries(D.splits))outline(t,e,k);
    for(const l of ordered)if(l.base)paintLabel(t,l);
    const main=t.g;
    for(let i=0;i<ordered.length;i++){
      const l=ordered[i];if(l.base)continue;
      const group=groupOf(l),opacity=group?.opacity??100;
      if(opacity<100&&ordered[i-1]?.group!==l.group){
        t.gc??=buffer(t.w,t.h);t.g=t.gc.getContext('2d');t.g.clearRect(0,0,t.w,t.h);
      }
      if(intersects(l)){yield l.key;paintPhoto(t,l)}
      for(const e of l.cuts)outline(t,e,l.region,l);
      paintLabel(t,l);
      if(opacity<100&&ordered[i+1]?.group!==l.group){
        t.g=main;main.globalAlpha=opacity/100;main.drawImage(t.gc,0,0);main.globalAlpha=1;
      }
    }
    if(D.logo.on&&D.logo.key)yield D.logo.key;
    watermarks(t);
  }finally{
    t.cache.clear();for(const c of [t.mc,t.lc,t.ac,t.gc,t.nativeTile])if(c)c.width=1;
  }
}
function renderTile(t){for(const key of composition(t)){/* preview images are resident */}}
function renderSmall(c,limit,opts={}){
  const k=limit/Math.max(D.w,D.h),w=Math.max(1,Math.round(D.w*k)),h=Math.max(1,Math.round(D.h*k));
  renderTile(tileOf(c,w,h,0,0,w,h,opts));
}

