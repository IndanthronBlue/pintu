// AI masks are stored as lossless, normalized alpha maps. Brush paths
// stay in source-photo coordinates for non-destructive editing at any size.
const emptyMask=()=>({w:8,h:8,alpha:new Uint8ClampedArray(64),rect:fullPhoto()});
function maskFile(m){
  const c=buffer(m.w,m.h),g=c.getContext('2d'),im=g.createImageData(m.w,m.h);
  for(let i=0,j=0;i<m.alpha.length;i++,j+=4){im.data[j]=im.data[j+1]=im.data[j+2]=m.alpha[i];im.data[j+3]=255}
  g.putImageData(im,0,0);
  return new Promise((resolve,reject)=>c.toBlob(blob=>{c.width=1;if(blob)resolve(blob);else reject(Error('保存蒙版失败'))},'image/png'));
}
async function readMask(blob,rect){
  const a=await decode(blob),w=a.width,h=a.height;
  try{
    if(w>4096||h>4096||!rect||![rect.x,rect.y,rect.w,rect.h].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||
      !rect.w||!rect.h||rect.x+rect.w>1.000001||rect.y+rect.h>1.000001)throw Error('蒙版格式不受支持');
    const c=buffer(w,h),g=c.getContext('2d');g.drawImage(a,0,0);
    const data=g.getImageData(0,0,w,h).data,alpha=new Uint8ClampedArray(w*h);
    for(let i=0;i<alpha.length;i++)alpha[i]=data[i*4];
    c.width=1;return {w,h,alpha,rect};
  }finally{a.close?.()}
}
function maskHit(l,uv){
  const m=maskStore.get(l.mask),v=pt(uv.x,uv.y*l.h/l.w);
  for(let i=l.strokes.length-1;i>=0;i--){
    const stroke=l.strokes[i];let a=null;
    for(const z of stroke.pts){
      const b=pt(z.x,z.y*l.h/l.w);
      if(dist(v,a?nearOn(v,a,b):b)<stroke.size*.48)return stroke.keep;
      a=b;
    }
  }
  if(!m)return true;
  const u=(uv.x-m.rect.x)/m.rect.w,y=(uv.y-m.rect.y)/m.rect.h;
  const alpha=u>=0&&u<1&&y>=0&&y<1?m.alpha[Math.floor(y*m.h)*m.w+Math.floor(u*m.w)]:0;
  return repairedHit(l,uv,alpha)>25;
}
function startBrush(p){
  const l=active(),a=picStore.get(l.key),uv=toUnit(l,p);
  draw.stroke={pts:[uv],keep:aiTool==='keep',hard:brush.hard,size:brush.size/a.w};
  l.strokes.push(draw.stroke);
}
function continueBrush(p){
  const l=active(),u=toUnit(l,p),pts=draw.stroke.pts;
  if(dist(pts.at(-1),u)*l.w*unit()>=.8)pts.push(u);
}
function updateCursor(ev,p){
  const l=active(),el=$('sPointer');
  const local=draftAI?.kind==='local'&&!draftAI.hideMarks&&!draftAI.results.length&&['brush','shield'].includes(draftAI.mode);
  if(!local&&!['keep','erase'].includes(aiTool)||!l||!inBoard(p)){el.hidden=true;return}
  const a=picStore.get(l.key);if(!a)return;
  const r=board.getBoundingClientRect(),size=Math.max(2,(local?draftAI.size:brush.size)/a.w*l.w*unit());
  Object.assign(el.style,{left:ev.clientX-r.left+'px',top:ev.clientY-r.top+'px',width:size+'px',height:size+'px'});
  el.hidden=false;
}
function brushPath(g,t,l,stroke){
  const p=stroke.pts.map(v=>fromUnit(l,v)),size=stroke.size*l.w;
  if(!inTile(bounds(p),t,size*t.sx*.5+3))return;
  const path=path2(p);
  g.lineCap='round';g.lineJoin='round';g.fillStyle=g.strokeStyle=stroke.keep?'white':'black';
  const inner=stroke.hard/100,n=inner>=.995?1:Math.min(36,Math.max(3,Math.round(size*t.sx*.5*(1-inner))));
  let prev=0;
  for(let i=1;i<=n;i++){
    const w=size*(1-(1-inner)*(i-.5)/n),v=smoothMix(i/n);
    g.globalAlpha=(v-prev)/(1-prev);prev=v;
    if(p.length===1){g.beginPath();g.arc(p[0].x,p[0].y,w/2,0,Math.PI*2);g.fill()}
    else{g.lineWidth=w;g.stroke(path)}
  }
}
function drawStrokes(t,l,alpha){
  const c=t.ac??=buffer(t.w,t.h),g=c.getContext('2d'),img=g.createImageData(t.w,t.h);
  for(let i=0,j=0;i<alpha.length;i++,j+=4){img.data[j]=img.data[j+1]=img.data[j+2]=alpha[i]*255;img.data[j+3]=255}
  g.putImageData(img,0,0);g.save();stageTransform(g,t);
  for(const s of l.strokes)brushPath(g,t,l,s);
  g.restore();const bytes=g.getImageData(0,0,t.w,t.h).data;
  for(let i=0;i<alpha.length;i++)alpha[i]=bytes[4*i]/255;
}
// Signed distance in original-image pixels for edge contraction, growth and
// feathering. Estimate foreground/background colours on each side so that the
// final opacity can be guided by full-resolution hair, feathers and spray.
function guide(m,a){
  if(m.guided?.key===a)return m.guided;
  const {w,h,rect,alpha}=m,c=buffer(w,h),g=c.getContext('2d');
  const src=a.preview;
  g.imageSmoothingQuality='high';g.drawImage(src,rect.x*src.width,rect.y*src.height,rect.w*src.width,rect.h*src.height,0,0,w,h);
  const rgba=g.getImageData(0,0,w,h).data;c.width=1;
  const sx=rect.w*a.w/w,sy=rect.h*a.h/h,pitch=Math.sqrt(sx*sy),slant=Math.hypot(sx,sy);
  const signed=new Float32Array(w*h);signed.fill(1e8);
  for(let y=0;y<h;y++)for(let x=0,i=y*w;x<w;x++,i++){
    const side=alpha[i]>127,delta=Math.abs(alpha[i]/255-.5);
    if(x>0&&(alpha[i-1]>127)!==side||x+1<w&&(alpha[i+1]>127)!==side)signed[i]=Math.min(signed[i],sx*Math.max(.05,delta));
    if(y>0&&(alpha[i-w]>127)!==side||y+1<h&&(alpha[i+w]>127)!==side)signed[i]=Math.min(signed[i],sy*Math.max(.05,delta));
  }
  for(const s of [1,-1]){
    for(let row=0;row<h;row++)for(let n=0;n<w;n++){
      const i=s===1?row*w+n:w*h-1-row*w-n;
      let d=signed[i];
      if(n)d=Math.min(d,signed[i-s]+sx);
      if(row){
        d=Math.min(d,signed[i-w*s]+sy);
        if(n)d=Math.min(d,signed[i-w*s-s]+slant);
        if(n<w-1)d=Math.min(d,signed[i-w*s+s]+slant);
      }
      signed[i]=d;
    }
  }
  const fg=new Uint8ClampedArray(w*h*4),bg=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<signed.length;i++){
    if(alpha[i]<128)signed[i]*=-1;
    if(Math.abs(signed[i])>pitch*5)continue;
    const x=i%w,y=Math.floor(i/w);
    let nr=0,ng=0,nb=0,br=0,bg0=0,bb=0,nf=0,nbg=0;
    for(let yy=Math.max(0,y-5);yy<=Math.min(h-1,y+5);yy++)for(let xx=Math.max(0,x-5);xx<=Math.min(w-1,x+5);xx++){
      const j=yy*w+xx,v=alpha[j]/255,z=1/(1+(xx-x)**2+(yy-y)**2);
      const f=z*v**4,b=z*(1-v)**4;
      nr+=f*rgba[j*4];ng+=f*rgba[j*4+1];nb+=f*rgba[j*4+2];nf+=f;
      br+=b*rgba[j*4];bg0+=b*rgba[j*4+1];bb+=b*rgba[j*4+2];nbg+=b;
    }
    const j=i*4;
    if(nf>.015&&nbg>.015){
      fg[j]=nr/nf;fg[j+1]=ng/nf;fg[j+2]=nb/nf;fg[j+3]=255;
      bg[j]=br/nbg;bg[j+1]=bg0/nbg;bg[j+2]=bb/nbg;
    }
  }
  return m.guided={key:a,signed,fg,bg,pitch};
}
function applyMask(t,l,p,preview){
  const m=preview?.mask||maskStore.get(l.mask),asset=picStore.get(l.key);
  if(preview?.clean){l={...l};resetRetouch(l)}
  const coverage=new Float32Array(t.w*t.h);
  if(!m)coverage.fill(1);
  else{
    const {w,h,rect,alpha}=m,{signed,fg,bg,pitch}=guide(m,asset);
    const base=toUnit(l,pt(t.ox/t.sx,t.oy/t.sy)),dx=minus(toUnit(l,pt((t.ox+1)/t.sx,t.oy/t.sy)),base),dy=minus(toUnit(l,pt(t.ox/t.sx,(t.oy+1)/t.sy)),base);
    const grow=l.grow,feather=l.feather,detail=l.detail/100,clean=l.fringe/100;
    for(let y=0;y<t.h;y++){
      const u0=base.x+dy.x*(y+.5)-rect.x,v0=base.y+dy.y*(y+.5)-rect.y;
      for(let x=0,i=y*t.w;x<t.w;x++,i++){
        const j=i*4;
        if(!p[j+3])continue;
        const u=(u0+dx.x*(x+.5))*w/rect.w-.5,v=(v0+dx.y*(x+.5))*h/rect.h-.5;
        if(u<-.5||v<-.5||u>=w-.5||v>=h-.5)continue;
        const col=clamp(Math.floor(u),0,w-1),row=clamp(Math.floor(v),0,h-1);
        const a=row*w+col,b=col+1<w?a+1:a,c=row+1<h?a+w:a,d=c+b-a;
        const fx=clamp(u-col,0,1),fy=clamp(v-row,0,1),wa=(1-fx)*(1-fy),wb=fx*(1-fy),wc=(1-fx)*fy,wd=fx*fy;
        const distance=signed[a]*wa+signed[b]*wb+signed[c]*wc+signed[d]*wd;
        let opacity=(alpha[a]*wa+alpha[b]*wb+alpha[c]*wc+alpha[d]*wd)/255;
        const j0=(Math.round(v)*w+Math.round(u))*4;
        if(Math.abs(distance)<pitch*4&&fg[j0+3]&&(detail||clean)){
          const r=fg[j0]-bg[j0],g=fg[j0+1]-bg[j0+1],b=fg[j0+2]-bg[j0+2];
          const energy=r*r+g*g+b*b;
          const frac=clamp(((p[j]-bg[j0])*r+(p[j+1]-bg[j0+1])*g+(p[j+2]-bg[j0+2])*b)/(energy+1),0,1);
          const strength=detail*energy/(energy+650)*(1-smoothMix(clamp((Math.abs(distance)/pitch-.35)/3.3,0,1)));
          opacity+=strength*(frac-opacity);
          if(clean&&opacity>.01&&opacity<.99){
            const factor=clean*(1-opacity)*energy/(energy+650);
            for(let c=0;c<3;c++)p[j+c]+=factor*(fg[j0+c]-p[j+c]);
          }
        }
        if(grow||feather){
          const shifted=distance+grow;
          const soft=gaussianMix(clamp(.5+shifted/(Math.max(1,pitch)*1.75+5*feather),0,1));
          const strength=clamp((Math.abs(grow)+feather)/Math.max(.5,pitch*.45),0,1);
          opacity+=strength*(soft-opacity);
        }
        coverage[i]=opacity<.012?0:opacity>.988?1:opacity;
      }
    }
  }
  if(l.repairs?.length||preview?.local)applyRepairs(t,l,p,coverage,preview?.local);
  if(preview?.seed)return coverage;
  if(l.strokes.length)drawStrokes(t,l,coverage);
  for(let i=0;i<coverage.length;i++)p[4*i+3]*=coverage[i];
}
