// Optional, explicitly imported ViTMatte-Small conversion. This identifier
// is not part of the list of downloadable assets. Only the exact reviewed
// tensor graph can be used, and it lives in memory until unloaded.
const matteFile={size:27499369,sha:'8216103d998864e122333e17d7d346feb1d6558d96bf08695a9838dba4f114e0'};
function enhancementTools(d){
  if(!memory.has('matte'))return row(chip('基础精修')+grow+link('localAbout','本地增强模型 · 可选','',d.busy),'sGap');
  return choices('localModel',{basic:'基础精修',matte:'ViTMatte'},d.enhanced?'matte':'basic')+
    row(chip('本页已载入 · 27.5 MB')+grow+link('localUnload','移除模型','',d.busy),'sGap')+
    (d.enhanced?note('实验模型占用更多内存，每块可能需要数秒。请对照检查细羽末端和近色背景。'):'');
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
  d.enhanced=true;d.warning='';syncDraft(false);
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
  localModel:k=>{const d=draftAI;if(d.busy)return;if(k==='matte')chooseMatte(d);else{d.enhanced=false;syncDraft(false)}},
  localUnload:()=>{if(draftAI.busy)return;if(engine?.model==='matte')stopEngine();memory.delete('matte');draftAI.enhanced=false;syncDraft(false)}
});
