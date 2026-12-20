// The output can exceed a browser's maximum canvas dimensions. Render a
// bounded group of scanlines at a time; send them to a single encoder, never
// allocate a canvas, a pixel buffer or an uncompressed file the size of the poster.
function needsStrips(w,h){
  return w>8192||h>8192||w*h>(usingMultiband()?4000000:16000000);
}
function stripBudget(){return matchMedia('(pointer:coarse)').matches?2000000:5900000}
function exportCanvas(){
  const c=document.createElement('canvas');
  c.getContext('2d',{willReadFrequently:true});
  return c;
}
function abortIfNeeded(signal){
  if(signal.aborted)throw new DOMException('已取消导出','AbortError');
}
function makeEncoder(signal){
  const source=$('stripWorker').textContent;
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  let worker,fail,fatal;
  try{worker=new Worker(url)}catch(e){URL.revokeObjectURL(url);throw Error('无法启动大图编码器，请使用新版 Chrome、Edge 或 Safari。')}
  function stop(){
    worker.terminate();URL.revokeObjectURL(url);
    signal.removeEventListener('abort',cancel);
  }
  function cancel(){
    stop();fail?.(new DOMException('已取消导出','AbortError'));
  }
  signal.addEventListener('abort',cancel,{once:true});
  worker.onerror=event=>{
    event.preventDefault();
    fatal=Error(event.message||'大图编码器启动失败，请更换浏览器重试。');
    fail?.(fatal);
  };
  return {
    stop,
    push(part){
      abortIfNeeded(signal);
      if(fatal)throw fatal;
      return new Promise((resolve,reject)=>{
        fail=reject;
        worker.onmessage=({data})=>{
          fail=null;
          if(data.error)reject(Error(data.error));
          else resolve(data.blob);
        };
        worker.postMessage(part,[part.pixels]);
      });
    }
  };
}
async function largeExport(width,height,format,signal,progress){
  const encoder=makeEncoder(signal);
  const mobile=matchMedia('(pointer:coarse)').matches;
  const tileWidth=3072;
  const stripePixels=usingMultiband()?Math.min(stripBudget(),3000000):stripBudget();
  const step=Math.max(8,Math.min(512,Math.floor(stripePixels/width/8)*8));
  const {cells}=geometry(state.tree,width,height,state.blend);
  for(const c of cells)c.placement=crop(state.items[c.i],c);
  const tmp=exportCanvas(),mask=exportCanvas(),frames=[];
  for(let x=0;x<width;x+=tileWidth){
    const c=exportCanvas();
    c.width=Math.min(width-x,tileWidth);
    frames.push({ctx:c.getContext('2d'),tmp,mask,cells,tile:{x,y:0,width,height}});
  }
  // Pin a bounded set of recurring source images, release each when its
  // final row is rendered. Oversize sources are decoded one at a time.
  const cache=new Map(),budget=(mobile?32:96)*1000000;
  let cached=0,logo=null,blob;
  try{
    if(state.logo.on&&state.logo.key)logo=await decode(assets.get(state.logo.key).file);
    for(let y=0;y<height;y+=step){
      abortIfNeeded(signal);
      const rows=Math.min(step,height-y);
      for(const f of frames){
        const {ctx}=f;
        f.tile.y=y;
        if(ctx.canvas.height!==rows)ctx.canvas.height=rows;
        ctx.resetTransform();ctx.globalCompositeOperation='source-over';
        ctx.fillStyle='black';ctx.fillRect(0,0,ctx.canvas.width,rows);
        ctx.globalCompositeOperation='lighter';
      }
      for(const c of cells){
        if(c.y-c.pad.t>=y+rows||c.y+c.h+c.pad.b<=y)continue;
        abortIfNeeded(signal);
        const key=state.items[c.i].key,asset=assets.get(key);
        const image=cache.get(key)||await decode(asset.file);
        const size=image.width*image.height;
        try{
          abortIfNeeded(signal);
          for(const f of frames)paintCell(f,c,image,'high');
          if(y+rows>=c.y+c.h+c.pad.b)c.pyramid=null;
        }finally{
          if(y+rows>=c.y+c.h+c.pad.b||(!cache.has(key)&&size+cached>budget)){
            if(cache.delete(key))cached-=size;
            image.close?.();
          }else if(!cache.has(key)){cache.set(key,image);cached+=size}
        }
      }
      const pixels=new Uint8Array(width*rows*4);
      for(const f of frames){
        const {ctx,tile}=f,tw=ctx.canvas.width;
        finishRender(f,logo);
        const part=ctx.getImageData(0,0,tw,rows).data;
        if(ctx.isContextLost?.()||part[3]!==255||part[part.length-1]!==255)
          throw Error('当前分块未能完整绘制，请释放内存后重试。');
        for(let i=0;i<rows;i++){
          pixels.set(part.subarray(i*tw*4,(i+1)*tw*4),(i*width+tile.x)*4);
        }
      }
      abortIfNeeded(signal);
      blob=await encoder.push({w:width,h:height,format,rows,pixels:pixels.buffer,last:y+rows===height});
      progress((y+rows)/height);
    }
    if(!blob?.size)throw Error('未能生成完整的图片文件。');
    return blob;
  }finally{
    encoder.stop();logo?.close?.();
    for(const image of cache.values())image.close?.();
    for(const f of frames)f.ctx.canvas.width=1;
    tmp.width=mask.width=1;
  }
}
