// Free collage and subject composition share the same layers and history.
function labelRows(){
  // The layer stack is front-to-back, while region IDs follow fill order.
  const layers=[...D.layers.filter(l=>!l.base),...D.layers.filter(l=>l.base).sort((a,b)=>a.region.localeCompare(b.region))];
  if(D.bg.type==='photo'&&D.bg.photo)layers.push(D.bg.photo);
  return layers.filter(l=>picStore.has(l.key)).map(node=>{
    const a=picStore.get(node.key),background=node===D.bg.photo;
    const name=background?'背景 · '+a.name:(node.base?areaName(node.region)+' · ':'')+node.name;
    return {node,name,filename:a.name,thumb:node.mask?subjectThumb(node).thumb:a.thumb,background,
      locked:locked(node),hidden:background?!D.bg.visible:!visible(node)};
  });
}
function layerLabels(holder){
  const rows=labelRows(),doc=D;
  let index=rows.findIndex(row=>row.node===current());
  function select(index){
    const row=rows[index];
    movingGroup=false;pickLayer(row.background?'':row.node.id,row.background);
  }
  if(index<0&&rows.length){
    index=Math.max(0,rows.findIndex(r=>!r.hidden&&!r.locked));select(index);
  }
  annotations.mount({
    holder,rows,index,undo,
    ready:()=>!root.hidden&&!activeTask&&!draw&&!draftAI&&!pending&&D===doc&&panel==='label',
    choose:i=>{select(i);update()},refresh:()=>update(),redraw:refreshPaper,
    commit(changes,merge){
      flushField();const before=merge?null:take();
      for(const [row,label] of changes)row.node.label=label;
      if(before)mark(before);else changed=true;
      refreshPaper();
    }
  });
}
function labelPlan(l,live=false){
  if(!l.label?.on||!l.label.text.trim())return null;
  let points=corners(l);
  const draft=live===true&&draftAI?.owner===l&&!draftAI.create?draftAI:null;
  const preview=draftPreview(draft);
  const mask=preview?.mask||maskStore.get(l.mask);
  if(mask){
    const b=subjectThumb(l,preview)?.subjectBox;
    if(b)points=[pt(b.x,b.y),pt(b.x+b.w,b.y),pt(b.x+b.w,b.y+b.h),pt(b.x,b.y+b.h)].map(p=>fromUnit(l,p));
  }
  const rect=bounds(points),area=areaBox(l.region);
  const x=Math.max(rect.x,area.x,0),y=Math.max(rect.y,area.y,0);
  const w=Math.min(D.w,rect.x+rect.w,area.x+area.w)-x,h=Math.min(D.h,rect.y+rect.h,area.y+area.h)-y;
  const irregular=l.r%90!==0||l.cuts.length||l.region&&l.region!=='r';
  return annotations.plan(l.label,short(),{x,y,w,h},irregular?g=>{
    g.clip(path2(points,true));traceArea(g,l.region);
    for(const e of l.cuts)traceArea(g,'',{e,flip:false});
  }:null);
}
function paintLabel(t,l){
  if(!l?.label?.on||!l.label.text.trim()||!picStore.has(l.key))return;
  const plans=t.labelPlans??=new Map();
  if(!plans.has(l))plans.set(l,labelPlan(l,t.live));
  const p=plans.get(l);if(!p||!inTile(p,t,2))return;
  const g=t.g;g.save();stageTransform(g,t);g.globalAlpha=l.opacity/100;
  annotations.paint(g,p);g.restore();
}
function chooseAtLabel(p){
  if(!inBoard(p))return;
  // Labels on a cutout are selectable even if the click lands in transparent
  // pixels around the feathers. Prefer the frontmost visible layer.
  const regular=locateLayer(p);
  for(const {node:l,background,locked,hidden} of labelRows()){
    if(locked||hidden||!l.opacity||groupOf(l)?.opacity===0)continue;
    const b=labelPlan(l);
    const hit=b&&p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h;
    if(l===regular||hit||background&&isUnit(toUnit(l,p))){
      pickLayer(background?'':l.id,background);update(true);return;
    }
  }
}
