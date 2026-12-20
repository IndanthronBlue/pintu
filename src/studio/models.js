// Online builds download only requested, hash-pinned model files from this
// installation. The self-contained HTML embeds the same bytes. Photo pixels
// only travel from the document to its own disposable inference worker.
const aiFiles=/*AI_MODELS*/;
const embedded=!!$('sOffline-wasm'),memory=new Map(),approved=new Set();
let cacheDB,engine=null,lastAI=null,cacheMessage='';
function storage(){
  if(!cacheDB)cacheDB=new Promise(resolve=>{
    try{
      const req=indexedDB.open('dieying-ai-v1',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('files');
      req.onerror=req.onblocked=()=>resolve(null);
      req.onsuccess=()=>resolve(req.result);
    }catch{resolve(null)}
  });
  return cacheDB;
}
async function cached(k,bytes){
  const db=await storage();if(!db)return null;
  return new Promise(resolve=>{
    try{
      const tx=db.transaction('files',bytes?'readwrite':'readonly'),store=tx.objectStore('files');
      const request=bytes?store.put(bytes,aiFiles[k].sha):store.get(aiFiles[k].sha);
      tx.oncomplete=()=>resolve(request.result);tx.onerror=tx.onabort=()=>resolve(null);
    }catch{resolve(null)}
  });
}
function unpack(s){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s).buffer;
  const raw=atob(s),a=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)a[i]=raw.charCodeAt(i);
  return a.buffer;
}
async function validBytes(bytes,meta){
  if(bytes?.byteLength!==meta.size)return false;
  if(!crypto.subtle)return embedded;
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return [...hash].map(x=>x.toString(16).padStart(2,'0')).join('')===meta.sha;
}
function neededModels(method){
  if(method==='edge')return ['wasm','edge'];
  if(method==='wild')return ['wasm','quick','wild'];
  if(method==='matte')return ['wasm','matte'];
  return method==='point'?['wasm','vision','decoder']:['wasm','quick'];
}
const mb=n=>(n/1e6).toFixed(1)+' MB';
async function prepareModels(spec){
  const list=neededModels(spec.method);
  if(!embedded){
    for(const k of list){
      if(memory.has(k))continue;
      const saved=await cached(k);if(saved&&await validBytes(saved,aiFiles[k]))memory.set(k,saved);
    }
  }
  if(!currentRequest(spec))return;
  const missing=list.filter(k=>!memory.has(k));
  if(!embedded&&missing.some(k=>!approved.has(k))){
    if(!['http:','https:'].includes(location.protocol))throw Error('此网页没有内置模型。请使用完整离线版，或打开在线版后重试。');
    const total=missing.reduce((n,k)=>n+aiFiles[k].size,0);
    spec.session.busy=false;spec.session.status='计算组件尚未下载，可重试或手动修边';syncDraft(false);
    modal('首次使用本地抠图',note('需要下载 '+mb(total)+'。文件会尽量缓存在此浏览器中。只下载计算组件，不会上传照片。')+
      `<div class="sStack sGap">${missing.map(k=>row(`<span>${aiFiles[k].label}</span>${grow}${chip(mb(aiFiles[k].size))}`)).join('')}</div>`+
      note(spec.method==='wild'?'动物模型先在复杂背景中找出个体，再用通用模型核对轮廓。可手动画框缩小搜索范围。':
        spec.method==='point'?'点选模型可提供多个候选轮廓，运行时占用较多内存。手机或内存较小时建议使用框选。':'自动模型用于整张照片或框选的局部，适合鸟类和其他明显主体。')+
      row(btn('close','暂不下载','',null,'sBtn sGrow')+btn('approveAI','下载并识别','Download',null,'primary sGrow'),'sOk')+
      row(link('licenses','模型与开源许可'),'sGap'));
    return;
  }
  return runAI(spec);
}
// Time out a stalled connection, not a slow download that is still making
// progress. A retry can reuse any earlier, fully verified components.
async function downloadComponent(meta,signal,received){
  const url=new URL('ai/'+meta.file,location.href);
  if(!['http:','https:'].includes(url.protocol))throw Error('此网页没有内置模型。请使用完整离线版，或打开在线版后重试。');
  const controller=new AbortController(),cancel=()=>controller.abort();
  let timer,stalled=false;
  const reset=()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>{stalled=true;cancel()},45000);
  };
  abortIfNeeded(signal);
  signal.addEventListener('abort',cancel,{once:true});reset();
  try{
    const request=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
    if(!request.ok)throw Error('模型文件暂时无法访问，请稍后重试');
    reset();
    if(!request.body)return await request.arrayBuffer();
    const data=new Uint8Array(meta.size),reader=request.body.getReader();
    let pos=0;
    while(true){
      const {done,value}=await reader.read();if(done)break;
      if(pos+value.length>data.length){cancel();throw Error('下载的模型长度不正确。')}
      if(!value.length)continue;
      data.set(value,pos);pos+=value.length;
      reset();received(pos);
    }
    if(pos!==data.length)throw Error('下载的模型长度不完整。');
    return data.buffer;
  }catch(e){
    if(stalled&&!signal.aborted)throw Error('模型下载超时。请检查网络后重试，或使用完整离线版。');
    throw e;
  }finally{
    clearTimeout(timer);signal.removeEventListener('abort',cancel);
  }
}
async function getModels(list,signal,progress){
  const needed=list.filter(k=>!memory.has(k)),bytes=needed.reduce((n,k)=>n+aiFiles[k].size,0);
  let done=0;
  for(const k of needed){
    const meta=aiFiles[k];let buffer;
    abortIfNeeded(signal);
    if(embedded||k==='edge'){
      progress(.32*done/bytes,'正在读取内置的'+meta.label);await pause();
      buffer=unpack($(embedded?'sOffline-'+k:'sEdgeModel').textContent);
    }else{
      buffer=await downloadComponent(meta,signal,pos=>{
        progress(.34*(done+pos)/bytes,'下载'+meta.label+' · '+mb(done+pos)+' / '+mb(bytes));
      });
    }
    abortIfNeeded(signal);
    if(buffer.byteLength!==meta.size)throw Error('下载的模型长度不正确。');
    if(!await validBytes(buffer,meta))throw Error('模型校验失败，请检查网络和浏览器。');
    if(!embedded&&k!=='edge'&&!await cached(k,buffer))cacheMessage='设备空间有限，本次模型仅保留在当前页面。';
    memory.set(k,buffer);done+=meta.size;
  }
}
function stopEngine(){
  if(!engine)return;
  clearTimeout(engine.timer);engine.worker.terminate();
  for(const url of engine.urls)URL.revokeObjectURL(url);
  engine=null;
}
function inference(method,input,signal,progress){
  abortIfNeeded(signal);
  const model=['point','matte','wild','edge'].includes(method)?method:'quick';
  if(engine&&engine.model!==model)stopEngine();
  if(!engine){
    const urls=['sSegWorker'].map(k=>URL.createObjectURL(new Blob([$(k).textContent],{type:'text/javascript'})));
    try{engine={urls,model,worker:new Worker(urls[0]),warm:false}}
    catch(e){urls.forEach(s=>URL.revokeObjectURL(s));throw e}
  }
  const instance=engine,{worker,warm}=instance,models={};
  if(!warm)for(const k of neededModels(method))models[k]=memory.get(k);
  clearTimeout(engine.timer);
  return new Promise((resolve,reject)=>{
    const stop=()=>fail(new DOMException('已取消','AbortError'));
    // A tile search can take several inference passes on slower devices.
    // Bound a stalled pass while allowing a progressing search to finish.
    let timeout;
    function watch(){
      clearTimeout(timeout);
      timeout=setTimeout(()=>fail(Error('本机识别超时，请关闭不需要的页面后重试')),120000);
    }
    function done(){clearTimeout(timeout);signal.removeEventListener('abort',stop);worker.onerror=worker.onmessage=null}
    function fail(err){done();if(engine===instance)stopEngine();reject(err)}
    signal.addEventListener('abort',stop,{once:true});
    worker.onerror=e=>{e.preventDefault();fail(Error(e.message||'计算引擎无法启动'))};
    worker.onmessage=({data})=>{
      if(data.error){fail(Error(data.error));return}
      if(data.step){watch();progress(data.progress,data.step);return}
      done();instance.warm=true;instance.source=input.source;
      instance.timer=setTimeout(()=>{if(engine===instance)stopEngine()},matchMedia('(pointer:coarse)').matches?12000:30000);
      resolve(data.candidates);
    };
    watch();
    try{worker.postMessage({method:model,input,models},input.pixels?[input.pixels.buffer]:[])}catch(e){fail(e)}
  });
}
function showLicenses(){
  if(embedded)downloadFile(new Blob([unpack($('sLicenses').textContent)],{type:'text/plain;charset=utf-8'}),'叠映-开源许可.txt');
  else window.open(new URL('ai/LICENSES.txt',location.href),'_blank','noopener,noreferrer');
}
Object.assign(actions,{
  licenses:showLicenses,
  approveAI:()=>{closeModal();if(currentRequest(lastAI)){for(const k of neededModels(lastAI.method))approved.add(k);requestSelection()}},
  retryAI:()=>{closeModal();if(validDraft(draftAI))requestSelection()}
});
