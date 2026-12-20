// Optional, explicitly imported ViTMatte-Small conversion. This identifier
// is not part of the list of downloadable assets. Only the exact reviewed
// tensor graph can be used, and it lives in memory until unloaded.
const matteFile={size:27499369,sha:'8216103d998864e122333e17d7d346feb1d6558d96bf08695a9838dba4f114e0'};
function enhancementTools(d){
  const methods={basic:'基础精修'};
  if(d.style==='hair')methods.edge='羽毛模型';
  if(memory.has('matte'))methods.matte='ViTMatte';
  const select=Object.keys(methods).length>1?choices('localModel',methods,d.enhanced?'matte':d.learned?'edge':'basic',Object.keys(methods).length):'';
  const help=d.learned?note('羽毛与毛发模型只调整边缘，用原片纹理区分细毛和枝叶。'):'';
  if(!memory.has('matte'))return select+help+row(link('localAbout','其他本地模型 · 可选','',d.busy),'sGap');
  return select+help+
    row(chip('本页已载入 · 27.5 MB')+grow+link('localUnload','移除模型','',d.busy),'sGap')+
    (d.enhanced?note('实验模型占用更多内存，每块可能需要数秒。请对照检查细羽末端和近色背景。'):'');
}
async function chooseEdge(d,enabled,rerun=false){
  if(!validDraft(d)||d.kind!=='local'||d.busy||d.style!=='hair')return;
  if(enabled&&!embedded&&!memory.has('wasm')&&!approved.has('wasm')){
    const saved=await cached('wasm');
    if(saved&&await validBytes(saved,aiFiles.wasm))memory.set('wasm',saved);
    if(!validDraft(d)||d.busy||d.style!=='hair')return;
    if(!memory.has('wasm')){
      modal('需要本机计算引擎',note('羽毛模型已内置，还需从本站下载 '+mb(aiFiles.wasm.size)+' 的共享引擎。照片仅在本机处理。')+
        row(btn('close','继续用基础版','',null,'sBtn sGrow')+btn('localEdgeApprove','允许下载','Download',null,'primary sGrow'),'sOk'));
      return;
    }
  }
  // Keep the last preview until the replacement has produced usable patches.
  if(rerun&&d.results.length){
    if(!localCanRun(d)){say('请先缩小处理范围');return}
    d.savedPreview={results:d.results,before:d.before,learned:d.learned,enhanced:d.enhanced,hideMarks:d.hideMarks};
  }
  d.learned=enabled;d.enhanced=false;d.warning='';
  if(rerun){
    d.results=[];d.before=false;
    await runLocal();
  }else syncDraft(false);
}
function restorePreview(d){
  if(!d.savedPreview)return false;
  Object.assign(d,d.savedPreview);
  delete d.savedPreview;
  return true;
}
function modelInfo(){
  modal('可选的本地增强模型',
    note('内置精修可直接使用。想比较另一种结果，可自行选择有使用权的 ViTMatte Small Composition-1k 量化模型。')+
    note('只接受 Xenova 的 model_quantized.onnx，27.5 MB。载入前校验文件，关闭页面自动释放。模型不会上传或写入工程。')+
    note('模型效果与拍摄场景有关。浅色轮廓、细丝或复杂纹理可能更差，建议先比较。')+
    `<details class="sModelInfo"><summary>文件版本与校验值</summary>${note('Xenova/vitmatte-small-composition-1k · 6bc1297f6140f055a227b6d2cfe8c093281f35d2')}${note('SHA-256 · '+matteFile.sha)}</details>`+
    row(btn('close','继续用基础版','',null,'sBtn sGrow')+btn('localImport','选择模型文件','FolderOpen',null,'primary sGrow'),'sOk'));
}
async function chooseMatte(d){
  if(!validDraft(d)||d.busy||!memory.has('matte'))return;
  if(!embedded&&!memory.has('wasm')&&!approved.has('wasm')){
    const saved=await cached('wasm');
    if(saved&&await validBytes(saved,aiFiles.wasm))memory.set('wasm',saved);
    if(!validDraft(d)||d.busy||!memory.has('matte'))return;
    if(!memory.has('wasm')){
      modal('需要本机计算引擎',note('运行本地模型还需从本站下载 '+mb(aiFiles.wasm.size)+' 的共享引擎。只下载计算组件，不会上传照片。')+
        row(btn('close','继续用基础版','',null,'sBtn sGrow')+btn('localApprove','允许下载','Download',null,'primary sGrow'),'sOk'));
      return;
    }
  }
  d.enhanced=true;d.learned=false;d.warning='';syncDraft(false);
}
$('sMatteFile').onchange=async e=>{
  const d=draftAI,file=e.target.files[0];
  if(!file||!validDraft(d)||d.kind!=='local'||d.busy)return;
  try{
    if(!crypto.subtle)throw Error('当前浏览器无法校验本地模型');
    if(file.size!==matteFile.size)throw Error('文件大小不符，需要 27,499,369 字节的量化模型');
    const data=await file.arrayBuffer();
    if(!await validBytes(data,matteFile))throw Error('模型文件校验失败，请核对版本');
    if(!validDraft(d)||d.busy)return;
    memory.set('matte',data);d.warning='';syncDraft(false);
    await chooseMatte(d);
  }catch(error){
    if(!validDraft(d))return;
    d.enhanced=false;d.warning=error.message+'。基础精修仍然可用。';syncDraft(false,true);
  }finally{e.target.value=''}
};
async function matteProposal({w,h,seed,rgba},signal,gate,b,ox,oy){
  // Outside the marked region confident foreground/background provide
  // anchors. Keep a narrow uncertain band even beyond the painted edge.
  const trimap=new Uint8ClampedArray(w*h),radius=18;
  for(let y=0;y<h;y++)for(let x=0,i=y*w;x<w;x++,i++){
    if(!rgba[i*4+3])continue;
    const px=x+ox-b.x,py=y+oy-b.y;
    const inside=px>=0&&py>=0&&px<b.w&&py<b.h&&gate[py*b.w+px];
    const v=seed[i];
    let unknown=inside&&v<246||v>20&&v<235;
    if(!unknown){
      const fg=v>=128;
      for(let j=Math.max(0,y-radius);j<=Math.min(h-1,y+radius)&&!unknown;j+=6){
        for(let k=Math.max(0,x-radius);k<=Math.min(w-1,x+radius);k+=6){
          if((seed[j*w+k]>=128)!==fg){unknown=true;break}
        }
      }
    }
    trimap[i]=unknown?128:v>=128?255:0;
  }
  const [m]=await inference('matte',{rgba,trimap,w,h},signal,()=>{});
  if(!m||m.alpha.length!==w*h)throw Error('未返回有效精修结果');
  return m.alpha;
}
Object.assign(actions,{
  localAbout:modelInfo,
  localImport:()=>{closeModal();$('sMatteFile').value='';$('sMatteFile').click()},
  localApprove:()=>{closeModal();approved.add('wasm');chooseMatte(draftAI)},
  localEdgeApprove:()=>{closeModal();approved.add('wasm');chooseEdge(draftAI,true,!!draftAI?.results?.length)},
  localRecompute:()=>chooseEdge(draftAI,!draftAI.learned,true),
  localModel:k=>{
    const d=draftAI;if(d.busy)return;
    if(k==='matte')chooseMatte(d);
    else if(d.style==='hair')chooseEdge(d,k==='edge');
    else{d.enhanced=d.learned=false;syncDraft(false)}
  },
  localUnload:()=>{if(draftAI.busy)return;if(engine?.model==='matte')stopEngine();memory.delete('matte');draftAI.enhanced=false;syncDraft(false)}
});
