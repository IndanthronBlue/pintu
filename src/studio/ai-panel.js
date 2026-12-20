function inspectionTools(){
  const d=draftAI;
  const items={scene:'合成',original:'原图',dark:'深底',white:'浅底',mask:'灰度蒙版'};
  if(d)items.diff='变化';
  const compare=d&&!d.busy&&(d.kind==='local'?d.results.length:d.options.length);
  return choices('base',items,showBase,3)+
    (compare?btn('aiPeek',d.before?'按住看新结果 · B':d.kind==='select'&&!d.previous?'按住看原图 · B':'按住看修前 · B','',null,'sBtn sFull sGap'):'')+row(
    btn('nativeView',inspection?.loading?'读取原片…':inspection?'退出原片检查':'100% 原片检查','Maximize2',!!inspection,'sBtn sGrow')+
    (d?btn('aiHide',d.hideMarks?'显示标记':'隐藏标记','',d.hideMarks,'sBtn'):''),'sGap')+
    (showBase==='diff'?note('绿色为新增，红色为移除，蓝色为颜色调整。检查背景和标记不会导出。'):'')+
    (inspection?note('原片检查 · 可拖动画面查看细节，缩放不影响计算范围。'):'');
}
function draftHistory(d){
  return grid(btn('aiUndo','上一步','',null,'',!d.back.length)+btn('aiRedo','重做','',null,'',!d.forward.length)+
    btn('aiClear',d.kind==='local'?'清空范围':'清空标记','',null,'',!(d.points||d.paths).length),3);
}
function draftStatus(d){
  const waitForPoint=d.method==='point'&&!d.points.some(p=>p.label&&insideFrame(p,d.frame));
  return (d.status?row(`<span id="sAIStatus" role="status">${esc(d.status)}</span>`+grow+
    (d.busy?link('aiStop','停止'):d.kind==='select'&&!waitForPoint?link('retryAI','重试'):''),'sGap sBusy'):'')+
    (d.warning?`<div class="sAdvise" role="status">${esc(d.warning)}${d.failed?link('retryAI','重试'):''}</div>`:'');
}
function draftReady(d){
  if(d.busy)return false;
  return d.kind==='local'?localReady(d):!!liveChoice(d);
}
function applyLabel(d){
  if(d.kind==='local')return d.parent?'一起应用':'应用精修';
  if(d.raw)return '核对修边';
  if(d.before)return '保留上一版';
  return d.create?'添加新主体':'应用抠图';
}
function draftBar(d){
  const cancel=btn('cancel','取消');
  const accept=btn('confirm',applyLabel(d),'',null,'',!draftReady(d));
  if(d.kind==='local'&&!d.results.length)return btn('aiHide',d.hideMarks?'显示范围':'隐藏范围')+cancel+
    btn('localRun',d.busy?'处理中…':'预览精修','',null,'',!localCanRun(d));
  return (d.kind==='select'?'抠图预览':'局部精修')+
    (d.kind==='local'?btn('aiBefore',d.before?'查看结果':'修前对照'):
    btn('compare',showBase==='original'?'查看结果':'查看原图'))+cancel+accept;
}
function optionButton(d,m,i){
  const name=(m.label||'轮廓 '+(i+1))+(m.missed?.length?' · 冲突':'');
  const selected=!d.before&&d.index===i;
  if(m.kind!=='individual'||d.options[0]?.kind!=='all')return btn('variant',name,'',selected,'',d.busy,i);
  const photo=subjectThumb(d.owner,{mask:m,clean:true});
  return `<button class="sAnimal" data-action="variant" data-value="${i}"${pressed(selected)}${d.busy?' disabled':''}>
    ${thumbs(photo,'sChecks')}<span>${esc(name)}</span></button>`;
}
function promptTools(d){
  const l=d.owner,n=d.points.length,paused=d.points.filter(p=>d.method!=='point'||!insideFrame(p,d.frame)).length;
  const all=d.options[0]?.kind?d.options[0]?.kind==='all':d.options[0]?.label;
  const summary=paused?' · 暂停 '+paused+' 个':'';
  const wild=d.method==='wild';
  const search=wild?
    row(chip(d.deep?'动物 · 分区细搜':'野生动物')+grow+link('aiWild',d.deep?'常规识别':'分区细搜','',d.busy)+
      link('aiAuto','通用抠图','',d.busy),'sGap')+
      note(d.deep?'已加查重叠区域，适合远处或藏在草丛中的小目标。':all?'个体按从左到右排列。漏掉小目标可点「分区细搜」。':'漏掉小目标可画选框，或点「分区细搜」放大检查。'):
    row(link('aiWild',d.frame?'在框内找动物':'野生动物识别','',d.busy)+grow+chip('复杂背景'),'sGap');
  const marks=n?`<div class="sPointList" aria-label="提示点">${d.points.map((p,i)=>{
    const label=(p.label?'补选':'排除')+' '+(i+1),off=d.method!=='point'||!insideFrame(p,d.frame);
    return `<button data-action="aiFocus" data-value="${i}" class="${off?'paused':p.label?'plus':'minus'}" aria-pressed="${d.focus===i}" aria-label="${label}${off?'，已暂停':''}">${p.label?'＋':'−'}${i+1}</button>`;
  }).join('')}</div>`+row(`<span class="sSmall">${n} / 16 个标记${summary}</span>`+grow+
    link('aiDelete',d.focus>=0?'删除第 '+(d.focus+1)+' 点':'删除选中点','',d.focus<0),'sGap'):'';
  const frame=d.frame?row(link('aiFrameHome','恢复原框')+grow+link('aiFrameAll','取消选框'),'sGap')+
    note('实线内可加点，虚线是额外参考范围。拖边或拖角调整，框外标记暂停。'):
    d.home?row(link('aiFrameHome','恢复原框'),'sGap'):'';
  let html=group(d.create?'再提取一个主体':l.mask?'重新选择主体':'选择主体',
    choices('aiMode',{add:'＋ 补选',remove:'− 排除',frame:d.frame?'调选框':'画选框',...(all?{pick:'选单只'}:{})},d.mode,all?2:3)+
    draftStatus(d)+search+frame+marks+draftHistory(d)+
    (d.method!=='point'&&n?row(link('aiResume','恢复点选标记'),'sGap'):'')+
    (d.method==='point'?row(link('aiAuto',d.frame?'改用框选识别':'改用一键识别')+grow+chip(d.frame?'框内点选':'整图点选'),'sGap'):
    note(all?'点画面选单只，也可切回全部主体。用补选和排除继续调整。':wild?'补选或排除会切换到点选模型，请先在目标中心加一个 ＋。':'点「＋ 补选」后先点目标中心，再点漏掉的部分。')));
  if(!d.options.length){
    html+=row(btn('cancel',d.previous?'保留原结果':'取消','',null,'sBtn sGrow')+btn('aiManual','手动修边','Brush',null,'sBtn sGrow'),'sGap');
  }else{
    const options=d.options.map((m,i)=>optionButton(d,m,i)).join('');
    const separate=individualMasks(d).length;
    const keep=!d.create&&hasRetouch(l);
    html+=group('轮廓对照',`<div class="sChips">${options}${d.previous?btn('aiBefore','上一版','',d.before):''}</div>`+
      (separate>1?btn('aiSeparate','全部分成 '+separate+' 个图层','CopyPlus',null,'sBtn sFull sGap',d.busy):'')+
      (d.create?note('确认后新增独立图层，不复制旧笔画、标注和手绘边界。'):keep?
        row(btn('aiKeep',d.keep?'✓ 保留手工修边':'清除旧修边','',d.keep,'sBtn sGrow')+
          link('aiRaw',d.raw?'恢复修边':'仅看新识别','',!d.keep||d.before),'sGap')+
        note(d.raw?'临时隐藏原有修边。应用前会回到实际效果。':d.keep?
          '沿用原有笔画、局部精修和轮廓设置，手绘边界始终保留。':'将清除修边笔画、局部精修和轮廓参数，保留手绘边界。'):'')+
      row(btn('cancel','取消','',null,'sBtn sGrow')+btn('confirm',applyLabel(d),'Check',null,'primary sGrow',!draftReady(d)),'sGap')+
      (!d.before&&!d.raw?btn('aiToEdge','先预览自动修边','WandSparkles',null,'sBtn sFull sGap',d.busy):''));
  }
  return html+group('对照检查',inspectionTools()+note('A 补选，X 排除，H 隐藏标记。拖动标记可移位，选中后按 Delete 删除。空格拖动画布，双指缩放。'));
}
function setPromptMode(k){
  const d=draftAI;
  if(!validDraft(d)||d.kind!=='select')return;
  d.mode=k;d.hideMarks=false;tool='move';
  if((k==='add'||k==='remove')&&d.method!=='point'&&!d.points.length)showBase='original';
  syncDraft();
}
function pauseSelection(){
  const d=draftAI;if(!d)return;
  stopDraft(d);
  if(restorePreview(d)){
    d.status='';d.warning='已停止重新计算，保留上次精修预览。';
  }else{
    d.status='已停止，原有结果已保留';d.warning='';
  }
  syncDraft();
}
Object.assign(actions,{
  aiSeparate:splitIndividuals,
  aiMode:setPromptMode,aiFrameHome:()=>draftFrame(draftAI.home),aiFrameAll:()=>draftFrame(null),
  aiFocus:k=>{const d=draftAI;d.focus=+k;d.hideMarks=false;syncDraft(false)},
  aiDelete:()=>editPrompts('remove',null,draftAI.focus),
  aiClear:()=>draftAI.kind==='local'?localClear():editPrompts('clear'),
  aiUndo:()=>draftUndo(false),aiRedo:()=>draftUndo(true),
  aiHide:()=>{draftAI.hideMarks=!draftAI.hideMarks;syncDraft()},
  aiStop:pauseSelection,
  aiBefore:()=>{draftAI.before=!draftAI.before;draftAI.raw=false;if(['original','diff'].includes(showBase))showBase='scene';adviseCandidate(draftAI);syncDraft()},
  aiKeep:()=>{draftAI.keep=!draftAI.keep;draftAI.raw=draftAI.before=false;adviseCandidate(draftAI);syncDraft()},
  aiRaw:()=>{draftAI.raw=!draftAI.raw;draftAI.before=false;adviseCandidate(draftAI);syncDraft()},
  aiAuto:()=>{const d=draftAI;pushDraft(d);d.method=d.frame?'box':'quick';d.mode=d.frame?'frame':'pick';requestSelection()},
  aiWild:()=>{const d=draftAI;pushDraft(d);d.deep=d.method==='wild'&&!d.deep;d.method='wild';d.mode=d.frame?'frame':'pick';d.hideMarks=false;requestSelection()},
  aiResume:()=>{const d=draftAI;pushDraft(d);d.method='point';d.mode='add';d.hideMarks=false;requestSelection()},
  aiManual:()=>{cancelPending();$('sPanel').querySelector('[data-action=keep]')?.focus()},
  nativeView:toggleInspection
});
