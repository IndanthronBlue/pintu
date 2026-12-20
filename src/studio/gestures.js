// A tap is committed on pointerup. A second touch converts the whole gesture
// to viewport navigation, discarding the in-progress tap, stroke or frame.
const contacts=new Map();
let pinch=null;
function touchPosition(e){return pt(e.clientX,e.clientY)}
function touchStart(e){
  if(panel!=='ai'||activeTask||e.pointerType!=='touch'||e.target.closest('button,#sPending'))return;
  contacts.set(e.pointerId,touchPosition(e));
  if(contacts.size<2)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(pinch)return;
  if(draw)cancelPointer();
  const [a,b]=[...contacts.values()],middle=lerp(a,b,.5);
  pinch={distance:Math.max(1,dist(a,b)),middle,scale,pan:{...pan},anchor:pointer({clientX:middle.x,clientY:middle.y})};
  for(const id of contacts.keys())if(board.hasPointerCapture(id)===false)board.setPointerCapture(id);
}
function touchMove(e){
  if(!contacts.has(e.pointerId))return;
  contacts.set(e.pointerId,touchPosition(e));
  if(!pinch)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(contacts.size<2)return;
  const [a,b]=[...contacts.values()],middle=lerp(a,b,.5),z=pinch;
  scale=clamp(z.scale*dist(a,b)/z.distance,.15,Math.max(32,z.scale));
  pan=plus(plus(z.pan,minus(middle,z.middle)),mul(minus(z.anchor,center()),fitK*(z.scale-scale)));
  layout();refreshPaper();
}
function touchEnd(e){
  if(!contacts.delete(e.pointerId))return;
  if(pinch){e.stopImmediatePropagation();if(!contacts.size)pinch=null}
}
board.addEventListener('pointerdown',touchStart,true);
board.addEventListener('pointermove',touchMove,true);
for(const ev of ['pointerup','pointercancel'])board.addEventListener(ev,touchEnd,true);
window.addEventListener('blur',()=>{contacts.clear();pinch=null});

function currentFrame(d){
  if(draw?.type==='aiFrame')return draw.rect;
  if(draw?.type==='aiNewFrame')return searchFrame(d.owner,draw.start,draw.end);
  return d.frame;
}
function selectionGraphic(d){
  if(peeking(d)||d.hideMarks||d.owner!==active())return '';
  if(d.kind==='local')return localGraphic(d);
  let html='';
  const b=currentFrame(d),l=d.owner;
  if(b){
    const c=frameCorners(l,b),f=svgPath(c,true);
    html+=`<path d="${svgPath(frameCorners(l,inputRect(b)),true)}" stroke="#f9693d" stroke-width="1.5" stroke-dasharray="4 4" pointer-events="none"/>
      <path d="${f}" stroke="white" stroke-width="3.5"/><path d="${f}" stroke="#ed5d32" stroke-width="1.8"/>`;
    const labels=['lt','rt','rb','lb'],edges=['t','r','b','l'];
    for(let i=0;i<4;i++){
      const end=c[(i+1)%4],q=lerp(c[i],end,.5);
      html+=`<path d="${svgPath([c[i],end])}" stroke="transparent" stroke-width="${d.mode==='frame'?18:8}" data-aiframe="${edges[i]}"/>`;
      for(const [p,side] of [[q,edges[i]],[c[i],labels[i]]]){
        const x=p.x*unit(),y=p.y*unit();
        html+=`<g data-aiframe="${side}"><circle cx="${x}" cy="${y}" r="${d.mode==='frame'?22:8}" fill="transparent"/><rect x="${x-4}" y="${y-4}" width="8" height="8" rx="2" fill="white" stroke="#ed5d32" stroke-width="1.6"/></g>`;
      }
    }
  }
  for(const [i,p] of d.points.entries()){
    const moving=draw?.type==='aiMark'&&draw.index===i&&draw.moved;
    const u=moving?toUnit(l,draw.end):p,placed=fromUnit(l,u);
    const color=!insideFrame(u,b)||d.method!=='point'?'#757986':p.label?'#08795d':'#ce3723';
    const x=placed.x*unit(),y=placed.y*unit();
    html+=`<g data-aipoint="${i}" transform="translate(${x},${y})">
      <circle r="${matchMedia('(pointer:coarse)').matches?22:12}" fill="transparent"/>
      ${d.focus===i?'<circle r="12" stroke="'+color+'" stroke-width="2"/>':''}
      <circle r="9" stroke="#fff" stroke-width="2" fill="${color}"/>
      <path d="M-4 0H4${p.label?' M0 -4V4':''}" stroke="#fff" stroke-width="2.1"/>
      </g>`;
  }
  return html;
}
function promptHint(d){
  if(peeking(d))return d.before?'新结果对照':'修前对照';
  if(d.kind==='local')return localHint(d);
  if(d.busy||d.status)return d.status;
  if(d.hideMarks)return '已隐藏标记 · 拖动可平移';
  if(d.warning&&d.before)return '当前显示上一版 · 可选择新轮廓';
  return ({add:'＋ 补选要保留的部分',remove:'− 排除多余的背景或其他主体',frame:d.frame?'拖边调整范围 · 拖动内部移动选框':'拖出搜索范围',pick:d.options.length>1?'点画面选单只，或选择全部主体':''})[d.mode];
}
function startDraftPointer(d,p,target,begin){
  if(!validDraft(d))return;
  if(d.hideMarks){begin('pan',{pan:{...pan}});return}
  if(d.kind==='local'){startLocalPointer(d,p,begin);return}
  const index=target.closest('[data-aipoint]')?.dataset.aipoint;
  if(index!=null){begin('aiMark',{index:+index});return}
  const uv=toUnit(d.owner,p);
  const handle=target.closest('[data-aiframe]')?.dataset.aiframe;
  if(d.frame&&(handle||d.mode==='frame'&&insideFrame(uv,d.frame))){
    begin('aiFrame',{frame:d.frame,rect:d.frame,handle:handle||'move',uv});return;
  }
  if(d.mode==='frame')begin('aiNewFrame');
  else begin('aiTap',{mode:d.mode,pan:{...pan}});
}
function moveDraftPointer(d,p,ev){
  if(d.type==='aiTap'){
    pan=plus(d.pan,minus(pt(ev.clientX,ev.clientY),d.client));layout();refreshPaper();return;
  }
  if(d.type==='aiFrame')d.rect=changeFrame(d.frame,minus(toUnit(active(),p),d.uv),d.handle);
  if(d.type==='aiPath')moveLocalPointer(d,p);
  decorate();
}
function finishDraftPointer(d){
  if(d.type==='aiTap'){
    if(d.moved){refreshPaper();return}
    if(d.mode==='first')startAI('point',[d.start]);
    else if(d.mode==='pick')selectCandidate(d.start);
    else editPrompts('add',toUnit(active(),d.start));
  }else if(d.type==='aiMark'){
    if(d.moved)editPrompts('move',toUnit(active(),d.end),d.index);
    else actions.aiFocus(d.index);
  }else if(d.type==='aiPath')finishLocalPointer(d);
  else if(d.type==='aiFrame'&&d.moved)draftFrame(d.rect);
  else if(d.type==='aiFrame'&&d.handle==='move')selectCandidate(d.start);
  else if(d.type==='aiNewFrame'&&d.moved)draftFrame(searchFrame(active(),d.start,d.end));
  else refreshPaper();
}
