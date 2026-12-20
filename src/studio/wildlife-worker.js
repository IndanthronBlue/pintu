// Class-aware animal masks. All analysis windows are measured in pixels of the
// downsampled source, never in the current canvas or screen coordinates.
// RTMDet-Ins S (OpenMMLab, Apache-2.0) emits ten animal scores, distances
// and 169 dynamic-filter parameters per grid location. We decode only the
// retained instances, keeping temporary memory bounded on phones.
const wildClip=(v,max)=>Math.max(0,Math.min(v,max));
const wildArea=b=>b.w*b.h;
function wildOverlap(a,b){
  const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
  const h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
  const both=Math.max(0,w)*Math.max(0,h);
  return both/Math.max(1,wildArea(a)+wildArea(b)-both);
}
function wildCrop(box,img,pad){
  const margin=pad*Math.max(box.w,box.h);
  const x=Math.max(0,Math.floor(box.x-margin)),y=Math.max(0,Math.floor(box.y-margin));
  return {x,y,w:Math.min(img.w,Math.ceil(box.x+box.w+margin))-x,
    h:Math.min(img.h,Math.ceil(box.y+box.h+margin))-y};
}
function wildSample(img,rect,w,h,flip=false){
  const {pixels,w:iw,h:ih}=img,rgba=new Uint8ClampedArray(4*w*h);
  const dx=rect.w/w,dy=rect.h/h;
  for(let y=0;y<h;y++){
    const py=wildClip(rect.y+(y+.5)*dy-.5,ih-1),iy=py|0,fy=py-iy;
    for(let x=0,j=y*w*4;x<w;x++,j+=4){
      const px=wildClip(rect.x+((flip?w-1-x:x)+.5)*dx-.5,iw-1),ix=px|0,fx=px-ix;
      const a=4*(iy*iw+ix),b=ix+1<iw?a+4:a,t=iy+1<ih?4*iw:0;
      for(let c=0;c<3;c++){
        rgba[j+c]=((1-fx)*pixels[a+c]+fx*pixels[b+c])*(1-fy)+
          ((1-fx)*pixels[a+t+c]+fx*pixels[b+t+c])*fy;
      }
      rgba[j+3]=255;
    }
  }
  return rgba;
}
function wildInput(img,rect,flip,stretch){
  const k=640/Math.max(rect.w,rect.h);
  const w=Math.max(1,Math.round(rect.w*k)),h=Math.max(1,Math.round(rect.h*k));
  const rgb=wildSample(img,rect,w,h,flip),n=640*640;
  let gain=1,bias=0;
  if(stretch){
    // Use a restrained percentile stretch on a second view only. Shadows
    // under foliage retain colour relationships and the source is unchanged.
    const bins=new Uint32Array(256);
    for(let i=0;i<rgb.length;i+=4)bins[(rgb[i]+2*rgb[i+1]+rgb[i+2])>>2]++;
    let dark=0,light=255,tails=w*h*.025;
    while(dark<255&&(tails-=bins[dark])>0)dark++;
    tails=w*h*.025;
    while(light>0&&(tails-=bins[light])>0)light--;
    gain=Math.max(1,Math.min(1.7,218/Math.max(1,light-dark)));
    bias=128-(light+dark)*.5*gain;
  }
  const input=new Float32Array(3*n);
  for(const [ch,mean,std] of [[0,103.53,57.375],[1,116.28,57.12],[2,123.675,58.395]]){
    input.fill((114-mean)/std,ch*n,(ch+1)*n);
    for(let y=0;y<h;y++)for(let x=0,i=ch*n+y*640,p=4*y*w+2-ch;x<w;x++,p+=4,i++){
      input[i]=(wildClip(rgb[p]*gain+bias,255)-mean)/std;
    }
  }
  return {w,h,rect,flip,input:tensor(input,[1,3,640,640])};
}
function wildBoxes(outputs,view){
  const boxes=[],{w,h,rect:r,flip}=view;
  for(const stride of [8,16,32]){
    const f=outputs['level'+stride].data,m=640/stride,n=m*m;
    for(let i=0;i<n;i++){
      let score=0,cls=0;
      for(let j=0;j<10;j++)if(f[j*n+i]>score){score=f[j*n+i];cls=j}
      if(score<.055)continue;
      const cx=(i%m)*stride,cy=Math.floor(i/m)*stride;
      if(cx>w+stride||cy>h+stride)continue;
      const l=wildClip(cx-f[10*n+i]*stride,w),t=wildClip(cy-f[11*n+i]*stride,h);
      const x2=wildClip(cx+f[12*n+i]*stride,w),y2=wildClip(cy+f[13*n+i]*stride,h);
      if(x2-l<4||y2-t<4)continue;
      const box={x:r.x+(flip?w-x2:l)*r.w/w,y:r.y+t*r.h/h,w:(x2-l)*r.w/w,h:(y2-t)*r.h/h};
      boxes.push({score,cls,cx,cy,stride,box,f,i,n});
    }
  }
  const kept=[];
  // Class-agnostic suppression avoids two masks of one unfamiliar species.
  for(const p of boxes.sort((a,b)=>b.score-a.score)){
    if(kept.some(q=>wildOverlap(p.box,q.box)>.58))continue;
    kept.push(p);
    if(kept.length===12)break;
  }
  return kept;
}
function wildMask(p,basis,view){
  const {f,i,n,cx,cy,stride,box,score,cls}=p;
  const z=Float32Array.from({length:169},(_,j)=>f[(14+j)*n+i]);
  const map=new Float32Array(6400),a=new Float32Array(10),b=new Float32Array(8);
  for(let y=0;y<80;y++)for(let x=0,j=y*80;x<80;x++,j++){
    a[0]=(cx/8-x)/stride;a[1]=(cy/8-y)/stride;
    for(let k=0;k<8;k++)a[k+2]=basis[j+6400*k];
    for(let k=0;k<8;k++){
      let v=z[152+k];
      for(let d=0;d<10;d++)v+=a[d]*z[10*k+d];
      b[k]=Math.max(0,v);
    }
    let out=z[168];
    for(let k=0;k<8;k++){
      let v=z[160+k];
      for(let d=0;d<8;d++)v+=b[d]*z[80+8*k+d];
      out+=Math.max(0,v)*z[144+k];
    }
    map[j]=out;
  }
  const {rect,flip,w,h}=view;
  return {score,cls,box,map,rect,flip,w,h};
}
async function wildPass(model,img,rect,flip=false,stretch=false){
  const view=wildInput(img,rect,flip,stretch);
  let outputs;
  try{
    outputs=await model.run({image:view.input});
    const list=wildBoxes(outputs,view),basis=outputs.basis.data;
    const min=Math.max(.055,(list[0]?.score||0)*.33);
    return list.filter(p=>p.score>=min).slice(0,8).map(p=>wildMask(p,basis,view));
  }finally{
    view.input.dispose?.();
    if(outputs)for(const value of Object.values(outputs))value.dispose?.();
  }
}
function wildAt(m,x,y){
  const {map,rect:r,box:b}=m;
  if(x<r.x||y<r.y||x>=r.x+r.w||y>=r.y+r.h)return 0;
  // Dynamic filters can fire on unrelated far-away shapes. Keep enough
  // room around the predicted body for outstretched legs and thin tails.
  const pad=.15*Math.max(b.w,b.h);
  if(x<b.x-pad||y<b.y-pad||x>b.x+b.w+pad||y>b.y+b.h+pad)return 0;
  const u=(x-r.x)/r.w;
  const px=wildClip((m.flip?1-u:u)*m.w/8-.5,79),py=wildClip((y-r.y)*m.h/(8*r.h)-.5,79);
  const a=px|0,c=py|0,t=a<79?1:0,s=c<79?80:0,j=c*80+a,fx=px-a,fy=py-c;
  const logit=((1-fx)*map[j]+fx*map[j+t])*(1-fy)+((1-fx)*map[j+s]+fx*map[j+s+t])*fy;
  return 1/(1+Math.exp(-logit*1.35));
}
// Associate masks, not just boxes. A second animal partially inside another
// box can have almost no actual silhouette in common with the first one.
function wildMatch(a,b){
  const d=wildOverlap(a.box,b.box);
  if(d<.12)return 0;
  const t=a.box;
  let same=0,aa=0,bb=0;
  for(let i=0;i<16;i++)for(let j=0;j<16;j++){
    const x=t.x+(j+.5)*t.w/16,y=t.y+(i+.5)*t.h/16;
    const p=wildAt(a,x,y)>.45,q=wildAt(b,x,y)>.45;
    if(p)aa++;
    if(q)bb++;
    if(p&&q)same++;
  }
  return .4*d+.6*same/Math.max(1,aa+bb-same);
}
// A wing, head or tail can outrank the complete animal. Suppress that
// duplicate only when the larger mask actually covers the smaller one.
// A neighbouring animal inside the same bounding box is not sufficient.
function wildFragment(part,whole){
  if(whole===part||part.cls!==whole.cls||whole.score<Math.max(.5,part.score*.72))return false;
  const a=part.box,b=whole.box;
  if(wildArea(a)*1.5>wildArea(b))return false;
  const iw=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
  const ih=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
  if(iw<=0||ih<=0||iw*ih<.8*wildArea(a))return false;
  let active=0,common=0;
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    const u=a.x+(x+.5)*a.w/16,v=a.y+(y+.5)*a.h/16;
    if(wildAt(part,u,v)<.45)continue;
    active++;
    if(wildAt(whole,u,v)>.45)common++;
  }
  return active>=12&&common>=active*.85;
}
function wildCollect(passes){
  const groups=[];
  const raw=passes.flat().sort((a,b)=>b.score-a.score);
  const candidates=raw.filter(p=>!raw.some(q=>wildFragment(p,q)));
  for(const p of candidates){
    const group=groups.find(g=>wildMatch(g.first,p)>.39);
    if(group){
      if(!group.views.some(m=>m.rect===p.rect&&m.flip===p.flip))group.views.push(p);
      continue;
    }
    groups.push({first:p,views:[p]});
  }
  for(const g of groups){
    g.rank=g.first.score+Math.min(.11,(g.views.length-1)*.065);
  }
  groups.sort((a,b)=>b.rank-a.rank);
  const min=Math.max(.25,(groups[0]?.rank||0)*.54);
  return groups.filter((g,i)=>!i||g.rank>=min).slice(0,6);
}

