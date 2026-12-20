function clearAI(){draftAI=null;aiNew=false;aiTool='';showGhost=false;showBase='scene';$('sPointer').hidden=true}
function aiTools(){
  const l=active(),a=picStore.get(l?.key);
  const localInfo=group('本机识别',note(embedded?'离线版已内置全部模型。照片不会离开设备。':
    '首次自动或框选约 15.8 MB，点选约 25.0 MB。两者共用计算引擎。支持缓存，照片不会上传。')+
    (cacheMessage?note(cacheMessage):'')+row(link('licenses','模型与开源许可'),'sGap'));
  const bgSection=group('合成背景',grid(btn('background',D.bg.photo?'更换背景':'选择背景','ImagePlus')+btn('useTray','从素材选','Images',null,'',!D.tray.length))+
    (D.bg.photo?row(btn('bgEdit','背景取景','Crop',null,'sBtn sGrow')+btn('lockBg',D.bg.locked?'已锁定':'锁定背景',D.bg.locked?'Lock':'LockOpen',D.bg.locked,'sBtn')):''));
  if(!a)return bgSection+group('提取主体',btn('add','添加主体照片','ImagePlus',null,'primary sFull')+
    note('选择背景后再导入一张主体照片。也可以直接添加透明 PNG。'))+localInfo;
  if(locked(l))return group('选中图层已锁定',btn('unlock','解锁并编辑','LockOpen',null,'sBtn sFull'))+localInfo;
  if(!visible(l))return group('图层已隐藏',btn('reveal','显示图层','Eye',null,'sBtn sFull'));
  const compare=choices('base',{scene:'合成',original:'原图',dark:'深底',white:'浅底'},showBase,4);
  if(draftAI){
    return group('抠图预览',compare+
      (draftAI.options.length>1?`<div class="sChips sGap">${draftAI.options.map((r,i)=>btn('variant',r.label||'轮廓 '+(i+1),'',draftAI.index===i,'',false,i)).join('')}</div>`:'')+
      (draftAI.options[0].label?note('点击画面中的一只鸟，或在上方选择单个主体。可随时切回全部主体。'):'')+
      note(draftAI.create?'确认后新增独立图层，原有图层保持不变。':'确定后会替换这一层的抠图和手工修边，保留手绘边界。取消可保留原结果。')+
      row(btn('cancel','取消','',null,'sBtn sGrow')+btn('confirm',draftAI.create?'添加新主体':'应用抠图','Check',null,'primary sGrow'),'sGap'))+localInfo;
  }
  const has=!!l.mask||l.strokes.length>0;
  let output=group('提取主体',btn('autoAI','一键抠图','ScanLine',null,'primary sFull')+
    grid(btn('pointAI','点选主体','MousePointerClick',aiTool==='point')+btn('boxAI','框选抠图','Scan',aiTool==='box'))+
    (has?row(btn('moreAI',aiNew?'请选择下一只主体':'从原片再提取一个','CopyPlus',aiNew,'sBtn sFull'),'sGap'):'')+
    note(aiNew?'点选或框选原片中的另一只鸟，确认后成为独立图层。':'多只鸟同框时点选目标。远处的小鸟可以先放大画布，再框住它。'),
    link('add','加照片'));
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
  if(!active()||locked(active()))return;
  aiTool=aiTool===value?'':value;tool='move';panel='ai';
  if(['point','box'].includes(aiTool))showBase='original';
  else{
    if(showBase==='original')showBase='scene';
    if(!aiTool||['keep','erase'].includes(aiTool))aiNew=false;
  }
  $('sPointer').hidden=true;update();
}
function chooseBase(k){showGhost=false;showBase=k;if(k==='original'&&['keep','erase'].includes(aiTool))aiTool='';update()}
function startAI(method,pts=[]){
  const l=active(),a=picStore.get(l?.key);
  if(!a||locked(l)||!visible(l)){say('请先选中一张可见、未锁定的图片');return}
  const pixels=pts.map(p=>toUnit(l,p));
  let rect={x:0,y:0,w:1,h:1},points=[];
  if(method==='point'){
    if(!isUnit(pixels[0])){say('请在照片中的主体上点击');return}
    points=[{...pixels[0],label:1}];
  }
  if(method==='box'){
    const [p,q]=pts;
    const b=bounds([p,q,pt(p.x,q.y),pt(q.x,p.y)].map(v=>toUnit(l,v)));
    const x=clamp(b.x,0,1),y=clamp(b.y,0,1),w=clamp(b.x+b.w,0,1)-x,h=clamp(b.y+b.h,0,1)-y;
    if(w*a.w<6||h*a.h<6){say('选框太小，请框住照片中的主体');return}
    const left=Math.max(0,x-w*.1),top=Math.max(0,y-h*.1);
    rect={x:left,y:top,w:Math.min(1,x+w*1.1)-left,h:Math.min(1,y+h*1.1)-top};
  }
  lastAI={method,points,rect,layer:l.id,create:aiNew};
  aiTool='';showBase='scene';showGhost=false;update();
  prepareModels(lastAI).catch(err=>alertFail('无法读取模型',err.message,'retryAI'));
}
async function runAI(spec){
  if(!spec||active()?.id!==spec.layer)return;
  const l=active(),a=picStore.get(l.key),{rect,points,method}=spec;
  await task('本机抠图','照片不会上传。正在准备模型',async(signal,progress)=>{
    await getModels(neededModels(method),signal,progress);
    abortIfNeeded(signal);
    progress(.38,'正在读取原片');
    const src=await decode(a.file);
    let input;
    try{
      const k=1024/Math.max(a.w,a.h),w=method==='point'?Math.max(1,Math.round(a.w*k)):320,h=method==='point'?Math.max(1,Math.round(a.h*k)):320;
      const c=buffer(w,h),g=c.getContext('2d');
      g.fillStyle='#eee';g.fillRect(0,0,w,h);g.imageSmoothingQuality='high';
      g.drawImage(src,rect.x*a.w,rect.y*a.h,rect.w*a.w,rect.h*a.h,0,0,w,h);
      input={w,h,points,pixels:g.getImageData(0,0,w,h).data};c.width=1;
    }finally{src.close?.()}
    abortIfNeeded(signal);progress(.42,'正在启动本机识别');
    const candidates=await inference(method,input,signal,progress);
    abortIfNeeded(signal);progress(.95,'正在细化边缘');
    if(!candidates.length)throw Error('暂时没有识别到清晰主体。可以缩小选框或点选目标后重试。');
    let options=candidates.map(({w,h,alpha})=>({w,h,alpha,rect}));
    if(method!=='point')options=separatedOptions(options[0]);
    draftAI={layer:l.id,options,index:0,create:spec.create};
    aiTool='';showBase='scene';panel='ai';tool='move';$('sPanel').scrollTop=0;
  },err=>{
    stopEngine();
    const text=err.message.includes('清晰主体')?err.message:/fetch|network|下载|校验|无法访问/i.test(err.message)?
    '当前无法加载模型。联网后可以重试，也可打开内置模型的离线版。':'请检查设备内存和浏览器对 WebAssembly 的支持，可关闭其他页面后重试。';
    alertFail('本次抠图未完成',text+' 原片和现有修边已保留。仍可手绘、使用画笔或导入透明 PNG。','retryAI');
  });
}
function confirmAI(){
  if(!draftAI||active()?.id!==draftAI.layer)return;
  const last=draftAI;
  transact(()=>{
    let l=active();
    if(last.create){
      const clone=copy(l);delete clone.label;
      clone.id=id('l');clone.name+=' · 新主体';clone.group='';clone.base=false;clone.auto=false;clone.region='';clone.cuts=[];
      D.layers.unshift(clone);pickLayer(clone.id);l=clone;
    }
    const key=id('m');maskStore.set(key,last.options[last.index]);
    l.mask=key;l.strokes=[];l.grow=0;l.feather=0;l.auto=false;
    clearAI();
  });
  say(last.create?'已添加新主体，可拖动到其他位置':'已应用抠图，可用保留或擦除画笔修边');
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
  reveal:()=>transact(()=>{const l=active();l.visible=true;if(groupOf(l))groupOf(l).visible=true}),
  autoAI:()=>startAI('quick'),pointAI:()=>setAiTool('point'),boxAI:()=>setAiTool('box'),
  moreAI:()=>{aiNew=!aiNew;aiTool=aiNew?'point':'';showBase=aiNew?'original':'scene';update()},
  keep:()=>setAiTool('keep'),erase:()=>setAiTool('erase'),
  base:chooseBase,compare:()=>chooseBase(showBase==='original'?'scene':'original'),
  variant:k=>{if(draftAI){draftAI.index=Number(k);showBase='scene';update()}},
  clearMask:()=>changeLayer(l=>{l.mask='';l.strokes=[];l.grow=l.feather=0;clearAI()}),
  ghost:()=>{showGhost=!showGhost;if(showBase==='original')showBase='scene';update()},
  endBrush:()=>{clearAI();update()},
  blankMask:()=>changeLayer(l=>{
    l.mask=id('m');maskStore.set(l.mask,{w:8,h:8,alpha:new Uint8ClampedArray(64),rect:{x:0,y:0,w:1,h:1}});
    l.strokes=[];l.grow=l.feather=0;aiTool='keep';showBase='scene';showGhost=true;
  }),
  match:matchBackground,
  resetMask:()=>changeLayer(l=>{l.grow=l.feather=l.fringe=0;l.detail=55}),
  feathers:()=>changeLayer(l=>{l.detail=91;l.grow=0;l.feather=0;l.fringe=64}),
  spray:()=>{changeLayer(l=>{l.detail=82;l.grow=0;l.feather=0;l.fringe=8});brush.hard=26;aiTool='keep';showBase='scene';showGhost=true;update();say('在原图水花所在位置涂抹，补回水花和少量海面')},
  waterEdge:()=>{setTool('clip');kind='curve';update(true);say('沿海面画曲线，确认保留侧后选择羽化')}
});
