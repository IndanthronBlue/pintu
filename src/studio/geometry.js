// A shared split has two complementary masks. Leaves keep stable path IDs
// while an endpoint or a Bézier handle moves. Child regions reuse ancestors.
const kindNames={line:'直线',curve:'贝塞尔曲线',ellipse:'椭圆',closed:'手绘闭合',rect:'矩形'};
const blends={hard:'硬边',linear:'线性羽化',smooth:'S 形羽化',gaussian:'高斯羽化',multi:'多频段融合'};
const closed=e=>['ellipse','closed','rect'].includes(e.kind);
let areaCache=new Map();
const hitContext=exportCanvas().getContext('2d');
const invalidate=()=>areaCache.clear();
function newEdge(k,p,q){
  const n=mul(rot(minus(q,p),90),.17);
  let pts=[p,q];
  if(k==='curve')pts=[p,plus(lerp(p,q,.32),n),plus(lerp(p,q,.68),n),q];
  if(k==='ellipse'||k==='rect')pts=[p,pt(q.x,p.y),q,pt(p.x,q.y)];
  return {id:id('e'),pts,kind:k,inv:false,mode:'hard',width:Math.max(1,Math.round(short()*.045)),dir:'both',locked:false,
    ink:false,color:'#151518',stroke:Math.max(1,Math.round(short()*.006)),alpha:100};
}
function sample(e){
  const p=e.pts;
  if(e.kind==='ellipse'){
    const c=lerp(p[0],p[2],.5),a=mul(minus(p[1],p[0]),.5),b=mul(minus(p[3],p[0]),.5);
    return seq(180,i=>plus(c,plus(mul(a,Math.cos(i*Math.PI/90)),mul(b,Math.sin(i*Math.PI/90)))));
  }
  if(e.kind!=='curve')return p;
  return seq(97,i=>{
    const t=i/96,u=1-t;
    return plus(plus(mul(p[0],u*u*u),mul(p[1],3*u*u*t)),plus(mul(p[2],3*u*t*t),mul(p[3],t*t*t)));
  });
}
function shape(e){
  let path=sample(e),poly=path;
  if(!closed(e)){
    const a=path[0],b=path.at(-1),v=minus(b,a),d=mul(v,(diag()*3+dist(a,center())+dist(b,center()))/Math.max(.00001,len(v)));
    const lo=minus(a,d),hi=plus(b,d),n=rot(d,90);
    path=[lo,...path,hi];poly=[...path,plus(hi,n),plus(lo,n)];
  }else path=[...path,path[0]];
  return {path,poly};
}
function path2(points,close=false){
  const path=new Path2D();
  for(let i=0;i<points.length;i++){const p=points[i];if(i)path.lineTo(p.x,p.y);else path.moveTo(p.x,p.y)}
  if(close)path.closePath();return path;
}
const isInside=(e,p)=>hitContext.isPointInPath(path2(shape(e).poly,true),p.x,p.y,'evenodd')!==e.inv;
const findSplit=k=>Object.keys(D.splits).find(s=>D.splits[s].id===k);
const currEdge=()=>pending?.e||D.splits[findSplit(edgeId)]||active()?.cuts.find(e=>e.id===edgeId);
function allEdges(){return [...Object.values(D.splits),...D.layers.flatMap(l=>l.cuts)]}
function leaves(key='r'){return D.splits[key]?[...leaves(key+'a'),...leaves(key+'b')]:[key]}
function areaName(k){const idx=leaves().indexOf(k);return idx<0?'组合区域':'区域 '+(idx+1)}
function locate(p){
  let k='r';while(D.splits[k])k+=isInside(D.splits[k],p)?'a':'b';
  return k;
}
function constraints(key){
  const out=[];
  if(key)for(let i=1;i<key.length;i++){const e=D.splits[key.slice(0,i)];if(e)out.push({e,flip:key[i]==='b'})}
  return out;
}
function traceArea(g,key,additional){
  for(const {e,flip} of [...constraints(key),...(additional?[additional]:[])]){
    const path=path2(shape(e).poly,true);
    if(flip!==e.inv)path.rect(-D.w*5,-D.h*5,D.w*11,D.h*11);
    g.clip(path,'evenodd');
  }
}
function areaStats(key,additional=null){
  const signature=[D.w,D.h,...constraints(key).map(({e})=>[e.kind,e.inv,...e.pts.flatMap(p=>[p.x,p.y])])].join('/');
  if(!additional&&areaCache.get(key)?.signature===signature)return areaCache.get(key).result;
  const c=exportCanvas(),k=clamp(380/Math.max(D.w,D.h),.0001,6);
  const w=Math.max(16,Math.round(D.w*k)),h=Math.max(16,Math.round(D.h*k));
  const g=resizeCanvas(c,w,h);g.scale(w/D.w,h/D.h);
  traceArea(g,key,additional);g.fillRect(0,0,D.w,D.h);
  const data=g.getImageData(0,0,w,h).data;
  let left=w,top=h,right=0,bottom=0,n=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(data[(y*w+x)*4+3]>1){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);n++}
  }
  c.width=1;
  const result={x:left*D.w/w,y:top*D.h/h,w:(right-left)*D.w/w,h:(bottom-top)*D.h/h,n};
  if(!additional)areaCache.set(key,{signature,result});
  return result;
}
function areaBox(key){
  if(!key||key==='r')return box();
  const b=areaStats(key);
  if(!b.n)return box();
  const pad=Math.max(0,...constraints(key).map(({e})=>e.mode==='hard'?0:e.width*(e.dir==='both'?.5:1)))+Math.max(D.w,D.h)/380+1;
  const x=Math.max(0,b.x-pad),y=Math.max(0,b.y-pad);
  return {x,y,w:Math.min(D.w,b.x+b.w+pad)-x,h:Math.min(D.h,b.y+b.h+pad)-y};
}
function updateFill(){
  for(const l of D.layers)if(l.base&&l.auto&&l.key&&picStore.has(l.key))place(l,areaBox(l.region),'cover',false);
}
function nearOn(p,a,b){
  const v=minus(b,a),q=minus(p,a);
  return plus(a,mul(v,clamp((q.x*v.x+q.y*v.y)/(v.x*v.x+v.y*v.y||1),0,1)));
}
function snapTo(p,key,tolerance=15/unit()){
  const paths=[[pt(0,0),pt(D.w,0),pt(D.w,D.h),pt(0,D.h),pt(0,0)],...constraints(key).map(({e})=>shape(e).path)];
  let nearest=p,d=tolerance;
  for(const path of paths){
    for(let i=1;i<path.length;i++){
      const n=nearOn(p,path[i-1],path[i]),r=dist(p,n);
      if(r<=d){nearest=n;d=r}
    }
  }
  return nearest;
}
function validSplit(k,e){
  if(dist(e.pts[0],e.pts.at(-1))*unit()<6)return false;
  for(const p of [e.pts[0],e.pts.at(-1)]){
    if(dist(snapTo(p,k,Infinity),p)>Math.max(.15,1/unit()))return false;
    if(!constraints(k).every(({e,flip})=>isInside(e,p)!==flip||onEdge(p,e)))return false;
  }
  return [false,true].every(flip=>areaStats(k,{e,flip}).n>=5);
}
function onEdge(p,e){
  const q=shape(e).path;
  return q.some((v,i)=>i>0&&dist(nearOn(p,q[i-1],v),p)<.5/unit());
}
// Extend a short draft to intersections with its own cell, including T
// junctions. Keep both curve handles attached to their end of the chord.
function extendDraft(e,k){
  const a=e.pts[0],b=e.pts.at(-1),v=minus(b,a),center=lerp(a,b,.5);
  const cross=(p,q)=>p.x*q.y-p.y*q.x;
  const paths=[[pt(0,0),pt(D.w,0),pt(D.w,D.h),pt(0,D.h),pt(0,0)],...constraints(k).map(({e})=>shape(e).path)];
  const values=[];
  for(const path of paths){
    for(let i=1;i<path.length;i++){
      const start=path[i-1],s=minus(path[i],start),z=cross(v,s);
      if(Math.abs(z)<.000001)continue;
      const u=cross(minus(start,center),v)/z,t=cross(minus(start,center),s)/z;
      if(u>=-1e-8&&u<=1+1e-8)values.push(t);
    }
  }
  values.sort((a,b)=>a-b);
  const intervals=[];
  for(let i=1;i<values.length;i++){
    const lo=values[i-1],hi=values[i],p=plus(center,mul(v,(lo+hi)*.5));
    if(hi-lo<.00001||!inBoard(p)||!locate(p).startsWith(k))continue;
    intervals.push({lo,hi,d:Math.max(lo,-hi,0)});
  }
  const range=intervals.sort((a,b)=>a.d-b.d)[0];if(!range)return;
  const p=plus(center,mul(v,range.lo)),q=plus(center,mul(v,range.hi));
  if(e.kind==='curve'){
    e.pts[1]=plus(e.pts[1],mul(minus(p,a),.68));e.pts[2]=plus(e.pts[2],mul(minus(q,b),.68));
  }
  e.pts[0]=p;e.pts[e.pts.length-1]=q;
}
function deleteEdge(){
  const e=currEdge();if(!e||e.locked)return;
  const k=findSplit(e.id);
  if(!k&&locked(active()))return;
  if(k&&(D.splits[k+'a']||D.splits[k+'b'])&&!confirm('删除这条分割线也会取消它下方的子分区。照片会保留为独立图层，继续吗？'))return;
  transact(()=>{
    if(k){
      for(const path of Object.keys(D.splits))if(path.startsWith(k))delete D.splits[path];
      for(const l of D.layers)if(l.region.startsWith(k)&&l.region!==k){
        l.region=k==='r'?'':k;l.base=false;l.auto=false;
      }
      region=k;invalidate();
    }else active().cuts=active().cuts.filter(x=>x!==e);
    edgeId='';
  });
}
function confirmEdge(){
  if(!pending)return;
  const {e,key,isSplit}=pending;
  if(isSplit&&!validSplit(key,e)){say('请将两端拉到区域边缘，或点击“延伸到边缘”');return}
  if(!isSplit&&locked(active())){say('请选择未锁定的图片');return}
  pending=null;
  transact(()=>{
    if(isSplit){
      D.splits[key]=e;region=key+'a';
      const original=D.layers.find(l=>l.base&&l.region===key);
      if(original){original.region=region;original.auto=false;const other=copy(original);other.id=id('l');other.region=key+'b';other.group='';other.cuts.forEach(x=>x.id=id('e'));D.layers.push(other)}
      invalidate();updateFill();
    }else active().cuts.push(e);
    edgeId=e.id;
  });
  say(isSplit?'已分割。点选区域后可继续画线或填入照片':'已保留选中部分。继续画线可取交集');
}
function cancelPending(){
  if(draw)cancelPointer();
  pending=null;draftAI=null;aiNew=false;showBase='scene';aiTool='';collectAssets();update();
}
function moveEdge(e,src,i,delta,key){
  const pts=src.pts.map(p=>({...p}));
  if(i<0){e.pts=pts.map(p=>plus(p,delta));return}
  let p=plus(pts[i],delta);
  if(key&&(i===0||i===pts.length-1))p=snapTo(p,key);
  if(e.kind==='ellipse'||e.kind==='rect'){
    const opp=pts[(i+2)%4],side=minus(pts[(i+1)%4],opp);
    const v=mul(side,1/Math.max(.0001,len(side))),d=minus(p,opp),a=mul(v,d.x*v.x+d.y*v.y);
    pts[(i+1)%4]=plus(opp,a);pts[(i+3)%4]=minus(p,a);
  }
  pts[i]=p;e.pts=pts;
}

