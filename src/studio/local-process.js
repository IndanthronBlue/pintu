// Tile size and prediction context are independent of zoom, rotation and the
// output encoder's strip size. Neighbouring predictions share a feathered band.
function zoneBox(path,a){
  const b=bounds(path.pts),pad=path.kind==='brush'||path.kind==='shield'?path.size*.5:0;
  const x=clamp(Math.floor(b.x*a.w-pad),0,a.w),y=clamp(Math.floor(b.y*a.h-pad),0,a.h);
  const w=clamp(Math.ceil((b.x+b.w)*a.w+pad),0,a.w)-x,h=clamp(Math.ceil((b.y+b.h)*a.h+pad),0,a.h)-y;
  return {x,y,w,h};
}
function tileStarts(start,size){
  if(size<=376)return [Math.floor((start+(size-384)*.5)/8)*8];
  const count=1+Math.ceil((size-376)/336);
  return Array.from({length:count},(_,i)=>Math.floor((start+i*(size-376)/(count-1))/8)*8);
}
function localPlan(d){
  let count=0,pixels=0;
  const zones=d.paths.filter(p=>p.kind!=='shield').map(path=>{
    const b=path.b||zoneBox(path,d.asset);
    const xs=tileStarts(b.x,b.w),ys=tileStarts(b.y,b.h);
    pixels+=b.w*b.h;count+=xs.length*ys.length;
    return {path,b,xs,ys};
  });
  const mobile=matchMedia('(pointer:coarse)').matches;
  const tooBig=pixels>(mobile?1500000:4800000)||count>(mobile?20:64)||zones.some(z=>Math.max(z.b.w,z.b.h)>8192);
  return {zones,count,pixels,tooBig};
}
function localCanRun(d){
  if(d.busy)return false;
  const plan=localPlan(d);
  return !!plan.count&&!plan.tooBig;
}
function zoneStencil(d,zone){
  if(zone.path.kind==='edge')return autoStencil(d,zone);
  const {x,y,w,h}=zone.b,a=d.asset;
  const c=buffer(w,h),g=c.getContext('2d');
  function paint(p){
    g.beginPath();g.lineWidth=p.size;g.lineJoin=g.lineCap='round';
    p.pts.forEach((v,i)=>g[i?'lineTo':'moveTo'](v.x*a.w-x,v.y*a.h-y));
    if(p.kind==='brush'||p.kind==='shield'){
      if(p.pts.length>1)g.stroke();
      else{const v=p.pts[0];g.arc(v.x*a.w-x,v.y*a.h-y,p.size/2,0,Math.PI*2);g.fill()}
    }else{g.closePath();g.fill('evenodd')}
  }
  paint(zone.path);
  const values=g.getImageData(0,0,w,h).data;
  g.clearRect(0,0,w,h);
  for(const p of d.paths)if(p.kind==='shield')paint(p);
  const keep=g.getImageData(0,0,w,h).data;c.width=1;
  // Feather inward only. If any part of a pixel is protected, do not write it.
  const gate=new Uint8ClampedArray(w*h),radius=Math.min(6,Math.max(1,Math.floor(Math.min(w,h)/9)));
  for(let i=0;i<gate.length;i++){
    const j=i*4+3;
    if(!values[j]||keep[j])continue;
    const px=i%w,py=Math.floor(i/w);
    let inside=Math.min(radius,px+1,w-px,py+1,h-py);
    for(let n=1;n<inside;n++){
      const dx=4*n,dy=dx*w;
      if(!values[j-dx]||!values[j+dx]||!values[j+dy]||!values[j-dy]||
        keep[j-dx]||keep[j+dx]||keep[j-dy]||keep[j+dy])inside=n;
    }
    gate[i]=values[j]*smoothMix(inside/radius);
  }
  return gate;
}
function detailEngine(){
  const url=URL.createObjectURL(new Blob([$('sDetailWorker').textContent],{type:'text/javascript'}));
  let worker;
  try{worker=new Worker(url)}catch(e){URL.revokeObjectURL(url);throw e}
  return {
    // WebKit can resolve the worker URL after the constructor returns.
    stop:()=>{worker.terminate();URL.revokeObjectURL(url)},
    run:(input,signal)=>new Promise((resolve,reject)=>{
      abortIfNeeded(signal);
      function end(){clearTimeout(timer);signal.removeEventListener('abort',cancel);worker.onerror=worker.onmessage=null}
      function cancel(){end();reject(new DOMException('已取消','AbortError'))}
      const timer=setTimeout(()=>{end();reject(Error('精修超时，请缩小处理范围'))},30000);
      signal.addEventListener('abort',cancel,{once:true});
      worker.onerror=e=>{end();e.preventDefault();reject(Error('本机精修无法启动，请关闭其他页面后重试'))};
      worker.onmessage=({data})=>{end();data.error?reject(Error(data.error)):resolve(data.bytes)};
      try{worker.postMessage(input,[input.rgba.buffer,input.seed.buffer])}catch(e){end();reject(e)}
    })
  };
}
function prepareSourceTile(d,src,ox,oy){
  const a=d.asset,w=512,h=512,c=buffer(w,h),g=c.getContext('2d');
  g.drawImage(src,-ox,-oy);
  const rgba=g.getImageData(0,0,w,h).data;c.width=1;
  const l={...d.owner,x:a.w/2,y:a.h/2,w:a.w,h:a.h,r:0,flipX:false,flipY:false};
  const coverage=applyMask({ox,oy,sx:1,sy:1,w,h},l,rgba.slice(),{...d.input,seed:true});
  const seed=new Uint8ClampedArray(w*h);
  for(let i=0;i<coverage.length;i++)seed[i]=coverage[i]*255;
  return {w,h,seed,rgba,style:d.style,automatic:!!d.auto};
}
// Trim unused margins for short strokes. Keep 64 px of real context around
// all written pixels and align to the network's three stride-two layers.
function edgeWindow(gate,b,ox,oy){
  let l=512,t=512,r=0,bottom=0;
  for(let y=Math.max(oy+64,b.y);y<Math.min(b.y+b.h,oy+448);y++){
    for(let x=Math.max(ox+64,b.x);x<Math.min(b.x+b.w,ox+448);x++){
      if(!gate[(y-b.y)*b.w+x-b.x])continue;
      l=Math.min(l,x-ox);t=Math.min(t,y-oy);
      r=Math.max(r,x+1-ox);bottom=Math.max(bottom,y+1-oy);
    }
  }
  if(!r)return null;
  const x=(l-64)&~7,y=(t-64)&~7;
  return {x,y,w:((r+71)&~7)-x,h:((bottom+71)&~7)-y};
}
async function featherProposal(input,signal,window){
  const {x,y,w,h}=window,n=w*h;
  const seed=new Uint8ClampedArray(n),rgba=new Uint8ClampedArray(4*n);
  for(let v=0;v<h;v++){
    const j=(v+y)*512+x;
    seed.set(input.seed.subarray(j,j+w),v*w);
    rgba.set(input.rgba.subarray(j*4,(j+w)*4),v*w*4);
  }
  const [m]=await inference('edge',{w,h,seed,rgba},signal,()=>{});
  if(!m||m.alpha.length!==2*n)throw Error('未返回有效精修结果');
  if(n===512*512)return m.alpha;
  const result=new Uint8ClampedArray(2*512*512);
  for(let plane=0;plane<2;plane++)for(let v=0;v<h;v++){
    const j=plane*n+v*w;
    result.set(m.alpha.subarray(j,j+w),plane*512*512+(v+y)*512+x);
  }
  return result;
}
function mergePrediction(patch,data,x0,y0,left,top){
  const {x,y,w,h,bytes}=patch;
  const right=Math.min(x+w,x0+384),bottom=Math.min(y+h,y0+384);
  for(let yy=Math.max(y0,y);yy<bottom;yy++)for(let xx=Math.max(x0,x);xx<right;xx++){
    const i=((yy-y)*w+xx-x)*6,j=((yy-y0+64)*512+xx-x0+64)*6;
    const mix=(left?smoothMix(Math.min(1,(xx-x0+.5)/48)):1)*(top?smoothMix(Math.min(1,(yy-y0+.5)/48)):1);
    for(let n=0;n<6;n++)bytes[i+n]+=mix*(data[j+n]-bytes[i+n]);
  }
}
async function runLocal(){
  const d=draftAI;
  if(!validDraft(d)||d.kind!=='local'||!localCanRun(d))return;
  const {zones,count}=localPlan(d);
  const controller=d.controller=new AbortController(),signal=controller.signal,version=++d.version;
  const valid=()=>validDraft(d)&&d.version===version&&!signal.aborted;
  const progress=text=>{
    if(!valid())return;
    d.status=text;if($('sAIStatus'))$('sAIStatus').textContent=text;
    $('sHint').textContent=text;
  };
  let image,worker,done=0;
  const results=[];
  d.busy=true;d.warning='';d.status='正在读取原片';syncDraft(false);
  try{
    await pause();abortIfNeeded(signal);
    if(d.learned){
      if(!embedded&&!memory.has('wasm')&&!approved.has('wasm'))throw Error('请先确认计算引擎下载');
      await getModels(neededModels('edge'),signal,(_,text)=>progress(text));
    }else if(d.enhanced){
      if(!memory.has('matte')||!embedded&&!memory.has('wasm')&&!approved.has('wasm'))throw Error('请先选择本地增强模型并确认运行组件');
      await getModels(['wasm'],signal,(_,text)=>progress(text));
    }
    image=await acquireSource(d.asset);abortIfNeeded(signal);
    worker=detailEngine();
    for(const z of zones){
      const {b,xs,ys}=z,gate=zoneStencil(d,z);
      const patch={...b,srcW:d.asset.w,srcH:d.asset.h,photo:d.key,bytes:new Uint8ClampedArray(b.w*b.h*6)};
      for(const [iy,y] of ys.entries())for(const [ix,x] of xs.entries()){
        if(!valid())return;
        progress('原片精修 · '+(++done)+' / '+count+' 块');
        await pause();abortIfNeeded(signal);
        const area=d.learned&&edgeWindow(gate,b,x-64,y-64);
        if(d.learned&&!area)continue;
        const input=prepareSourceTile(d,image.src,x-64,y-64);
        if(d.learned)input.neural=await featherProposal(input,signal,area);
        if(d.enhanced)input.proposal=await matteProposal(input,signal,gate,b,x-64,y-64);
        const pixels=await worker.run(input,signal);
        mergePrediction(patch,pixels,x,y,ix,iy);
      }
      let changes=0;
      for(let i=0,j=0;i<gate.length;i++,j+=6){
        const f=gate[i]/255;
        patch.bytes[j+1]*=f;patch.bytes[j+5]*=f;
        if(patch.bytes[j+1]||patch.bytes[j+5])changes++;
        else patch.bytes.fill(0,j,j+6);
      }
      if(!d.auto)results.push({patch,patches:[patch],on:!!changes,changes});
      else if(changes){
        const group=results[0]??={patch,patches:[],on:true,changes:0};
        group.changes+=changes;group.patches.push(patch);
      }
    }
    if(!valid())return;
    const changed=results.some(r=>r.changes);
    d.status='';
    if(!changed&&restorePreview(d)){
      d.warning='新的计算没有可用变化，已保留上次精修预览。';
      return;
    }
    // Keep independently unchecked regions off when comparing the models.
    for(const [i,r] of results.entries()){
      const previous=d.savedPreview?.results[i];
      if(previous?.changes&&!previous.on)r.on=false;
    }
    delete d.savedPreview;
    d.results=results;d.before=false;d.hideMarks=true;
    if(!changed){
      d.warning='这里缺少可区分的背景，或已全部保护。请把主体和邻近背景一起圈入。';
      if(d.auto){d.paths=[];d.hideMarks=d.auto=false}
    }
    if(showBase==='original')showBase='scene';
  }catch(e){
    if(!valid())return;
    if(d.savedPreview){
      if(d.enhanced||d.learned)stopEngine();
      restorePreview(d);
      d.warning='重新计算未完成，已保留上次精修预览。'+(e.message||'请稍后再试');
    }else if(d.enhanced||d.learned){
      d.enhanced=d.learned=false;stopEngine();
      d.warning='模型未完成，已切回基础精修。'+(e.message||'请释放内存后再试');
    }else d.warning=(e.message||'处理失败')+'。原结果已保留，可缩小范围再试。';
    d.status='';
  }finally{
    image?.release();worker?.stop();
    if(valid()){d.busy=false;d.controller=null;syncDraft(true,true)}
  }
}