function wildInterior(m,img){
  const {box:b,rect:r}=m;
  // A true image edge may crop a subject. An internal seam may not.
  return !(r.x>0&&b.x<r.x+.018*r.w||r.y>0&&b.y<r.y+.018*r.h||
    r.x+r.w<img.w-.01&&b.x+b.w>r.x+r.w*.982||
    r.y+r.h<img.h-.01&&b.y+b.h>r.y+r.h*.982);
}
function wildCombine(whole,tiles){
  const base=wildCollect(whole);
  if(!tiles.length)return base;
  const combined=wildCollect([...whole,...tiles]);
  if(!whole[0].length||whole[0][0].score<.36)return combined;
  // A close view of the head can outscore a complete body. Preserve strong
  // full-image instances and add only distinct, well-supported discoveries.
  for(const g of combined){
    const fromTile=m=>m.rect.w<whole[0][0].rect.w;
    if(g.rank<Math.max(.35,base[0].rank*.48)||!g.views.some(fromTile))continue;
    const match=base.find(b=>Math.max(wildMatch(b.first,g.first),wildMatch(g.first,b.first))>.20);
    if(!match){base.push(g);continue}
    const view=g.views.find(m=>fromTile(m)&&Math.min(wildMatch(match.first,m),wildMatch(m,match.first))>.62);
    if(view&&!match.views.includes(view)&&match.views.length<3)match.views.push(view);
  }
  return base.slice(0,6);
}
// Locally reconcile the instance prior with the high-resolution saliency
// pass. Agreement is measured per animal, so a branch or companion that
// spans the crop cannot override a much smaller semantic silhouette.
function wildMerge(base,local){
  if(!local)return base;
  let common=0,all=0;
  for(let i=0;i<base.length;i++){
    const a=base[i]>=.5,b=local[i]>=128;
    if(a||b)all++;
    if(a&&b)common++;
  }
  const iou=common/Math.max(1,all);
  if(iou<.28)return base;
  const gain=.65*clamp01((iou-.28)/.46);
  const out=new Float32Array(base.length);
  for(let i=0;i<out.length;i++){
    const a=base[i],b=local[i]/255;
    // Disagreement in the core is more likely a missing wing than an
    // exposed background. Outside, guard against picking up a whole perch.
    const weight=gain*(.42+.58*clamp01(4*Math.min(a,1-a)));
    out[i]=a+weight*(b-a);
  }
  return out;
}
// Propagate trusted colour evidence through uncertain pixels. For each
// location the two weighted RGB distributions are local to the same part
// of the silhouette. No global colour key is used for camouflaged animals.
function wildGuide(mask,rgba,n){
  const out=new Uint8ClampedArray(n*n);
  for(let y=0;y<n;y++)for(let x=0,i=y*n;x<n;x++,i++){
    const a=mask[i],j=i*4;
    if(a<.018||a>.982){out[i]=a>.5?255:0;continue}
    let wr=0,wg=0,wb=0,w=0,br=0,bg=0,bb=0,b=0,wv=0,bv=0;
    for(let dy=-9;dy<=9;dy+=2){
      const py=y+dy;if(py<0||py>=n)continue;
      for(let dx=-9;dx<=9;dx+=2){
        const px=x+dx;if(px<0||px>=n)continue;
        const k=py*n+px,p=k*4,t=mask[k],q=1/(1+(dx*dx+dy*dy)/30);
        const f=t**4*q,z=(1-t)**4*q;
        const r=rgba[p],g=rgba[p+1],blue=rgba[p+2],len=r*r+g*g+blue*blue;
        wr+=f*r;wg+=f*g;wb+=f*blue;w+=f;wv+=f*len;
        br+=z*r;bg+=z*g;bb+=z*blue;b+=z;bv+=z*len;
      }
    }
    let v=a;
    if(w>.45&&b>.45){
      wr/=w;wg/=w;wb/=w;br/=b;bg/=b;bb/=b;
      const variance=Math.max(0,wv/w-wr*wr-wg*wg-wb*wb)+Math.max(0,bv/b-br*br-bg*bg-bb*bb);
      const r=wr-br,g=wg-bg,blue=wb-bb,d2=r*r+g*g+blue*blue;
      const val=clamp01(((rgba[j]-br)*r+(rgba[j+1]-bg)*g+(rgba[j+2]-bb)*blue)/(d2+1));
      const gain=.86*d2/(d2+variance*1.35+130)*clamp01(5*Math.min(a,1-a));
      v+=gain*(val-a);
    }
    out[i]=255*clamp01(.5+(v-.5)*1.12);
  }
  return out;
}
// A saliency crop sometimes carries a very faint copy of the perch all the
// way to the crop boundary. Attenuate only low-opacity pixels far from
// supported detail. The core, isolated toes and soft fringes close to them
// are unchanged. This runs before union, brush edits and original-pixel repair.
function wildFringe(alpha,n){
  const distance=new Uint8Array(alpha.length);
  for(let i=0;i<alpha.length;i++)distance[i]=alpha[i]>=96?0:18;
  for(const s of [1,-1]){
    let i=s===1?0:distance.length-1;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++,i+=s){
      if(!distance[i])continue;
      let d=distance[i];
      if(x)d=Math.min(d,distance[i-s]+1);
      if(y){
        const j=i-s*n;
        d=Math.min(d,distance[j]+1);
        if(x)d=Math.min(d,distance[j-s]+1);
        if(x+1<n)d=Math.min(d,distance[j+s]+1);
      }
      distance[i]=d;
    }
  }
  const curve=t=>t*t*(3-2*t);
  for(let i=0;i<alpha.length;i++){
    if(!alpha[i]||distance[i]<=5)continue;
    const far=curve((distance[i]-5)/13);
    const weak=curve(clamp01((96-alpha[i])/52));
    alpha[i]*=1-far*weak;
  }
}
async function wildSaliency(quick,rgba){
  const input=preprocess(rgba,320,320,320,'quick'),key=quick.outputNames[0];
  let out;
  try{
    out=await quick.run({[quick.inputNames[0]]:input},[key]);
    return result(out[key].data,320,320,.8,'自动',true);
  }finally{input.dispose?.();out?.[key].dispose?.()}
}
async function wildDetail(img,group,quick,index){
  const {first,views,rank}=group,crop=wildCrop(first.box,img,.19);
  const n=320,rgba=wildSample(img,crop,n,n);
  const prior=new Float32Array(n*n);
  let count=0;
  for(const view of views.slice(0,3)){
    const weight=view===first?1:Math.max(.4,view.score/first.score);
    for(let y=0;y<n;y++){
      const v=crop.y+(y+.5)*crop.h/n;
      for(let x=0,i=y*n;x<n;x++,i++){
        const u=crop.x+(x+.5)*crop.w/n;
        prior[i]+=weight*wildAt(view,u,v);
      }
    }
    count+=weight;
  }
  for(let i=0;i<prior.length;i++)prior[i]/=count;
  const local=index<3?await wildSaliency(quick,rgba):null;
  const alpha=wildGuide(wildMerge(prior,local?.alpha),rgba,n);
  wildFringe(alpha,n);
  let area=0;
  for(const a of alpha)if(a>=128)area++;
  if(area<40||area>n*n*.994)return null;
  const {x,y,w,h}=crop;
  return {alpha,w:n,h:n,coverage:area/(n*n),crop:{x:x/img.w,y:y/img.h,w:w/img.w,h:h/img.h},
    method:'动物',score:rank,weak:rank<.35,kind:'individual'};
}
function wildUnion(items,img){
  const k=720/Math.max(img.w,img.h),w=Math.max(1,Math.round(img.w*k)),h=Math.max(1,Math.round(img.h*k));
  const alpha=new Uint8ClampedArray(w*h);
  for(const item of items){
    const {crop:r,w:iw,h:ih,alpha:a}=item;
    for(let y=Math.max(0,Math.floor(r.y*h));y<Math.min(h,(r.y+r.h)*h);y++){
      const v=((y+.5)/h-r.y)*ih/r.h-.5;
      if(v<-.5||v>=ih-.5)continue;
      const iy=Math.max(0,v|0),fy=Math.max(0,v-iy),dy=iy+1<ih?iw:0;
      for(let x=Math.max(0,Math.floor(r.x*w));x<Math.min(w,(r.x+r.w)*w);x++){
        const u=((x+.5)/w-r.x)*iw/r.w-.5;
        if(u<-.5||u>=iw-.5)continue;
        const ix=Math.max(0,u|0),fx=Math.max(0,u-ix),j=iy*iw+ix,dx=ix+1<iw?1:0;
        const val=((1-fx)*a[j]+fx*a[j+dx])*(1-fy)+((1-fx)*a[j+dy]+fx*a[j+dy+dx])*fy;
        alpha[y*w+x]=Math.max(alpha[y*w+x],val);
      }
    }
  }
  return {w,h,alpha,label:'全部主体',method:'动物',score:2,kind:'all',weak:items.some(m=>m.weak)};
}
async function wildlife(img,models){
  const net=await load('wild',models.wild),quick=await load('quick',models.quick);
  const step=(progress,step)=>self.postMessage({step,progress});
  const full={x:0,y:0,w:img.w,h:img.h};
  step(.42,'正在定位鸟类和其他动物');
  const passes=[await wildPass(net,img,full)];
  const first=passes[0][0];
  if(!first||first.score<.36){
    step(.51,'调整明暗，复查林下和近色区域');
    passes.push(await wildPass(net,img,full,true,true));
    const center={x:.14*img.w,y:.14*img.h,w:.72*img.w,h:.72*img.h};
    step(.54,'复查画面中央的小目标');
    passes.push((await wildPass(net,img,center)).filter(m=>wildInterior(m,img)));
  }
  const tiles=[];
  if(img.deep){
    // Overlap by 28% of the source. Never combine a clipped partial mask
    // with an intact full-view animal merely because their boxes intersect.
    for(let i=0;i<4;i++){
      step(.55+.055*i,'分区细搜 · '+(i+1)+' / 4');
      const r={x:(i%2)*.36*img.w,y:(i>>1)*.36*img.h,w:.64*img.w,h:.64*img.h};
      const found=await wildPass(net,img,r);
      tiles.push(found.filter(m=>wildInterior(m,img)));
    }
  }
  const groups=wildCombine(passes,tiles),items=[];
  for(const [index,group] of groups.entries()){
    step(.76+.2*index/groups.length,'核对动物轮廓 · '+(index+1)+' / '+groups.length);
    const item=await wildDetail(img,group,quick,index);
    if(item)items.push(item);
  }
  items.sort((a,b)=>a.crop.x+a.crop.w*.5-b.crop.x-b.crop.w*.5);
  items.forEach((item,i)=>{item.label=items.length>1?'个体 '+(i+1):'动物轮廓';item.score=1-i*.05});
  if(items.length>1)items.unshift(wildUnion(items,img));
  if(!items.length||items[0].weak){
    step(.96,'核对通用轮廓');
    const alt=await wildSaliency(quick,wildSample(img,full,320,320));
    if(alt){
      alt.label='通用轮廓';alt.kind='fallback';alt.weak=true;alt.score=.2;
      if(items.length&&groups[0].rank<.09){alt.score=1.5;items.unshift(alt)}
      else items.push(alt);
    }
  }
  return items;
}
