// A shaped layout is made of bands. Neighbouring photos use the same edge
// function for drawing, hit testing, the thumbnail, and the exported image.
const profiles={
  forward:t=>1-2*t,
  backward:t=>2*t-1,
  fold:t=>1-4*Math.abs(t-.5),
  sweep:t=>Math.sin(2*Math.PI*t),
  wave:t=>Math.sin(3*Math.PI*(t-.5)),
  arch:t=>1-8*(t-.5)**2,
  petal:t=>-Math.cos(2*Math.PI*t),
  flow:t=>Math.cos(Math.PI*t)
};
function patterns(n){
  const classic=rectangles(n);
  if(n<2)return classic;
  const regular=n<4?n:n===4?2:n<=9?3:4;
  const broad=n<3?2:n<10?3:4;
  const hero=1+Math.ceil((n-1)/4);
  function shape(label,axis,profile,count,options={}){
    const {lead=false,alt=false,sign=1,stagger=false,bend=66}=options;
    const sizes=seq(count,()=>1/count);
    if(lead&&n>2){
      const size=count===2?.54:count===3?.43:count===4?.36:.32;
      sizes.fill((1-size)/(count-1));sizes[0]=size;
    }
    const counts=seq(count,()=>lead?1:Math.floor(n/count));
    let remain=n-counts.reduce((a,b)=>a+b,0);
    for(let i=0;remain>0;i++,remain--){
      const k=lead?1+i%(count-1):(i+Math.floor(count/2))%count;
      counts[k]++;
    }
    let id=0;
    const kids=counts.map((num,j)=>{
      const weights=seq(num,()=>1/num);
      if(stagger&&num>1){
        const delta=(j%2?1:-1)*.19/num;
        weights[0]+=delta;weights[num-1]-=delta;
      }
      return split(axis==='x'?'y':'x',seq(num,()=>({i:id++})),weights);
    });
    const tree=split(axis,kids,sizes);
    Object.assign(tree,{profile,alt,sign,bend});
    return [label,tree];
  }
  return [...classic,
    shape('斜向拼接','x','forward',regular,{stagger:true}),
    shape('斜向分层','y','backward',regular,{bend:58}),
    shape('左侧斜切主图','x','backward',hero,{lead:true,bend:70}),
    shape('上方斜切主图','y','forward',hero,{lead:true,stagger:true,bend:60}),
    shape(n===2?'折角对拼':'扇形分栏','x',n===2?'fold':'backward',broad,{alt:true,bend:82}),
    shape('山形折线','y','fold',broad,{sign:-1,stagger:true,bend:54}),
    shape('流动曲线','x','sweep',regular,{bend:55}),
    shape('波浪分层','y','wave',regular,{bend:44,stagger:true}),
    shape('弧形侧边','x','arch',hero,{lead:true,bend:60}),
    shape('拱形天际线','y','arch',hero,{lead:true,sign:-1,bend:52,stagger:true}),
    shape(n===2?'回旋弧线':'花瓣分栏','x','petal',broad,{sign:-1,alt:true,bend:72,stagger:true}),
    shape('层叠丝带','y','flow',broad,{bend:73})];
}
function outline(c){
  if(!c.contour)return 'M'+c.x+' '+c.y+'h'+c.w+'v'+c.h+'h-'+c.w+'Z';
  const {vertical,lo,hi,first,last}=c.contour;
  const count=lo.linear&&hi.linear?1:Math.max(32,Math.ceil((last-first)/4));
  const point=(edge,k)=>{
    const t=first+(last-first)*k/count,u=edge.at(t);
    return vertical?u.toFixed(3)+' '+t.toFixed(3):t.toFixed(3)+' '+u.toFixed(3);
  };
  return 'M'+seq(count+1,i=>point(lo,i)).join('L')+'L'+seq(count+1,i=>point(hi,count-i)).join('L')+'Z';
}
function inside(c,{x,y}){
  if(!c.contour)return x>=c.x&&x<c.x+c.w&&y>=c.y&&y<c.y+c.h;
  const {vertical,lo,hi,first,last}=c.contour;
  const u=vertical?x:y,t=vertical?y:x;
  return first<=t&&t<last&&u>=lo.at(t)&&u<hi.at(t);
}
function bandGeometry(tree,W,H,amount){
  const cells=[],bars=[];
  const vertical=tree.axis==='x',U=vertical?W:H,T=vertical?H:W;
  const point=(u,t)=>vertical?{x:u,y:t}:{x:t,y:u};
  const {sizes,profile,sign,alt,bend,kids}=tree;
  const amp=U*Math.min(...sizes)*(alt&&kids.length>2?.38:.86)*bend/100;
  const value=profiles[profile];
  const linear=profile==='forward'||profile==='backward';
  const anchor=({arch:(1-Math.SQRT1_2)/2,fold:.25,petal:.25})[profile]??.5;
  let sum=0;
  const edges=[{at:()=>0,linear:true,feather:0}];
  sizes.slice(0,-1).forEach((size,i)=>{
    sum+=size;
    const base=U*sum,delta=amp*sign*(alt&&i%2?-1:1);
    const at=t=>base+delta*value(t/T);
    const slope=t=>at(t+.5)-at(t-.5);
    const t=anchor*T;
    bars.push({node:tree,i,span:U,axis:tree.axis,...point(at(t),t),angle:(vertical?-1:1)*Math.atan(slope(t))});
    edges.push({at,linear,feather:amount*U*Math.min(size,sizes[i+1])/200});
  });
  edges.push({at:()=>U,linear:true,feather:0});
  // A shared ramp may narrow near the tip of a wedge. Keep nonzero coverage
  // on both sides, including the last scanline and the zero-feather case.
  for(let i=1;i<edges.length-1;i++){
    const edge=edges[i];
    edge.radius=t=>{
      const mid=edge.at(t);
      const space=Math.min(mid-edges[i-1].at(t),edges[i+1].at(t)-mid);
      const slope=Math.abs(edge.at(Math.min(t+.5,T))-edge.at(Math.max(0,t-.5)));
      // Compensate for the tangent so a curve does not pinch the fade at its steepest part.
      const soft=edge.feather*Math.min(2,Math.hypot(1,slope));
      return Math.max(.5,Math.min(.4*space,Math.max(soft,.5*Math.max(1,slope))));
    };
  }
  // Exact extrema of the analytic profiles, including folds, supply the
  // source-image crop. Extra feather pixels do not change the composition.
  const extrema=({sweep:[.25,.75],wave:[1/3,2/3],arch:[.5],fold:[.5],petal:[.5]})[profile]||[];
  kids.forEach((band,j)=>{
    const lo=edges[j],hi=edges[j+1];
    const parts=band.kids||[band],weights=band.sizes||[1];
    let cursor=0,total=0,before=0;
    parts.forEach((leaf,k)=>{
      total+=weights[k];
      const first=cursor,last=k===parts.length-1?T:Math.round(T*total);
      const after=k===parts.length-1?0:Math.round(T*amount*Math.min(weights[k],weights[k+1])/200);
      if(k<parts.length-1){
        const u=(lo.at(last)+hi.at(last))/2;
        bars.push({node:band,span:T,axis:band.axis,i:k,...point(u,last)});
      }
      const range=(a,b)=>{
        const points=[a,b,...extrema.map(x=>x*T).filter(x=>x>a&&x<b)];
        return [Math.floor(Math.min(...points.map(lo.at))),Math.ceil(Math.max(...points.map(hi.at)))];
      };
      const [left,right]=range(first,last);
      const [wideLeft,wideRight]=range(first-before,last+after);
      const bleed=edge=>edge.radius?Math.ceil(Math.max(2*edge.feather,.5,amp*({fold:4,sweep:6.29,wave:9.43,arch:8,petal:6.29,flow:3.15}[profile]||2)/(2*T))):0;
      const start=Math.max(0,wideLeft-bleed(lo)),end=Math.min(U,wideRight+bleed(hi));
      const l=left-start,r=end-right,t=before,b=after;
      const pad=vertical?{l,r,t,b}:{l:t,r:b,t:l,b:r};
      cells[leaf.i]={i:leaf.i,...point(left,first),w:vertical?right-left:last-first,h:vertical?last-first:right-left,
        pad,contour:{vertical,lo,hi,first,last,start,end,before,after,turns:extrema.map(t=>t*T)}};
      cursor=last;before=after;
    });
  });
  return {cells,bars};
}
// Scan along the bands in cell coordinates, independently of export tiling.
// The same boundaries and half-widths drive every blend mode.
function maskLines(cell,W,H,ox,oy,visit){
  const {l,r,t:up,b:down}=cell.pad;
  const {vertical,lo,hi,first,last,start,before,after}=cell.contour||{
    vertical:true,first:0,last:cell.h,start:-l,before:up,after:down
  };
  const len=vertical?W:H;
  const row0=vertical?oy:ox,origin=start+(vertical?ox:oy);
  for(let row=0;row<(vertical?H:W);row++){
    const t=first-before+row0+row+.5;
    const a=(lo?lo.at(t):0)-origin,b=(hi?hi.at(t):cell.w)-origin;
    const p=lo?lo.radius?.(t)||0:l,q=hi?hi.radius?.(t)||0:r;
    const cross=before&&t<first+before?(t-first+before)/(2*before):after&&t>last-after?(last+after-t)/(2*after):1;
    const i0=Math.max(0,Math.floor(a-p)),i3=Math.min(len,Math.ceil(b+q));
    if(i0>=i3)continue;
    const i1=clamp(Math.ceil(a+p),i0,i3),i2=clamp(Math.floor(b-q),i1,i3);
    visit(row,a,b,p,q,cross,i0,i1,i2,i3);
  }
}
function bandMask(g,cell,W,H,scratch,ox=0,oy=0){
  const vertical=cell.contour?.vertical??true;
  const ctx=resizeCanvas(scratch,W,H);
  const buffer=ctx.createImageData(W,H),words=new Uint32Array(buffer.data.buffer);
  const inc=vertical?1:W;
  const curve=blendCurve();
  maskLines(cell,W,H,ox,oy,(row,a,b,p,q,cross,i0,i1,i2,i3)=>{
    const full=255*curve(cross);
    const base=vertical?row*W:row;
    const rgba=Math.round(full)*0x01010101;
    if(vertical)words.fill(rgba,base+i1,base+i2);
    else for(let j=base+i1*inc;j<base+i2*inc;j+=inc)words[j]=rgba;
    for(let i=i0===i1?i2:i0;i<i3;){
      const left=p?clamp(.5+(i+.5-a)/(2*p),0,1):1;
      const right=q?clamp(.5+(i+.5-b)/(2*q),0,1):0;
      words[base+i*inc]=Math.round(full*Math.max(0,curve(left)-curve(right)))*0x01010101;
      i++;if(i===i1)i=i2;
    }
  });
  ctx.putImageData(buffer,0,0);
  g.globalCompositeOperation='destination-in';g.drawImage(scratch,0,0);
}
