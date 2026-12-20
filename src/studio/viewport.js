let fitK=1,spaceHeld=false,queued=0,paintError='',movingGroup=false,addingEdge=false;
// Keep preview compositing on the same Canvas2D path as export. A GPU to
// CPU switch midway through an A/B comparison can change rounded colours.
screen.getContext('2d',{willReadFrequently:true});
const unit=()=>fitK*scale;
function layout(){
  if(root.hidden)return;
  const w=board.clientWidth,h=board.clientHeight,margin=w<500?24:68;
  fitK=Math.max(.00001,Math.min(Math.max(1,w-margin)/D.w,Math.max(1,h-margin)/D.h));
  const wp=D.w*unit(),hp=D.h*unit();
  pan.x=clamp(pan.x,-(w+wp)*.47,(w+wp)*.47);pan.y=clamp(pan.y,-(h+hp)*.47,(h+hp)*.47);
  Object.assign(paper.style,{width:wp+'px',height:hp+'px',left:((w-wp)/2+pan.x)+'px',top:((h-hp)/2+pan.y)+'px'});
  $('sScale').textContent=Math.round(scale*100)+'%';
}
function resetView(){if(inspection){releaseInspection(false);showPanel()}scale=1;pan=pt(0,0);layout();refreshPaper()}
function zoomView(k,p=center()){
  const old=unit();scale=clamp(scale*k,.15,inspection?Math.max(64,scale*1.1):32);
  pan=plus(pan,mul(minus(p,center()),old-unit()));layout();refreshPaper();
}
function pointer(e){
  const b=paper.getBoundingClientRect();
  return pt((e.clientX-b.left)/unit(),(e.clientY-b.top)/unit());
}
const inBoard=p=>p.x>=0&&p.x<=D.w&&p.y>=0&&p.y<=D.h;
function locateLayer(p){
  const key=locate(p);
  for(const l of [...D.layers.filter(l=>!l.base),...D.layers.filter(l=>l.base)]){
    if(!visible(l)||locked(l)||l.opacity===0||l.region&&!key.startsWith(l.region))continue;
    const uv=toUnit(l,p);
    if(!isUnit(uv)||!l.cuts.every(e=>isInside(e,p)))continue;
    const hit=picStore.get(l.key)?.hit;
    if(hit&&hit.data[(Math.min(hit.h-1,Math.floor(uv.y*hit.h))*hit.w+Math.min(hit.w-1,Math.floor(uv.x*hit.w)))*4+3]<12)continue;
    if((l.mask||l.strokes.length)&&!maskHit(l,uv))continue;
    return l;
  }
}
function refreshPaper(){
  if(root.hidden||queued)return;
  queued=requestAnimationFrame(()=>{
    queued=0;if(root.hidden)return;
    const liveEdit=!!draw||!!edit;
    if(inspection&&(inspection.owner!==active()||inspection.asset!==picStore.get(active()?.key)))releaseInspection();
    const native=inspection?.src;
    const dpr=native?1:Math.min(devicePixelRatio,2),maxPixels=liveEdit?850000:3000000;
    const k=Math.min(unit()*dpr,Math.sqrt(maxPixels/(D.w*D.h)),4096/Math.max(D.w,D.h));
    const w=Math.max(1,Math.round(D.w*k)),h=Math.max(1,Math.round(D.h*k));
    // At high zoom use a window into the full-resolution image for inspecting details.
    const maxW=Math.max(1,Math.round(board.clientWidth*dpr)),maxH=Math.max(1,Math.round(board.clientHeight*dpr));
    const pixelK=native?unit():Math.min(unit()*dpr,Math.max(liveEdit?1:2,k),Math.sqrt(4e6/Math.max(1,board.clientWidth*board.clientHeight))*unit());
    const fullW=Math.max(1,native?D.w*pixelK:Math.round(D.w*pixelK)),fullH=Math.max(1,native?D.h*pixelK:Math.round(D.h*pixelK));
    const win=native||scale>1.3&&pixelK>k*1.12&&!liveEdit;
    const W=win?fullW:w,H=win?fullH:h;
    const tw=win?Math.min(Math.ceil(W),maxW+2):W,th=win?Math.min(Math.ceil(H),maxH+2):H;
    let ox=win?clamp(Math.round((W-tw)/2-pan.x*pixelK/unit()),0,Math.max(0,W-tw)):0,oy=win?clamp(Math.round((H-th)/2-pan.y*pixelK/unit()),0,Math.max(0,H-th)):0;
    if(native){
      // Match the exact pixel centres of the isolated PNG, even when the
      // layer has a fractional position or an odd number of source pixels.
      const l=active(),b=bounds(corners(l));
      const x=l.x*pixelK-Math.ceil(b.w*pixelK-1e-6)/2,y=l.y*pixelK-Math.ceil(b.h*pixelK-1e-6)/2;
      ox=x+Math.round(ox-x);oy=y+Math.round(oy-y);
    }
    Object.assign(screen.style,{width:tw/W*100+'%',height:th/H*100+'%',left:ox/W*100+'%',top:oy/H*100+'%'});
    let labelBox;
    const addCut=pending&&!pending.isSplit&&active();
    if(addCut)addCut.cuts.push(pending.e);
    try{
      const t=tileOf(screen,tw,th,ox,oy,W,H,{inspect:true,live:true,coarse:liveEdit});
      if(native)t.sources=new Map([[active().key,native]]);
      paintInspection(t);
      if(panel==='label')labelBox=t.labelPlans?.get(current());
      if(showGhost&&panel==='ai'&&active()&&picStore.has(active().key)&&!draftAI){
        t.g.globalAlpha=.22;blit(t.g,t,active(),picStore.get(active().key).preview);t.g.globalAlpha=1;
      }
      paintError='';
    }catch(error){if(paintError!==error.message){say(error.message);console.error(error);paintError=error.message}}
    finally{if(addCut)addCut.cuts.pop()}
    decorate(labelBox);
  });
}
function svgPath(path,close=false){
  return path.map((p,i)=>(i?'L':'M')+(p.x*unit()).toFixed(2)+' '+(p.y*unit()).toFixed(2)).join(' ')+(close?'Z':'');
}
function handle(p,k,r=5,color='#fb5a30',fill='#fff'){
  const x=p.x*unit(),y=p.y*unit();
  return `<g data-handle="${k}"><circle cx="${x}" cy="${y}" r="${r+6}" fill="transparent"/><circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${color}" stroke-width="1.8"/></g>`;
}
function svgEdge(e,highlight,key='',draft=false){
  const path=shape(e).path,c=highlight?'#f75c32':'#434956',sw=highlight?2:1.35;
  const p=svgPath(path),attr=draft?'':` data-edgehit="${esc(e.id)}"`;
  let str=`<g clip-path="url(#sClip${key})"><path d="${p}" stroke="white" stroke-width="${sw+2}" opacity=".87"/><path d="${p}" stroke="${c}" stroke-width="${sw}" stroke-dasharray="${highlight?'6 3':'4 4'}"/><path d="${p}" stroke="transparent" stroke-width="12" ${attr}/></g>`;
  if(highlight&&!e.locked){
    if(!closed(e)){
      const points=sample(e),mid=Math.floor((points.length-1)/2);
      const p=points[mid],q=points[mid+1],m=lerp(p,q,.5);
      const direction=mul(minus(q,p),1/(unit()*Math.max(.001,dist(p,q))));
      const v=mul(direction,6),n=mul(rot(direction,90),e.inv?-1:1);
      const arrow=[plus(plus(m,mul(n,6)),v),plus(m,mul(n,13)),minus(plus(m,mul(n,6)),v)];
      str+='<path d="'+svgPath(arrow,true)+'" fill="#fa5b32" stroke="#fff" stroke-width="1" pointer-events="none"/>';
    }
    if(e.kind==='curve'){
      for(const pair of [e.pts.slice(0,2),e.pts.slice(2)])str+=`<path d="${svgPath(pair)}" stroke="#323940" stroke-width="1.6" stroke-dasharray="4 2"/>`;
    }
    const n=e.pts.length;
    e.pts.forEach((v,i)=>{
      if(e.kind==='closed'&&n>30&&i%Math.ceil(n/30))return;
      const cp=e.kind==='curve'&&i>0&&i<n-1;
      str+=handle(v,'point'+i,cp?5:5.5,cp?'#3176da':c,cp?'#e4f2ff':'#fff');
    });
  }
  return str;
}
function regionClip(k){
  let clip=`<clipPath id="sClip${k}"><rect width="${D.w*unit()}" height="${D.h*unit()}"/></clipPath>`;
  if(!k||k==='r')return clip;
  const parent=k.slice(0,-1),e=D.splits[parent],flip=k.at(-1)==='b';
  if(!e)return clip;
  const d=svgPath(shape(e).poly,true)+(e.inv!==flip?svgPath([pt(0,0),pt(D.w,0),pt(D.w,D.h),pt(0,D.h)],true):'');
  return `<clipPath id="sClip${k}"><path clip-rule="evenodd" d="${d}"/></clipPath>`;
}
function clipped(s,key){
  for(let n=key.length;n>0;n--)s=`<g clip-path="url(#sClip${key.slice(0,n)})">${s}</g>`;
  return s;
}
function decorate(labelBox){
  const l=current(),w=D.w*unit(),h=D.h*unit();
  const empty=!D.layers.length&&!D.splits.r&&D.bg.type==='solid'&&D.bg.color==='#ffffff'&&D.bg.visible&&!D.text.on&&!D.logo.on;
  $('sWelcome').hidden=!empty||tool==='split'||panel==='edge'||draw||pending||focusBg||scale!==1;
  board.style.cursor=spaceHeld||tool==='pan'||draftAI?.hideMarks?'grab':aiTool||draftAI||['split','clip'].includes(tool)?'crosshair':l&&tool!=='move'?'move':'default';
  let s=`<defs>${regionClip('')}${[...Object.keys(D.splits),...leaves()].map(regionClip).join('')}</defs><g fill="none" stroke-linejoin="round" stroke-linecap="round">`;
  const isSplitting=tool==='split',d=draw?.type==='create'?draw:null;
  if(panel==='edge'&&isSplitting){
    s+=clipped(`<rect width="${w}" height="${h}" fill="#ff713c" opacity=".075"/>`,region);
    for(const [k,e] of Object.entries(D.splits))s+=clipped(svgEdge(e,!pending&&edgeId===e.id,k),k.slice(0,-1));
    for(const k of leaves()){
      const b=areaStats(k),x=(b.x+b.w/2)*unit(),y=(b.y+b.h/2)*unit();
      if(b.w*unit()>60&&b.h*unit()>35&&!D.layers.some(l=>l.base&&l.region===k&&l.key)&&!pending&&!draw){
        s+=`<text x="${x}" y="${y}" fill="#7d828a" font-size="12" text-anchor="middle" pointer-events="none">${areaName(k)}</text>`;
      }
    }
  }else if(active()&&panel==='edge'&&tool==='clip'){
    for(const e of l.cuts)s+=svgEdge(e,edgeId===e.id&&!pending&&!locked(l));
  }
  if(pending||d){const edge=(pending||d).e;s+=svgEdge(edge,true,'',!!d)}
  if(l&&visible(l)&&!locked(l)&&!aiTool&&!showGhost&&!pending&&!draftAI&&tool!=='pan'&&tool!=='split'&&panel!=='wm'&&panel!=='label'&&showBase==='scene'){
    const c=corners(l),path=svgPath(c,true);
    s+=`<path d="${path}" stroke="white" stroke-width="2.6"/><path d="${path}" stroke="${tool==='crop'?'#2168d9':'#f35c30'}" stroke-width="1.3" stroke-dasharray="${tool==='clip'?'4 4':'none'}"/>`;
    if(tool!=='clip'){
      const top=lerp(c[0],c[1],.5),turn=plus(top,mul(minus(top,l),25/(unit()*l.h/2)));
      s+=`<path d="${svgPath([top,turn])}" stroke="#f35c30" stroke-width="1.5"/>`+handle(turn,'turn',5.5);
      c.forEach((p,i)=>s+=handle(p,'corner'+i));
      if(tool==='crop')for(const e of l.cuts)s+=svgEdge(e,false,'',true);
    }
  }
  if(panel==='label'&&l&&!labelBox&&visible(l)&&(!focusBg||D.bg.visible)){
    const outline=svgPath(corners(l),true);
    s+=clipped('<g clip-path="url(#sClip)"><path d="'+outline+'" stroke="#fa5b32" stroke-width="1.5" fill="#fa5b32" fill-opacity=".08"/></g>',l.region);
  }
  if(panel==='wm'||labelBox){
    const m=labelBox||markBox(wmTab);
    if(m)s+='<rect x="'+(m.x*unit()-3)+'" y="'+(m.y*unit()-3)+'" width="'+(m.w*unit()+6)+'" height="'+(m.h*unit()+6)+'" stroke="#f55c32" stroke-width="1.3" stroke-dasharray="4 2" rx="3"/>';
  }
  if(draw?.type==='box'){
    const b=bounds([draw.start,draw.end]);
    s+=`<rect x="${b.x*unit()}" y="${b.y*unit()}" width="${b.w*unit()}" height="${b.h*unit()}" fill="#ed663529" stroke="#ed6635" stroke-dasharray="6 2" stroke-width="2"/>`;
  }
  if(draftAI)s+=selectionGraphic(draftAI);
  overlay.innerHTML=s+'</g>'+exchangeGraphic();
  const hint=$('sHint'),pendingBar=$('sPending');
  let message='';
  if(draftAI)message=promptHint(draftAI);
  else if(showGhost&&panel==='ai')message='正在叠显原片参考 · 仅供修边，不会导出';
  else if(pending)message=pending.isSplit?'将端点拉到边缘，确认后分区':'点选要保留的部分，可拖动端点调整';
  else if(aiTool)message=({point:'点一下目标，建议点在主体中央',box:'框住一只鸟或其他主体，尽量贴近轮廓',keep:'画笔保留 · 可切换底色检查',erase:'画笔擦除 · 可随时撤销'})[aiTool];
  else if(movingGroup&&l?.group)message='整组移动 · 点选单层退出';
  else if(addingEdge&&panel==='edge')message='拖出新边界，也可以从已有线开始';
  else if(isSplitting&&!D.splits.r)message='从画布一边拖到另一边，画第一条分割线';
  else if(tool==='clip'&&!l)message='点选要画边界的照片';
  else if(tool==='crop'&&l)message='调整取景 · 手绘边界保持固定';
  hint.hidden=!message||!!draw;hint.textContent=message;
  pendingBar.hidden=!pending&&!draftAI;
  if(!pendingBar.hidden){
    const html=pending?(pending.isSplit?btn('extend','延伸到边缘'):btn('invert','反选','FlipHorizontal2'))+btn('cancel','取消')+btn('confirm',pending.isSplit?'确认分割':'保留选中部分'):
      draftBar(draftAI);
    if(pendingBar.innerHTML!==html)pendingBar.innerHTML=html;
  }
}

