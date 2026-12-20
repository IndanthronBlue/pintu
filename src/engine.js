// Layout trees store one relative size per child. Leaves reference photo slots.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const copy=x=>JSON.parse(JSON.stringify(x));
const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const split=(axis,kids,sizes)=>kids.length===1?kids[0]:{axis,kids,sizes:sizes||kids.map(()=>1/kids.length)};
function rectangles(n){
  if(n<2) return [];
  const leaves=seq(n,i=>({i}));
  const lines=(items,axis,groups)=>{
    const g=clamp(groups,1,items.length);
    let at=0;
    return split(axis,seq(g,k=>{
      const size=Math.ceil((items.length-at)/(g-k));
      at+=size;
      return split(axis==='x'?'y':'x',items.slice(at-size,at));
    }));
  };
  const main=(axis,reverse)=>{
    const count=Math.max(1,Math.round(Math.sqrt((n-1)/2.6)));
    const big=n===2?.66:n===3?.52:n<=5?.55:.45;
    const tail=lines(leaves.slice(1),axis,count);
    return reverse?split(axis,[tail,leaves[0]],[1-big,big]):split(axis,[leaves[0],tail],[big,1-big]);
  };
  const horizontal=split('x',leaves),vertical=split('y',leaves);
  const a=[['左侧主图',main('x',false)],['上方主图',main('y',false)],['右侧主图',main('x',true)],['下方主图',main('y',true)]];
  const stripes=[['左右均分',horizontal],['上下均分',vertical]];
  if(n===2)return [...stripes,...a];
  if(n===3)return [a[0],a[2],a[1],a[3],...stripes];
  const rows=Math.round(Math.sqrt(n));
  let columns=Math.ceil(Math.sqrt(n));
  if(rows*columns===n)columns=rows===columns?rows+1:rows;
  return [['均衡网格',lines(leaves,'y',rows)],a[0],a[1],a[2],a[3],['分栏网格',lines(leaves,'x',columns)]];
}
function geometry(tree,W,H,amount=0){
  if(tree?.profile)return bandGeometry(tree,W,H,amount);
  const cells=[],bars=[];
  function divide(node,x,y,w,h){
    const box={x,y,w,h};
    if(!node.kids){box.i=node.i;cells[node.i]=box;return box}
    let sum=0,start=0;
    const X=node.axis==='x', span=X?w:h;
    box.axis=node.axis;
    box.kids=node.kids.map((k,i)=>{
      sum+=node.sizes[i];
      const edge=i===node.kids.length-1?span:Math.round(span*sum);
      const child=X?divide(k,x+start,y,edge-start,h):divide(k,x,y+start,w,edge-start);
      if(i<node.kids.length-1)bars.push({node,i,span,axis:node.axis,x:X?x+edge:x+w/2,y:X?y+h/2:y+edge});
      start=edge;return child;
    });
    return box;
  }
  // Give both sides of each shared edge exactly the same blend interval.
  function depth(b,axis,end){
    if(!b.kids)return axis==='x'?b.w:b.h;
    if(b.axis===axis)return depth(end?b.kids.at(-1):b.kids[0],axis,end);
    return Math.min(...b.kids.map(c=>depth(c,axis,end)));
  }
  function edges(box,pad){
    if(!box.kids){box.pad=pad;return}
    const {kids,axis}=box;
    const left=axis==='x'?'l':'t', right=axis==='x'?'r':'b';
    let prev=pad[left];
    kids.forEach((c,i)=>{
      const next=i===kids.length-1?pad[right]:Math.round(amount/200*Math.min(depth(c,axis,true),depth(kids[i+1],axis,false)));
      edges(c,{...pad,[left]:prev,[right]:next});prev=next;
    });
  }
  if(tree)edges(divide(tree,0,0,W,H),{l:0,r:0,t:0,b:0});
  return {cells,bars};
}
// Sum widths for neighbours of the same height, or heights for stacked
// neighbours of the same width. This keeps the original aspect of each leaf.
function adaptOriginal(){
  if(!state.items.length)return;
  if(state.tree?.profile){state.pattern=0;state.tree=rectangles(state.items.length)[0][1]}
  function visit(node){
    if(!node.kids){
      const a=assets.get(state.items[node.i].key);
      return a.w/a.h;
    }
    const across=node.axis==='x';
    const parts=node.kids.map(visit).map(r=>across?r:1/r);
    const sum=parts.reduce((a,b)=>a+b,0);
    const min=Math.min(.09,.45/parts.length);
    // Reserve room for draggable dividers even with extreme panoramas.
    let remaining=1,weight=sum;
    const sizes=Array(parts.length).fill(0);
    for(const i of parts.map((_,i)=>i).sort((a,b)=>parts[a]-parts[b])){
      sizes[i]=Math.max(min,parts[i]/weight*remaining);
      remaining-=sizes[i];weight-=parts[i];
    }
    node.sizes=sizes;
    return across?sum:1/sum;
  }
  const aspect=clamp(visit(state.tree),1/8,8);
  let den=1;
  while(den<8191&&Math.abs(Math.round(aspect*den)/den-aspect)>1e-8)den++;
  state.ratio=[Math.round(aspect*den),den];
  state.aspect='auto';
}
function fitMode(pic,box){
  return pic.fit||(box.contour?'cover':'contain');
}
// On an irregular cell find an inscribed rectangle of the photo's aspect.
// Include every turning point, so the curve never cuts across the rectangle.
function innerBox(box,a){
  if(!box.contour)return {x:0,y:0,w:box.w,h:box.h};
  const {first,last,lo,hi,vertical,turns}=box.contour;
  const ratio=vertical?a.w/a.h:a.h/a.w;
  const ts=[...new Set([...seq(49,i=>first+(last-first)*i/48),...turns.filter(t=>t>first&&t<last)])].sort((a,b)=>a-b);
  const ls=ts.map(lo.at),rs=ts.map(hi.at);
  let best=-1,area;
  for(let i=0;i<ts.length-1;i++){
    let left=ls[i],right=rs[i];
    for(let j=i+1;j<ts.length;j++){
      left=Math.max(left,ls[j]);right=Math.min(right,rs[j]);
      if(right<=left)break;
      const score=Math.min((right-left)/ratio,ts[j]-ts[i]);
      if(score>best){
        best=score;
        const x=vertical?left:ts[i],y=vertical?ts[i]:left;
        area={x:x-box.x,y:y-box.y,w:vertical?right-left:ts[j]-ts[i],h:vertical?ts[j]-ts[i]:right-left};
      }
    }
  }
  return area||{x:0,y:0,w:box.w,h:box.h};
}
function crop(pic,box){
  const a=assets.get(pic.key),full=fitMode(pic,box)==='contain';
  const area=full?innerBox(box,a):{x:0,y:0,w:box.w,h:box.h};
  const scale=(full?Math.min:Math.max)(area.w/a.w,area.h/a.h)*pic.zoom;
  const w=a.w*scale,h=a.h*scale;
  const mx=.5-Math.abs(1-area.w/w)/2,my=.5-Math.abs(1-area.h/h)/2;
  const cx=clamp(pic.cx,mx,1-mx),cy=clamp(pic.cy,my,1-my);
  // Keep the same source point at the crop centre when mirroring a zoomed
  // photo. A smaller fitted photo turns in place without moving its margins.
  const panX=pic.flipX&&w>area.w?-1:1,panY=pic.flipY&&h>area.h?-1:1;
  const x=area.x+area.w/2-(panX<0?1-cx:cx)*w;
  const y=area.y+area.h/2-(panY<0?1-cy:cy)*h;
  return {x,y,w,h,cx,cy,scale,mx,my,panX,panY,back:full&&(x>.01||y>.01||x+w<box.w-.01||y+h<box.h-.01)};
}
function originalSize(){
  if(!state.items.length)return [0,0];
  // Measure at a virtual resolution so preview rounding does not affect output.
  const [rw,rh]=state.ratio,k=1048576/Math.max(rw,rh);
  const f=geometry(state.tree,rw*k,rh*k);
  const factor=Math.min(...f.cells.map(c=>crop(state.items[c.i],c).scale));
  return [Math.round(rw*k/factor),Math.round(rh*k/factor)];
}
function drawPhoto(g,image,pic,x,y,w,h){
  if(!pic.flipX&&!pic.flipY){g.drawImage(image,x,y,w,h);return}
  g.save();
  g.translate(x+(pic.flipX?w:0),y+(pic.flipY?h:0));
  g.scale(pic.flipX?-1:1,pic.flipY?-1:1);
  g.drawImage(image,0,0,w,h);
  g.restore();
}
function backdrop(g,pic,W,H){
  const a=assets.get(pic.key);
  if(!a.back){
    const c=document.createElement('canvas'),s=18/Math.max(a.w,a.h);
    const bg=resizeCanvas(c,Math.max(1,Math.round(a.w*s)),Math.max(1,Math.round(a.h*s)));
    bg.imageSmoothingQuality='high';bg.drawImage(a.preview,0,0,c.width,c.height);
    a.back=c;
  }
  const k=Math.max(W/a.w,H/a.h)*1.12,w=a.w*k,h=a.h*k;
  g.save();g.imageSmoothingQuality='low';drawPhoto(g,a.back,pic,(W-w)/2,(H-h)/2,w,h);g.restore();
}
function resizeCanvas(c,w,h){
  if(c.width!==w)c.width=w;
  if(c.height!==h)c.height=h;
  const ctx=c.getContext('2d');
  if(!ctx||ctx.isContextLost?.())throw Error('画布内存不足，请减小尺寸后重试');
  return ctx;
}
function beginRender(canvas,w,h){
  const ctx=resizeCanvas(canvas,w,h);
  ctx.globalCompositeOperation='source-over';ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
  ctx.globalCompositeOperation='lighter';
  // Match the sampling backend used for original-size tiles in every mode.
  return {ctx,tmp:exportCanvas(),...geometry(state.tree,w,h,state.blend)};
}
// Mirror only the missing outer bleed. A blend width change never rescales the photo.
function paintCell(frame,box,image,quality){
  if(box.w<1||box.h<1)return;
  const {l,r,t,b}=box.pad, W=box.w+l+r,H=box.h+t+b;
  // Crops, bleed and gradients stay in global cell coordinates. Allocate
  // only the intersection of the current output tile and this photo.
  const left=box.x-l-(frame.tile?.x||0),top=box.y-t-(frame.tile?.y||0);
  const ox=Math.max(0,-left),oy=Math.max(0,-top);
  const cw=Math.min(W,frame.ctx.canvas.width-left)-ox,ch=Math.min(H,frame.ctx.canvas.height-top)-oy;
  if(cw<1||ch<1)return;
  const g=resizeCanvas(frame.tmp,cw,ch);
  const pic=state.items[box.i],cropBox=box.placement||crop(pic,box);
  const {w,h}=cropBox,x=cropBox.x+l,y=cropBox.y+t;
  // Use the identical crop and mirrored bleed at each pyramid level.
  function raster(ctx,sx,sy,offsetX,offsetY,filter){
    ctx.globalCompositeOperation='source-over';ctx.fillStyle='white';
    ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.imageSmoothingQuality=filter;
    if(cropBox.back){
      ctx.setTransform(sx,0,0,sy,-offsetX,-offsetY);
      backdrop(ctx,pic,W,H);
      drawPhoto(ctx,image,pic,x,y,w,h);
    }else{
      const xs=[[x,1]],ys=[[y,1]];
      if(x>.001)xs.push([x,-1]);
      if(x+w<W-.001)xs.push([x+2*w,-1]);
      if(y>.001)ys.push([y,-1]);
      if(y+h<H-.001)ys.push([y+2*h,-1]);
      for(const [tx,ax] of xs)for(const [ty,ay] of ys){
        ctx.setTransform(ax*sx,0,0,ay*sy,tx*sx-offsetX,ty*sy-offsetY);
        drawPhoto(ctx,image,pic,0,0,w,h);
      }
    }
    ctx.resetTransform();
  }
  raster(g,1,1,ox,oy,quality);
  if(usingMultiband()){
    box.pyramid??=blendPyramid(box,W,H,raster);
    blendBands(frame,box,g,ox,oy,left+ox,top+oy);
    return;
  }
  // Separable masks form normalized weights even at a T junction or a four-way crossing.
  function mask(from,to,len,hor){
    if(!from&&!to)return;
    const grad=g.createLinearGradient(-ox,-oy,(hor?len:0)-ox,(hor?0:len)-oy);
    if(from){grad.addColorStop(0,'transparent');grad.addColorStop(2*from/len,'black')}
    if(to){grad.addColorStop(1-2*to/len,'black');grad.addColorStop(1,'transparent')}
    g.globalCompositeOperation='destination-in';g.fillStyle=grad;g.fillRect(0,0,cw,ch);
  }
  if(box.contour||(state.blend>0&&state.blendMode!=='linear'))bandMask(g,box,cw,ch,frame.mask??=exportCanvas(),ox,oy);
  else{mask(l,r,W,true);mask(t,b,H,false)}
  if(frame.tile&&g.isContextLost?.())throw Error('分块绘制时内存不足，请关闭其他大型页面后重试。');
  frame.ctx.drawImage(frame.tmp,left+ox,top+oy);
}
function finishRender(frame,originalLogo){
  const {ctx,tmp}=frame;
  if(frame.bands)finishBands(frame);
  if(!frame.tile){
    tmp.width=tmp.height=1;
    if(frame.mask)frame.mask.width=frame.mask.height=1;
    for(const c of frame.cells)if(c.pyramid)c.pyramid=null;
  }
  ctx.globalCompositeOperation='source-over';
  const W=frame.tile?.width||ctx.canvas.width,H=frame.tile?.height||ctx.canvas.height,unit=Math.min(W,H);
  if(frame.tile)ctx.setTransform(1,0,0,1,-frame.tile.x,-frame.tile.y);
  annotations.template(ctx,frame.cells,unit,frame.tile);
  const logo=state.logo,asset=assets.get(logo.key),gap=unit*.035;
  if(logo.on&&asset){
    const k=unit*logo.size/100/Math.max(asset.w,asset.h);
    const w=asset.w*k,h=asset.h*k,dx=W-w-gap*2,dy=H-h-gap*2;
    const x=gap+logo.x*dx,y=gap+logo.y*dy;
    ctx.save();ctx.globalAlpha=logo.alpha/100;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(originalLogo||asset.preview,x,y,w,h);
    ctx.restore();
    frame.logo={x,y,w,h,dx,dy};
  }
  const wm=state.mark;
  if(!wm.on||!wm.text.trim())return null;
  ctx.save();
  ctx.font='600 100px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textBaseline='middle';
  const metrics=ctx.measureText(wm.text);
  const size=Math.min(unit*wm.size/100,(W-2*gap)*100/Math.max(1,metrics.width));
  const w=metrics.width*size/100,h=size*1.35;
  const dx=W-w-gap*2,dy=H-h-gap*2,x=gap+wm.x*dx,y=gap+wm.y*dy;
  ctx.translate(x,y+h/2);ctx.scale(size/100,size/100);
  ctx.fillStyle=wm.color;ctx.globalAlpha=wm.alpha/100;
  ctx.fillText(wm.text,0,0);ctx.restore();
  return {x,y,w,h,dx,dy};
}
function render(canvas,w,h){
  const f=beginRender(canvas,w,h);
  f.cells.forEach(box=>paintCell(f,box,assets.get(state.items[box.i].key).preview,'low'));
  const mark=finishRender(f);
  return {...f,mark};
}
