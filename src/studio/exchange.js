// A region is a fixed frame. Swap its photo and photo-relative edits, leaving
// the shared contours, per-frame cuts, rendering order, and locks in place.
const baseAt=k=>D.layers.find(l=>l.base&&l.region===k);
const canSwapPhoto=l=>!!l&&picStore.has(l.key)&&visible(l)&&!locked(l)&&l.opacity>0&&groupOf(l)?.opacity!==0;
function regionIssue(k,allowEmpty=false){
  if(!k||!leaves().includes(k))return '请选择画布上的分区';
  const l=baseAt(k);
  if(!l)return allowEmpty?'':'请从有照片的区域开始';
  if(locked(l))return areaName(k)+' 已锁定，请先解锁';
  if(!visible(l)||!l.opacity||groupOf(l)?.opacity===0)return areaName(k)+' 已隐藏，请先显示';
  if(!picStore.has(l.key))return areaName(k)+' 缺少原图，请先关联';
  return '';
}
function hasRegionPhotos(){
  return !!D.splits.r&&D.layers.some(l=>l.base&&l.key);
}
function hasFreePair(){return D.layers.filter(l=>!l.base&&l.key).length>=2}
const midpoint=b=>pt(b.x+b.w/2,b.y+b.h/2);
function photoForRegion(src,key){
  const media=picStore.get(src.key),from=areaBox(src.region),to=areaBox(key);
  // Project the region extents onto the camera axes for a rotated photo.
  const c=Math.abs(Math.cos(rad(src.r))),s=Math.abs(Math.sin(rad(src.r)));
  const extent=b=>({w:c*b.w+s*b.h,h:c*b.h+s*b.w});
  const old=extent(from),dest=extent(to);
  const cover=b=>Math.max(b.w/media.w,b.h/media.h);
  const contain=b=>Math.min(b.w/media.w,b.h/media.h);
  const oldScale=src.w/media.w;
  const full=!src.auto&&oldScale<cover(old)-1e-7&&Math.abs(oldScale-contain(old))<1e-6;
  const zoom=src.auto?1:Math.max(1,oldScale/cover(old));
  const size=full?contain(dest):cover(dest)*zoom;
  const w=size*media.w,h=size*media.h;
  // Retain the source point under the old centre wherever the new aspect
  // allows. Clamp the pan to avoid exposing a stripe of empty background.
  const offset=rot(minus(src,midpoint(from)),-src.r);
  const limit=(v,span,extent)=>clamp(v,-Math.max(0,span-extent)/2,Math.max(0,span-extent)/2);
  const shift=pt(limit(offset.x*w/src.w,w,dest.w),limit(offset.y*h/src.h,h,dest.h));
  const pos=plus(midpoint(to),rot(shift,src.r));
  return {...pose(src),x:pos.x,y:pos.y,w,h};
}
function swapRegions(from,to,before=null){
  if(!from||!to||from===to||activeTask||pending||draftAI)return false;
  const issue=regionIssue(from)||regionIssue(to,true);
  if(issue){say(issue);return false}
  const a=baseAt(from),b=baseAt(to);
  const here=photoForRegion(a,to),there=b&&photoForRegion(b,from);
  const saved=before||take();
  if(b){
    const attrs=['key','name','auto','mask','strokes','repairs','detail','feather','grow','light','temp','fringe','opacity','label'];
    for(const k of attrs){
      const temp=a[k];a[k]=b[k];b[k]=temp;
      if(a[k]===undefined)delete a[k];
      if(b[k]===undefined)delete b[k];
    }
    Object.assign(a,there);Object.assign(b,here);
  }else{
    setPose(a,a,{...a,...here});a.region=to;
  }
  clearAI();movingGroup=multi=addingEdge=false;chosen.clear();edgeId='';
  pickLayer((b||a).id);mark(saved);update();
  say((b?'已交换'+areaName(from)+' 与'+areaName(to):'已移到'+areaName(to))+'，可撤销',1900);
  return true;
}
function swapFreePhotos(a,b){
  if(!canSwapPhoto(a)||!canSwapPhoto(b)||a===b||a.base||b.base)return;
  transact(()=>{
    const x=pt(a.x,a.y),y=pt(b.x,b.y);
    setPose(a,a,{...a,...y});setPose(b,b,{...b,...x});
    [a.region,b.region]=[b.region,a.region];
    movingGroup=multi=false;chosen.clear();edgeId='';clearAI();pickLayer(a.id);panel='photo';tool='move';
  });
  say('已交换两张独立照片的位置，可撤销',1900);
}
// A click alternative for touch screens, small regions and covered photos.
let swapPicker=null;
function exchangeDialog(mode='',from=''){
  if(activeTask||draw||blocked())return;
  const bases=hasRegionPhotos(),free=hasFreePair();
  if(!bases&&!free){say('请先填入分区照片，或添加两张独立照片');return}
  if(!mode)mode=bases?'base':'free';
  const regionMode=mode==='base',first=from&&(regionMode?baseAt(from):layer(from));
  if(!canSwapPhoto(first))from='';
  const cards=regionMode?leaves().map(key=>({key,l:baseAt(key),title:areaName(key)})):
    D.layers.filter(l=>!l.base&&l.key).map((l,i)=>({key:l.id,l,title:'图层 '+(i+1)}));
  swapPicker={mode,from};
  const items=cards.map(({key,l,title})=>{
    const a=picStore.get(l?.key),disabled=l?!canSwapPhoto(l):!from;
    const hint=!l?'空白区域':locked(l)?'已锁定':!visible(l)||!l.opacity||groupOf(l)?.opacity===0?'已隐藏':!a?'缺少原图':l.name;
    return `<button data-action="exchangePick" data-value="${esc(key)}" aria-pressed="${key===from}" ${disabled?'disabled':''}>
      <span class="sSwapShot">${a?thumbs(l.mask?subjectThumb(l):a):icon('ImagePlus')}</span>
      <span><b>${esc(title)}</b><small>${esc(hint)}</small></span>${key===from?icon('Check'):''}</button>`;
  }).join('');
  const choose=bases&&free?grid(btn('exchangeMode','分区底图','PanelsTopLeft',regionMode,'',false,'base')+
    btn('exchangeMode','独立图层','Layers',!regionMode,'',false,'free')):'';
  const title=regionMode?'交换分区照片':'交换图层位置';
  const info=regionMode?'分割线和边界留在原位，照片与标注一起交换。选择空白区域可将照片移入。':'交换两层的中心位置和所属区域。各自的尺寸、蒙版和标注随照片移动。';
  const message=from?'已选'+cards.find(c=>c.key===from).title+'，再点一个目标即可交换。':'依次选择要交换的两张照片。';
  modal(title,choose+note(info)+`<div class="sSwapQuestion">${esc(message)}</div><div class="sSwapList">${items}</div>`);
}
Object.assign(actions,{
  swapAreas:()=>exchangeDialog(),
  swapRegion:()=>exchangeDialog('base',region),
  swapCurrent:()=>{const l=active();if(l)exchangeDialog(l.base?'base':'free',l.base?l.region:l.id)},
  exchangeMode:mode=>exchangeDialog(mode),
  exchangePick:k=>{
    if(!swapPicker)return;
    const {mode,from}=swapPicker;
    if(!from||k===from){exchangeDialog(mode,from?'':k);return}
    swapPicker=null;closeModal();
    if(mode==='base')swapRegions(from,k);else swapFreePhotos(layer(from),layer(k));
  }
});
let regionHover=null;
function regionUnder(p,ev){
  if(!inBoard(p))return '';
  const r=board.getBoundingClientRect();
  if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)return '';
  return locate(p);
}
function exchangeGraphic(){
  if(!regionHover)return '';
  const {to,error}=regionHover;
  const color=error?'#a74945':'#ff6235',w=D.w*unit(),h=D.h*unit();
  let shapeMarkup=`<rect width="${w}" height="${h}" fill="${color}" fill-opacity=".26" stroke="${color}" stroke-width="6"/>`;
  for(const {e} of constraints(to))shapeMarkup+=`<path d="${svgPath(shape(e).path)}" stroke="white" stroke-width="10"/><path d="${svgPath(shape(e).path)}" stroke="${color}" stroke-width="6"/>`;
  return `<g id="sExchangeHighlight" pointer-events="none" clip-path="url(#sClip)">${clipped(shapeMarkup,to)}</g>`;
}
function hoverRegion(from='',to=''){
  if(from===to||!from)to='';
  if((regionHover?.to||'')===to&&(regionHover?.from||'')===(to?from:''))return;
  const tip=$('sExchangeHint');
  $('sExchangeHighlight')?.remove();
  if(!to){tip.hidden=true;regionHover=null;return}
  const error=regionIssue(from)||regionIssue(to,true),a=baseAt(from),b=baseAt(to);
  regionHover={from,to,error};
  overlay.insertAdjacentHTML('beforeend',exchangeGraphic());
  const image=l=>thumbs(picStore.get(l?.key));
  tip.innerHTML=error?icon('CircleAlert')+esc(error):image(a)+icon(b?'ArrowLeftRight':'ArrowRight')+(b?image(b):'')+
     '<span>'+(b?'松开交换':'松开移到')+areaName(to)+'</span>';
  tip.hidden=false;
}
function regionDrag(d,p,ev){
  if(!d.fromRegion)return false;
  const k=regionUnder(p,ev);
  if(k!==d.fromRegion)d.crossed=true;
  if(!d.crossed)return d.type==='region';
  // If the pointer crossed a divider, discard the temporary in-cell pan.
  // Returning to the source after that is a cancellation, never a crop.
  if(!d.restored){
    if(d.src){Object.assign(d.l,pose(d.src));d.l.auto=d.src.auto}
    d.restored=true;refreshPaper();
  }
  d.toRegion=k===d.fromRegion?'':k;
  hoverRegion(d.fromRegion,d.toRegion);
  return true;
}
function dragRegionFromList(ev){
  const source=layer(dragLayer);
  if(!source?.base)return null;
  const over=ev.target.closest('[data-layer]'),dest=layer(over?.dataset.layer);
  const to=over?(dest?.base?dest.region:''):regionUnder(pointer(ev),ev);
  return {from:source.region,to,over};
}
