function flushField(){
  if(!edit)return;
  mark(edit.before);edit=null;historyUI();
}
function updateField(f,event){
  const k=f.dataset.field;
  if(!k)return;
  const number=f.type==='range'||f.type==='number';
  let v=number?clamp(Number(f.value)||0,Number(f.min),Number(f.max)):f.value;
  if(k==='exportW'||k==='exportH'){
    if(f.value||event==='change')editOutput(f);
    if(event==='change')f.value=v;return;
  }
  if(k==='out.fill'){D.out.fill=v;previewOutput();return}
  if(f.type==='number'&&event!=='change')return;
  if(f.type==='range'){
    f.style.setProperty('--progress',((v-Number(f.min))/(Number(f.max)-Number(f.min))*100)+'%');
    f.previousElementSibling.querySelector('output').textContent=v+f.dataset.unit;
  }
  if(k.startsWith('brush.')){brush[k.split('.')[1]]=v;return}
  if(k==='title'){D.title=v.trim()||'未命名作品';$('name').value=D.title;changed=true;return}
  if(edit&&edit.key!==k)flushField();
  if(!edit)edit={key:k,before:take()};
  const l=current(),e=currEdge(),src=focusBg?edit.before.d.bg.photo:edit.before.d.layers.find(l=>l.id===sel);
  if(k==='w'||k==='h')resizeDoc(k==='w'?v:D.w,k==='h'?v:D.h);
  else if(k.startsWith('bg.')){D.bg[k.slice(3)]=v;D.bg.visible=true}
  else if(k==='groupOpacity'&&groupOf(l))groupOf(l).opacity=v;
  else if(k==='groupName'&&groupOf(l))groupOf(l).name=v;
  else if(k.startsWith('wm.')){D[wmTab][k.slice(3)]=v;D[wmTab].on=true}
  else if(k.startsWith('edge.')&&e&&!e.locked){
    e[k.slice(5)]=v;if(findSplit(e.id)){invalidate();updateFill()}
  }else if(l&&!locked(l)){
    if(k.startsWith('repair.')&&currentRepair(l))currentRepair(l)[k.slice(7)]=v;
    else if(k.startsWith('l.'))l[k.slice(2)]=v;
    else if(k==='clipRegion'){l.region=v;l.base=false;l.auto=false;if(v)region=v}
    else if(src){
      const after={...src};
      if(k==='zoom'||k==='lw'){
        const w=k==='lw'?v:(picStore.get(l.key)?.w||src.w)*v/100;
        after.w=w;after.h=w*src.h/src.w;
      }
      if(k==='rotation')after.r=v;
      if(k==='lx')after.x=v;
      if(k==='ly')after.y=v;
      setPose(l,src,after,tool!=='crop');l.auto=false;
    }
  }
  if(event==='change'||f.tagName==='SELECT'){
    flushField();update();
  }else{refreshPaper();historyUI()}
}
function changeLayer(change){
  const l=current();
  if(locked(l)){say('请先选中并解锁图片');return}
  transact(()=>change(l));
}
function flipPic(k){
  changeLayer(l=>{setPose(l,l,{...l,[k]:!l[k]},tool!=='crop');l.auto=false});
}
function setOrder(k,dir,target){
  const l=layer(k);
  if(locked(l)||l.base)return;
  let a=D.layers.filter(l=>!l.base),b=D.layers.filter(l=>l.base);
  const old=a.indexOf(l);
  let dest=target?a.findIndex(x=>x.id===target):old+dir;
  if(movingGroup&&l.group&&!target)dest=(dir<0?a.findIndex(x=>x.group===l.group):a.findLastIndex(x=>x.group===l.group))+dir;
  if(dest<0||dest>=a.length||dest===old)return;
  const other=a[dest];
  transact(()=>{
    if(l.group&&other.group===l.group){a.splice(old,1);a.splice(dest,0,l)}
    else{
      const moving=a.filter(x=>x===l||l.group&&l.group===x.group);
      const rest=a.filter(x=>!moving.includes(x));
      const hit=x=>x===other||other.group&&x.group===other.group;
      const index=dest<old?rest.findIndex(hit):rest.findLastIndex(hit)+1;
      rest.splice(index,0,...moving);a=rest;
    }
    D.layers=[...a,...b];
  });
}
function chooseLayer(k){
  const l=layer(k);
  if(!l)return;
  if(multi){
    if(locked(l)||l.base){say('请选择未锁定的独立图层');return}
    chosen.has(k)?chosen.delete(k):chosen.add(k);layerUI();return;
  }
  movingGroup=false;pickLayer(k);clearAI();
  if(!picStore.has(l.key)){panel='photo';tool='move'}
  else if(panel!=='ai'&&panel!=='label'){panel='photo';tool=l.base?'crop':'move'}
  root.classList.remove('layersOpen');update(true);
  if(!l.key)pickImages('replace');
}
function groupChosen(){
  const ls=D.layers.filter(l=>chosen.has(l.id)&&!locked(l)&&!l.base);
  if(ls.length<2)return;
  transact(()=>{
    const key=id('g'),i=D.layers.indexOf(ls[0]);
    D.groups[key]={name:'图层组 '+(Object.keys(D.groups).length+1),locked:false,visible:true,opacity:100};
    ls.forEach(l=>l.group=key);
    D.layers=D.layers.filter(l=>!ls.includes(l));D.layers.splice(i,0,...ls);cleanGroups();
    multi=false;pickLayer(ls[0].id);movingGroup=true;tool='move';panel='photo';
  });
}
function applyStyle(){
  const e=currEdge();if(!e)return;
  transact(()=>{
    for(const x of allEdges()){
      if(x.locked||D.layers.some(l=>locked(l)&&l.cuts.includes(x)))continue;
      for(const k of ['mode','width','dir','ink','color','stroke','alpha'])x[k]=e[k];
    }
    invalidate();updateFill();
  });
  say('已同步所有未锁定边界的过渡和描边');
}
function duplicate(){
  const l=active();if(!l)return;
  transact(()=>{
    const n=copy(l);n.id=id('l');n.name+=' 副本';n.base=false;n.auto=false;n.locked=false;n.group='';
    for(const e of n.cuts)e.id=id('e');
    setPose(n,n,{...n,x:n.x+D.w*.025,y:n.y+D.h*.025});
    D.layers.unshift(n);pickLayer(n.id);tool='move';
  });
}
function removeLayer(){
  const l=active();if(locked(l))return;
  transact(()=>{
    D.layers=D.layers.filter(x=>x!==l);cleanGroups();chosen.delete(l.id);
    pickLayer(D.layers[0]?.id||'');clearAI();
  });
}
function previewStudio(){
  if(pending||draftAI){say('请先应用或取消当前预览');return}
  renderSmall($('sBig'),Math.min(2400,Math.max(innerWidth,innerHeight)*devicePixelRatio));
  $('sView').showModal();
}
function helpStudio(){
  closeModal();
  modal('自由拼图与主体合成',`<h3>先放图，再画边界</h3>${note('选中照片，点击“画蒙版”，拖出直线或曲线。点想保留的一侧，再确认。连续画线取交集。选“取景”只调整照片，选“移动”让边界跟随。')}
  <h3>先分区，再填图</h3>${note('点击“分割画布”，从边缘拉到另一边。确认后点选分区，从素材栏拖入照片。分区共用一条线，可以调曲率和描边。切回“移动”添加独立前景，图片面板可选择是否跨区。')}
  <h3>交换分区照片</h3>${note('在“移动”“取景”或“分割画布”中，从一张分区底图内部拖到另一块，看到高亮后松开。拖回原区或按 Esc 取消。也可点击工具栏的“交换”选择两张照片。空白区可接收照片，独立图层仍能跨区移动。')}
  <h3>抠出飞鸟和毛发</h3>${note('在“主体合成”中导入照片，点“一键抠图”。满意就应用。羽尖不完整时点“先预览自动修边”，按住 B 对比修前，满意后点“一起应用”。想换个轮廓，可返回识别。')}
  <h3>小目标与多只动物</h3>${note('框住完整个体，给尾羽留出空间。实线内加点，虚线是额外参考范围。A 补选，X 排除，先点身体再排除邻鸟或树枝。拖动标记可移位，选中后按 Delete 删除，H 隐藏标记。要分开移动两只鸟，应用后选“从原片再提取一个”。')}
  <h3>检查羽尖、脚趾和空隙</h3>${note('选“只修这里”，圈住细节和相邻背景。用蓝色保护笔划过不想改的部分。拖影和绒毛试“柔和边缘”，喙和爪试“硬轮廓”。在 100% 原片检查中切换深底、浅底和灰度蒙版。去杂色和边缘透明度可以分别复位。')}
  <h3>近色背景和水花</h3>${note('背景与羽色相近时，换用点选或手动保留、擦除。水花和倒影可用软笔补回，海面可以单独画曲线羽化。这里只取原片中可见的内容，发布合成照片时请说明。')}
  <h3>为照片添加标注</h3>${note('打开“标注”，点选照片或从列表选择图层，按回车换行。选中学名后点斜体，未选中文字时格式作用于整段。“批量标注”可粘贴两列物种清单，也可只同步样式。导入字体仅本页可用，换设备或重开工程时请重新导入。')}
  <h3>常用操作</h3>${note('拖角点缩放，拖圆点旋转。滚轮缩放视图，空格拖动平移。V 移动，C 取景，M 画蒙版，S 分割画布。Esc 取消，⌘ / Ctrl + Z 撤销，加 Shift 重做。')}
  <h3>保存与隐私</h3>${note('照片和识别都在本机处理。关闭前请保存工程，工程含原片和修边记录。含原片精修的项目另存为 v2，请保留旧工程。再次打开无需重新识别。单独导出透明 PNG 会排除背景、其他图层、标注和水印。')}${row(link('licenses','模型与开源许可'),'sGap')}`);
}
Object.assign(actions,{
  move:()=>setTool('move'),crop:()=>setTool('crop'),clip:()=>setTool('clip'),split:()=>setTool('split'),toAI:()=>setPanel('ai'),
  close:closeModal,viewClose:()=>$('sView').close(),files:filesMenu,help:helpStudio,
  size:()=>setPanel('paper'),minus:()=>zoomView(.8),plus:()=>zoomView(1.25),fit:resetView,
  toggleLayers:()=>root.classList.toggle('layersOpen'),
  add:(_,b)=>pickImages(b?.closest('#sShelf')&&tool==='split'?'fill':'add'),replace:()=>pickImages('replace'),fill:()=>pickImages('fill'),background:()=>pickImages('bg'),logo:()=>pickImages('logo'),
  reuse:()=>loadPhotos(state.items.map(l=>assets.get(l.key)?.file).filter(Boolean),'tray'),
  removeMaterial:k=>transact(()=>{D.tray=D.tray.filter(x=>x!==k)}),
  material:k=>insertKeys([k],tool==='split'?'fill':'add'),
  useTray:()=>materialDialog('bg'),fillTray:()=>materialDialog('fill'),useMaterial:k=>{closeModal();insertKeys([k],targetPick)},
  new:()=>{closeModal();if(canReplace())setDocument(project())},
  open:()=>{closeModal();$('sLoad').value='';$('sLoad').click()},saveTemplate,saveProject,
  original:()=>{const a=picStore.get(active()?.key);if(a)downloadFile(a.file,a.name)},
  whole:()=>outputDialog(false),single:()=>outputDialog(true),retryExport:()=>outputDialog(exportSolo,false),saveImage,
  fmt:k=>{D.out.format=k;outputDialog(false,false)},
  resolution:k=>{D.out.scale=+k?+k/Math.max(D.w,D.h):1;outputDialog(false)},
  birdLayout:()=>transact(()=>{
    if(D.splits.r||D.layers.length)return;
    resizeDoc(1800,2400);
    const upper=newEdge('line',pt(D.w,D.h*.294),pt(0,D.h*.346));
    const lower=newEdge('line',pt(D.w,D.h*.704),pt(0,D.h*.635));
    lower.ink=true;lower.color='#171516';lower.stroke=14;
    D.splits={r:upper,rb:lower};invalidate();region='ra';edgeId='';
    panel='edge';tool='split';kind='line';pickLayer('');addingEdge=false;
    say('已分为三段，可一次选入 3 张底图，按从上到下的顺序填入');
  }),
  swapSize:()=>transact(()=>resizeDoc(D.h,D.w)),
  ratio:k=>transact(()=>{const [w,h]=k.split(',').map(Number),s=Math.max(D.w,D.h)/Math.max(w,h);resizeDoc(w*s,h*s)}),
  bgType:k=>{if(k==='photo'&&!D.bg.photo){pickImages('bg');return}
    transact(()=>{D.bg.type=k;D.bg.visible=true;focusBg=k==='photo';if(focusBg)pickLayer('',true);tool=focusBg?'crop':'move'})},
  lockBg:()=>transact(()=>{D.bg.locked=!D.bg.locked;if(D.bg.locked)focusBg=false}),
  bgEye:()=>transact(()=>D.bg.visible=!D.bg.visible),
  bgCover:()=>transact(()=>{if(D.bg.photo&&!D.bg.locked)place(D.bg.photo,box(),'cover')}),
  bgEdit:()=>{transact(()=>{clearAI();panel='paper';D.bg.locked=false;pickLayer('',true);tool='crop'});root.classList.remove('layersOpen')},
  pickBg:()=>{clearAI();const label=panel==='label'&&D.bg.type==='photo'&&D.bg.photo;panel=label?'label':'paper';pickLayer('',true);tool=label?'move':'crop';root.classList.remove('layersOpen');update(true)},
  setBg:()=>changeLayer(l=>{setBackground(l.key);l.visible=false}),
  eye:k=>transact(()=>{const l=layer(k);l.visible=!l.visible}),
  lock:k=>transact(()=>{const l=layer(k);l.locked=!l.locked;chosen.delete(k)}),
  unlock:()=>transact(()=>{const l=active();l.locked=false;if(groupOf(l))groupOf(l).locked=false}),
  multiSelect:()=>{multi=!multi;chosen.clear();layerUI()},choose:chooseLayer,
  group:groupChosen,ungroup:()=>transact(()=>{for(const l of peers(active()))l.group='';cleanGroups();movingGroup=false}),
  groupPick:k=>{chooseLayer(k);movingGroup=true;refreshPaper()},
  groupMove:()=>{movingGroup=!movingGroup;tool='move';root.classList.remove('layersOpen');update()},
  groupEye:k=>transact(()=>D.groups[k].visible=!D.groups[k].visible),
  groupLock:k=>transact(()=>D.groups[k].locked=!D.groups[k].locked),
  rename:()=>{const l=active();if(l){chooseLayer(l.id);setPanel('photo');root.querySelector('[data-field="l.name"]')?.select()}},
  up:()=>setOrder(sel,-1),down:()=>setOrder(sel,1),duplicate,deleteLayer:removeLayer,
  flipX:()=>flipPic('flipX'),flipY:()=>flipPic('flipY'),
  resetPose:()=>changeLayer(l=>{
    if(tool==='crop'){l.flipX=l.flipY=false}
    else setPose(l,l,{...l,flipX:false,flipY:false});
    place(l,areaBox(l.region),l.base?'cover':'inset',tool!=='crop');l.auto=!!l.base;
  }),
  contain:()=>changeLayer(l=>{place(l,areaBox(l.region),'contain',tool!=='crop');l.auto=false}),
  cover:()=>changeLayer(l=>{place(l,areaBox(l.region),'cover',tool!=='crop');l.auto=l.base}),
  resetColor:()=>changeLayer(l=>{l.light=0;l.temp=0}),
  addEdge:()=>{addingEdge=true;edgeId='';update()},extend:()=>{if(pending?.isSplit){extendDraft(pending.e,pending.key);refreshPaper()}},
  kind:k=>{kind=k;edgeId='';addingEdge=true;update()},quickLine:k=>makeLine(+k),
  region:k=>{region=k;edgeId='';update()},selectEdge:k=>{addingEdge=false;edgeId=k;update();$('sPanel').scrollTop=$('sPanel').scrollHeight},
  lockEdge:k=>{edgeId=k;const e=currEdge();if(e)transact(()=>e.locked=!e.locked)},
  deleteEdge:k=>{edgeId=k;deleteEdge()},
  dir:k=>transact(()=>{currEdge().dir=k;invalidate();updateFill()}),ink:()=>transact(()=>currEdge().ink=!currEdge().ink),
  invert:()=>{const e=currEdge();if(!e)return;if(pending){e.inv=!e.inv;refreshPaper()}else transact(()=>e.inv=!e.inv)},
  applyEdges:applyStyle,confirm:()=>pending?confirmEdge():confirmAI(),cancel:cancelPending,
  wmTab:k=>{wmTab=k;showPanel();refreshPaper()},wmOn:()=>{if(wmTab==='logo'&&!D.logo.key)return pickImages('logo');transact(()=>D[wmTab].on=!D[wmTab].on)},
  copyWm:()=>{const a=assets.get(state.logo.key);if(a)loadPhotos([a.file],'copyWm');else transact(()=>copyMarks(null))}
});

