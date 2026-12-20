// The same eight channels used by training/edge/network.py. A summed-area
// table keeps the cost of the 17 px colour average independent of radius.
function edgeFeatures(rgba,seed,w,h){
  const n=w*h,stride=w+1,values=new Float32Array(8*n);
  const summed=new Uint32Array(stride*(h+1));
  for(let ch=0;ch<3;ch++){
    for(let y=0;y<h;y++){
      let total=0;
      for(let x=0,j=(y+1)*stride+1,i=y*w;x<w;x++,j++,i++){
        const c=rgba[4*i+ch];
        values[i+n*ch]=c/127.5-1;
        total+=c;summed[j]=summed[j-stride]+total;
      }
    }
    for(let y=0;y<h;y++){
      const lo=Math.max(0,y-8),hi=Math.min(h,y+9);
      for(let x=0,i=y*w;x<w;x++,i++){
        const l=Math.max(0,x-8),r=Math.min(w,x+9);
        const sum=summed[hi*stride+r]-summed[hi*stride+l]-summed[lo*stride+r]+summed[lo*stride+l];
        const diff=(rgba[i*4+ch]-sum/((r-l)*(hi-lo)))*8/255;
        values[i+(4+ch)*n]=diff;values[i+7*n]+=Math.abs(diff)/3;
      }
    }
  }
  for(let i=0;i<n;i++)values[3*n+i]=seed[i]/127.5-1;
  return values;
}
async function edgePrediction({rgba,seed,w,h},models){
  if(w>512||h>512||w<8||h<8||w%8||h%8||seed.length!==w*h||rgba.length!==w*h*4)throw Error('边缘输入尺寸异常');
  const model=await load('edge',models.edge);
  const features=tensor(edgeFeatures(rgba,seed,w,h),[1,8,h,w]);
  let out;
  try{
    out=await model.run({features});
    const result=out.matte;
    if(result?.type!=='float32'||result.dims.join(',')!==[1,2,h,w].join(','))throw Error('边缘模型输出格式异常');
    const alpha=new Uint8ClampedArray(2*w*h),data=result.data;
    for(let i=0;i<alpha.length;i++){
      if(!Number.isFinite(data[i]))throw Error('边缘模型未返回有效数据');
      alpha[i]=data[i]*255;
    }
    return [{w,h,alpha}];
  }finally{features.dispose?.();out?.matte.dispose?.()}
}
