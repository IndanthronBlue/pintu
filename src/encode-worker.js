function pngU32(n){return new Uint8Array([n>>>24,n>>>16,n>>>8,n])}
const crcTable=Uint32Array.from({length:256},(_,c)=>{
  for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;
  return c>>>0;
});
function pngChunk(type,data){
  const name=Uint8Array.from(type,c=>c.charCodeAt(0));
  let sum=0xffffffff;
  for(const a of [name,data]){
    for(let i=0;i<a.length;i++)sum=crcTable[(sum^a[i])&255]^(sum>>>8);
  }
  return new Blob([pngU32(data.length),name,data,pngU32(sum^0xffffffff)]);
}
function PngRows(width,totalHeight,alpha=false){
  if(typeof CompressionStream!=='function')throw Error('此浏览器不支持大图 PNG 编码，请改用 JPG 或新版浏览器。');
  const chunks=[new Uint8Array([137,80,78,71,13,10,26,10]),
    pngChunk('IHDR',new Uint8Array([...pngU32(width),...pngU32(totalHeight),8,alpha?6:2,0,0,0]))];
  const deflate=new CompressionStream('deflate'),writer=deflate.writable.getWriter();
  let total=0,batch=[],bytes=0;
  function flush(){
    if(!bytes)return;
    const data=new Uint8Array(bytes);
    let at=0;
    for(const part of batch){data.set(part,at);at+=part.length}
    chunks.push(pngChunk('IDAT',data));batch=[];bytes=0;
  }
  const drained=deflate.readable.pipeTo(new WritableStream({
    write(data){batch.push(data);bytes+=data.length;if(bytes>=1048576)flush()}
  }));
  this.push=async function(rgba,h){
    // PNG Sub filter. Each strip continues the same zlib stream.
    const rgb=new Uint8Array((1+(alpha?4:3)*width)*h);
    let from=0,to=0;
    for(let y=0;y<h;y++){
      rgb[to++]=1;
      let r=0,g=0,b=0,a=0;
      for(let x=0;x<width;x++,from+=4){
        const rr=rgba[from],gg=rgba[from+1],bb=rgba[from+2];
        rgb[to++]=rr-r;rgb[to++]=gg-g;rgb[to++]=bb-b;
        if(alpha){rgb[to++]=rgba[from+3]-a;a=rgba[from+3]}
        r=rr;g=gg;b=bb;
      }
    }
    await writer.write(rgb);total+=h;
  };
  this.finish=async function(){
    if(total!==totalHeight)throw Error('PNG 数据不完整');
    await writer.close();await drained;flush();
    chunks.push(pngChunk('IEND',new Uint8Array(0)));
    return new Blob(chunks,{type:'image/png'});
  };
}
let encoder;
self.onmessage=async({data})=>{
  try{
    if(!encoder)encoder=data.format==='PNG'?new PngRows(data.w,data.h,data.alpha):new JpegRows(data.w,data.h,96);
    await encoder.push(new Uint8Array(data.pixels),data.rows);
    const blob=data.last?await encoder.finish():null;
    self.postMessage({blob});
  }catch(e){self.postMessage({error:e.message||'图片编码失败'})}
};
