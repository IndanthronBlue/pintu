// Controls are declarative and delegated. Sliders share a history item until
// release, while their readouts and the preview update on each input event.
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const pressed=v=>v==null?'':` aria-pressed="${!!v}"`;
const btn=(a,label,ic='',on=null,cl='',dis=false,v='')=>`<button data-action="${a}" data-value="${esc(v)}" class="${cl}"${pressed(on)}${dis?' disabled':''}>${ic?icon(ic):''}${esc(label)}</button>`;
const ib=(a,label,ic,v='',on=null,dis=false)=>`<button class="sIcon" data-action="${a}" data-value="${esc(v)}" title="${esc(label)}" aria-label="${esc(label)}"${pressed(on)}${dis?' disabled':''}>${icon(ic)}</button>`;
const link=(a,label,v='',dis=false)=>btn(a,label,'',null,'link',dis,v);
const row=(s,cl='')=>`<div class="sRow ${cl}">${s}</div>`;
const grid=(s,n=2)=>`<div class="sGrid" style="--cols:${n}">${s}</div>`;
const stack=s=>`<div class="sStack">${s}</div>`;
const group=(title,body,aside='')=>`<section class="sGroup">${title?row(`<h2>${esc(title)}</h2>${aside}`,'sTitle'):''}${body}</section>`;
const note=s=>`<p class="sNote">${esc(s)}</p>`;
const chip=s=>`<span class="sChip">${esc(s)}</span>`;
const grow='<span class="space"></span>';
const choices=(a,items,on,cols=2)=>grid(Object.entries(items).map(([v,label])=>btn(a,label,'',v===on,'',false,v)).join(''),cols);
const dropDown=(key,items,val,label)=>`<select aria-label="${esc(label)}" class="sSelect" data-field="${key}">${Object.entries(items).map(([v,label])=>`<option value="${esc(v)}"${v===val?' selected':''}>${esc(label)}</option>`).join('')}</select>`;
function range(k,label,v,min,max,suffix='',step=1){
  const n=Math.round(v*100)/100;
  return `<label class="sRange"><span>${esc(label)}<output>${n}${esc(suffix)}</output></span><input aria-label="${esc(label)}" data-field="${k}" data-unit="${esc(suffix)}" type="range" min="${min}" max="${max}" step="${step}" value="${n}" style="--progress:${clamp((n-min)/(max-min)*100,0,100)}%"></label>`;
}
const num=(k,label,v,min=1,max=65000)=>`<label class="sField">${esc(label)}<input type="number" step="1" min="${min}" max="${max}" data-field="${k}" value="${Math.round(v)}"></label>`;
const textEntry=(k,label,v,n=60)=>`<label class="sField">${esc(label)}<input type="text" data-field="${k}" maxlength="${n}" value="${esc(v)}"></label>`;
const color=(k,label,val)=>`<label class="sColor">${esc(label)}<input type="color" data-field="${k}" value="${esc(val)}"></label>`;
const thumbs=(a,cl='')=>a?.thumb?`<img draggable="false" class="${cl}" src="${a.thumb}" alt="">`:`<span class="sSwatch sChecks"></span>`;
const noteAdd=()=>group('添加照片',btn('add','选择照片','ImagePlus',null,'primary sFull')+note('可将 JPG、PNG 或 WebP 拖入画布。支持透明 PNG 和直接粘贴。'));
function bgTools(){
  const b=D.bg;
  let html=choices('bgType',{solid:'纯色',gradient:'渐变',photo:'照片',transparent:'透明'},b.type);
  if(['solid','gradient'].includes(b.type)){
    html+=row(color('bg.color',b.type==='solid'?'背景颜色':'起点',b.color)+(b.type==='gradient'?color('bg.end','终点',b.end):''));
    if(b.type==='gradient')html+=range('bg.angle','渐变角度',b.angle,0,360,'°');
  }
  if(b.type==='photo'){
    html+=grid(btn('background',b.photo?'更换背景':'选择背景','ImagePlus')+btn('useTray','从素材选','Images',null,'',!D.tray.length));
    if(b.photo){
      if(!picStore.has(b.photo.key))html+=note('背景文件缺失，请重新选择。');
      html+=row(btn('bgEdit',b.locked?'解锁取景':'调整取景','Crop',focusBg,'sBtn sGrow')+btn('bgCover','铺满','Maximize2',null,'sBtn',b.locked));
      if(!b.locked&&focusBg)html+=transformControls(b.photo,true);
      html+=range('bg.blur','背景虚化',b.blur,0,48)+note('可先调整背景取景，锁定后继续摆放主体。更换背景会保留前景图层。');
    }
  }
  return group('画布背景',html,ib('lockBg',b.locked?'解锁背景':'锁定背景',b.locked?'Lock':'LockOpen','',b.locked));
}
function paperTools(){
  const r={square:[1,1],post:[3,4],land:[4,3],film:[16,9],story:[9,16],camera:[3,2]};
  return group('画布尺寸',row(num('w','宽度 / px',D.w)+ib('swapSize','交换宽高','ArrowLeftRight')+num('h','高度 / px',D.h))+
    `<div class="sChips sGap">${Object.entries(r).map(([k,[x,y]])=>btn('ratio',x+'∶'+y,'',D.w*y===D.h*x,'',false,x+','+y)).join('')}</div>`,link('new','新建'))+
    bgTools()+group('自由排版',grid(btn('add','添加照片','ImagePlus')+btn('split','分割画布','PanelsTopLeft'))+note('可逐张放入图片，再画线裁切。也可在空白画布上先分区，再填图。')+
      (!D.splits.r&&!D.layers.length?'<button class="sExample" data-action="birdLayout"><svg width="48" height="59" viewBox="0 0 48 59" aria-hidden="true"><rect width="48" height="59" rx="5" fill="#edc6a5"/><path d="M0 5Q0 0 5 0H43Q48 0 48 5V18L0 22Z" fill="#82b3d5"/><path d="M0 22L48 18V42L0 37Z" fill="#eae7df"/><path d="M0 37L48 42" stroke="#362f2b" stroke-width="1.3"/><g stroke="#293843" stroke-width="1.5" stroke-linecap="round" fill="none"><path d="M6 9Q11 8 13 12Q14 8 20 7M28 13Q31 12 33 15Q35 12 38 11"/></g></svg><span><b>飞鸟海报</b><small>3∶4 竖幅 · 三段斜线分区</small></span>'+icon('ChevronRight')+'</button>':''))+
    group('个人模板和工程',grid(btn('open','打开文件','FolderOpen')+btn('files','保存作品','Save'))+note('工程包含原始素材。个人模板只保留可复用的布局和边界。'));
}
function transformControls(l,bg=false){
  const a=picStore.get(l.key),pct=100*l.w/(a?.w||l.w);
  return range('zoom','缩放',pct,1,Math.max(300,Math.ceil(pct*1.35)),'%',.1)+
    range('rotation','旋转',l.r,-180,180,'°',.1)+
    row(btn('flipX','水平翻转','FlipHorizontal2',l.flipX,'sBtn sGrow')+btn('flipY','垂直翻转','FlipVertical2',l.flipY,'sBtn sGrow'),'sGap')+
    (bg?'':row(num('lx','中心 X',l.x,-1000000,1000000)+num('ly','中心 Y',l.y,-1000000,1000000)+num('lw','宽度',l.w,1,1000000)));
}
function photoTools(){
  const l=active(),a=picStore.get(l?.key);
  if(!l)return noteAdd()+group('选中图层',note('点击照片或从图层列表选择一层，可单独调整大小和方向。'));
  if(!a)return group(l.key?'找不到素材':'模板图层',note(l.key?'请重新关联原照片，保留这层的蒙版和位置。':'选择一张照片填入预留位置，保留边界和排版。')+btn('replace','选择照片','ImagePlus',null,'primary sFull sGap'));
  if(locked(l))return group('图层已锁定',btn('unlock','解锁并编辑','LockOpen',null,'sBtn sFull')+note('锁定后，移动和变换工具不会影响这层。'));
  const opts=Object.fromEntries(leaves().map(k=>[k,areaName(k)]));
  const parent=groupOf(l);
  const grouping=parent?group('图层组',textEntry('groupName','组名',parent.name)+range('groupOpacity','组不透明度',parent.opacity??100,0,100,'%')+
    row(btn('groupMove',movingGroup?'切换到单层移动':'切换到整组移动','Move',movingGroup,'sBtn sGrow')+link('ungroup','取消编组'),'sGap')):'';
  return grouping+group('图片位置',textEntry('l.name','图层名称',l.name)+
    grid(btn('move','移动图层','Move',tool==='move')+btn('crop','调整取景','Crop',tool==='crop'))+
    (l.base&&hasRegionPhotos()||!l.base&&hasFreePair()?btn('swapCurrent',l.base?'交换分区照片':'交换图层位置','ArrowLeftRight',null,'sBtn sFull sGap',!canSwapPhoto(l)):'')+
    note(l.base&&D.splits.r?'在区域内拖动调整取景，拖到另一区域松开交换照片。按住 Alt 可跨区调整取景。':tool==='crop'?'边界固定。拖动或缩放照片来调整取景。':'拖动照片移动，拉动角点等比缩放。照片的手绘边界会跟随变化。')+
    transformControls(l)+range('l.opacity','不透明度',l.opacity,0,100,'%'),link('resetPose','复位'))+
    group('显示范围',grid(btn('contain','完整显示','Minimize2')+btn('cover','等比铺满','Maximize2'))+
    (D.splits.r?row('<span class="sSmall">区域</span>'+dropDown('clipRegion',{'':'跨区摆放',...opts},l.region,'图层所属区域'))+
      (l.base?note('分区底图位于描边下方。选择跨区摆放可转为独立前景。'):''):'')+
    grid(btn('clip','手绘边界','PenTool')+btn('toAI','一键抠图','ScanLine')))+
    colorTools(l)+group('原始照片',note(a.w+' × '+a.h+' px · '+a.name)+
      grid(btn('setBg','设为背景','Wallpaper')+btn('replace','替换照片','Replace'))+row(link('original','保存单张原图')+grow+link('deleteLayer','删除图层')));
}
function colorTools(l){
  return group('光线与色温',grid(btn('match','匹配背景','WandSparkles')+btn('resetColor','还原色彩','RotateCcw'))+
    range('l.light','亮度',l.light,-100,100)+range('l.temp','色温',l.temp,-100,100)+note('可先根据背景估算，再手动微调。'));
}
function edgeTools(){
  const l=active(),split=tool==='split',s=split?Object.entries(D.splits).map(([k,e])=>({e,k})):(l?.cuts||[]).map(e=>({e})),e=currEdge();
  let html=group('编辑边界',grid(btn('clip','图片蒙版','PenTool',!split)+btn('split','分割画布','PanelsTopLeft',split))+
    (split||l?choices('kind',split?{line:'直线',curve:'贝塞尔曲线'}:kindNames,kind)+
    (kind==='line'?grid(['横线','竖线','斜线'].map((n,i)=>btn('quickLine',n,'',null,'',!split&&locked(l),i)).join(''),3):'')+
    note(split?'点选区域，再从边缘拉到另一边。可吸附已有线，按住 Shift 限制角度。':closed({kind})?'拖动绘制轮廓，点击要保留的部分，可保留内部或外部。':'在照片上拖出一条线，点击要保留的一侧。多条边界取交集。'):
    note('先点选一张照片，或切换到分割画布。')+btn('add','添加照片','ImagePlus',null,'sBtn sFull sGap')));
  if(split){
    html+=group('填入分区',`<div class="sChips">${leaves().map(k=>btn('region',areaName(k)+(D.layers.some(l=>l.base&&l.region===k&&l.key)?' ✓':''),'',region===k,'',false,k)).join('')}</div>`+
      row(btn('fill','填入照片','ImagePlus',null,'sBtn sGrow')+btn('fillTray','从素材选','Images',null,'sBtn sGrow',!D.tray.length),'sGap')+
      (hasRegionPhotos()?btn('swapRegion','交换分区照片','ArrowLeftRight',null,'sBtn sFull sGap')+
        note('从已填区域内部拖到另一区域，松开交换。继续分割可从边缘起笔，或点“继续画线”。'):note('分割模式下拖入照片会填充目标分区。切回移动工具可自由叠放。')));
  }
  if(s.length)html+=group(split?'共用分割线':'图层边界',s.map(({e:b},i)=>
    `<div class="sEdgeItem ${b.id===edgeId?'active':''}"><button data-action="selectEdge" data-value="${esc(b.id)}">${icon(b.kind==='line'?'Slash':'PenTool')}<span>${kindNames[b.kind]} ${i+1}</span><small>${blends[b.mode]}</small></button>${ib('lockEdge',b.locked?'解锁边界':'锁定边界',b.locked?'Lock':'LockOpen',b.id,b.locked)}${ib('deleteEdge','删除边界','Trash2',b.id,null,b.locked||!split&&locked(l))}</div>`).join(''),link('addEdge','＋ 继续画线'));
  if(e&&!pending&&!e.locked&&(split||!locked(l)))html+=group('边界过渡',
    row(dropDown('edge.mode',blends,e.mode,'过渡方式'))+
    (e.mode==='hard'?'':range('edge.width','宽度',e.width,1,Math.max(2,Math.ceil(e.width),Math.round(short()*.5)),' px')+
      choices('dir',{inner:'向内',both:'双向',outer:'向外'},e.dir,3)+
      note(split?'方向以画线时箭头指向的右侧区域为内侧。':'向内从保留区域渐隐，向外可显露被遮住的内容。'))+
    row(link('applyEdges','应用到全部边界')+grow+(!split?link('invert','反选保留侧'):''),'sGap'))+
    group('可见描边',e.ink?row(color('edge.color','颜色',e.color))+range('edge.stroke','粗细',e.stroke,1,Math.max(e.stroke,Math.round(short()*.06),16),' px')+range('edge.alpha','不透明度',e.alpha,0,100,'%'):note('辅助线只在编辑时显示。开启描边后，成图中会保留此线。'),btn('ink',e.ink?'已开启':'开启','PencilLine',e.ink,'sBtn'));
  if(e?.locked)html+=note('这条边界已锁定，点击锁图标可继续编辑。');
  return html;
}
function wmTools(){
  const wm=D[wmTab],txt=wmTab==='text';
  return group('作品水印',choices('wmTab',{text:'文字水印',logo:'图片水印'},wmTab)+
    row(btn('wmOn',wm.on?'已显示':'显示水印',wm.on?'Eye':'EyeOff',wm.on,'sBtn sGrow')+link('copyWm','沿用模板水印'))+
    (txt?row(textEntry('wm.text','水印内容',wm.text,100),'sGap')+row(color('wm.color','文字颜色',wm.color)):btn('logo',wm.key?'更换图片':'添加图片','ImagePlus',null,'sBtn sGap sFull'))+
    range('wm.size','大小',wm.size,1,txt?18:75,'%')+range('wm.alpha','不透明度',wm.alpha,0,100,'%')+
    range('wm.x','横向位置',wm.x,0,100,'%')+range('wm.y','纵向位置',wm.y,0,100,'%')+
    note('可直接拖动水印。两种水印可同时显示，保存单独主体和个人模板时会排除水印。'));
}

