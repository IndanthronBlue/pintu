const detailStyles={hair:'羽毛与毛发',soft:'柔和边缘',hard:'硬轮廓'};
let selectedRepair='';
function startLocal(auto=false,parent=null){
  const l=active();
  if(!canSwapPhoto(l)||pending||activeTask||draftAI!==parent)return;
  if(parent&&(!validDraft(parent)||parent.kind!=='select'||parent.busy||parent.before||parent.raw))return;
  const input=parent?effectiveChoice(parent):null;
  if(parent?!input:!l.mask)return;
  if(parent){
    endPeek();stopDraft(parent);
    if(engine?.model==='point'||engine?.model==='wild')stopEngine();
  }
  const photo=picStore.get(l.key);
  if(engine?.model==='quick'&&(photo.w*photo.h>20000000||matchMedia('(pointer:coarse)').matches))stopEngine();
  draftAI={...newDraft('local',l),parent,input,create:!!parent?.create,paths:[],mode:'rect',style:'hair',size:80,results:[],amount:100,clean:35,
    enhanced:false,learned:embedded||memory.has('wasm')};
  tool='move';aiTool='';aiNew=showGhost=false;panel='ai';showBase='original';
  $('sPointer').hidden=true;
  if(auto){
    const d=draftAI;
    d.paths=autoZones(l,d.asset,input?.mask);
    if(!d.paths.length){d.warning='未找到适合自动修边的范围。可在原片上手动圈选。'}
    else{d.auto=true;d.hideMarks=true;showBase='scene'}
  }
  update(true);
  if(draftAI.auto)runLocal();
}
function backToSelection(){
  const d=draftAI;
  if(!validDraft(d)||!d.parent)return;
  stopDraft(d);endPeek();
  if(engine?.model==='matte'||engine?.model==='edge')stopEngine();
  draftAI=d.parent;tool='move';showBase='scene';$('sPointer').hidden=true;syncDraft(true,true);
}
function localReady(d){return d.results.some(r=>r.on)&&(d.amount>0||d.clean>0)&&!d.before}
function localControls(d){
  return range('local.amount','边缘透明度调整',d.amount,0,100,'%')+
    range('local.clean','减少杂色',d.clean,0,100,'%')+
    row(link('localResetAlpha','恢复原透明度')+grow+link('localResetColor','恢复原色'),'sGap');
}
function repairTools(l){
  const list=l.repairs||[],index=Math.max(0,list.findIndex(r=>r.key===selectedRepair));
  const r=list[index]||null;
  return group('原片局部精修',grid(btn('localAuto','自动修边','WandSparkles')+btn('localStart','只修这里','Feather'))+
    (r?`<div class="sChips sGap">${list.map((item,i)=>btn('localSelect','区域 '+(i+1),'',index===i,'',false,item.key)).join('')}</div>`+
      row(chip(detailStyles[r.style])+grow+link('localLocate','定位')+link('localRemove','移除此处'),'sGap')+
      range('repair.amount','边缘透明度调整',r.amount,0,100,'%')+range('repair.clean','减少杂色',r.clean,0,100,'%'):
      note('框住羽尖、细毛或水花，连同附近背景一起精修。可逐处比较、保护和撤销。')));
}
function currentRepair(l){
  const list=l?.repairs||[];
  return list.find(r=>r.key===selectedRepair)||list[0];
}
function locateRepair(){
  const l=active(),r=currentRepair(l),b=repairStore.get(r?.key);
  if(!l||!b)return;
  const box=bounds(patchIds(r).flatMap(k=>{const t=repairStore.get(k);return [pt(t.x,t.y),pt(t.x+t.w,t.y+t.h)]}));
  const mid=fromUnit(l,pt((box.x+box.w/2)/b.srcW,(box.y+box.h/2)/b.srcH));
  const target=Math.min((board.clientWidth-48)*b.srcW/(box.w*l.w),(board.clientHeight-64)*b.srcH/(box.h*l.h));
  scale=clamp(target/fitK,1,32);pan=mul(minus(center(),mid),unit());layout();refreshPaper();
}
function localTools(d){
  const plan=localPlan(d),ready=!!d.results.length;
  const back=d.parent?row(link('aiBack','‹ 返回识别')+grow+chip('抠图和精修一起应用'),'sReturn'):'';
  if(d.auto&&!ready)return back+group('自动修边',draftStatus(d)+
    note('在轮廓附近选取了 '+plan.count+' 个计算块。'+(d.learned?'羽毛与毛发模型正在核对原片纹理，自动降低不确定区域的强度。':'基础精修根据局部颜色调整边缘。'))+
    (!d.busy?enhancementTools(d):'')+
    row(btn('cancel','取消','',null,'sBtn sGrow')+btn(d.busy?'aiStop':'localRun',d.busy?'停止计算':'重新计算','',null,'sBtn sGrow'),'sGap'))+
    group('对照检查',inspectionTools());
  const shields=d.paths.length-plan.zones.length;
  const mode=choices('localMode',{rect:'框选范围',lasso:'自由圈选',brush:'待精修笔',shield:'保护笔'},d.mode);
  const marks=plan.zones.length+' 处范围'+(shields?' · '+shields+' 处保护':'');
  let body=mode+(['brush','shield'].includes(d.mode)?range('local.size','笔刷直径',d.size,4,500,' px'):'')+
    (shields?row(link('localUnprotect','移除保护区')+grow+chip(marks),'sGap'):'')+draftHistory(d)+
    note(d.mode==='shield'?'蓝色保护区保持当前效果。保护仅针对本次，可逐笔撤销。':'橙色范围内重新判断边缘。可框多处，请一并圈入相邻背景。手动保留与擦除始终最后生效。');
  const summary=plan.tooBig?'范围过大，请缩小或分几次处理':plan.count?marks+' · '+plan.count+' 个 512 px 计算块':'请先在照片上标出范围';
  const styles=choices('localStyle',detailStyles,d.style,3);
  const advice=({hair:'适合羽尖、须毛和细丝，建议先检查空隙。',soft:'保留拖影、逆光绒毛和飞溅的过渡。',hard:'适合喙、爪和角。弱化柔边，注意检查尖端。'})[d.style];
  const compute=group('原片边缘',styles+note(advice)+
    enhancementTools(d)+
    note(summary)+btn('localRun',d.busy?'处理中…':'预览精修','',null,'primary sFull sGap',!localCanRun(d)));
  let html='';
  if(ready){
    const choices=d.results.map((r,i)=>btn('localToggle',(r.on?'✓ ':'')+(d.auto?'自动修边':'区域 '+(i+1))+(r.changes?'':' · 已跳过'),'',r.on,'',!r.changes,i)).join('');
    html=group('精修对照',draftStatus(d)+row(chip(d.enhanced?'ViTMatte':d.learned?'羽毛与毛发模型':'基础精修')+
      grow+(d.style==='hair'&&!d.enhanced?link('localRecompute',d.learned?'改用基础精修':'改用羽毛模型','',d.busy):''))+
      `<div class="sChips">${choices}</div>`+
      row(btn('aiBefore',d.before?'查看精修':'查看修前','',d.before,'sBtn sGrow')+link('localEdit',d.auto?'改为手动圈选':'调整范围'),'sGap')+
      note(d.auto?'已沿轮廓进行原片精修。建议放大检查细毛、羽尖和背景缝隙。':'仅勾选区域会应用。关闭不满意的区域，或将透明度调整设为 0 只去杂色。')+
      localControls(d)+row(btn('cancel','取消','',null,'sBtn sGrow')+btn('confirm',applyLabel(d),'Check',null,'primary sGrow',!draftReady(d)),'sGap'));
  }else{
    html=group('只修这里',draftStatus(d)+body,chip('原片像素'))+compute;
  }
  return back+html+group('对照检查',inspectionTools()+
    note('精修只利用原片像素，不生成羽毛。应用后可再调强度，保存时另存为 v2 工程。'));
}
function updateLocalButtons(d){
  for(const b of root.querySelectorAll('[data-action=confirm]'))b.disabled=!draftReady(d);
}
function localField(el){
  const d=draftAI,key=el.dataset.field.slice(6);
  if(!d||!['amount','clean','size'].includes(key))return;
  const value=clamp(+el.value,+el.min,+el.max);
  el.style.setProperty('--progress',((value-el.min)/(el.max-el.min)*100)+'%');
  el.previousElementSibling.querySelector('output').textContent=value+el.dataset.unit;
  d[key]=value;
  if(key!=='size'){updateLocalButtons(d);refreshPaper()}
}
function localHint(d){
  if(d.busy)return d.status;
  if(d.results.length)return d.before?(d.parent?'修前对照 · 仅显示抠图结果':'修前对照 · 正在显示已应用的版本'):'精修预览 · 仅勾选处生效';
  if(d.hideMarks)return '已隐藏范围 · 拖动可平移';
  return ({brush:'划过漏掉的细节和相邻背景',rect:'框住要精修的部分，可连续框选',lasso:'沿需要精修的范围画一圈',shield:'蓝色保护 · 涂过的部分保持不变'})[d.mode];
}
function localGraphic(d){
  let s='',n=0;
  const l=d.owner,k=unit(),paths=[...d.paths];
  if(draw?.type==='aiPath')paths.push(draw.path);
  for(const path of paths){
    const brush=path.kind==='brush'||path.kind==='shield',shield=path.kind==='shield';
    const color=shield?'#0578d8':d.results[n]&&!d.results[n].on?'#81868d':'#fa5c23';
    const p=path.pts.map(v=>fromUnit(l,v)),size=k*l.w*path.size/d.asset.w;
    if(brush){
      if(p.length===1)s+=`<circle cx="${p[0].x*k}" cy="${p[0].y*k}" r="${size/2}" fill="${color}" opacity=".37"/>`;
      else s+=`<path d="${svgPath(p)}" stroke="${color}" stroke-width="${size}" opacity=".38"/>`;
    }
    const contour=svgPath(p,!brush);
    s+=`<path d="${contour}" stroke="white" stroke-width="3"/><path d="${contour}" stroke="${color}" stroke-width="1.6" fill="${brush?'none':color}" fill-opacity=".12" fill-rule="evenodd"/>`;
    if(!shield&&!d.auto){
      const b=bounds(p);
      s+=`<g transform="translate(${b.x*k},${b.y*k})"><circle r="10" fill="${color}" stroke="white" stroke-width="1.5"/><text y="4" text-anchor="middle" fill="white" font-size="12">${++n}</text></g>`;
    }
  }
  return s;
}
function startLocalPointer(d,p,begin){
  if(d.results.length||d.busy||d.auto){begin('pan',{pan:{...pan}});return}
  if(!isUnit(toUnit(d.owner,p))){say('请从照片内部开始');return}
  if(d.paths.length>=40){say('请先处理已选的区域');return}
  begin('aiPath',{path:{kind:d.mode,pts:[toUnit(d.owner,p)],size:d.size}});
  decorate();
}
function moveLocalPointer(d,p){
  const l=active(),u=toUnit(l,p),pts=d.path.pts;
  if(d.path.kind==='rect'){
    const a=d.start;
    d.path.pts=[a,pt(p.x,a.y),p,pt(a.x,p.y)].map(q=>toUnit(l,q));return;
  }
  if(dist(fromUnit(l,pts.at(-1)),p)*unit()>=1.2)pts.push(u);
}
function finishLocalPointer(draw){
  const d=draftAI,path=draw.path,b=zoneBox(path,d.asset);
  const min=path.kind==='brush'||path.kind==='shield'?1:3;
  if(b.w<min||b.h<min||path.kind==='lasso'&&path.pts.length<3||path.kind==='rect'&&path.pts.length!==4){
    say('范围太小，请圈住一段边缘和少量背景');decorate();return;
  }
  commitPaths([...d.paths,path]);
}
function commitPaths(paths){
  const d=draftAI;
  if(!validDraft(d)||d.busy)return;
  d.back.push(d.paths);d.forward.length=0;d.paths=paths;d.results=[];d.status=d.warning='';
  d.hideMarks=d.before=false;syncDraft(false);
}
function localClear(){commitPaths([])}
function localUndo(d,redo){
  if(d.busy){pauseSelection();return}
  if(!redo&&d.parent&&(d.auto||!d.results.length&&!d.back.length)){backToSelection();return}
  if(d.results.length){actions.localEdit();return}
  const from=redo?d.forward:d.back,to=redo?d.back:d.forward;
  if(!from.length){if(!redo)cancelPending();return}
  to.push(d.paths);d.paths=from.pop();d.hideMarks=false;d.status=d.warning='';syncDraft(false);
}
function confirmLocal(d){
  if(!localReady(d))return;
  const selected=d.results.filter(r=>r.on);
  const added=selected.flatMap(r=>r.patches).reduce((sum,b)=>sum+b.bytes.byteLength,0);
  if(repairBytes(repairKeys(D))+added>repairBudget){
    say('本工程的局部精修达到 96 MiB，请减小范围或移除不需要的精修');return;
  }
  function attach(l){
    l.repairs??=[];
    for(const result of selected){
      const [key,...extra]=result.patches.map(b=>{const k=id('u');repairStore.set(k,b);return k});
      l.repairs.push({key,...(extra.length?{extra}:{}),style:d.style,amount:d.amount,clean:d.clean});
      selectedRepair=key;
    }
  }
  if(d.parent)return commitSubject(d.parent,d.input,attach);
  transact(()=>{attach(active());clearAI()});
  say('已应用 '+selected.length+' 处原片精修，可单独调整或撤销');
}
Object.assign(actions,{
  aiToEdge:()=>startLocal(true,draftAI),aiBack:backToSelection,
  localStart:()=>startLocal(),localAuto:()=>startLocal(true),localRun:runLocal,
  localMode:k=>{const d=draftAI;if(!d.busy){d.mode=k;d.hideMarks=false;tool='move';syncDraft(false)}},
  localStyle:k=>{const d=draftAI;if(!d.busy){
    d.style=k;d.amount=100;d.clean=k==='hard'?12:35;
    d.learned=k==='hair'&&!d.enhanced&&(embedded||memory.has('wasm'));syncDraft(false);
  }},
  localUnprotect:()=>commitPaths(draftAI.paths.filter(p=>p.kind!=='shield')),
  localToggle:i=>{const d=draftAI,r=d.results[i];r.on=!r.on;d.before=false;syncDraft()},
  localEdit:()=>{const d=draftAI;if(d.auto){d.paths=[];d.auto=false}d.results=[];d.before=d.hideMarks=false;d.warning=d.status='';showBase='original';syncDraft(true,true)},
  localResetAlpha:()=>{draftAI.amount=0;syncDraft()},localResetColor:()=>{draftAI.clean=0;syncDraft()},
  localSelect:k=>{selectedRepair=k;showPanel()},localLocate:locateRepair,
  localRemove:()=>changeLayer(l=>{const target=currentRepair(l);l.repairs=l.repairs.filter(r=>r!==target);if(!l.repairs.length)delete l.repairs})
});
