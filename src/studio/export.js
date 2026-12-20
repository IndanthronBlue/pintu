let exportSolo=false,explicitDims=null;
function isolated(l=active()){
  const a=picStore.get(l?.key);
  if(!a)return null;
  const item=copy(l),k=a.w/l.w,b=bounds(corners(l));
  const w=Math.max(1,Math.ceil(b.w*k-1e-6)),h=Math.max(1,Math.ceil(b.h*k-1e-6));
  setPose(item,l,{...l,x:w/2,y:h/2,w:a.w,h:a.h});
  item.base=false;item.region='';item.visible=true;item.opacity=100;
  return {...project(),w,h,layers:[item],bg:{...project().bg,type:'transparent'}};
}
function outputInfo(){
  const doc=exportSolo?isolated():D,fmt=exportSolo?'PNG':D.out.format,scale=exportSolo?1:D.out.scale;
  const W=explicitDims?.[0]??Math.max(1,Math.round(doc.w*scale)),H=explicitDims?.[1]??Math.max(1,Math.round(doc.h*scale));
  const fill=fmt==='JPG'?D.out.fill:null;
  return {doc,W,H,fmt,fill,solo:exportSolo?doc.layers[0]:null};
}
function withDoc(doc,fn){
  const before=D;D=doc;
  try{return fn()}finally{D=before}
}
function previewOutput(){
  const c=$('sOutCanvas');if(!c)return;
  const {doc,fill,solo}=outputInfo();
  withDoc(doc,()=>renderSmall(c,540,{fill,solo}));
}
function outputDialog(solo=false,reset=true){
  if(pending||draftAI){say('请先应用或取消当前预览');return}
  if(reset)explicitDims=null;
  exportSolo=solo&&!!picStore.get(active()?.key);
  const {W,H,fmt,doc}=outputInfo(),canSolo=!!picStore.get(active()?.key);
  const options=grid(btn('whole','整幅作品','PanelsTopLeft',!exportSolo)+btn('single','单个主体 PNG','ScanLine',exportSolo,'',!canSolo));
  const detail=exportSolo?note('只导出当前图层的可见主体，按原片像素保留旋转和手绘蒙版。不含背景、分区、其他图层、标注及水印。'):
    `<div class="sExportLabel">文件格式</div>${choices('fmt',{PNG:'PNG · 无损',JPG:'JPG · 高清'},fmt)}`+
    (fmt==='JPG'?row(color('out.fill','透明处填充底色',D.out.fill),'sGap')+note('请确认上方预览中的底色。JPG 无法保留透明区域。'):'')+
    `<div class="sExportLabel">等比输出尺寸</div><div class="sChips">${[0,2048,4096,8192].map(n=>btn('resolution',n?String(n):'画布原尺寸','',n?Math.max(W,H)===n:D.out.scale===1,'',false,n)).join('')}</div>`+
    row(num('exportW','宽度 / px',W)+icon('Link2')+num('exportH','高度 / px',H),'sGap');
  modal('导出图片',`<div class="sOut sChecks"><canvas id="sOutCanvas" class="sChecks"></canvas></div>`+options+detail+
    `<p id="sOutInfo"></p><div class="sWarn" id="sOutWarn" hidden></div>`+
    btn('saveImage',fmt==='JPG'?'确认底色并保存 JPG':exportSolo?'保存透明主体 PNG':'保存 PNG','Download',null,'primary sFull sOk'));
  outputLabel();previewOutput();
}
function outputLabel(){
  const {W,H}=outputInfo();
  const invalid=W<1||H<1||Math.max(W,H)>65000;
  $('sOutInfo').textContent=W+' × '+H+' px · '+(W*H/1000000).toFixed(2)+' 百万像素';
  const warnings=[];
  if(!exportSolo&&!invalid){
    const layers=D.layers.filter(visible);
    if(D.text.on&&D.text.alpha||D.logo.on&&D.logo.alpha){
      const labelled=layers.filter(l=>l.opacity&&groupOf(l)?.opacity!==0&&picStore.has(l.key));
      if(D.bg.type==='photo'&&D.bg.photo&&D.bg.visible)labelled.push(D.bg.photo);
      const note=annotations.overlapNote(labelled.map(labelPlan),[D.text.alpha&&markBox('text'),D.logo.alpha&&markBox('logo')]);
      if(note)warnings.push(note);
    }
    if(D.bg.type==='photo'&&D.bg.photo&&D.bg.visible&&!D.bg.blur)layers.push(D.bg.photo);
    const enlarged=layers.filter(l=>{
      const a=picStore.get(l.key);return a&&(l.w*W/D.w>a.w*1.04||l.h*H/D.h>a.h*1.04);
    });
    if(enlarged.length){
      const names=enlarged.slice(0,2).map(l=>l.name.slice(0,24)).join('、');
      warnings.push(names+(enlarged.length>2?' 等 '+enlarged.length+' 层':'')+' 已超过原片像素，细节可能变软，仍可保存。');
    }
    const empty=layers.filter(l=>!l.key);
    if(empty.length)warnings.push('有 '+empty.length+' 个空白图层尚未填图。');
  }
  if(invalid)warnings.push('单边请控制在 65000 像素内。');
  else if(W*H>16000000)warnings.push('大图会自动分块编码为一个文件。请保持页面打开，可随时取消。');
  $('sOutWarn').hidden=!warnings.length;
  $('sOutWarn').textContent=warnings.join(' ');
  $('sDialog').querySelector('[data-action=saveImage]').disabled=invalid;
}
function editOutput(field){
  const w=field.dataset.field==='exportW',v=clamp(Math.round(Number(field.value))||1,1,65000);
  D.out.scale=v/(w?D.w:D.h);
  explicitDims=[w?v:Math.max(1,Math.round(D.w*D.out.scale)),w?Math.max(1,Math.round(D.h*D.out.scale)):v];
  $('sDialog').querySelector('[data-field='+ (w?'exportH':'exportW')+']').value=explicitDims[w?1:0];
  for(const b of $('sDialog').querySelectorAll('[data-action=resolution]'))b.setAttribute('aria-pressed','false');
  outputLabel();
}
async function exportStudio(info,signal,progress){
  const {W,H,fmt,doc,solo,fill}=info;
  const mobile=matchMedia('(pointer:coarse)').matches;
  const columns=mobile?1280:2048;
  const step=Math.max(8,Math.min(512,Math.floor((mobile?1200000:3800000)/W/8)*8));
  const encoder=makeEncoder(signal),dest=exportCanvas(),sources=new Map(),pyramids=new Map(),labelPlans=new Map(),cacheBudget=(mobile?24000000:88000000);
  const disposers=new Map();
  let livePixels=0,blob;
  function release(key){
    const src=sources.get(key);if(!src)return;
    livePixels-=src.width*src.height;disposers.get(key)();disposers.delete(key);sources.delete(key);
  }
  async function ensure(key){
    if(sources.has(key)){const v=sources.get(key);sources.delete(key);sources.set(key,v);return}
    const a=picStore.get(key);
    if(!a)throw Error('部分图层缺少照片，请重新关联或隐藏后再导出');
    abortIfNeeded(signal);
    while(sources.size&&livePixels+a.w*a.h>cacheBudget)release(sources.keys().next().value);
    const {src,release:dispose}=await acquireSource(a);disposers.set(key,dispose);
    sources.set(key,src);livePixels+=src.width*src.height;abortIfNeeded(signal);
  }
  try{
    for(let y=0;y<H;y+=step){
      const rows=Math.min(H-y,step),line=new Uint8Array(W*rows*4);
      for(let x=0;x<W;x+=columns){
        abortIfNeeded(signal);
        const cols=Math.min(W-x,columns),opts={sources,pyramids,labelPlans,solo,fill};
        const t=withDoc(doc,()=>tileOf(dest,cols,rows,x,y,W,H,opts));
        const sequence=composition(t);
        try{
          let tick=performance.now();
          for(;;){
            abortIfNeeded(signal);
            const step=withDoc(doc,()=>sequence.next());if(step.done)break;
            if(performance.now()-tick>80){await pause();tick=performance.now()}
            await ensure(step.value);
          }
        }finally{sequence.return()}
        const part=t.g.getImageData(0,0,cols,rows).data;
        if(t.g.isContextLost?.()||(fill&&(part[3]!==255||part.at(-1)!==255)))throw Error('画布内存不足，请释放部分内存或减小导出尺寸');
        for(let i=0;i<rows;i++)line.set(part.subarray(i*cols*4,(i+1)*cols*4),(W*i+x)*4);
        progress((y+rows*(x+cols)/W)/H*.985,'正在合成 '+W+' × '+H+' px · '+fmt);
        await pause();
      }
      abortIfNeeded(signal);
      blob=await encoder.push({w:W,h:H,format:fmt,alpha:fmt==='PNG',pixels:line.buffer,rows,last:y+rows===H});
    }
    abortIfNeeded(signal);
    if(!blob?.size)throw Error('未能生成完整图片');
    progress(1,'编码完成');return blob;
  }finally{encoder.stop();for(const k of sources.keys())release(k);dest.width=1;pyramids.clear()}
}
async function saveImage(){
  const info=outputInfo();
  if(Math.max(info.W,info.H)>65000)return;
  closeModal();
  await task('导出图片','正在读取原片',async(signal,progress)=>{
    const blob=await exportStudio(info,signal,progress);
    abortIfNeeded(signal);
    downloadFile(blob,nameFor(info.solo?info.solo.name.replace(/\.[^.]+$/,'')+'-主体':D.title)+'.'+info.fmt.toLowerCase());
    say('已导出 '+info.W+' × '+info.H+' px 的 '+info.fmt);
  },err=>alertFail('导出失败',err.message||'请释放部分内存或调整尺寸后重试','retryExport'));
}

