// The zoomed inspection window reads the actual source, never the 1920 px
// working preview. Its background, difference colours and markers stay local.
let inspection=null;
function releaseInspection(restore=true){
  if(!inspection)return;
  const old=inspection;inspection=null;old.release?.();
  if(restore){scale=old.scale;pan=old.pan;layout()}
}
function inspectionAnchor(l){
  const d=draftAI;
  if(d?.kind==='local'&&d.paths.length)return fromUnit(l,midpoint(bounds((d.auto?d.paths[0]:d.paths.at(-1)).pts)));
  if(d?.points?.[d.focus])return fromUnit(l,d.points[d.focus]);
  if(d?.frame)return fromUnit(l,midpoint(d.frame));
  const mid=minus(center(),mul(pan,1/unit()));
  return scale>1.3&&isUnit(toUnit(l,mid))?mid:pt(l.x,l.y);
}
async function toggleInspection(){
  if(inspection){releaseInspection();update();return}
  const l=active(),a=picStore.get(l?.key);if(!a)return;
  const token=inspection={owner:l,asset:a,scale,pan:{...pan},loading:true};
  showPanel();
  try{
    const {src,release}=await acquireSource(a);
    if(inspection!==token||active()!==l||picStore.get(l.key)!==a||panel!=='ai'){
      release();if(inspection===token)releaseInspection(false);return;
    }
    token.release=release;
    const p=inspectionAnchor(l);
    token.src=src;token.loading=false;
    // One source pixel per CSS pixel. Allocate only the visible tile.
    scale=a.w/(l.w*fitK);pan=mul(minus(center(),p),unit());
    layout();update();
  }catch{
    if(inspection!==token)return;
    releaseInspection();update();say('无法读取原片，已回到缩略预览。可释放内存后重试。');
  }
}
function inspectChannels(p,old){
  for(let j=0;j<p.length;j+=4){
    const value=p[j+3];
    // Grey already encodes alpha. Compositing it with the original opacity
    // over the black inspection background would display alpha squared.
    if(!old){p[j]=p[j+1]=p[j+2]=value;p[j+3]=255;continue}
    const delta=value-old[j+3],a=Math.max(value,old[j+3])/255;
    const c=Math.max(Math.abs(p[j]-old[j]),Math.abs(p[j+1]-old[j+1]),Math.abs(p[j+2]-old[j+2]))*a;
    const gain=Math.min(1,Math.abs(delta)/80),color=Math.min(1,c/30)*(1-gain);
    const q=(p[j]*.21+p[j+1]*.72+p[j+2]*.07)*.3+25;
    p[j]=q+Math.max(0,-Math.sign(delta))*gain*190;
    p[j+1]=q+Math.max(0,Math.sign(delta))*gain*170+color*80;
    p[j+2]=q+color*190;p[j+3]=255;
  }
}
function showReference(t,l){
  if(!l||!draftAI||draftAI.kind!=='select'||draftAI.hideMarks||!draftAI.frame||showBase!=='scene'||draftAI.mode!=='frame')return;
  const g=t.g;
  g.save();stageTransform(g,t);
  const clip=path2(corners(l),true);
  clip.addPath(path2(frameCorners(l,currentFrame(draftAI)),true));
  g.clip(clip,'evenodd');g.globalAlpha=.24;
  blit(g,t,l,originalFor(l.key,t));g.restore();
}
function comparisonMask(d){
  if(d.kind==='local')return d.input||{committed:true};
  const old=d.previous;
  if(old&&!old.original)return {mask:old.mask,clean:!d.keep||d.create};
  return {committed:true};
}
// Press-and-hold is a display state. It never selects a different candidate,
// edits history or changes the version that Apply will commit.
let peek=null;
function beginPeek(source){
  const d=draftAI;
  if(peek||!validDraft(d)||draw||d.busy||!(d.results||d.options).length)return;
  peek={owner:d,source};refreshPaper();
}
function endPeek(source){
  if(!peek||source!==undefined&&peek.source!==source)return;
  peek=null;refreshPaper();
}
function peeking(d){return !!d&&peek?.owner===d}
function paintInspection(t){
  const saved=draftAI,base=showBase;
  if(!peeking(saved)){renderTile(t);showReference(t,active());return}
  try{
    if(['diff','original'].includes(base))showBase='scene';
    draftAI=saved.kind==='select'&&!saved.previous?null:{...saved,before:!saved.before,raw:false};
    renderTile(t);
  }finally{draftAI=saved;showBase=base}
}
