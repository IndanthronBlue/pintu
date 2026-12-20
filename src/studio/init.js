function blocked(){
  if(!pending&&!draftAI)return false;
  say('请先应用或取消当前预览');return true;
}
for(const b of document.querySelectorAll('[data-space]'))b.onclick=()=>switchSpace(b.dataset.space);
for(const holder of [root,$('sDialog'),$('sView')]){
  holder.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled||activeTask)return;
    const {action,value,panel:tab,tool:mode}=b.dataset;
    if(draftAI&&mode==='pan'){tool=tool==='pan'?'move':'pan';syncDraft();return}
    const allowDraft=draftAI&&(/^(ai[A-Z]|local[A-Z])/.test(action||'')||['nativeView','approveAI','retryAI','licenses'].includes(action));
    if((pending||draftAI)&&!allowDraft&&!['compare','cancel','confirm','invert','extend','fit','plus','minus','base','variant','toggleLayers','close'].includes(action)){blocked();return}
    flushField();
    if(tab)return setPanel(tab);
    if(mode)return setTool(mode);
    if(actions[action])actions[action](value,b);
  });
  for(const name of ['input','change'])holder.addEventListener(name,e=>{
    if(!e.target.dataset.field)return;
    if(draftAI?.kind==='local'&&e.target.dataset.field.startsWith('local.'))localField(e.target,name);
    else if(!pending&&!draftAI)updateField(e.target,name);
  });
}
$('sWait').oncancel=e=>{e.preventDefault();activeTask?.abort()};
$('sCancelWait').onclick=()=>activeTask?.abort();
$('sLoad').onchange=e=>readProject(e.target.files[0]);
$('sPick').onchange=e=>loadPhotos(e.target.files,targetPick||'add');
$('sFiles').onclick=()=>{if(!blocked())filesMenu()};
$('sUndo').onclick=()=>undo();$('sRedo').onclick=()=>undo(true);
$('sPreview').onclick=previewStudio;$('sExport').onclick=()=>outputDialog();
$('sView').onclick=()=>$('sView').close();$('sView').onclose=()=>{$('sBig').width=1};
$('sDialog').addEventListener('click',ev=>{if(ev.target!==$('sDialog'))return;const r=ev.target.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closeModal()});
$('name').addEventListener('change',()=>{if(!root.hidden){D.title=$('name').value.trim()||'未命名作品';changed=true}});
$('sLayerShade').onclick=()=>root.classList.remove('layersOpen');
root.addEventListener('dragstart',e=>{
  if(pending||draftAI||draw){e.preventDefault();return}
  dragItem=e.target.closest('[data-material]')?.dataset.material;
  dragLayer=e.target.closest('[data-layer]')?.dataset.layer;
  if(!dragItem&&!dragLayer){e.preventDefault();return}
  e.dataTransfer.effectAllowed=dragLayer?'move':'copy';
  e.dataTransfer.setData('text/plain',dragLayer||dragItem);
});
function endDrag(){hoverRegion();dragItem=dragLayer=null;$('sDrop').hidden=true;root.querySelectorAll('.isOver').forEach(el=>el.classList.remove('isOver'))}
window.addEventListener('dragend',endDrag);
window.addEventListener('dragover',e=>{
  if(root.hidden||activeTask||document.querySelector('dialog[open]'))return;
  if(!dragLayer&&!dragItem&&!e.dataTransfer.types.includes('Files'))return;
  e.preventDefault();
  if(dragLayer){
    root.querySelectorAll('.isOver').forEach(el=>el.classList.remove('isOver'));
    const area=dragRegionFromList(e);
    if(area){
      hoverRegion(area.from,area.to);
      if(area.to&&area.to!==area.from&&area.over)area.over.classList.add('isOver');
      return;
    }
    e.target.closest('[data-layer]')?.classList.add('isOver');return;
  }
  const p=pointer(e),fill=tool==='split'&&inBoard(p);
  $('sDrop').hidden=false;
  $('sDrop').textContent=fill?'松开填入'+areaName(locate(p)):'松开添加独立图层';
});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget){$('sDrop').hidden=true;hoverRegion()}});
window.addEventListener('drop',e=>{
  if(root.hidden)return;
  e.preventDefault();
  if(activeTask||document.querySelector('dialog[open]')||blocked()){endDrag();return}
  const p=pointer(e),type=tool==='split'&&inBoard(p)?'fill':'add';
  if(dragLayer){
    const area=dragRegionFromList(e),k=e.target.closest('[data-layer]')?.dataset.layer;
    if(area){hoverRegion();swapRegions(area.from,area.to)}
    else if(k)setOrder(dragLayer,0,k);
  }
  else if(dragItem)insertKeys([dragItem],type,p);
  else loadPhotos([...e.dataTransfer.files],type,p);
  endDrag();
});
window.addEventListener('paste',e=>{
  if(root.hidden||activeTask||e.target.isContentEditable||e.target.matches('input,textarea')||document.querySelector('dialog[open]'))return;
  const list=[...e.clipboardData.files].filter(supported);
  if(list.length){e.preventDefault();if(!blocked())loadPhotos(list,tool==='split'?'fill':'add')}
});
$('sPanel').addEventListener('pointerdown',e=>{
  const button=e.target.closest('[data-action=aiPeek]');
  if(!button||e.button!==0)return;
  button.setPointerCapture(e.pointerId);beginPeek(e.pointerId);
});
for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,e=>endPeek(e.pointerId),true);
window.addEventListener('keyup',e=>endPeek(e.key.toLowerCase()));
window.addEventListener('blur',()=>endPeek());
// A hidden page may have its idle timers throttled. Release cached photo
// features immediately when safe, without interrupting an active request.
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&engine&&!engine.worker.onmessage)stopEngine();
});
document.addEventListener('keydown',e=>{
  if(root.hidden||activeTask||document.querySelector('dialog[open]'))return;
  if(draw&&e.key==='Escape'){e.preventDefault();cancelPointer();return}
  if(e.target.isContentEditable)return;
  if(e.target.matches('input:not([type=range]),textarea,select')){
    if(e.key==='Enter')e.target.blur();return;
  }
  const k=e.key.toLowerCase(),ctrl=e.metaKey||e.ctrlKey;
  if(k==='escape'){
    if(draw)cancelPointer();
    else if(pending||draftAI)cancelPending();
    else if(root.classList.contains('layersOpen'))root.classList.remove('layersOpen');
    else{clearAI();edgeId='';tool='move';addingEdge=movingGroup=false;if(panel==='edge')panel=active()?'photo':'paper';update()}
    return;
  }
  if(e.target.closest('.anPanel')&&!ctrl&&k!=='escape')return;
  if(draftAI&&!ctrl&&!e.altKey&&(k==='b'||(k===' '||k==='enter')&&e.target.closest('[data-action=aiPeek]'))){
    e.preventDefault();beginPeek(k);return;
  }
  if(k===' '&&(!e.target.closest('button')||e.target.closest('#sBar,#sPanel'))){spaceHeld=true;e.preventDefault();return}
  if(ctrl&&['z','y'].includes(k)){e.preventDefault();undo(k==='y'||e.shiftKey);return}
  if(draftAI&&!draw&&!ctrl&&!e.altKey){
    if(draftAI.kind==='select'){
      if(k==='a'||k==='x'){e.preventDefault();setPromptMode(k==='a'?'add':'remove');return}
      if(k==='delete'||k==='backspace'){
        e.preventDefault();const i=e.target.matches('[data-action=aiFocus]')?+e.target.dataset.value:draftAI.focus;
        if(i>=0)editPrompts('remove',null,i);
        return;
      }
    }
    if(k==='h')actions.aiHide();
  }
  if(draw||pending||draftAI)return;
  if(ctrl&&['s','o','d'].includes(k)){e.preventDefault();if(!e.repeat)({s:saveProject,o:actions.open,d:duplicate})[k]();return}
  if(ctrl||e.altKey)return;
  if(['v','c','s','m'].includes(k)){e.preventDefault();setTool(({v:'move',c:'crop',s:'split',m:'clip'})[k]);return}
  if(k==='delete'||k==='backspace'){e.preventDefault();if(currEdge())deleteEdge();else removeLayer();return}
  if(k.startsWith('arrow')&&active()&&!locked(active())&&!e.target.matches('input')){
    const delta=mul(({arrowleft:pt(-1,0),arrowright:pt(1,0),arrowup:pt(0,-1),arrowdown:pt(0,1)})[k],e.shiftKey?10:1);
    e.preventDefault();changeLayer(l=>{setPose(l,l,{...l,...plus(l,delta)},tool!=='crop');l.auto=false});
  }
});
window.addEventListener('keyup',e=>{if(e.key===' ')spaceHeld=false});
window.addEventListener('blur',()=>{spaceHeld=false;if(draw)cancelPointer()});
window.addEventListener('beforeunload',event=>{if(changed||activeTask){event.preventDefault();event.returnValue=''}});
function readWorkspaceHash(){
  if(['#free','#cut'].includes(location.hash))switchSpace(location.hash.slice(1));
  else if(['#template','#curves','#diagonal'].includes(location.hash))switchSpace('template');
}
window.addEventListener('hashchange',readWorkspaceHash);
readWorkspaceHash();

})();

