// AI inference lives in a dedicated worker. It receives model bytes and
// downsampled pixels from the editor, and never opens a network connection.
let booted=false;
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
  const {pixels,w,h,points}=input;
  self.postMessage({step:'正在分析选中区域',progress:.48});
  const values=preprocess(pixels,w,h,1024,'sam');
  const encoded=await enc.run({pixel_values:values});
  self.postMessage({step:'正在生成候选轮廓',progress:.83});
  const coords=points.flatMap(p=>[p.x*w,p.y*h]),labels=points.map(p=>BigInt(p.label??1));
  const output=await dec.run({...encoded,input_points:tensor(coords,[1,1,points.length,2]),input_labels:new ort.Tensor('int64',BigInt64Array.from(labels),[1,1,points.length])});
  return [0,1,2].map(i=>result(output.pred_masks.data.subarray(i*65536,(i+1)*65536),Math.round(w/4)||1,Math.round(h/4)||1,output.iou_scores.data[i],'点选'));
}
self.onmessage=async({data})=>{
  try{
    if(!booted){
      booted=true;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
      ort.env.wasm.wasmPaths={mjs:'embedded.mjs',wasm:URL.createObjectURL(new Blob([data.models.wasm],{type:'application/wasm'}))};ort.env.logLevel='error';
    }
    const candidates=(await (data.method==='quick'?automatic:interactive)(data.input,data.models)).filter(Boolean);
    candidates.sort((a,b)=>b.score-a.score);
    self.postMessage({candidates},candidates.map(c=>c.alpha.buffer));
  }catch(e){self.postMessage({error:String(e?.message||e).slice(0,350)})}
};