function showPanel(reset=false){
  const area=$('sPanel'),scroll=reset?0:area.scrollTop;
  for(const b of root.querySelectorAll('[data-panel]'))b.setAttribute('aria-pressed',b.dataset.panel===panel);
  for(const b of root.querySelectorAll('#sBar [data-tool]'))b.setAttribute('aria-pressed',b.dataset.tool===tool&&!(panel==='ai'&&tool!=='pan')||b.dataset.tool==='ai'&&panel==='ai');
  if(panel==='label')layerLabels(area);
  else area.innerHTML=({paper:paperTools,photo:photoTools,edge:edgeTools,ai:aiTools,wm:wmTools})[panel]();
  area.scrollTop=scroll;
  for(const field of area.querySelectorAll('input,select'))if(pending||draftAI&&!field.dataset.field?.startsWith('local.'))field.disabled=true;
}
function layerUI(){
  const a=active(),groups=new Set(),ls=[],b=D.bg;
  const ordered=[...D.layers.filter(l=>!l.base),...D.layers.filter(l=>l.base)];
  $('sLayerCount').textContent=ordered.length||'';
  const actionsGroup=!!a?.group;
  $('sLayerCommands').innerHTML=multi?btn('group','编组 ('+chosen.size+')','FolderPlus',null,'sBtn sGrow',chosen.size<2)+link('multiSelect','取消'):
    actionsGroup?link('ungroup','取消编组')+grow+link('groupMove',movingGroup?'单层移动':'整组移动'):ordered.length?link('multiSelect','多选编组')+grow+link('rename','重命名','',!a):'';
  for(const l of ordered){
    const group=groupOf(l);
    if(group&&!groups.has(l.group)){
      groups.add(l.group);
      ls.push(`<div class="sLayer">${ib('groupEye',group.visible?'隐藏组':'显示组',group.visible?'Eye':'EyeOff',l.group)}<button class="sLayerSelect" data-action="groupPick" data-value="${esc(l.id)}">${icon('Folder')}<span class="sLabel">${esc(group.name)}</span></button>${ib('groupLock',group.locked?'解锁组':'锁定组',group.locked?'Lock':'LockOpen',l.group,group.locked)}</div>`);
    }
    const pic=picStore.get(l.key),sub=!pic?l.key?'文件缺失 · 重新关联':'点击填入照片':
      [l.base?areaName(l.region)+'底图':l.region?areaName(l.region):'',l.mask||l.strokes.length?'主体':'',l.cuts.length?l.cuts.length+' 条边':'',l.opacity!==100?Math.round(l.opacity)+'%':''].filter(Boolean).join(' · ');
    const checked=multi?chosen.has(l.id):l.id===sel;
    ls.push(`<div data-layer="${esc(l.id)}" draggable="${!multi&&!locked(l)}" class="sLayer${checked?' isActive':''}${!visible(l)?' isDim':''}${group?' isChild':''}">
      ${multi?ib('choose','选择',checked?'SquareCheck':'Square',l.id,checked,l.base||locked(l)):ib('eye',l.visible?'隐藏图层':'显示图层',l.visible?'Eye':'EyeOff',l.id)}
      <button class="sLayerSelect" data-action="choose" data-value="${esc(l.id)}" title="${esc(l.name)}">${thumbs(l.mask?subjectThumb(l):pic,l.mask?'sChecks':'')}<span class="sLabel">${esc(l.name)}${sub?`<small>${esc(sub)}</small>`:''}</span></button>
      ${ib('lock',l.locked?'解锁图层':'锁定图层',l.locked?'Lock':'LockOpen',l.id,l.locked)}</div>`);
  }
  $('sLayers').innerHTML=ls.join('')||`<div class="sEmpty">${icon('Layers')}每张照片都可以独立编辑</div>`;
  $('sBackground').innerHTML=`<div class="sLayer ${focusBg?'isActive':''}">${ib('bgEye',b.visible?'隐藏背景':'显示背景',b.visible?'Eye':'EyeOff')}<button class="sLayerSelect" data-action="pickBg">${b.type==='photo'?thumbs(picStore.get(b.photo?.key)):`<span class="sSwatch sChecks" style="background:${b.type==='solid'?esc(b.color):b.type==='gradient'?`linear-gradient(${Number(b.angle)+90}deg,${esc(b.color)},${esc(b.end)})`:''}"></span>`}<span class="sLabel">背景<small>${({solid:'纯色',gradient:'渐变',transparent:'透明',photo:'照片'})[b.type]}</small></span></button>${ib('lockBg',b.locked?'解锁背景':'锁定背景',b.locked?'Lock':'LockOpen','',b.locked)}</div>`;
  const dis=locked(a);
  $('sArrange').innerHTML=ib('up','上移一层','ArrowUp','',null,dis||a?.base)+ib('down','下移一层','ArrowDown','',null,dis||a?.base)+ib('duplicate','复制图层','Copy','',null,!a)+ib('deleteLayer','删除图层','Trash2','',null,dis);
  const items=D.tray.map(k=>[k,picStore.get(k)]).filter(x=>x[1]);
  $('sMaterials').innerHTML=items.map(([k,p])=>`<div class="sMaterial"><button data-material="${esc(k)}" data-action="material" data-value="${esc(k)}" aria-label="${esc(p.name)}" draggable="true" title="${esc(p.name)} · 点击再次添加或拖到画布"${pressed(a?.key===k)}>${thumbs(p)}</button>${ib('removeMaterial','从素材栏移除，保留画布图层','X',k)}</div>`).join('')||'<span>拖入照片，也可以粘贴</span>';
}
function setPanel(v){
  flushField();
  if(pending||draftAI){say('请先应用或取消画布上的预览');return}
  addingEdge=false;clearAI();panel=v;tool=v==='edge'?(active()?'clip':'split'):'move';
  if(v==='label'){multi=movingGroup=false;chosen.clear()}
  else if(v!=='paper')focusBg=false;
  if(v==='edge'&&tool==='split'&&closed({kind}))kind='line';
  edgeId='';update(true);
}
function setTool(v){
  if(v==='ai')return setPanel('ai');
  if(v!=='pan'&&(pending||draftAI)){say('请先确认或取消当前预览');return}
  flushField();addingEdge=false;clearAI();tool=v;
  if(v==='split'||v==='clip'){
    panel='edge';focusBg=false;edgeId='';
    if(v==='split'&&closed({kind}))kind='line';
    if(v==='split'&&leaves().length===1)region='r';
  }else if(v!=='pan'){panel=focusBg?'paper':'photo';edgeId=''}
  update(true);
}
function update(reset=false){
  if(root.hidden)return;
  if(!leaves().includes(region))region=leaves()[0];
  if(!active()&&sel)sel='';
  $('sExchange').hidden=!hasRegionPhotos()&&!hasFreePair();
  $('sSize').textContent=D.w+' × '+D.h+' px';
  const add=$('sShelf').querySelector('[data-action=add]');
  add.innerHTML=icon('ImagePlus')+(tool==='split'?'填入照片':'添加照片');
  $('name').value=D.title;
  showPanel(reset);layerUI();historyUI();layout();refreshPaper();
}
function modal(title,body){
  const dlg=$('sDialog');
  dlg.innerHTML=row(`<h2>${esc(title)}</h2>${grow}${ib('close','关闭','X')}`,'sTitle')+body;
  if(!dlg.open)dlg.showModal();
  dlg.scrollTop=0;
}
function closeModal(){if($('sDialog').open)$('sDialog').close()}
function alertFail(title,text,retry=''){
  modal(title,note(text)+row(btn('close','返回编辑','',null,'sBtn sGrow')+(retry?btn(retry,'重试','RefreshCw',null,'primary sGrow'):''),'sOk'));
}
function setProgress(amount,description){
  if(amount==null){$('sProgress').removeAttribute('value');$('sWaitPercent').textContent=''}
  else{$('sProgress').value=clamp(amount,0,1);$('sWaitPercent').textContent=Math.round(amount*100)+'%'}
  if(description)$('sWaitNote').textContent=description;
}
const pause=()=>new Promise(r=>setTimeout(r,0));
async function task(title,detail,run,onFail){
  if(activeTask)return;
  activeTask=new AbortController();const {signal}=activeTask;
  $('sWaitTitle').textContent=title;setProgress(0,detail);$('sWait').showModal();
  try{
    await pause();abortIfNeeded(signal);
    await run(signal,setProgress);
  }catch(error){
    if(signal.aborted||error.name==='AbortError')say('已取消，现有编辑已保留');
    else{console.warn(error);if(onFail)onFail(error);else alertFail(title+'失败',error.message||'请释放部分内存后重试')}
  }finally{activeTask=null;$('sWait').close();update()}
}

