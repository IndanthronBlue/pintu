function linearMix(t){return t}
function smoothMix(t){return t*t*(3-2*t)}

// A blurred step is the integral of a Gaussian. Normalize the finite interval
// so neighbouring photos always add to one, even at the ends of the feather.
const normalCDF=(()=>{
  const values=new Float64Array(1025);
  for(let i=1;i<values.length;i++){
    const z=((i-.5)/1024-.5)*5.5;
    values[i]=values[i-1]+Math.exp(-.5*z*z);
  }
  for(let i=1;i<values.length;i++)values[i]/=values[1024];
  return values;
})();
function gaussianMix(t){
  if(t<=0||t>=1)return t;
  const f=t*1024,i=Math.floor(f);
  return normalCDF[i]+(normalCDF[i+1]-normalCDF[i])*(f-i);
}
function blendCurve(){
  if(!state.blend)return linearMix;
  return state.blendMode==='smooth'?smoothMix:state.blendMode==='gaussian'?gaussianMix:linearMix;
}
function usingMultiband(){return state.blend>0&&state.blendMode==='multi'&&state.items.length>1}

// Two low-pass levels plus the original form a three-band Laplacian
// decomposition. Build small levels for the whole cell once, so tiles sample
// exactly the same colours on both sides of any strip boundary.
function blendPyramid(box,W,H,raster){
  const span=Math.min(box.w,box.h)*state.blend/100;
  const temp=exportCanvas();
  function level(pitch){
    const step=Math.max(1,pitch,Math.sqrt(W*H/320000),W/2048,H/2048);
    const w=Math.max(1,Math.round(W/step)),h=Math.max(1,Math.round(H/step));
    const ctx=resizeCanvas(temp,w,h);
    raster(ctx,w/W,h/H,0,0,'high');
    const pixels=ctx.getImageData(0,0,w,h).data;
    if(ctx.isContextLost?.()||pixels[3]!==255)throw Error('无法生成融合图层，请释放内存后重试。');
    // Separable binomial low pass with edge replication.
    function blur(src,dst,rows,n,offset,stride){
      for(let y=0;y<rows;y++){
        for(let x=0,i=y*offset;x<n;x++,i+=stride){
          const a=x>0?i-stride:i,b=x>1?i-2*stride:a;
          const c=x+1<n?i+stride:i,d=x+2<n?i+2*stride:c;
          for(let k=0;k<3;k++){
            dst[i+k]=(src[b+k]+4*src[a+k]+6*src[i+k]+4*src[c+k]+src[d+k])/16;
          }
        }
      }
    }
    const pass=new Uint8ClampedArray(pixels.length);
    blur(pixels,pass,h,w,w*4,4);
    blur(pass,pixels,w,h,4,w*4);
    return {pixels,w,h,sx:w/W,sy:h/H};
  }
  try{return [level(span*.045),level(span*.23)]}
  finally{temp.width=temp.height=1}
}
function addLevel(sum,pos,level,x,y,weight){
  const {w,h,sx,sy,pixels}=level;
  const u=clamp(x*sx-.5,0,w-1),v=clamp(y*sy-.5,0,h-1);
  const i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j;
  const a=(j*w+i)*4,b=i+1<w?a+4:a,c=j+1<h?a+w*4:a,d=c+(b-a);
  const k0=(1-fx)*(1-fy)*weight,k1=fx*(1-fy)*weight,k2=(1-fx)*fy*weight,k3=fx*fy*weight;
  for(let k=0;k<3;k++)
    sum[pos+k]+=pixels[a+k]*k0+pixels[b+k]*k1+pixels[c+k]*k2+pixels[d+k]*k3;
}
function narrower(t,factor){return smoothMix(clamp(.5+(t-.5)*factor,0,1))}
function blendBands(frame,cell,g,ox,oy,dx,dy){
  const {width:tw,height:th}=frame.ctx.canvas;
  const {width:w,height:h}=g.canvas;
  const original=g.getImageData(0,0,w,h).data;
  if(g.isContextLost?.()||original[3]!==255)throw Error('当前分块未能完整绘制，请释放内存后重试。');
  const sum=frame.bands??=new Float32Array(tw*th*3);
  const [fine,coarse]=cell.pyramid;
  const vertical=cell.contour?.vertical??true;
  const ds=vertical?4:w*4,dd=vertical?3:tw*3;
  maskLines(cell,w,h,ox,oy,(row,a,b,p,q,cross,i0,i1,i2,i3)=>{
    const origin=vertical?row*w*4:row*4;
    const dest=((dy+(vertical?row:0))*tw+dx+(vertical?0:row))*3;
    const cx=smoothMix(cross),cm=narrower(cross,2.5),ch=narrower(cross,8);
    for(let i=i0,s=origin+i0*ds,out=dest+i0*dd;i<i3;i++,s+=ds,out+=dd){
      if(cross===1&&i>=i1&&i<i2){
        // The entire spectrum belongs to one photo away from any seam.
        sum[out]=original[s];sum[out+1]=original[s+1];sum[out+2]=original[s+2];
        continue;
      }
      const t=p&&i+.5<a+p?clamp(.5+(i+.5-a)/(2*p),0,1):
        q&&i+.5>b-q?clamp(.5+(b-i-.5)/(2*q),0,1):1;
      if(!t)continue;
      const low=cx*smoothMix(t),mid=cm*narrower(t,2.5),high=ch*narrower(t,8);
      // high*(original-fine) + mid*(fine-coarse) + low*coarse.
      // Signs matter here. Clamp only after summing all neighbours.
      sum[out]+=high*original[s];sum[out+1]+=high*original[s+1];sum[out+2]+=high*original[s+2];
      const x=ox+(vertical?i:row)+.5,y=oy+(vertical?row:i)+.5;
      if(mid!==high)addLevel(sum,out,fine,x,y,mid-high);
      if(low!==mid)addLevel(sum,out,coarse,x,y,low-mid);
    }
  });
}
function finishBands(frame){
  const {ctx,bands}=frame;
  const result=ctx.createImageData(ctx.canvas.width,ctx.canvas.height),data=result.data;
  for(let i=0,j=0;i<bands.length;i+=3,j+=4){
    data[j]=bands[i];data[j+1]=bands[i+1];data[j+2]=bands[i+2];data[j+3]=255;
  }
  ctx.putImageData(result,0,0);
  frame.bands=null;
}