function startPointer(ev){
  if(draw||activeTask||ev.target.closest('button,#sPending')||ev.button>1)return;
  const p=pointer(ev),target=ev.target,handle=target.closest('[data-handle]')?.dataset.handle,edgeHit=target.closest('[data-edgehit]')?.dataset.edgehit;
  const clicked=ev.pointerId;
  ev.preventDefault();flushField();
  function begin(type,extras={}){
    draw={type,clicked,start:p,client:pt(ev.clientX,ev.clientY),end:p,before:type.startsWith('ai')||type==='pan'?null:take(),...extras};
    board.setPointerCapture(clicked);
  }
  if(spaceHeld||tool==='pan'||ev.button===1){begin('pan',{pan:{...pan}});return}
  if(draftAI){startDraftPointer(draftAI,p,target,begin);return}
  if(inspection&&!aiTool){begin('pan',{pan:{...pan}});return}
  if((!addingEdge||pending)&&(handle?.startsWith('point')||edgeHit&&panel==='edge'&&(!pending||pending.e.id===edgeHit))){
    if(edgeHit&&!pending)edgeId=edgeHit;
    const e=currEdge(),key=pending?.isSplit?pending.key:findSplit(e?.id);
    if(!e)return;
    if(!e.locked&&(key||!locked(active())))begin('edge',{e,src:copy(e),i:handle?Number(handle.slice(5)):-1,key});
    showPanel();refreshPaper();return;
  }
  if(pending){
    if(inBoard(p)&&!pending.isSplit){if(!isInside(pending.e,p))pending.e.inv=!pending.e.inv;refreshPaper()}
    return;
  }
  if(panel==='label'){chooseAtLabel(p);return}
  if(panel==='wm'&&tool!=='pan'){
    const pad=8/unit();
    for(const which of [wmTab,wmTab==='text'?'logo':'text']){
      const m=markBox(which);if(!m)continue;
      if(p.x>=m.x-pad&&p.x<=m.x+m.w+pad&&p.y>=m.y-pad&&p.y<=m.y+m.h+pad){
        wmTab=which;begin('watermark',{which,m});showPanel();refreshPaper();return;
      }
    }
    return;
  }
  if(aiTool&&canSwapPhoto(active())&&inBoard(p)){
    if(aiTool==='point'){begin('aiTap',{mode:'first',pan:{...pan}});return}
    if(aiTool==='box'){begin('box');return}
    begin('brush');startBrush(p);refreshPaper();return;
  }
  let l=current();
  if(handle&&l&&!locked(l)){
    const i=Number(handle.slice(6)),anchor=handle==='turn'?null:corners(l)[(i+2)%4];
    begin(handle==='turn'?'turn':'scale',{l,src:copy(l),anchor,i});
    return;
  }
  if(!inBoard(p)){begin('pan',{pan:{...pan}});return}
  if(tool==='split'||tool==='clip'){
    const isSplit=tool==='split';
    if(!isSplit&&(!l||locked(l))){
      const hit=locateLayer(p);
      if(hit){pickLayer(hit.id);update(true)}else say('请先选中一张未锁定的图片');
      return;
    }
    const key=isSplit?locate(p):'';
    const start=isSplit?snapTo(p,key):p;
    const source=isSplit&&baseAt(key);
    if(source&&D.splits.r&&!addingEdge&&dist(p,snapTo(p,key,Infinity))*unit()>(ev.pointerType==='touch'?11:8)){
      if(!canSwapPhoto(source)){say(regionIssue(key));return}
      begin('region',{fromRegion:key});region=key;edgeId='';pickLayer(source.id);
      showPanel();layerUI();refreshPaper();return;
    }
    const e=newEdge(kind,start,start);if(kind==='closed')e.pts=[start];
    begin('create',{e,key,isSplit,start,raw:p});
    edgeId='';addingEdge=false;if(key)region=key;return;
  }
  if(focusBg&&D.bg.type==='photo'&&l&&!locked(l)){}
  else if(tool==='crop'&&l&&!l.base&&!locked(l)&&visible(l)){}
  else{
    // A previous crop selection must not swallow a drag begun in another area.
    const bottom=D.splits.r&&baseAt(locate(p));
    const hit=tool==='crop'&&l?.base&&bottom?bottom:locateLayer(p)||(canSwapPhoto(bottom)?bottom:null);
    if(hit?.base&&!canSwapPhoto(hit)){say(regionIssue(hit.region));return}
    if(!hit){
      pickLayer('');movingGroup=false;
      if(D.splits.r)region=locate(p);
      update();return;
    }
    if(!l?.group||hit.group!==l.group)movingGroup=false;
    l=hit;pickLayer(hit.id);
    if(l.base)tool='crop';
    if(panel!=='ai')panel='photo';
  }
  if(locked(l))return;
  const ls=(movingGroup&&l.group?peers(l):[l]).filter(x=>!locked(x)).map(x=>[x,copy(x)]);
  const fromRegion=l.base&&D.splits.r&&panel!=='ai'&&l.region===locate(p)&&!ev.altKey?l.region:'';
  begin('move',{l,ls,src:copy(l),fromRegion});
  showPanel();layerUI();refreshPaper();
}
function movePointer(ev){
  const p=pointer(ev);updateCursor(ev,p);
  if(!draw||draw.clicked!==ev.pointerId)return;
  const d=draw,l=d.l,src=d.src;
  d.end=p;
  const delta=minus(p,d.start);
  const threshold=d.fromRegion||d.type==='aiTap'||d.type==='aiMark'?(ev.pointerType==='touch'?7:4):2;
  if(!d.moved&&dist(d.client,pt(ev.clientX,ev.clientY))<threshold)return;
  d.moved=true;
  if(d.type.startsWith('ai')){moveDraftPointer(d,p,ev);return}
  if(regionDrag(d,p,ev))return;
  switch(d.type){
    case 'pan':pan=plus(d.pan,minus(pt(ev.clientX,ev.clientY),d.client));layout();break;
    case 'watermark':{
      const wm=D[d.which],orig=d.before.d[d.which];
      wm.x=clamp(orig.x+delta.x*100/Math.max(1,D.w-d.m.w),0,100);
      wm.y=clamp(orig.y+delta.y*100/Math.max(1,D.h-d.m.h),0,100);
      break;
    }
    case 'move':
      for(const [item,old] of d.ls){setPose(item,old,{...old,...plus(old,delta)},tool!=='crop');item.auto=false}
      break;
    case 'scale':{
      const k=clamp(dist(p,d.anchor)/Math.max(.001,dist(d.start,d.anchor)),Math.max(1/src.w,1/src.h),Math.max(1,1e6/Math.max(src.w,src.h)));
      setPose(l,src,{...src,...lerp(d.anchor,src,k),w:src.w*k,h:src.h*k},tool!=='crop');l.auto=false;break;
    }
    case 'turn':{
      let r=src.r+deg(Math.atan2(p.y-l.y,p.x-l.x)-Math.atan2(d.start.y-l.y,d.start.x-l.x));
      if(ev.shiftKey)r=Math.round(r/15)*15;
      setPose(l,src,{...src,r:((r+540)%360+360)%360-180},tool!=='crop');l.auto=false;break;
    }
    case 'create':{
      if(kind==='closed'){
        if(dist(p,d.e.pts.at(-1))*unit()>=4)d.e.pts.push(p);
      }else{
        let q=p;
        if(ev.shiftKey){const a=Math.round(Math.atan2(delta.y,delta.x)*4/Math.PI)*Math.PI/4;q=plus(d.start,pt(Math.cos(a)*len(delta),Math.sin(a)*len(delta)))}
        if(d.isSplit){
          const mid=lerp(d.start,q,.5);
          if(inBoard(mid))d.key=locate(mid);
          d.start=snapTo(d.raw,d.key);q=snapTo(q,d.key);region=d.key;
        }
        d.e.pts=newEdge(kind,d.start,q).pts;
      }
      break;
    }
    case 'edge':
      moveEdge(d.e,src,d.i,delta,d.key);
      if(d.key&&!pending){invalidate();updateFill()}
      break;
    case 'brush':continueBrush(p);break;
  }
  refreshPaper();
}
function finishPointer(ev){
  if(!draw||draw.clicked!==ev.pointerId)return;
  if(draw.type!=='pan')movePointer(ev);
  const d=draw;draw=null;
  if(board.hasPointerCapture(ev.pointerId))board.releasePointerCapture(ev.pointerId);
  if(d.type.startsWith('ai')){finishDraftPointer(d);return}
  if(d.fromRegion&&d.crossed){
    hoverRegion();
    if(!swapRegions(d.fromRegion,d.toRegion,d.before))update();
    return;
  }
  if(d.type==='create'){
    if(d.moved&&((kind==='closed'&&d.e.pts.length>3)||(kind!=='closed'&&dist(d.start,d.end)*unit()>5))){
      pending={e:d.e,key:d.key,isSplit:d.isSplit};
      if(!d.isSplit&&!closed(d.e)&&!isInside(d.e,current()))d.e.inv=true;
    }else if(d.isSplit)region=locate(d.start);
  }else if(d.type==='box'){
    if(d.moved)startAI('box',[d.start,d.end]);else say('请拖出一个选框');
  }else if(d.type==='edge'&&d.key&&!pending&&!leaves().every(k=>areaStats(k).n>=5)){
    say('此位置会挤掉一个区域，已恢复原分割线');revert(d.before);return;
  }else if(!pending&&d.type!=='pan'){mark(d.before)}
  update();
}
function cancelPointer(){
  hoverRegion();
  if(!draw)return;
  const d=draw;draw=null;
  if(board.hasPointerCapture(d.clicked))board.releasePointerCapture(d.clicked);
  if(d.type==='edge'&&pending)pending.e=d.src;
  else if(d.type==='pan'||d.type==='aiTap'){pan=d.pan;layout()}
  else if(d.type.startsWith('ai')){refreshPaper();return}
  else{D=d.before.d;invalidate();sel=d.before.sel;focusBg=d.before.focusBg;region=d.before.region;edgeId=d.before.edgeId}
  update();
}
function makeLine(index){
  if(tool==='clip'&&locked(active())){say('请选择未锁定的图片');return}
  const b=tool==='split'?areaStats(region):bounds(corners(active()));
  const p=index===1?pt(b.x+b.w*.5,b.y):pt(b.x,b.y+b.h*(index===0?.5:.35));
  const q=index===1?pt(p.x,b.y+b.h):pt(b.x+b.w,b.y+b.h*(index===0?.5:.65));
  pending={e:newEdge('line',p,q),key:tool==='split'?region:'',isSplit:tool==='split'};
  if(pending.isSplit)extendDraft(pending.e,region);
  edgeId='';addingEdge=false;update();
}
board.addEventListener('pointerdown',startPointer);
board.addEventListener('pointermove',movePointer);
board.addEventListener('pointerup',finishPointer);
board.addEventListener('pointercancel',cancelPointer);
board.addEventListener('lostpointercapture',ev=>{if(draw?.clicked===ev.pointerId)cancelPointer()});
board.addEventListener('pointerleave',()=>{$('sPointer').hidden=true});
board.addEventListener('wheel',ev=>{
  if(draw||activeTask)return;
  ev.preventDefault();zoomView(Math.exp(-clamp(ev.deltaY,-150,150)*.0025),pointer(ev));
},{passive:false});
new ResizeObserver(()=>{layout();refreshPaper()}).observe(board);

