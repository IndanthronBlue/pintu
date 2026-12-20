// AI inference lives in a dedicated worker. It receives model bytes and
// downsampled pixels from the editor, and never opens a network connection.
let booted=false,features=null;
const sessions=new Map();
async function load(label,bytes){
  if(!sessions.has(label)){
    const session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all',enableCpuMemArena:true});
    sessions.set(label,session);
  }
  return sessions.get(label);
}
const tensor=(data,shape)=>new ort.Tensor('float32',data instanceof Float32Array?data:Float32Array.from(data),shape);
const clamp01=x=>Math.max(0,Math.min(1,x));
function preprocess(data,w,h,size,kind){
  const n=size*size,out=new Float32Array(3*n);
  let multiplier=255;
  if(kind==='quick'){
    multiplier=1;
    for(let i=0;i<data.length;i+=4)multiplier=Math.max(multiplier,data[i],data[i+1],data[i+2]);
  }
  for(let y=0;y<h;y++)for(let x=0,j=y*size,i=y*w*4;x<w;x++,j++,i+=4){
    out[j]=(data[i]/multiplier-.485)/.229;
    out[j+n]=(data[i+1]/multiplier-.456)/.224;
    out[j+n*2]=(data[i+2]/multiplier-.406)/.225;
  }
  return tensor(out,[1,3,size,size]);
}
function result(values,w,h,score,method,raw=false){
  const alpha=new Uint8ClampedArray(w*h);
  let min=Infinity,max=-Infinity,count=0;
  if(raw)for(const v of values){min=Math.min(v,min);max=Math.max(v,max)}
  if(raw&&(max<.1||max-min<.08))return null;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=values[y*(raw?w:256)+x];
    const a=raw?clamp01((v-min)/(max-min)):1/(1+Math.exp(-v*1.35));
    alpha[y*w+x]=a*255;
    if(a>.5)count++;
  }
  if(count<4||count>w*h*.995)return null;
  return {alpha,w,h,score,method,coverage:count/(w*h)};
}
async function automatic(input,models){
  const model=await load('quick',models.quick);
  self.postMessage({step:'正在识别画面主体',progress:.55});
  const data=preprocess(input.pixels,input.w,input.h,320,'quick');
  const output=await model.run({[model.inputNames[0]]:data},[model.outputNames[0]]);
  return [result(output[model.outputNames[0]].data,320,320,.8,'自动',true)];
}
async function interactive(input,models){
  const enc=await load('vision',models.vision),dec=await load('decoder',models.decoder);
  const {pixels,w,h,points,source}=input;
  const reuse=source&&features?.source===source;
  if(!reuse){
    if(!pixels)throw Error('分析缓存已释放，请重试');
    if(features)for(const value of Object.values(features.encoded))value.dispose?.();
    features=null;
    self.postMessage({step:'正在分析选中区域',progress:.48});
    const values=preprocess(pixels,w,h,1024,'sam');
    features={source,encoded:await enc.run({pixel_values:values})};
    values.dispose?.();
  }
  const {encoded}=features;
  self.postMessage({step:reuse?'正在按标记调整轮廓':'正在生成候选轮廓',progress:.83});
  const coords=points.flatMap(p=>[p.x*w,p.y*h]),labels=points.map(p=>BigInt(p.label??1));
  const output=await dec.run({...encoded,input_points:tensor(coords,[1,1,points.length,2]),input_labels:new ort.Tensor('int64',BigInt64Array.from(labels),[1,1,points.length])});
  const options=[0,1,2].map(i=>result(output.pred_masks.data.subarray(i*65536,(i+1)*65536),Math.round(w/4)||1,Math.round(h/4)||1,output.iou_scores.data[i],'点选'));
  for(const value of Object.values(output))value.dispose?.();
  return options;
}
async function localMatte({rgba,trimap,w,h},models){
  if(w!==512||h!==512||rgba.length!==4*w*h||trimap.length!==w*h)throw Error('增强模型的输入尺寸不正确');
  const model=await load('matte',models.matte);
  if(model.inputNames.length!==1||model.inputNames[0]!=='pixel_values'||model.outputNames[0]!=='alphas')throw Error('增强模型的接口不受支持');
  const n=w*h,data=new Float32Array(4*n);
  for(let i=0;i<n;i++){
    const j=i*4;
    for(let c=0;c<3;c++)data[c*n+i]=rgba[j+c]/127.5-1;
    data[3*n+i]=trimap[i]/255;
  }
  const pixels=tensor(data,[1,4,h,w]);
  const output=await model.run({pixel_values:pixels});
  const t=output.alphas;
  if(t.type!=='float32'||t.dims.join(',')!=='1,1,512,512')throw Error('增强模型返回了不受支持的格式');
  const alpha=new Uint8ClampedArray(n),pred=t.data;
  for(let i=0;i<n;i++){
    if(!Number.isFinite(pred[i]))throw Error('增强模型未返回有效透明度');
    alpha[i]=trimap[i]===128?clamp01(pred[i])*255:trimap[i];
  }
  pixels.dispose?.();t.dispose?.();
  return [{w,h,alpha}];
}
self.onmessage=async({data})=>{
  try{
    if(!booted){
      booted=true;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
      // file:// workers on WebKit cannot fetch their own opaque blob URLs.
      // The verified runtime is already here, so pass it directly to ORT.
      ort.env.wasm.wasmPaths={mjs:'embedded.mjs'};
      ort.env.wasm.wasmBinary=new Uint8Array(data.models.wasm);
      ort.env.logLevel='error';
    }
    const run=data.method==='edge'?edgePrediction:data.method==='wild'?wildlife:
      data.method==='quick'?automatic:data.method==='matte'?localMatte:interactive;
    const candidates=(await run(data.input,data.models)).filter(Boolean);
    candidates.sort((a,b)=>b.score-a.score);
    self.postMessage({candidates},candidates.map(c=>c.alpha.buffer));
  }catch(e){self.postMessage({error:String(e?.message||e).slice(0,350)})}
};
