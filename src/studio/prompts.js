// A draft owns its prompts, results, history and cancellation controller.
// The project is untouched until the user applies one specific version.
function validDraft(d){
  const l=active();
  return !!d&&d===draftAI&&l===d.owner&&l.key===d.key&&picStore.get(l.key)===d.asset&&
    canSwapPhoto(l)&&!root.hidden&&!activeTask;
}
const currentRequest=s=>!!s&&s===lastAI&&validDraft(s.session)&&s.version===s.session.version;
function newDraft(kind,l){
  return {kind,owner:l,layer:l.id,key:l.key,asset:picStore.get(l.key),token:id('q'),version:0,
    back:[],forward:[],busy:false,status:'',warning:'',failed:false,before:false,hideMarks:false,controller:null};
}
function syncDraft(repaint=true,reset=false){
  if(!draftAI)return;
  endPeek();
  const focused=document.activeElement,wasHere=$('sPanel').contains(focused);
  const a=focused?.dataset.action,v=focused?.dataset.value;
  showPanel(reset);historyUI();
  if(wasHere&&a){
    const same=[...$('sPanel').querySelectorAll('button')].find(e=>e.dataset.action===a&&e.dataset.value===v);
    same?.focus({preventScroll:true});
  }
  if(repaint)refreshPaper();
  else decorate();
}
function stopDraft(d){
  if(!d)return;
  d.version++;d.wanted=null;d.controller?.abort();d.controller=null;d.busy=false;
  lastAI=null;
}
function startAI(method,pts=[]){
  const l=active(),a=picStore.get(l?.key);
  if(!a||!canSwapPhoto(l)||draftAI||activeTask||pending){say('请先选中一张可见、未锁定的图片');return}
  let frame=null,points=[];
  if(method==='point'){
    const u=toUnit(l,pts[0]);
    if(!isUnit(u)){say('请在照片中的主体上点击');return}
    points=[{...u,label:1}];
  }
  if(method==='box'){
    frame=searchFrame(l,...pts);
    if(!validFrame(frame,a)){say('选框太小，宽和高至少需要 6 个原片像素');return}
  }
  const d=draftAI={...newDraft('select',l),method,deep:false,frame,home:frame,points,focus:points.length-1,
    options:[],index:0,previous:null,create:aiNew,keep:!aiNew,raw:false,
    mode:method==='point'?'add':method==='box'?'frame':'pick'};
  if(!d.create&&(l.mask||l.strokes.length))d.previous={mask:maskStore.get(l.mask),original:true};
  if(method==='point')d.back.push({...rememberDraft(d),points:[],focus:-1,status:'请在主体上加一个 ＋'});
  panel='ai';tool='move';aiTool='';showBase='scene';showGhost=false;
  $('sPanel').scrollTop=0;requestSelection();
}
function liveChoice(d){
  return d.before&&d.previous?d.previous:d.options[d.index]?{mask:d.options[d.index]}:null;
}
function effectiveChoice(d){
  const chosen=liveChoice(d);
  return chosen&&!chosen.original?{mask:chosen.mask,clean:!d.keep||d.raw||d.create}:null;
}
function draftPreview(d){
  if(!d)return null;
  if(d.kind==='select')return effectiveChoice(d);
  return d.before?d.input:{...d.input,local:d};
}
function rememberDraft(d){
  const {method,frame,home,points,focus,options,index,previous,before,mode,status,warning,busy,failed}=d;
  return {method,deep:d.deep,frame,home,points,focus,options,index,previous,before,mode,status,warning,busy,failed};
}
function pushDraft(d){
  d.back.push(rememberDraft(d));d.forward.length=0;
  if(d.back.length>24)d.back.shift();
  // Retain small lossless alternatives, not all of their derived distance fields.
  for(const m of d.options)delete m.guided;
}
function draftUndo(redo){
  const d=draftAI;
  if(d.kind==='local')return localUndo(d,redo);
  const from=redo?d.forward:d.back,to=redo?d.back:d.forward;
  if(!from.length){if(!redo)cancelPending();return}
  to.push(rememberDraft(d));stopDraft(d);
  Object.assign(d,from.pop());d.raw=false;
  if(d.busy)requestSelection();else syncDraft();
}
function draftFrame(b){
  const d=draftAI;
  if(!validDraft(d)||d.kind!=='select')return;
  if(b&&!validFrame(b,d.asset)){say('选框太小，已保留原来的范围');refreshPaper();return}
  if(JSON.stringify(b)===JSON.stringify(d.frame)){refreshPaper();return}
  pushDraft(d);d.frame=b;if(!d.home&&b)d.home=b;
  d.mode=b?'frame':d.method==='point'?'add':'pick';
  if(d.method!=='point'&&d.method!=='wild')d.method=b?'box':'quick';
  requestSelection();
}
function editPrompts(type,uv=null,index=-1){
  const d=draftAI;
  if(!validDraft(d)||d.kind!=='select')return;
  if(uv&&!isUnit(uv)){say('请在照片内标记');refreshPaper();return}
  if(type==='add'&&d.points.length>=16){say('最多保留 16 个标记，可移动或删除已有标记');return}
  if(type==='add'&&!insideFrame(uv,d.frame)){say('请在实线框内标记，或先调整选框');return}
  if((type==='move'||type==='remove')&&!d.points[index])return;
  pushDraft(d);
  let pts=d.points.slice();
  if(type==='add'){pts.push({...uv,label:d.mode==='remove'?0:1});index=pts.length-1}
  if(type==='move')pts[index]={...uv,label:pts[index].label};
  if(type==='remove')pts.splice(index,1);
  if(type==='clear')pts=[];
  d.points=pts;d.focus=Math.min(index,pts.length-1);d.method='point';d.hideMarks=false;
  if(!pts.some(p=>p.label))d.mode='add';
  requestSelection();
}
function requestSelection(){
  const d=draftAI;
  if(!validDraft(d)||d.kind!=='select')return;
  const rect=inputRect(d.frame),points=projectedPoints(d.points,d.frame,rect),method=d.method;
  const source=[d.token,aiFiles.vision.sha,'rgb-v1',rect.x,rect.y,rect.w,rect.h].join('/');
  d.version++;d.warning='';d.failed=false;d.raw=false;
  if(method==='point'&&!points.some(p=>p.label)){
    stopDraft(d);d.status=d.frame?'请在框内加一个 ＋，框外标记已暂停':'请在主体上加一个 ＋';
    d.mode='add';syncDraft();return;
  }
  const spec={method,deep:d.deep,points,rect,source,session:d,layer:d.layer,version:d.version};
  if(d.inflight&&(d.inflight.source!==source||d.inflight.method!==method||d.inflight.deep!==d.deep))d.controller?.abort();
  d.wanted=lastAI=spec;d.busy=true;
  d.status=method==='point'&&engine?.source===source?'按标记调整中…':'本机分析中…';
  // Update markers now. Do not redraw all layers just to show progress.
  syncDraft(false);
  if(d.mode==='frame'||!d.options.length)refreshPaper();
  if(!d.running)drainRequests(d);
}
async function drainRequests(d){
  d.running=true;
  try{
    while(validDraft(d)&&d.wanted){
      const spec=d.inflight=d.wanted;
      d.wanted=null;d.controller=new AbortController();
      spec.signal=d.controller.signal;
      try{await prepareModels(spec)}
      catch(err){
        if(!currentRequest(spec)||spec.signal.aborted)continue;
        d.busy=false;d.status='';d.failed=true;
        const msg=String(err?.message||err);
        d.warning=/清晰主体|校验|超时|长度|缓存|内置模型/.test(msg)?msg:/网络|访问|fetch|network/i.test(msg)?
          '模型下载中断。可重试或使用完整离线版。':'无法完成识别。请检查设备内存和 WebAssembly 支持。';
        syncDraft();
      }finally{d.inflight=null;d.controller=null}
    }
  }finally{d.running=false}
}
async function runAI(spec){
  if(!currentRequest(spec))return;
  const {rect,points,method,source,session:d,signal}=spec,a=d.asset;
  const progress=(amount,text)=>{
    if(!currentRequest(spec)||!text)return;
    d.status=text;
    const el=$('sAIStatus');if(el)el.textContent=text;
    if(!draw)$('sHint').textContent=text;
  };
  await getModels(neededModels(method),signal,progress);
  abortIfNeeded(signal);
  if(!currentRequest(spec))return;
  const point=method==='point',animal=method==='wild';
  const k=(animal?1280:1024)/Math.max(a.w*rect.w,a.h*rect.h);
  const w=point||animal?Math.max(1,Math.round(a.w*rect.w*k)):320;
  const h=point||animal?Math.max(1,Math.round(a.h*rect.h*k)):320;
  const input={w,h,points,deep:animal&&spec.deep,source:point?source:null};
  if(!point||engine?.source!==source){
    progress(.38,'读取原片中…');
    const {src,release}=await acquireSource(a);
    try{
      abortIfNeeded(signal);if(!currentRequest(spec))return;
      const c=buffer(w,h),g=c.getContext('2d');
      g.fillStyle='#eee';g.fillRect(0,0,w,h);g.imageSmoothingQuality='high';
      g.drawImage(src,rect.x*a.w,rect.y*a.h,rect.w*a.w,rect.h*a.h,0,0,w,h);
      input.pixels=g.getImageData(0,0,w,h).data;c.width=1;
    }finally{release()}
  }
  const candidates=await inference(method,input,signal,progress);
  if(!currentRequest(spec))return;
  if(!candidates.length){
    const tip=animal?
      (spec.deep?'请框住目标，或在躯干点「＋ 补选」。':'小目标可试「分区细搜」，也可以框住整只动物。'):
      point?'请在目标中心补选，或调整选框。':
      d.frame?'可试「在框内找动物」，或调整选框。':'拍的是动物时，试试「野生动物识别」。也可以画选框。';
    throw Error('暂时没有识别到清晰主体。'+tip);
  }
  const old=liveChoice(d)||d.previous;
  const prior=points.length>1&&!old?.original?old?.mask:null;
  const options=animal?animalOptions(candidates,rect):point?pointOptions(candidates,points,rect,prior):separatedOptions({...candidates[0],rect});
  if(d.previous?.mask)delete d.previous.mask.guided;
  d.previous=old;d.options=options;d.index=0;d.before=false;d.busy=false;d.status='';
  d.before=!!old&&!!(options[0].weak||options[0].missed?.length||hasCollapsed(options[0],old));
  adviseCandidate(d);
  if(showBase==='original')showBase='scene';
  syncDraft();
}
function hasCollapsed(m,previous){
  return previous?.mask&&maskArea(m)<maskArea(previous.mask)*.08;
}
function adviseCandidate(d){
  const m=d.options?.[d.index];
  if(d.kind!=='select'||!m||d.failed||d.status||d.busy)return;
  const activeNumbers=d.points.map((p,i)=>insideFrame(p,d.frame)?i+1:0).filter(Boolean);
  const missed=m.missed?.map(i=>activeNumbers[i]);
  d.warning=missed?.length?'轮廓 '+(d.index+1)+' 与第 '+missed.join('、')+' 点冲突。':
    hasCollapsed(m,d.previous)?'新轮廓只保留了很小的区域。':'';
  if(d.warning)d.warning+=(d.before?'当前显示上一版。':'')+'可选其他轮廓或调整标记。';
  if(m.weak&&!d.warning){
    d.warning=(m.kind==='fallback'?'未能确认动物，这一项是通用抠图。':'动物轮廓不确定，请核对枝条和肢体。')+
      (d.before?'当前显示上一版。':'')+'可框住目标再试，或点「＋ 补选」指定主体。';
  }
  const saved=!d.create&&d.keep&&hasRetouch(d.owner)&&maskStore.get(d.owner.mask);
  if(saved&&maskArea(saved)>0&&maskAgreement(m,saved).overlap<.05){
    d.warning+='新轮廓和原主体几乎不重合。要选另一只，建议取消后用「从原片再提取一个」，避免带入旧修边。';
  }
}
function confirmAI(){
  const d=draftAI;
  if(!validDraft(d)||d.busy)return;
  if(d.kind==='local')return confirmLocal(d);
  if(d.raw){d.raw=false;syncDraft();say('已恢复保留修边的预览，请核对后应用');return}
  const choice=liveChoice(d);
  if(!choice)return;
  if(choice.original)return cancelPending();
  commitSubject(d,choice);
}
function storeChoice(l,mask){
  const key=id('m'),{w,h,alpha,rect,guided}=mask;
  maskStore.set(key,{w,h,alpha,rect,guided});
  l.mask=key;l.auto=false;
}
function individualMasks(d){
  // Splitting is for a fresh, independent photo. Preserve existing
  // retouch, group, region and background semantics on every other path.
  const l=d.owner;
  if(d.method!=='wild'||d.busy||d.failed||d.status||d.options[0]?.kind!=='all'||d.before||d.create||d.raw||
     l.mask||hasRetouch(l)||l.base||l.region||l.group||!D.layers.includes(l))return [];
  return d.options.filter(m=>m.kind==='individual');
}
function splitIndividuals(){
  const d=draftAI;
  if(!validDraft(d)||d.busy||d.kind!=='select')return;
  const masks=individualMasks(d);
  if(masks.length<2)return;
  if(D.layers.length+masks.length-1>2000){say('图层数量将超过工程上限，请先减少图层');return}
  transact(()=>{
    const l=d.owner,at=D.layers.indexOf(l),name=l.name;
    const layers=masks.map((m,i)=>{
      const next=i?copy(l):l;
      if(i){
        next.id=id('l');delete next.label;
        for(const cut of next.cuts)cut.id=id('e');
      }
      next.name=name+' · '+m.label;
      storeChoice(next,m);
      return next;
    });
    D.layers.splice(at,1,...layers);
    pickLayer(layers[masks.indexOf(d.options[d.index])]?.id||l.id);
    clearAI();tool='move';
  });
  say('已分为 '+masks.length+' 个独立图层，可分别移动、精修或一步撤销');
}
function commitSubject(d,choice,attach){
  if(!d.create&&!d.keep&&hasRetouch(active())&&!confirm('将清除本层的修边笔画、局部精修和轮廓参数。保留手绘边界，应用后可撤销。确定继续？'))return;
  transact(()=>{
    let l=active();
    if(d.create){
      const clone=copy(l);delete clone.label;
      clone.id=id('l');clone.name+=' · 新主体';clone.group='';clone.base=false;clone.auto=false;clone.region='';clone.cuts=[];
      D.layers.unshift(clone);pickLayer(clone.id);l=clone;
    }
    if(!d.keep||d.create)resetRetouch(l);
    storeChoice(l,choice.mask);
    attach?.(l);
    clearAI();
  });
  say(attach?d.create?'已添加精修后的新主体':'已应用抠图和精修，可一步撤销':d.create?'已添加新主体，可拖动到其他位置':'已应用抠图，可继续局部精修');
}
