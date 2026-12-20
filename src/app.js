const $=id=>document.getElementById(id);
function icon(name){return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">'+ICONS[name]+'</svg>'}
document.querySelectorAll('[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i));
const assets=new Map(),historyStack=[],future=[];
const initial=()=>({items:[],demo:false,ratio:[4,3],aspect:'initial',tree:null,pattern:0,blend:10,prevBlend:10,blendMode:'linear',mark:{on:false,text:'© 我的影像',color:'#ffffff',size:4,alpha:80,x:1,y:1},logo:{on:false,key:null,size:20,alpha:85,x:1,y:1}});
// Keep the birds clear of the seams in the three-photo sample.
const demoFocus=[{cx:.54,cy:.44},{cx:.51,cy:.32},{cx:.525,cy:.335}];
const demoBend=18;
const demoReverse=tree=>tree.axis==='x'&&['forward','sweep'].includes(tree.profile);
const refit=(pic,fit)=>({...pic,fit,zoom:1,cx:.5,cy:.5,...(fit==='cover'&&assets.get(pic.key)?.focus)});
const newPic=(key,fit=null)=>refit({key,flipX:false,flipY:false},fit);
const thumbTransform=pic=>'scale('+(pic.flipX?-1:1)+','+(pic.flipY?-1:1)+')';
let wmType='mark';
const currentWM=()=>state[wmType];
let state=initial(),keyCount=0,selected=0,tab='layout',swapping=false,zoom=100;
let frame=null,renderJob=0,gesture=null,noticeTimer,replaceSlot=null,loading=false,saving=false,dirty=false;
let swapTarget=null,thumbDrag=null;
let format='JPG',resolution=2048,customLong=2048,customBase='w',customValue=2048;
const view=$('viewport'),canvas=$('canvas'),layer=$('overlay');
function say(message,ms=2600){
  clearTimeout(noticeTimer);$('notice').hidden=false;$('notice').textContent=message;
  noticeTimer=setTimeout(()=>$('notice').hidden=true,ms);
}
function ratio(){return state.ratio[0]/state.ratio[1]}
function targetSize(){
  if(resolution===-1)return originalSize();
  const R=ratio(),len=resolution||customLong;
  if(!resolution && customValue && Math.abs(customRatioOfOutput-R)<1e-8){
    return customBase==='w'?[customValue,Math.round(customValue/R)]:[Math.round(customValue*R),customValue];
  }
  return R>=1?[len,Math.round(len/R)]:[Math.round(len*R),len];
}
let customRatioOfOutput=0;
function releaseUnused(){
  const live=new Set([state,...historyStack,...future].flatMap(st=>[...st.items.map(it=>it.key),st.logo.key]));
  for(const [key,a] of assets)if(!live.has(key)){a.preview.close?.();assets.delete(key)}
}
function remember(before=copy(state)){
  historyStack.push(before);
  if(historyStack.length>32)historyStack.shift();
  future.length=0;dirty=true;historyButtons();
}
function historyButtons(){
  $('undo').disabled=!historyStack.length||loading;$('redo').disabled=!future.length||loading;
}
function step(back){
  if(loading||saving||gesture)return;
  const src=back?historyStack:future, dest=back?future:historyStack;
  if(!src.length)return;
  const key=state.items[selected]?.key;
  dest.push(state);state=src.pop();dirty=true;swapping=false;
  const idx=state.items.findIndex(p=>p.key===key);
  selected=idx>=0?idx:clamp(selected,0,Math.max(0,state.items.length-1));refresh();
}
function change(fn){
  if(loading||saving)return;
  const before=copy(state);fn();
  if(JSON.stringify(before)!==JSON.stringify(state))remember(before);
  refresh();
}
$('undo').onclick=()=>step(true);$('redo').onclick=()=>step(false);
function layoutPatterns(demo=state.demo){
  const styles=patterns(state.items.length);
  if(demo&&state.items.length===3){
    for(const [,tree] of styles){
      if(tree.profile)tree.bend=demoBend;
      if(demoReverse(tree))tree.sign=-1;
    }
  }
  return styles;
}
function resetLayout(demo=state.demo){
  const n=state.items.length;
  const prev=state.tree;
  if(n<2){state.pattern=0;state.tree=n?{i:0}:null}
  else{
    state.tree=layoutPatterns(demo)[state.pattern][1];
    if(prev?.profile&&state.tree.profile){
      // Keep manual adjustments, but don't apply the sample preset to imports.
      const leavingDemo=state.demo&&!demo;
      if(!leavingDemo||prev.bend!==demoBend)state.tree.bend=prev.bend;
      if(!leavingDemo||!demoReverse(prev))state.tree.sign=prev.sign;
    }
  }
  if(state.aspect==='auto')adaptOriginal();
  selected=clamp(selected,0,Math.max(0,n-1));swapping=false;
}
function matchRatio(){
  const r=ratio();
  const auto=state.aspect==='auto'&&state.items.length>0;
  $('autoRatio').classList.toggle('active',auto);
  $('autoRatio').setAttribute('aria-pressed',auto);
  $('autoRatio').disabled=!state.items.length;
  let custom=true;
  $('ratios').querySelectorAll('button').forEach(b=>{
    const yes=!auto&&Math.abs(+b.dataset.r-r)<1e-8;b.classList.toggle('active',yes);
    b.setAttribute('aria-pressed',yes);if(yes)custom=false;
  });
  $('customRatio').innerHTML=(custom&&!auto?state.ratio.join(' : '):'自定义')+icon('ChevronRight');
  $('customRatio').style.color=custom&&!auto?'var(--accent)':'';
}
function setRatio(w,h){zoom=100;change(()=>{state.ratio=[w,h];state.aspect='fixed'})}
$('autoRatio').onclick=()=>change(()=>{adaptOriginal();zoom=100});
for(const [a,b] of [[1,1],[4,3],[3,4],[16,9],[9,16]]){
  const btn=document.createElement('button'),long=a===b?16:19;
  btn.dataset.r=a/b;
  btn.innerHTML='<span class="shape"><i style="width:'+Math.round(a/Math.max(a,b)*long)+'px;height:'+Math.round(b/Math.max(a,b)*long)+'px"></i></span>'+a+':'+b;
  btn.onclick=()=>setRatio(a,b);$('ratios').append(btn);
}
$('customRatio').onclick=()=>{[$('ratioW').value,$('ratioH').value]=state.ratio;$('ratioDialog').showModal()};
$('ratioForm').onsubmit=e=>{
  e.preventDefault();
  const w=+$('ratioW').value,h=+$('ratioH').value;
  if(w/h>8||w/h<.125){$('ratioW').setCustomValidity('请输入 1∶8 至 8∶1 之间的宽高比');$('ratioW').reportValidity();return}
  $('ratioDialog').close();setRatio(w,h);
};
$('ratioForm').oninput=()=>$('ratioW').setCustomValidity('');
function selectPattern(index){
  if(state.items.length<2)return;
  change(()=>{
    state.tree=layoutPatterns()[index][1];
    state.pattern=index;state.aspect='fixed';
  });
}
Array.from($('families').children).forEach((btn,group)=>{
  btn.onclick=()=>{
    if(group===Math.floor(state.pattern/6))return;
    $('patterns').scrollLeft=0;
    selectPattern(group*6);
  };
});
$('reverse').onclick=()=>change(()=>{if(state.tree?.profile)state.tree.sign*=-1});
function fillPatterns(){
  const n=state.items.length;
  const styles=layoutPatterns(),group=Math.floor(state.pattern/6);
  const previousScroll=$('patterns').scrollLeft;
  $('layoutCount').textContent=n+' 张照片'+(n>1?' / '+styles.length+' 款':'');
  $('patterns').replaceChildren();
  $('families').hidden=n<2;
  $('shapeOptions').hidden=!state.tree?.profile;
  $('bendLabel').textContent=group===1?'倾斜幅度':'弯曲幅度';
  Array.from($('families').children).forEach((b,j)=>{
    b.classList.toggle('active',group===j);b.setAttribute('aria-pressed',j===group);
  });
  if(n<2){$('patterns').innerHTML='<span class="hint" style="grid-column:1/-1">至少添加 2 张照片后选择模板</span>';return}
  styles.forEach(([name,model],i)=>{
    if(Math.floor(i/6)!==group)return;
    const preview=geometry(model,100,78);
    const btn=document.createElement('button');
    btn.title=name;btn.setAttribute('aria-label',name);
    btn.classList.toggle('active',i===state.pattern);btn.setAttribute('aria-pressed',i===state.pattern);
    const gap=n>10?2.4:4.5;
    btn.innerHTML='<svg fill="currentColor" viewBox="0 0 100 78" preserveAspectRatio="none">'+preview.cells.map(c=>c.contour?
      '<path stroke="var(--tile)" stroke-width="'+gap+'" stroke-linejoin="round" d="'+outline(c)+'"/>':
      '<rect rx="'+Math.min(4,c.w/6,c.h/6)+'" x="'+(c.x+gap/2)+'" y="'+(c.y+gap/2)+'" width="'+(c.w-gap)+'" height="'+(c.h-gap)+'"/>').join('')+'</svg>';
    btn.onclick=()=>selectPattern(i);
    $('patterns').append(btn);
  });
  $('patterns').scrollLeft=previousScroll;
  const chosen=$('patterns').querySelector('.active');
  if(chosen){
    const b=chosen.getBoundingClientRect(),box=$('patterns').getBoundingClientRect();
    if(b.right>box.right)$('patterns').scrollLeft+=b.right-box.right;
    if(b.left<box.left)$('patterns').scrollLeft-=box.left-b.left;
  }
}
function setRange(id,value,unit='%'){
  const el=$(id);el.value=value;
  el.style.setProperty('--progress',100*(value-el.min)/(el.max-el.min)+'%');
  $(id+'Val').value=value+unit;
}
function check(id,v){$(id).setAttribute('aria-checked',String(v))}
function syncSettings(){
  if(state.tree?.profile)setRange('bend',state.tree.bend);
  setRange('blend',state.blend);check('blendToggle',state.blend>0);
  for(const button of $('blendModes').children){
    const active=state.blend>0&&button.dataset.mode===state.blendMode;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  const wm=currentWM(),isLogo=wmType==='logo',a=assets.get(state.logo.key);
  for(const [id,type] of [['imageMode','logo'],['textMode','mark']]){
    $(id).classList.toggle('active',wmType===type);
    $(id).setAttribute('aria-pressed',wmType===type);
    $(id).classList.toggle('enabled',state[type].on);
  }
  $('wmTitle').textContent=isLogo?'显示图片水印':'显示文字水印';
  $('wmToggle').setAttribute('aria-label',isLogo?'图片水印':'文字水印');
  check('wmToggle',wm.on);
  $('logoPanel').hidden=!isLogo;
  $('chooseLogo').hidden=!!a;
  $('logoInfo').hidden=!a;
  if(a&&$('logoPreview').getAttribute('src')!==a.thumb){
    $('logoPreview').src=a.thumb;$('logoName').textContent=a.name;$('logoDimensions').textContent=a.w+' × '+a.h+' px';
  }
  if(!a)$('logoPreview').removeAttribute('src');
  $('wmControls').hidden=$('wmPosition').hidden=!wm.on;
  $('wmHint').hidden=wm.on||isLogo;
  $('textField').hidden=$('colorField').hidden=isLogo;
  if(document.activeElement!==$('wmText'))$('wmText').value=state.mark.text;
  $('sizeLabel').textContent=isLogo?'图片大小':'字号';
  $('wmSize').max=isLogo?85:14;
  $('wmSize').step=isLogo?1:.5;
  $('wmColor').value=state.mark.color;setRange('wmSize',wm.size);setRange('wmAlpha',wm.alpha);
  Array.from($('positions').children).forEach((el,i)=>el.classList.toggle('active',wm.x===i%3/2&&wm.y===Math.floor(i/3)/2));
  if(state.items[selected]){
    const pic=state.items[selected],fit=fitMode(pic,{contour:state.tree?.profile});
    for(const btn of $('photoFlips').children){
      btn.classList.toggle('active',pic[btn.id]);btn.setAttribute('aria-pressed',String(pic[btn.id]));
    }
    for(const btn of $('photoFits').children){
      btn.classList.toggle('active',btn.dataset.fit===fit);btn.setAttribute('aria-pressed',btn.dataset.fit===fit);
    }
    $('fitNote').textContent=fit==='contain'?'空余区域自动虚化':'超出边界的部分会被裁切';
    setRange('imageZoom',Math.round(pic.zoom*100));
  }
  if(resolution===-1&&state.items.length)$('pixels').textContent=targetSize().join(' × ')+' px';
}
function continuous(id,write){
  let before=null;
  const el=$(id);
  el.addEventListener('input',()=>{
    if(!before){before=copy(state);remember(before)}
    write(el.value);syncSettings();drawSoon();
  });
  for(const e of ['change','blur','pointercancel'])el.addEventListener(e,()=>{before=null});
}
continuous('blend',v=>{state.blend=+v;if(+v)state.prevBlend=+v});
continuous('bend',v=>{if(state.tree?.profile)state.tree.bend=+v});
continuous('wmSize',v=>currentWM().size=+v);
continuous('wmColor',v=>state.mark.color=v);
continuous('wmAlpha',v=>currentWM().alpha=+v);
continuous('wmText',v=>state.mark.text=v);
continuous('imageZoom',v=>setPhotoZoom(+v/100));
$('blendToggle').onclick=()=>change(()=>state.blend=state.blend?0:state.prevBlend);
for(const button of $('blendModes').children)button.onclick=()=>change(()=>{
  state.blendMode=button.dataset.mode;
  if(!state.blend)state.blend=state.prevBlend;
});
$('textMode').onclick=()=>{wmType='mark';syncSettings()};
$('imageMode').onclick=()=>{wmType='logo';syncSettings()};
$('wmToggle').onclick=()=>{
  if(wmType==='logo'&&!state.logo.key){pickLogo();return}
  change(()=>{
    const wm=currentWM();
    if(wmType==='mark'&&!wm.on&&state.logo.on&&wm.x===state.logo.x&&wm.y===state.logo.y)wm.x=wm.x>.5?0:1;
    wm.on=!wm.on;
  });
};
$('chooseLogo').onclick=$('changeLogo').onclick=pickLogo;
$('removeLogo').onclick=()=>change(()=>state.logo=initial().logo);
$('logoFile').onchange=()=>readLogo($('logoFile').files[0]);
['左上','上方','右上','左侧','居中','右侧','左下','下方','右下'].forEach((name,i)=>{
  const b=document.createElement('button');b.textContent=name;
  b.onclick=()=>change(()=>{currentWM().x=i%3/2;currentWM().y=Math.floor(i/3)/2});$('positions').append(b);
});
function photoLabels(){
  const rows=state.items.map(node=>{
    const a=assets.get(node.key);return {node,name:a.name,filename:a.name,thumb:a.thumb};
  });
  const doc=state;
  annotations.mount({
    holder:$('label'),rows,index:selected,
    ready:()=>!loading&&!saving&&!gesture&&state===doc&&tab==='label'&&!document.body.classList.contains('studioMode'),
    choose:selectPhoto,undo:redo=>step(!redo),refresh:updateSelection,redraw:drawSoon,
    commit(changes,merge){
      if(!merge)remember();
      for(const [row,label] of changes)row.node.label=label;
      drawSoon();
    }
  });
}
function setTab(target){
  if(target!==tab)document.querySelector('.scroll').scrollTop=0;
  tab=target;swapping=false;updateSelection();
}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
function updateSelection(){
  document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-pressed',b.dataset.tab===tab)});
  document.querySelectorAll('.pane').forEach(p=>p.hidden=p.id!==tab);
  const n=state.items.length;
  $('noPhoto').hidden=!!n;$('selectedTools').hidden=!n;
  $('swap').disabled=n<2;$('swap').classList.toggle('active',swapping);
  if(n){
    const pic=state.items[selected],a=assets.get(pic.key);
    $('selImg').src=a.thumb;$('selName').textContent=a.name;$('selSize').textContent=a.w+' × '+a.h+' px';
    $('selImg').style.transform=thumbTransform(pic);
    $('which').textContent=(selected+1)+' / '+n;
    document.querySelectorAll('.thumb').forEach((btn,i)=>{
      btn.classList.toggle('active',(tab==='photo'||tab==='label')&&selected===i);
      if((tab==='photo'||tab==='label')&&selected===i)btn.scrollIntoView({block:'nearest',inline:'nearest'});
    });
  }
  if(tab==='label')photoLabels();
  $('prompt').hidden=!swapping&&n!==1;
  $('prompt').textContent=swapping?'点选另一张照片进行交换，按 Esc 取消':'再添加至少 1 张照片即可拼图';
  syncSettings();drawSoon();
}
function swapPics(i,j){
  if(!state.items[i]||!state.items[j])return;
  swapping=false;change(()=>{[state.items[i],state.items[j]]=[state.items[j],state.items[i]];selected=j});
}
function selectPhoto(i){
  if(swapping){swapPics(selected,i);return}
  selected=i;setTab(tab==='label'?'label':'photo');
}
$('swap').onclick=()=>{swapping=!swapping;updateSelection()};
function removePhoto(index){
  if(loading||saving||gesture||!state.items[index])return;
  change(()=>{
    state.items.splice(index,1);
    if(index<selected)selected--;
    resetLayout();
    if(!state.items.length){state.demo=false;tab='layout'}
  });
  say('已删除第 '+(index+1)+' 张照片，可撤销',1700);
}
$('remove').onclick=()=>removePhoto(selected);
$('resetPic').onclick=()=>change(()=>{const p=state.items[selected];state.items[selected]={...p,...newPic(p.key,p.fit)}});
for(const btn of $('photoFlips').children)btn.onclick=()=>change(()=>{
  const pic=state.items[selected];
  if(pic)pic[btn.id]=!pic[btn.id];
});
for(const btn of $('photoFits').children)btn.onclick=()=>change(()=>{
  state.items[selected]=refit(state.items[selected],btn.dataset.fit);
});
$('fitAll').onclick=()=>change(()=>{
  const fit=fitMode(state.items[selected],{contour:state.tree?.profile});
  state.items=state.items.map(p=>refit(p,fit));
  say('已应用到全部照片，保留各自的翻转方向');
});
$('saveOriginal').onclick=()=>{
  const file=assets.get(state.items[selected].key).file;
  downloadFile(file,file.name);say('已提交原文件下载，未添加水印或重新编码');
};
$('clear').onclick=()=>{change(()=>{state=initial();tab='layout';selected=0;zoom=100;swapping=false});say('已清空画布，可撤销')};
function film(){
  const n=state.items.length;
  $('count').textContent=n+' / 16';$('filmTitle').textContent=state.demo?'示例照片':'我的照片';
  $('import').querySelector('span').textContent=n&&!state.demo?'添加照片':'导入照片';
  $('import').title=state.demo?'用自己的照片替换全部示例':'添加照片';
  $('clear').disabled=!n;$('export').disabled=n<2;$('preview').disabled=n<2;
  const root=$('thumbs'),left=root.scrollLeft;root.replaceChildren();
  state.items.forEach((pic,i)=>{
    const item=document.createElement('div'),btn=document.createElement('button'),a=assets.get(pic.key);
    item.className='thumb';btn.className='thumbPhoto';btn.title=a.name+' · 点选编辑，拖动交换';
    btn.innerHTML='<img alt="照片 '+(i+1)+'" draggable="false"><b>'+(i+1)+'</b>';btn.firstChild.src=a.thumb;
    btn.firstChild.style.transform=thumbTransform(pic);
    btn.onclick=()=>selectPhoto(i);btn.draggable=true;
    const del=document.createElement('button');
    del.className='thumbClose';del.innerHTML=icon('X');del.title='删除第 '+(i+1)+' 张照片';
    del.setAttribute('aria-label',del.title);del.onclick=()=>removePhoto(i);
    btn.ondragstart=e=>{
      if(gesture||loading||saving||n<2){e.preventDefault();return}
      thumbDrag=i;e.dataTransfer.setData('text/photo-index',String(i));e.dataTransfer.effectAllowed='move';
    };
    btn.ondragover=e=>{
      if(thumbDrag===null||thumbDrag===i)return;
      e.preventDefault();e.dataTransfer.dropEffect='move';item.classList.add('dropTarget');
    };
    btn.ondragleave=()=>item.classList.remove('dropTarget');
    btn.ondrop=e=>dropThumb(e,i);
    btn.ondragend=finishThumbDrag;
    item.append(btn,del);root.append(item);
  });
  if(n<16){
    const b=document.createElement('button');b.id='add';b.title=state.demo?'导入照片并替换示例':'添加照片';b.innerHTML=icon('Plus');b.onclick=()=>pick();root.append(b);
  }
  root.scrollLeft=left;
}
$('thumbs').addEventListener('wheel',e=>{
  const root=$('thumbs');
  if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&root.scrollWidth>root.clientWidth){
    e.preventDefault();root.scrollLeft+=e.deltaY;
  }
},{passive:false});
function refresh(){
  historyButtons();matchRatio();fillPatterns();film();updateSelection();
  $('sheet').hidden=!state.items.length;$('empty').hidden=!!state.items.length;
  $('pixels').textContent=state.items.length?targetSize().join(' × ')+' px':'';
  $('scale').textContent=zoom+'%';
  $('minus').disabled=!state.items.length||zoom<=25;$('plus').disabled=!state.items.length||zoom>=300;
  if(!loading)releaseUnused();
}
function place(el,x,y,w,h){
  const s=el.style;
  s.left=x/canvas.width*100+'%';s.top=y/canvas.height*100+'%';
  if(w!==undefined){s.width=w/canvas.width*100+'%';s.height=h/canvas.height*100+'%'}
}
function drawSoon(){
  if(!renderJob)renderJob=requestAnimationFrame(()=>{renderJob=0;draw()});
}
function draw(){
  if(document.body.classList.contains('studioMode'))return;
  if(!state.items.length){frame=null;return}
  const css=getComputedStyle(view);
  const aw=view.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
  const ah=view.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
  const R=ratio(),sw=Math.max(2,Math.min(aw,ah*R)*zoom/100),sh=sw/R;
  const dpr=Math.min(Math.max(1.5,devicePixelRatio),2400/Math.max(sw,sh));
  $('sheet').style.width=sw+'px';$('sheet').style.height=sh+'px';
  frame=render(canvas,Math.max(1,Math.round(sw*dpr)),Math.max(1,Math.round(sh*dpr)));
  drawOverlay();
}
function drawOverlay(){
  layer.replaceChildren();
  if(!frame)return;
  if(tab==='photo'||tab==='label'||swapTarget!==null){
    const s=document.createElement('div'),c=frame.cells[swapTarget??selected];
    if(c.contour){
      const path=outline(c);
      s.className='outline';
      s.innerHTML='<svg width="100%" height="100%" viewBox="0 0 '+canvas.width+' '+canvas.height+'" preserveAspectRatio="none">'+
        '<path fill="none" stroke="white" vector-effect="non-scaling-stroke" stroke-width="5" d="'+path+'"/>'+
        '<path fill="none" stroke="var(--accent)" vector-effect="non-scaling-stroke" stroke-width="2.5" d="'+path+'"/></svg>';
    }else{s.className='selection';place(s,c.x,c.y,c.w,c.h)}
    if(swapTarget!==null)s.classList.add('swapTarget');
    layer.append(s);
  }
  if(swapTarget!==null)return;
  if(tab==='layout')frame.bars.forEach((b,i)=>{
    const el=document.createElement('div');
    el.className='grip '+b.axis+(gesture?.bar===i?' current':'');el.dataset.bar=i;el.title='拖动调整格子大小';
    if(b.angle)el.style.transform='translate(-50%,-50%) rotate('+(b.angle+(b.axis==='x'?0:Math.PI/2))+'rad)';
    place(el,b.x,b.y);layer.append(el);
  });
}
new ResizeObserver(drawSoon).observe(view);
function viewZoom(percent){
  zoom=clamp(percent,25,300);$('scale').textContent=zoom+'%';
  $('minus').disabled=zoom<=25;$('plus').disabled=zoom>=300;
  draw();view.scrollLeft=(view.scrollWidth-view.clientWidth)/2;view.scrollTop=(view.scrollHeight-view.clientHeight)/2;
}
$('minus').onclick=()=>viewZoom(zoom-25);$('plus').onclick=()=>viewZoom(zoom+25);
$('scale').onclick=$('fit').onclick=()=>viewZoom(100);
function pos(e){
  const b=canvas.getBoundingClientRect();
  return {x:(e.clientX-b.left)/b.width*canvas.width,y:(e.clientY-b.top)/b.height*canvas.height};
}
function hitCell(p){return frame.cells.find(c=>inside(c,p))}
function dropCell(e,p=pos(e)){
  const b=view.getBoundingClientRect();
  if(!frame||e.clientX<b.left||e.clientX>=b.right||e.clientY<b.top||e.clientY>=b.bottom)return null;
  return hitCell(p)?.i??null;
}
function showSwap(from,to,e){
  if(to===from)to=null;
  const hint=$('swapHint');
  if(swapTarget!==to){
    swapTarget=to;hint.hidden=to===null;
    if(to!==null){
      for(const [id,index] of [['swapFrom',from],['swapTo',to]]){
        const pic=state.items[index];
        $(id).src=assets.get(pic.key).thumb;
        $(id).style.transform=thumbTransform(pic);
        $(id).alt='照片 '+(index+1);
      }
    }
    drawOverlay();
  }
  if(to===null)return;
  const shift=e.pointerType==='touch'?100:69;
  hint.style.left=clamp(e.clientX,90,innerWidth-90)+'px';
  hint.style.top=(e.clientY>shift?e.clientY-shift:e.clientY+23)+'px';
}
function finishThumbDrag(){
  if(thumbDrag===null)return;
  thumbDrag=null;showSwap(null,null);
  document.querySelectorAll('.thumb.dropTarget').forEach(el=>el.classList.remove('dropTarget'));
}
function dropThumb(e,to){
  if(thumbDrag===null)return;
  e.preventDefault();
  const from=thumbDrag;
  finishThumbDrag();
  if(to!==null&&to!==from)swapPics(from,to);
}
layer.ondragover=e=>{
  if(thumbDrag===null)return;
  e.preventDefault();
  const to=dropCell(e);
  e.dataTransfer.dropEffect=to===null||to===thumbDrag?'none':'move';
  showSwap(thumbDrag,to,e);
};
layer.ondragleave=e=>{
  if(thumbDrag!==null&&!layer.contains(e.relatedTarget))showSwap(null,null);
};
layer.ondrop=e=>{if(thumbDrag!==null)dropThumb(e,dropCell(e))};
function hitMark(p){
  const margin=6*canvas.width/canvas.clientWidth;
  return (wmType==='logo'?['logo','mark']:['mark','logo']).find(type=>{
    const m=frame[type];
    return m&&p.x>=m.x-margin&&p.x<=m.x+m.w+margin&&p.y>=m.y-margin&&p.y<=m.y+m.h+margin;
  });
}
function setPhotoZoom(value){
  const it=state.items[selected];if(!it||!frame)return;
  it.zoom=clamp(value,1,5);
  const c=crop(it,frame.cells[selected]);it.cx=c.cx;it.cy=c.cy;
}
layer.onpointerdown=e=>{
  if(gesture||loading||saving||e.button!==0||!frame)return;
  const p=pos(e),c=hitCell(p),id=e.target.dataset.bar;
  if(tab==='label'){if(c){e.preventDefault();selectPhoto(c.i)}return}
  const g={id:e.pointerId,p,before:copy(state)},watermark=hitMark(p);
  if(id!==undefined){
    const bar=frame.bars[+id];g.bar=+id;g.type='bar';g.b=bar;g.sizes=bar.node.sizes.slice();
  }else if(!swapping&&watermark){
    wmType=watermark;g.type='mark';g.which=watermark;g.m=frame[watermark];setTab('mark');
  }else if(c){
    if(swapping){swapPics(selected,c.i);return}
    g.type='pan';g.c=c;g.crop=crop(state.items[c.i],c);
    g.startX=e.clientX;g.startY=e.clientY;
    selected=c.i;setTab('photo');
  }else return;
  e.preventDefault();gesture=g;layer.setPointerCapture(e.pointerId);
};
function dragPhoto(g,e,p){
  // Ignore tiny movements when tapping close to a seam. A cross-cell drag
  // swaps the original crop, never the transient pan on the way out.
  if(!g.moved&&Math.hypot(e.clientX-g.startX,e.clientY-g.startY)<(e.pointerType==='touch'?7:4))return;
  g.moved=true;
  const from=g.c.i,to=dropCell(e,p),it=state.items[from];
  if(to!==null&&to!==from)g.crossed=true;
  if(g.crossed||to===null){
    const saved=g.before.items[from];
    if(it.cx!==saved.cx||it.cy!==saved.cy){it.cx=saved.cx;it.cy=saved.cy;drawSoon()}
    showSwap(from,to,e);
    return;
  }
  const c=g.crop;
  it.cx=clamp(c.cx-c.panX*(p.x-g.p.x)/c.w,c.mx,1-c.mx);
  it.cy=clamp(c.cy-c.panY*(p.y-g.p.y)/c.h,c.my,1-c.my);
  drawSoon();
}
layer.onpointermove=e=>{
  const g=gesture;if(!g||g.id!==e.pointerId)return;
  const p=pos(e),dx=p.x-g.p.x,dy=p.y-g.p.y;
  if(g.type==='bar'){
    const {node,span,axis,i}=g.b;
    const min=Math.min(.09,.45/node.kids.length);
    const d=clamp((axis==='x'?dx:dy)/span,min-g.sizes[i],g.sizes[i+1]-min);
    node.sizes[i]=g.sizes[i]+d;node.sizes[i+1]=g.sizes[i+1]-d;
    if(d!==0)state.aspect='fixed';
  }else if(g.type==='mark'){
    const {dx:mx,dy:my}=g.m;
    state[g.which].x=clamp(g.before[g.which].x+dx/Math.max(1,mx),0,1);
    state[g.which].y=clamp(g.before[g.which].y+dy/Math.max(1,my),0,1);
    syncSettings();
  }else return dragPhoto(g,e,p);
  drawSoon();
};
function cancelGesture(){
  if(!gesture)return;
  const g=gesture;gesture=null;
  state=g.before;showSwap(null,null);
  if(layer.hasPointerCapture(g.id))layer.releasePointerCapture(g.id);
  syncSettings();drawSoon();
}
function endGesture(e){
  if(!gesture||gesture.id!==e.pointerId)return;
  if(e.type!=='pointerup')return cancelGesture();
  const g=gesture,before=g.before;
  if(g.type==='pan')dragPhoto(g,e,pos(e));
  gesture=null;
  if(g.type==='pan'&&swapTarget!==null){
    const to=swapTarget;
    showSwap(null,null);
    swapPics(g.c.i,to);
    return;
  }
  if(JSON.stringify(before)!==JSON.stringify(state)){remember(before);fillPatterns();matchRatio();syncSettings()}
  drawSoon();
}
layer.onlostpointercapture=layer.onpointerup=layer.onpointercancel=endGesture;
window.addEventListener('blur',cancelGesture);
let lastWheel=0;
layer.addEventListener('wheel',e=>{
  if(!frame||tab!=='photo'||swapping||loading||gesture||thumbDrag!==null||e.ctrlKey)return;
  const cell=hitCell(pos(e));if(!cell||cell.i!==selected)return;
  e.preventDefault();
  if(Date.now()-lastWheel>350)remember();lastWheel=Date.now();
  setPhotoZoom(Math.round(state.items[selected].zoom*100-e.deltaY*.23)/100);
  syncSettings();drawSoon();
},{passive:false});
async function decode(blob){
  if(window.createImageBitmap){
    try{return await createImageBitmap(blob)}catch{}
  }
  const img=new Image(),url=URL.createObjectURL(blob);
  try{img.src=url;await img.decode();return img}finally{URL.revokeObjectURL(url)}
}
async function prepare(file,focus){
  const original=await decode(file),w=original.width,h=original.height;
  if(!w||!h)throw Error('无法读取照片');
  const fit=(max)=>{
    const ratio=Math.min(1,max/Math.max(w,h)),c=document.createElement('canvas');
    const g=resizeCanvas(c,Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)));
    g.imageSmoothingQuality='high';g.drawImage(original,0,0,c.width,c.height);return c;
  };
  const thumb=fit(200).toDataURL('image/png'),preview=fit(1536);
  original.close?.();
  const key=++keyCount;
  assets.set(key,{name:file.name,w,h,file,thumb,preview,focus});
  return newPic(key,focus?'cover':null);
}
function supported(file){
  return /\.(png|jpe?g|webp)$/i.test(file.name)||/^image\/(jpeg|png|webp)$/.test(file.type);
}
function pickLogo(){
  if(loading||saving)return;
  $('logoFile').value='';$('logoFile').click();
}
async function readLogo(file){
  if(!file||loading||saving||gesture)return;
  if(!supported(file)){say('水印支持 PNG、JPG 和 WebP 格式');return}
  loading=true;historyButtons();document.querySelector('main').inert=true;
  try{
    const pic=await prepare(file);
    remember();
    const logo=state.logo;
    if(!logo.key&&state.mark.on&&state.mark.x===logo.x&&state.mark.y===logo.y)logo.x=0;
    logo.key=pic.key;logo.on=true;wmType='logo';tab='mark';
  }catch{say('水印图片读取失败，原有设置已保留')}
  finally{loading=false;document.querySelector('main').inert=false;refresh()}
}
function pick(slot=null){
  if(loading||saving)return;
  replaceSlot=slot;
  $('file').multiple=slot===null;$('file').value='';$('file').click();
}
$('start').onclick=$('import').onclick=()=>pick();$('replace').onclick=()=>pick(selected);
$('file').onchange=()=>loadFiles([...$('file').files],replaceSlot);
async function loadFiles(files,slot=null,demo=false){
  if(!files.length||loading||saving||gesture)return;
  const replaceAll=slot===null&&(demo||state.demo);
  const old=replaceAll?0:state.items.length;
  if(slot===null&&files.length+old>16){
    say(old===16?'已达到 16 张上限，请先移除照片或使用“替换”':'一张拼图最多 16 张照片，本次最多可选 '+(16-old)+' 张');
    return;
  }
  loading=true;historyButtons();
  document.querySelector('main').inert=true;
  const ready=[];let bad=0;
  try{
    for(const [index,f] of files.entries()){
      if(!demo)say('正在读取照片 '+(ready.length+bad+1)+' / '+files.length,30000);
      if(!supported(f)){bad++;continue}
      try{
        const pic=await prepare(f,demo?demoFocus[index]:undefined);
        ready.push(pic);
      }catch{bad++}
      if(slot!==null)break;
    }
    $('notice').hidden=true;
    if(!ready.length){say('照片读取失败，请选择有效的 JPG、PNG 或 WebP 文件');return}
    if(!demo||state.items.length)remember();
    if(slot!==null){
      ready[0].fit=state.items[slot].fit;
      state.items[slot]=ready[0];selected=slot;
    }else{
      if(replaceAll)state.items=[];
      if(!demo&&state.aspect==='initial'&&state.pattern<6)state.aspect='auto';
      state.items.push(...ready);resetLayout(demo);
      if(!old){tab='layout';selected=0;zoom=100}
    }
    state.demo=demo;
    if(bad)say('已跳过 '+bad+' 张无法读取的照片');
  }finally{
    loading=false;document.querySelector('main').inert=false;refresh();
    if(old&&slot===null)$('thumbs').scrollLeft=$('thumbs').scrollWidth;
  }
}
function demoFiles(){
  const data=JSON.parse($('samples').textContent);
  return data.map(({name,data})=>new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name,{type:'image/jpeg'}));
}
$('loadDemo').onclick=()=>loadFiles(demoFiles(),null,true);
window.addEventListener('dragover',e=>{
  if(document.body.classList.contains('studioMode'))return;
  if(!e.dataTransfer.types.includes('Files'))return;
  e.preventDefault();
  $('drop').firstElementChild.textContent=e.target.closest('#logoPanel')?'松开以添加图片水印':'松开以导入照片';
  if(!document.querySelector('dialog[open]'))$('drop').hidden=false;
});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true});
window.addEventListener('drop',e=>{
  if(document.body.classList.contains('studioMode'))return;
  if(!e.dataTransfer.types.includes('Files'))return;
  e.preventDefault();$('drop').hidden=true;
  if(document.querySelector('dialog[open]'))return;
  if(e.target.closest('#logoPanel'))readLogo(e.dataTransfer.files[0]);
  else loadFiles([...e.dataTransfer.files]);
});
window.addEventListener('paste',e=>{
  if(document.body.classList.contains('studioMode'))return;
  if(e.target.isContentEditable||e.target.matches('input,textarea,select')||document.querySelector('dialog[open]'))return;
  const list=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));
  if(list.length){e.preventDefault();if(tab==='mark'&&wmType==='logo')readLogo(list[0]);else loadFiles(list)}
});
$('name').onblur=()=>{$('name').value=$('name').value.trim()||'未命名拼图'};
$('name').onkeydown=e=>{if(e.key==='Enter')$('name').blur()};
function showPreview(id,limit){
  const r=ratio();
  render($(id),Math.round(limit*Math.min(1,r)),Math.round(limit*Math.min(1,1/r)));
}
$('preview').onclick=()=>{if(!loading){showPreview('largeCanvas',Math.min(2600,Math.round(Math.max(innerWidth,innerHeight)*devicePixelRatio)));$('large').showModal()}};
$('large').onclick=()=>$('large').close();
$('large').onclose=()=>{$('largeCanvas').width=1};
$('help').onclick=()=>$('helpDialog').showModal();
document.querySelectorAll('dialog:not(.sDialog)').forEach(d=>{
  const close=()=>{if(!saving)d.close()};
  d.querySelector('.close').onclick=close;
  d.addEventListener('cancel',e=>{if(saving)e.preventDefault()});
  d.addEventListener('click',e=>{
    if(e.target!==d)return;
    const rect=d.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)close();
  });
});
function showWarning(text){
  $('warning').textContent=text;$('warning').hidden=!text;
}
// JPEG decoders commonly cap each side at 65500. PNG has 31-bit dimensions;
// keep enough space for at least one group of rows in the transfer buffer.
function exportLimits(){
  return format==='JPG'?[65500,65500]:[Math.floor(stripBudget()/8),0x7fffffff];
}
function validateExport(){
  const w=+$('outW').value,h=+$('outH').value;
  const [maxW,maxH]=exportLimits();
  const tooLarge=w>maxW||h>maxH;
  $('useLimit').hidden=!tooLarge;
  const invalid=![w,h].every(Number.isInteger)||tooLarge||Math.min(w,h)<16;
  $('save').disabled=invalid;
  $('stripHint').hidden=invalid||!needsStrips(w,h);
  if(invalid){
    showWarning(!tooLarge?'宽度和高度需为至少 16 像素的整数。':format==='JPG'?
      'JPG 单边最多支持 65500 像素。可以切换为 PNG 保留尺寸，或等比缩小。':
      '当前尺寸超出 PNG 分块编码范围，请等比缩小后再试。');
    return false;
  }
  const boxes=geometry(state.tree,w,h).cells;
  if(boxes.some(c=>c.w<1||c.h<1)){
    $('save').disabled=true;showWarning('尺寸太小，部分格子不足一个像素。请增大成图尺寸。');return false;
  }
  const risk=boxes.filter(c=>crop(state.items[c.i],c).scale>1.001).map(c=>c.i+1);
  const note=frame?annotations.overlapNote(frame.cells.map(c=>c.caption),[frame.logo,frame.mark]):'';
  showWarning([note,risk.length?'第 '+risk.join('、')+' 张照片放大后可能偏模糊，仍可保存。':''].filter(Boolean).join(' '));
  return true;
}
function spec(){
  const [w,h]=targetSize();
  $('nativeNote').hidden=resolution!==-1;
  $('outW').value=w;$('outH').value=h;$('pixels').textContent=w+' × '+h+' px';
  Array.from($('formats').children).forEach(b=>b.classList.toggle('active',b.textContent===format));
  Array.from($('presets').children).forEach(b=>b.classList.toggle('active',+b.dataset.long===resolution));
  validateExport();
}
let pendingSizeField=null;
function commitDimensions(){
  const id=pendingSizeField;
  if(!id)return;
  resolution=0;customLong=Math.max(+$('outW').value,+$('outH').value);
  customValue=+$(id).value;customBase=id==='outW'?'w':'h';customRatioOfOutput=ratio();
  $('pixels').textContent=targetSize().join(' × ')+' px';
  pendingSizeField=null;
}
$('formats').onclick=e=>{
  if(e.target.tagName!=='BUTTON'||saving)return;
  format=e.target.textContent;
  Array.from($('formats').children).forEach(b=>b.classList.toggle('active',b.textContent===format));
  if(validateExport())commitDimensions();
};
$('presets').onclick=e=>{
  if(e.target.tagName!=='BUTTON'||saving)return;
  pendingSizeField=null;
  if(resolution&&+e.target.dataset.long===0){customLong=Math.max(...targetSize());customRatioOfOutput=0}
  resolution=+e.target.dataset.long;spec();
  if(!resolution)$('outW').select();
};
$('useLimit').onclick=()=>{
  pendingSizeField=null;
  const r=ratio(),[mw,mh]=exportLimits();
  resolution=0;customLong=Math.floor(r>=1?Math.min(mw,mh*r):Math.min(mh,mw/r));
  customRatioOfOutput=0;spec();
};
for(const id of ['outW','outH'])$(id).oninput=()=>{
  pendingSizeField=id;
  $('nativeNote').hidden=true;
  const width=id==='outW',v=+$(id).value;
  $(width?'outH':'outW').value=v>0?Math.round(v*(width?1/ratio():ratio())):'';
  Array.from($('presets').children).forEach(b=>b.classList.toggle('active',b.dataset.long==='0'));
  if(validateExport())commitDimensions();
};
$('export').onclick=()=>{
  if(loading||state.items.length<2)return;
  pendingSizeField=null;
  spec();showPreview('outThumb',800);$('output').showModal();
};
function downloadFile(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),300000);
}
let activeSave=null;
$('cancelSave').onclick=()=>activeSave?.abort();
async function smallExport(w,h,signal,progress){
  const dest=exportCanvas();
  try{
    const f=beginRender(dest,w,h);
    for(const c of f.cells){
      abortIfNeeded(signal);
      const image=await decode(assets.get(state.items[c.i].key).file);
      try{paintCell(f,c,image,'high')}finally{image.close?.()}
      progress(.85*(c.i+1)/f.cells.length);
    }
    abortIfNeeded(signal);
    const logo=state.logo.on&&state.logo.key?await decode(assets.get(state.logo.key).file):null;
    try{finishRender(f,logo)}finally{logo?.close?.()}
    if(f.ctx.isContextLost?.())throw Error('画布内存不足');
    const blob=await new Promise(resolve=>dest.toBlob(resolve,format==='JPG'?'image/jpeg':'image/png',.96));
    if(!blob?.size)throw Error('无法生成图片');
    return blob;
  }finally{dest.width=dest.height=1}
}
$('save').onclick=async()=>{
  if(saving||!validateExport())return;
  const w=+$('outW').value,h=+$('outH').value;
  const box=$('output'),controller=activeSave=new AbortController();
  const {signal}=controller;
  const progress=fraction=>{
    const percent=Math.min(100,Math.floor(fraction*100));
    $('exportProgress').value=percent;
    $('exportProgressText').textContent='正在生成 '+format+'　'+percent+'%';
  };
  saving=true;box.classList.add('busy');$('exportStatus').hidden=false;progress(0);
  box.querySelectorAll('button,input').forEach(b=>b.disabled=b.id!=='cancelSave');
  try{
    let blob;
    if(needsStrips(w,h))blob=await largeExport(w,h,format,signal,progress);
    else{
      try{blob=await smallExport(w,h,signal,progress)}
      catch(error){
        abortIfNeeded(signal);
        blob=await largeExport(w,h,format,signal,progress);
      }
    }
    abortIfNeeded(signal);
    const filename=($('name').value.trim().replace(/[\\/:*?"<>|]/g,'-')||'未命名拼图')+'.'+format.toLowerCase();
    downloadFile(blob,filename);
    dirty=false;box.close();say('已生成 '+w+' × '+h+' 的 '+format+' 图片，请查看浏览器下载');
  }catch(err){
    if(signal.aborted)showWarning('已取消导出。当前拼图和尺寸已保留，可以继续保存。');
    else showWarning('导出未完成，编辑内容已保留。'+(err?.message||'请释放内存或减小尺寸后重试。'));
  }finally{
    activeSave=null;saving=false;box.classList.remove('busy');$('exportStatus').hidden=true;
    box.querySelectorAll('button,input').forEach(b=>b.disabled=false);
  }
};
document.addEventListener('keydown',e=>{
  if(document.body.classList.contains('studioMode'))return;
  if(document.querySelector('dialog[open]')||e.target.isContentEditable||e.target.matches('input:not([type=range]),textarea,select'))return;
  if(gesture){if(e.key==='Escape')cancelGesture();return}
  if(e.key==='Escape'){setTab('layout');return}
  if((e.metaKey||e.ctrlKey)&&['z','y'].includes(e.key.toLowerCase())){
    e.preventDefault();step(!e.shiftKey&&e.key.toLowerCase()==='z');
  }
});
window.addEventListener('beforeunload',event=>{
  if(saving||(dirty&&state.items.length&&!state.demo)){event.preventDefault();event.returnValue=''}
});
function demoStyle(){
  return location.hash==='#curves'?12:location.hash==='#diagonal'?6:0;
}
window.addEventListener('hashchange',()=>{
  if(state.demo&&!gesture&&!document.querySelector('dialog[open]')){
    setTab('layout');selectPattern(demoStyle());
  }
});
refresh();
state.pattern=demoStyle();
loadFiles(demoFiles(),null,true);
