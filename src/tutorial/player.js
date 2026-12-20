// Expose one timeline to the chapter list, search and controls. The video element
// only sees the chapter being viewed. No MP4 is requested before an interaction.
const bookmark='dieying:pintu:tutorial-v1.3:seconds';
let part=-1,position=0,pending=null,finished=false,lastSaved=-1,busyTimer,serial=0;
function globalTime(){
 if(finished)return total;
 if(part<0||pending!==null||v.readyState===0||v.error)return position;
 const end=chapters[part+1]?.start??total;
 return clamp(chapters[part].start+v.currentTime,chapters[part].start,end-.001)
}
function remember(now,force=false){
 if(part<0||v.error||pending!==null||dragging)return;
 if(!force&&lastSaved===Math.floor(now))return;
 lastSaved=Math.floor(now);
 try{
  if(finished||now<1)localStorage.removeItem(bookmark);
  else localStorage.setItem(bookmark,String(now));
 }catch{}
}
function busy(visible){
 clearTimeout(busyTimer);
 if(visible)busyTimer=setTimeout(()=>{$('loading').hidden=false},550);
 else $('loading').hidden=true
}
function failed(){
 busy(false);$('failed').hidden=false;state()
}
function start(){
 $('big').blur();
 const n=serial;
 v.play().catch(e=>{
  if(n!==serial||e.name==='AbortError')return;
  busy(false);state();
  if(e.name==='NotAllowedError')player.classList.add('first');
  else failed()
 })
}
function go(now,play=false,scroll=true){
 const target=clamp(now,0,total-.04),index=find(chapters,target);
 const replace=part!==index||!!v.error||!$('failed').hidden;
 ++serial;position=target;finished=false;part=index;
 $('resume').hidden=true;$('failed').hidden=true;$('big').setAttribute('aria-label','播放');
 player.classList.remove('ended');update(target);
 const offset=target-chapters[index].start;
 if(replace){
  busy(true);pending=offset;
  v.preload='auto';v.src='./media/ch'+pad(index)+'.mp4';
  v.defaultPlaybackRate=Number($('rate').value)
 }else if(v.readyState===0){
  pending=offset
 }else{
  pending=null;v.currentTime=offset
 }
 if(play)start();else v.pause();
 if(play&&scroll&&innerWidth<930&&!document.fullscreenElement&&player.getBoundingClientRect().top<0)player.scrollIntoView({block:'start',behavior:'smooth'})
}
function playPause(){
 if(!v.paused){v.pause();return}
 if(finished||part<0||v.error||!$('failed').hidden)go(finished?0:position,true);
 else start()
}
function state(){
 player.classList.toggle('paused',v.paused);
 $('play').innerHTML=icon(v.paused?'play':'pause');
 $('play').setAttribute('aria-label',v.paused?'播放':'暂停');
 if(!v.paused)player.classList.remove('first','ended')
}
function progress(){
 if(dragging||pending!==null||v.error||part<0)return;
 position=globalTime();update(position);remember(position)
}
v.onloadedmetadata=()=>{
 if(v.readyState<1||part<0)return;
 const length=(chapters[part+1]?.start??total)-chapters[part].start;
 if(!Number.isFinite(v.duration)||Math.abs(v.duration-length)>.1){v.pause();failed();return}
 v.playbackRate=Number($('rate').value);
 const offset=pending;pending=null;
 if(offset!==null&&offset>0)v.currentTime=offset;
 progress()
};
v.ontimeupdate=progress;v.onplay=state;
v.onpause=()=>{state();if(!v.ended)remember(globalTime(),true)};
v.oncanplay=v.onplaying=()=>busy(false);v.onwaiting=()=>busy(true);
v.onseeked=()=>{busy(false);progress()};
v.onerror=()=>{if(v.error)failed()};
v.onended=()=>{
 if(!v.ended||dragging)return;
 if(part+1<chapters.length){go(chapters[part+1].start,true,false);return}
 finished=true;position=total;state();player.classList.add('ended');update(total);remember(total,true)
};
$('retry').onclick=()=>go(position,true);
$('restart').onclick=()=>go(0,true);
$('rate').onchange=e=>{v.defaultPlaybackRate=v.playbackRate=Number(e.target.value);e.target.blur()};
$('seek').oninput=e=>{dragging=true;update(Number(e.target.value))};
function seekDone(){
 if(!dragging)return;
 dragging=false;go(Number($('seek').value),!v.paused,false)
}
$('seek').onchange=$('seek').onblur=seekDone;
window.addEventListener('pagehide',()=>remember(globalTime(),true));
function initPlayer(){
 let saved=0;
 try{saved=Number(localStorage.getItem(bookmark))}catch{}
 const hash=new URLSearchParams(location.hash.slice(1));
 const step=cues.find(x=>x.key===hash.get('step'));
 const linked=step||chapters[hash.get('chapter')];
 if(linked&&Number.isFinite(linked.start))position=linked.start;
 else if(saved>=1&&saved<total-1){
  position=saved;
  $('resume').hidden=false;$('last').textContent=tc(saved);
  $('big').setAttribute('aria-label','从 '+tc(saved)+' 继续播放')
 }
 $('dur').textContent=tc(Math.round(total));$('seek').max=total;update(position);state()
}
