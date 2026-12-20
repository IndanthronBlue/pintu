// Document units are canvas pixels. Only immutable source photos and alpha
// masks live outside the document, so undo never copies decoded bitmaps.
const studio=(()=>{
const root=$('studio'),board=$('sBoard'),paper=$('sPaper'),screen=$('sCanvas'),overlay=$('sOverlay');
const picStore=new Map(),maskStore=new Map(),repairStore=new Map(),past=[],next=[],actions={};
let serial=0;
function id(prefix='i'){return prefix+(++serial).toString(36)+'_'+Math.random().toString(36).slice(2,8)}
function project(){
  return {version:1,w:2400,h:1800,title:'未命名作品',layers:[],groups:{},splits:{},tray:[],
    bg:{type:'solid',color:'#ffffff',end:'#c2daf1',angle:90,locked:false,visible:true,blur:0,photo:null},
    text:{on:false,text:'© 我的影像',color:'#ffffff',size:4,alpha:80,x:96,y:94},
    logo:{on:false,key:null,size:18,alpha:85,x:5,y:94},
    out:{format:'PNG',scale:1,fill:'#ffffff'}};
}
let D=project(),space='template',templateName='',sel='',edgeId='',region='r',tool='move',panel='paper',kind='line',wmTab='text';
let scale=1,pan={x:0,y:0},edit=null,draw=null,pending=null,activeTask=null,changed=false;
let multi=false,chosen=new Set(),targetPick=null,dragItem=null,dragLayer=null,focusBg=false;
let draftAI=null,showBase='scene',aiTool='',brush={size:35,hard:70},aiNew=false,showGhost=false;
const pt=(x,y)=>({x,y}),plus=(a,b)=>pt(a.x+b.x,a.y+b.y),minus=(a,b)=>pt(a.x-b.x,a.y-b.y),mul=(p,k)=>pt(p.x*k,p.y*k);
const len=p=>Math.hypot(p.x,p.y),dist=(a,b)=>len(minus(a,b)),lerp=(a,b,t)=>plus(a,mul(minus(b,a),t));
const rad=d=>d*Math.PI/180,deg=r=>r*180/Math.PI,mirror=(b)=>b?-1:1;
function rot(p,r){const c=Math.cos(rad(r)),s=Math.sin(rad(r));return pt(c*p.x-s*p.y,s*p.x+c*p.y)}
const center=()=>pt(D.w/2,D.h/2),short=()=>Math.min(D.w,D.h),diag=()=>Math.hypot(D.w,D.h);
const box=()=>({x:0,y:0,w:D.w,h:D.h});
function bounds(points){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const p of points){x=Math.min(x,p.x);y=Math.min(y,p.y);r=Math.max(r,p.x);b=Math.max(b,p.y)}
  return {x,y,w:r-x,h:b-y};
}
function fromUnit(l,p){return plus(l,rot(pt((p.x-.5)*l.w*mirror(l.flipX),(p.y-.5)*l.h*mirror(l.flipY)),l.r))}
function toUnit(l,p){const q=rot(minus(p,l),-l.r);return pt(.5+q.x/l.w*mirror(l.flipX),.5+q.y/l.h*mirror(l.flipY))}
const isUnit=p=>p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;
const corners=l=>[pt(0,0),pt(1,0),pt(1,1),pt(0,1)].map(p=>fromUnit(l,p));
const layer=k=>D.layers.find(l=>l.id===k),current=()=>focusBg?D.bg.photo:layer(sel),active=()=>focusBg?null:layer(sel);
const groupOf=l=>l&&l.group&&D.groups[l.group];
const visible=l=>l&&l.visible!==false&&groupOf(l)?.visible!==false;
const locked=l=>!l||l===D.bg.photo?(!l||D.bg.locked):l.locked||!!groupOf(l)?.locked;
const peers=l=>l?.group?D.layers.filter(x=>x.group===l.group):l?[l]:[];
function layerOf(key){
  return {id:id('l'),name:picStore.get(key)?.name||'空白图层',key,x:D.w/2,y:D.h/2,w:D.w,h:D.h,r:0,flipX:false,flipY:false,
    visible:true,locked:false,opacity:100,group:'',region:'',base:false,auto:false,cuts:[],mask:'',strokes:[],
    detail:55,feather:0,grow:0,light:0,temp:0,fringe:0};
}
function pose(l){const {x,y,w,h,r,flipX,flipY}=l;return {x,y,w,h,r,flipX,flipY}}
function setPose(l,before,after,follow=true){
  if(follow&&before.w&&before.h){
    for(const [i,e] of l.cuts.entries()){
      const src=before.cuts?.[i]||e;
      e.pts=src.pts.map(p=>fromUnit(after,toUnit(before,p)));
      const parity=(before.flipX!==after.flipX)!==(before.flipY!==after.flipY);
      e.inv=parity&&!closed(e)?!src.inv:src.inv;
      const k=after.w/before.w;
      e.width=src.width*k;e.stroke=src.stroke*k;
    }
  }
  Object.assign(l,pose(after));
}
function place(l,b=box(),fit='contain',follow=true){
  const a=picStore.get(l.key),w=a?.w||l.w,h=a?.h||l.h;
  let k=fit==='cover'?Math.max(b.w/w,b.h/h):Math.min(b.w/w,b.h/h)*(fit==='inset'?.78:1);
  if(fit==='native')k=1;
  const after={...l,x:b.x+b.w/2,y:b.y+b.h/2,w:w*k,h:h*k,r:0};
  setPose(l,l,after,follow);
}
function pickLayer(k,background=false){
  sel=k;focusBg=background;
  if(!active()?.cuts.some(e=>e.id===edgeId)&&!findSplit(edgeId))edgeId='';
  if(active()?.region)region=active().region;
  if(!multi)chosen.clear();
  if(showBase!=='scene'&&!active())showBase='scene';
}
function take(){return {d:copy(D),sel,focusBg,edgeId,region}}
function mark(s){
  if(!s||JSON.stringify(s.d)===JSON.stringify(D))return;
  past.push(s);if(past.length>50)past.shift();
  next.length=0;changed=true;historyUI();collectAssets();
}
function transact(fn){flushField();const s=take();fn();mark(s);update()}
function revert(s){
  D=s.d;sel=s.sel;focusBg=s.focusBg;edgeId=s.edgeId;region=s.region;
  $('name').value=D.title;pending=null;multi=false;chosen.clear();clearAI();invalidate();update();
}
function undo(redo=false){
  if(activeTask)return;
  if(draw){cancelPointer();return}
  if(draftAI){draftUndo(redo);return}
  if(pending){cancelPending();return}
  flushField();const from=redo?next:past,to=redo?past:next;
  if(!from.length)return;
  to.push(take());changed=true;revert(from.pop());
}
function historyUI(){
  $('sUndo').disabled=!past.length&&!pending&&!draftAI&&!edit;
  $('sRedo').disabled=draftAI?!draftAI.forward.length:!next.length||!!pending;
}
function collectAssets(){
  // Keep the normal 50-step history for light edits. Repeated replacement
  // of large local results also has a byte budget, independent of step count.
  if(past.length>2&&repairBytes(repairStore.keys())>repairBudget*1.5){
    const keys=repairKeys(D);
    for(let i=past.length-1;i>=0;i--){
      for(const k of repairKeys(past[i].d))keys.add(k);
      if(i<past.length-2&&repairBytes(keys)>repairBudget*1.5){past.splice(0,i+1);break}
    }
  }
  const media=new Set(),masks=new Set(),repairs=new Set();
  for(const d of [D,...past.map(x=>x.d),...next.map(x=>x.d)]){
    for(const k of d.tray)media.add(k);
    media.add(d.bg.photo?.key);media.add(d.logo.key);
    for(const l of d.layers){media.add(l.key);masks.add(l.mask)}
    for(const key of repairKeys(d))repairs.add(key);
  }
  for(const [k,a] of picStore)if(!media.has(k)){releasePreview(a);picStore.delete(k)}
  for(const k of maskStore.keys())if(!masks.has(k)&&draftAI?.key!==k)maskStore.delete(k);
  for(const k of repairStore.keys())if(!repairs.has(k))repairStore.delete(k);
}
function switchSpace(value){
  if(activeTask||gesture)return;
  if(space===value){if(value!=='template')setPanel(value==='cut'?'ai':'paper');return}
  if(draw)cancelPointer();
  if(draftAI)cancelPending();
  if(panel==='ai')clearAI();
  flushField();
  if(space==='template'){templateName=$('name').value;$('name').value=D.title}
  if(value==='template')$('name').value=templateName;
  space=value;
  root.hidden=space==='template';
  document.body.classList.toggle('studioMode',!root.hidden);
  for(const b of document.querySelectorAll('[data-space]'))b.setAttribute('aria-pressed',b.dataset.space===value);
  if(root.hidden){if(tab==='label')photoLabels();drawSoon();return}
  root.classList.remove('layersOpen');
  if(!pending&&!draftAI)setPanel(space==='cut'?'ai':'paper');
  else update();
  layout();refreshPaper();
}
function addPic(key,p=null,slot='',replace=false){
  const a=picStore.get(key);if(!a)return;
  if(!D.tray.includes(key))D.tray.push(key);
  let l=slot&&D.layers.find(l=>l.base&&l.region===slot);
  if(l&&(!replace||locked(l)))l=null,slot='';
  if(l){
    if(l.key!==key)delete l.label;
    l.key=key;l.name=a.name;l.mask='';resetRetouch(l);l.flipX=l.flipY=false;
  }else{
    l=layerOf(key);D.layers.unshift(l);
  }
  if(slot){l.base=true;l.region=slot;l.auto=true;place(l,areaBox(slot),'cover',false);region=slot}
  else{
    place(l,box(),'inset');
    if(p){l.x=p.x;l.y=p.y}
  }
  pickLayer(l.id);edgeId='';return l;
}
function setBackground(key){
  const l=layerOf(key);place(l,box(),'cover');
  if(!D.tray.includes(key))D.tray.push(key);
  D.bg.photo=l;D.bg.type='photo';D.bg.visible=true;D.bg.locked=false;
  pickLayer('',true);panel='paper';tool='crop';clearAI();
}
function cleanGroups(){
  for(const k of Object.keys(D.groups)){
    const ls=D.layers.filter(l=>l.group===k);
    if(ls.length<2){if(ls.length)ls[0].group='';delete D.groups[k]}
  }
}
function resizeDoc(w,h){
  w=clamp(Math.round(w)||D.w,1,65000);h=clamp(Math.round(h)||D.h,1,65000);
  if(w===D.w&&h===D.h)return;
  const a=w/D.w,b=h/D.h,k=Math.min(a,b);
  for(const l of [...D.layers,D.bg.photo].filter(Boolean)){
    setPose(l,l,{...l,x:l.x*a,y:l.y*b,w:l.w*k,h:l.h*k});
  }
  for(const e of Object.values(D.splits)){
    e.pts=e.pts.map(p=>pt(p.x*a,p.y*b));e.width*=k;e.stroke*=k;
  }
  D.w=w;D.h=h;D.out.scale=1;invalidate();updateFill();
  if(D.bg.photo)place(D.bg.photo,box(),'cover');
  resetView();
}
function nameFor(s){return String(s||'叠映作品').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').slice(0,80)||'叠映作品'}

