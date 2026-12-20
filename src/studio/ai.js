function clearAI(){
  endPeek();
  stopDraft(draftAI);if(engine?.model==='point'||engine?.model==='matte')stopEngine();
  releaseInspection();
  draftAI=null;aiNew=false;aiTool='';showGhost=false;showBase='scene';$('sPointer').hidden=true;
}
function aiTools(){
  const l=active(),a=picStore.get(l?.key);
  const localInfo=group('本机识别',note(embedded?'已内置自动与点选模型。照片不会离开设备。':
    '首次自动或框选约 15.8 MB，点选约 25.0 MB。两者共用计算引擎。支持缓存，照片不会上传。')+
    (cacheMessage?note(cacheMessage):'')+note('只提取照片中可见的内容。换背景或拼合多次拍摄时，请按发布用途说明合成。')+row(link('licenses','模型与开源许可'),'sGap'));
  const bgSection=group('合成背景',grid(btn('background',D.bg.photo?'更换背景':'选择背景','ImagePlus')+btn('useTray','从素材选','Images',null,'',!D.tray.length))+
    (D.bg.photo?row(btn('bgEdit','背景取景','Crop',null,'sBtn sGrow')+btn('lockBg',D.bg.locked?'已锁定':'锁定背景',D.bg.locked?'Lock':'LockOpen',D.bg.locked,'sBtn')):''));
  if(!a)return bgSection+group('提取主体',btn('add','添加主体照片','ImagePlus',null,'primary sFull')+
    note('选择背景后再导入一张主体照片。也可以直接添加透明 PNG。'))+localInfo;
  if(locked(l))return group('选中图层已锁定',btn('unlock','解锁并编辑','LockOpen',null,'sBtn sFull'))+localInfo;
  if(!visible(l))return group('图层已隐藏',btn('reveal','显示图层','Eye',null,'sBtn sFull'));
  if(!l.opacity||groupOf(l)?.opacity===0)return group('图层或组的不透明度为 0',btn('restoreOpacity','恢复显示并编辑','Eye',null,'sBtn sFull'));
  const compare=inspectionTools();
  if(draftAI)return draftAI.kind==="local"?localTools(draftAI):promptTools(draftAI);
  const has=!!l.mask||l.strokes.length>0;
  let output=group(has?'重新选择':'提取主体',btn('autoAI','一键抠图','ScanLine',null,'primary sFull')+
    grid(btn('pointAI','点选主体','MousePointerClick',aiTool==='point')+btn('boxAI','框选抠图','Scan',aiTool==='box'))+
    (has?row(btn('moreAI',aiNew?'请选择下一只主体':'从原片再提取一个','CopyPlus',aiNew,'sBtn sFull'),'sGap'):'')+
    note(aiNew?'点选或框选另一只鸟，确认后成为独立图层。':'小目标先框选。预览中可连续补选或排除，也能拖动标记和选框。'),
    link('add','加照片'));
  if(l.mask)output+=repairTools(l);
  output+=group('对照检查',compare+row(link('single','单独导出透明 PNG')+grow+link('original','保存原图'),'sGap'));
  output+=group('手动修边',grid(btn('keep','保留','Brush',aiTool==='keep')+btn('erase','擦除','Eraser',aiTool==='erase'))+
    range('brush.size','笔刷大小',brush.size,1,Math.max(150,Math.round(a.w*.18),brush.size),' px')+
    range('brush.hard','硬度',brush.hard,0,100,'%')+
    (has?row(btn('ghost',showGhost?'已叠显原片':'叠显原片参考','Layers',showGhost,'sBtn sGrow')+link('endBrush','完成修边','',!aiTool&&!showGhost),'sGap'):'')+
    row(link('blankMask','从空蒙版开始')+grow+link('clearMask','恢复原片','',!has),'sGap')+
    note('补回羽毛、水花或倒影时选保留，清除残留背景时选擦除。可逐笔撤销。'));
  if(l.mask){
    const max=Math.min(80,Math.max(15,Math.round(Math.max(a.w,a.h)*.012)));
    output+=group('细化轮廓',grid(btn('feathers','羽毛细节','Feather')+btn('spray','保留水花','Waves'))+
      range('l.detail','沿原片细化',l.detail,0,100,'%')+range('l.fringe','减少杂色',l.fringe,0,100,'%')+
      range('l.grow','收缩 / 扩张',l.grow,-max,max,' px',.5)+range('l.feather','轮廓羽化',l.feather,0,max,' px',.5)+
      note('局部过渡可用保留画笔补回一片海面，再只给海面的边界添加羽化。')+
      row(btn('waterEdge','画局部曲线','PenTool',null,'sBtn sGrow'),'sGap'),link('resetMask','复位'));
  }
  return output+colorTools(l)+bgSection+localInfo;
}
function setAiTool(value){
  if(!canSwapPhoto(active()))return;
  aiTool=aiTool===value?'':value;tool='move';panel='ai';
  if(['point','box'].includes(aiTool))showBase='original';
  else{
    if(showBase==='original')showBase='scene';
    if(!aiTool||['keep','erase'].includes(aiTool))aiNew=false;
  }
  $('sPointer').hidden=true;update();
}
function chooseBase(k){
  showGhost=false;showBase=k;
  if(k==='original'&&['keep','erase'].includes(aiTool))aiTool='';
  if(draftAI)syncDraft();else update();
}
function colorStats(data){
  let r=0,g=0,b=0,n=0;
  for(let i=0;i<data.length;i+=4){
    const a=data[i+3]/255;if(a<.3)continue;
    r+=data[i]*a;g+=data[i+1]*a;b+=data[i+2]*a;n+=a;
  }
  if(!n)return null;
  return {light:(.2126*r+.7152*g+.0722*b)/n,warm:(r-b)/n};
}
function matchBackground(){
  const l=active();if(!l||locked(l))return;
  const c=exportCanvas(),idx=D.layers.indexOf(l);
  const below={...D,layers:D.layers.filter((x,i)=>x!==l&&(l.base?x.base:x.base||i>idx)),text:{on:false},logo:{on:false}};
  const stats=()=>colorStats(c.getContext('2d').getImageData(0,0,c.width,c.height).data);
  withDoc(below,()=>renderSmall(c,240));const bg=stats();
  renderSmall(c,240,{solo:{...l,light:0,temp:0,region:''}});const obj=stats();c.width=1;
  if(!obj||!bg){say('请先添加可见的背景和主体');return}
  changeLayer(l=>{
    l.light=clamp(Math.round(Math.log2((bg.light+12)/(obj.light+12))*52),-50,50);
    l.temp=clamp(Math.round((bg.warm-obj.warm)*.95),-60,60);
  });
}
Object.assign(actions,{
  restoreOpacity:()=>transact(()=>{const l=active(),g=groupOf(l);if(!l.opacity)l.opacity=100;if(g?.opacity===0)g.opacity=100}),
  reveal:()=>transact(()=>{const l=active();l.visible=true;if(groupOf(l))groupOf(l).visible=true}),
  autoAI:()=>startAI('quick'),pointAI:()=>setAiTool('point'),boxAI:()=>setAiTool('box'),
  moreAI:()=>{aiNew=!aiNew;aiTool=aiNew?'point':'';showBase=aiNew?'original':'scene';update()},
  keep:()=>setAiTool('keep'),erase:()=>setAiTool('erase'),
  base:chooseBase,compare:()=>chooseBase(showBase==='original'?'scene':'original'),
  variant:k=>{const d=draftAI;if(d?.options?.[k]&&!d.busy){d.index=Number(k);d.before=false;adviseCandidate(d);if(showBase==='original')showBase='scene';syncDraft()}},
  clearMask:()=>changeLayer(l=>{l.mask='';resetRetouch(l);clearAI()}),
  ghost:()=>{showGhost=!showGhost;if(showBase==='original')showBase='scene';update()},
  endBrush:()=>{clearAI();update()},
  blankMask:()=>changeLayer(l=>{
    l.mask=id('m');maskStore.set(l.mask,emptyMask());
    resetRetouch(l);aiTool='keep';showBase='scene';showGhost=true;
  }),
  match:matchBackground,
  resetMask:()=>changeLayer(l=>{l.grow=l.feather=l.fringe=0;l.detail=55}),
  feathers:()=>changeLayer(l=>{l.detail=91;l.grow=0;l.feather=0;l.fringe=64}),
  spray:()=>{changeLayer(l=>{l.detail=82;l.grow=0;l.feather=0;l.fringe=8});brush.hard=26;aiTool='keep';showBase='scene';showGhost=true;update();say('在原图水花所在位置涂抹，补回水花和少量海面')},
  waterEdge:()=>{setTool('clip');kind='curve';update(true);say('沿海面画曲线，确认保留侧后选择羽化')}
});
