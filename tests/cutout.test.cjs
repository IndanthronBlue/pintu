const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = name => fs.readFileSync(__dirname + '/../src/studio/' + name + '.js', 'utf8');
const sandbox = vm.createContext({ $: () => ({}), clamp: (x, a, b) => Math.min(b, Math.max(a, x)) });
const init = source('document').split('const studio=(()=>{')[1];
const api = vm.runInContext(init + source('selection') + '\n({fromUnit,toUnit,changeFrame,clipFrame,validFrame,inputRect,projectedPoints,pointOptions,resetRetouch,hasRetouch})', sandbox);

test('选框、点和 10% 上下文都在原片坐标，越界点暂停后可以恢复', () => {
  const b = api.clipFrame({x:-.1,y:.3,w:.5,h:.4});
  const photo = {w:4000,h:3000};
  assert.equal(b.x, 0);
  assert.equal(api.validFrame({...b,w:5/photo.w}, photo),false);
  assert.equal(api.validFrame({...b,w:6/photo.w}, photo),true);
  const pts = [{x:.1,y:.4,label:1},{x:.42,y:.5,label:0}];
  const r = api.inputRect(b);
  assert.ok(Math.abs(r.w-.44)<1e-8);
  assert.equal(api.projectedPoints(pts,b).length,1);
  const shifted = api.changeFrame(b,{x:.05,y:0},'move');
  assert.equal(api.projectedPoints(pts,shifted).length,2);
  assert.equal(api.projectedPoints(pts,api.changeFrame(b,{x:.22,y:0},'l')).length,0);
  assert.equal(api.projectedPoints(pts,null).length,2);
  assert.equal(pts[1].x,.42);
});
test('翻转、旋转、非整数尺寸的提示回投精度', () => {
  for(const r of [-179,0,33.8,90,180])for(const flipX of [true,false])for(const flipY of [true,false]){
    const layer = {x:-35,y:101,w:473.23,h:816.57,r,flipX,flipY};
    for(const p of [{x:.3,y:.1},{x:.95,y:.4},{x:0,y:1}]){
      const q = api.toUnit(layer,api.fromUnit(layer,p));
      assert.ok(Math.hypot((q.x-p.x)*4093,(q.y-p.y)*7063)<1e-6);
    }
  }
});
test('先满足正负点，优先保留正确的小目标，冲突候选仍可选择', () => {
  const mask = (score,alpha) => ({w:3,h:1,alpha,score});
  const candidates = [mask(.98,[0,255,255]),mask(.73,[255,0,0]),mask(.90,[255,0,255])];
  const out = api.pointOptions(candidates,[{x:0,y:.5,label:1},{x:1,y:.5,label:0}],api.inputRect());
  assert.deepEqual(Array.from(out,m=>m.missed.length),[0,1,2]);
  assert.equal(out[0].score,.73);
});
test('明确清除修边只影响蒙版相关字段，保留手绘边界和姿态', () => {
  const l = {strokes:[{}],cuts:[{}],grow:-1,feather:.5,detail:91,fringe:64,repairs:[{}],flipX:true};
  assert.ok(api.hasRetouch(l));
  api.resetRetouch(l);
  assert.ok(!api.hasRetouch(l));
  assert.equal(l.cuts.length,1);
  assert.equal(l.flipX,true);
});

const load = (name, keys) => new Function('self','clamp',source('../blend')+'\n'+source(name)+'\nreturn {'+keys+'}')({},sandbox.clamp);
const repairs = load('repairs','packRepair,unpackRepair,repairSum,repairValid,assertRepairLinks,repairKeys,downRepair');
const {estimateDetail} = load('detail-worker','estimateDetail');
const {tileStarts,mergePrediction} = load('local-process','tileStarts,mergePrediction');

test('局部修正的稀疏记录无损，超长空白、交替记录、截断和错位都经过检查', () => {
  for(const n of [1,17,32768,32769,65537]){
    for(const step of [0,1,2,7,10000]){
      const bytes=new Uint8ClampedArray(n*6);
      if(step)for(let i=0;i<n;i+=step)bytes.set([i%255,128,255,1,0,9],6*i);
      const packed=repairs.packRepair(bytes);
      assert.ok(packed.length<=bytes.length);
      if(packed===bytes)continue;
      assert.deepEqual(repairs.unpackRepair(packed,bytes.length),bytes);
      assert.throws(()=>repairs.unpackRepair(packed.slice(0,-1),bytes.length));
      assert.throws(()=>repairs.unpackRepair(packed,bytes.length-6));
    }
  }
  assert.equal(repairs.repairSum(new TextEncoder().encode('123456789')),0xcbf43926);
  const rec={x:1,y:2,w:120,h:40,srcW:121,srcH:90,checksum:0,size:28800};
  assert.ok(repairs.repairValid(rec));
  for(const patch of [{w:121},{h:90},{x:-1},{x:1.5},{size:0},{size:42},{codec:'unknown'},{checksum:NaN}]){
    assert.equal(repairs.repairValid({...rec,...patch}),false);
  }
  assert.ok(repairs.repairValid({...rec,codec:'runs',size:1024}));
});
test('同一自动修边的所有计算块在复制、保存和回收时均可追溯',()=>{
  const repairsForLayer=[{key:'a',extra:['b','c']}];
  const d={layers:[{key:'p',repairs:repairsForLayer},{key:'p',repairs:repairsForLayer}]};
  const photos=new Map([['p',{w:101,h:99}]]);
  const keys=[...repairs.repairKeys(d)];
  assert.deepEqual(keys,['a','b','c']);
  const patches=new Map(keys.map(k=>[k,{srcW:101,srcH:99,photo:'p'}]));
  repairs.assertRepairLinks(d,photos,patches);
  patches.get('a').srcW=100;
  assert.throws(()=>repairs.assertRepairLinks(d,photos,patches));
  patches.get('a').srcW=101;patches.delete('c');
  assert.throws(()=>repairs.assertRepairLinks(d,photos,patches));
});
test('不同起点和跨块边缘均完全覆盖，重叠区不会重复增强透明度',()=>{
  const data=new Uint8ClampedArray(512*512*6);
  for(let i=0;i<data.length;i+=6)data.set([219,131,18,55,12,201],i);
  for(const [x,y,w,h] of [[7,8,1,19],[15,63,375,41],[7,7,376,376],[7,29,377,159],[65,11,1019,771]]){
    const patch={x,y,w,h,bytes:new Uint8ClampedArray(w*h*6)};
    const xs=tileStarts(x,w),ys=tileStarts(y,h);
    for(const [iy,sy] of ys.entries())for(const [ix,sx] of xs.entries())mergePrediction(patch,data,sx,sy,ix,iy);
    assert.ok(patch.bytes.every((v,i)=>v===data[i%6]));
  }
});
test('低分辨率预览以权重平均局部目标，无效像素不会污染边缘颜色',()=>{
  const bytes=new Uint8ClampedArray(24);
  bytes.set([255,255,252,131,17,255],6);
  const patch={bytes,w:2,h:2};
  const result=repairs.downRepair(patch);
  assert.deepEqual([...result.bytes],[255,64,252,131,17,64]);
  assert.equal(repairs.downRepair(patch),result);
});
test('原片局部算法可恢复粗蒙版以外的细丝，保留空隙并尊重原图透明区',()=>{
  const w=168,h=120,n=w*h;
  const rgba=new Uint8ClampedArray(n*4),seed=new Uint8ClampedArray(n);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;
    const body=x<40&&y>=20&&y<90;
    const hair=x<144&&(y===43||y===48);
    rgba.set(body||hair?[52,45,36,255]:[168,198,231,255],4*i);
    if(body)seed[i]=255;
    else if(x<85&&y>=40&&y<=51)seed[i]=91;
  }
  rgba[4*(43*w+127)+3]=0;
  for(const style of ['hair','soft','hard']){
    const b=estimateDetail({rgba,seed,w,h,style});
    assert.equal(b.length,n*6);
    const alpha=(x,y)=>{const i=y*w+x;return seed[i]+(b[i*6]-seed[i])*b[i*6+1]/255};
    assert.ok(alpha(61,46)<15);
    assert.ok(alpha(30,60)>245);
    if(style!=='soft')assert.ok(alpha(102,43)>150);
    assert.equal(b[(43*w+127)*6+1],0);
  }
  assert.throws(()=>estimateDetail({rgba,seed,w:513,h,style:'hair'}));
});
test('点选引擎只缓存当前输入的特征，连续正负点不会重复编码',async()=>{
  let analyses=0,decodes=0,released=0;
  const enc={run:async()=>{analyses++;return {emb:{dispose(){released++}}}}};
  const dec={run:async feeds=>{
    decodes++;
    assert.deepEqual(feeds.input_points.dims,[1,1,feeds.input_labels.data.length,2]);
    assert.deepEqual([...feeds.input_labels.data].slice(0,2),[1n,0n]);
    return {pred_masks:{data:new Float32Array(3*65536)},iou_scores:{data:[1,.8,.5]}};
  }};
  const ort={Tensor:class{constructor(type,data,dims){Object.assign(this,{type,data,dims})}}};
  const run=new Function('self','ort','enc','dec',source('segment-worker')+
    "\nsessions.set('vision',enc);sessions.set('decoder',dec);return interactive")({postMessage(){}},ort,enc,dec);
  const points=Array.from({length:16},(_,i)=>({x:.25,y:.5,label:i%2?0:1}));
  const request={source:'a',pixels:new Uint8Array(16*16*4),w:16,h:16,points};
  await run(request,{});
  await run({...request,pixels:null,points:points.slice(0,2)},{});
  assert.equal(analyses,1);assert.equal(decodes,2);
  await assert.rejects(run({...request,source:'b',pixels:null},{}));
  await run({...request,source:'b'},{});
  assert.equal(analyses,2);assert.equal(released,1);
});

test('保护笔和待精修笔的点、直线、有半径的边角均不会被判为空路径',()=>{
  const {zoneBox}=vm.runInContext(source('local-process')+'\n({zoneBox})',sandbox);
  for(const kind of ['shield','brush']){
    const asset={w:800,h:600};
    const box=(...pts)=>zoneBox({kind,pts,size:70},asset);
    const p={x:.5,y:.5};
    assert.deepEqual({...box(p)},{x:365,y:265,w:70,h:70});
    assert.equal(box(p,{...p,x:.25}).h,70);
    assert.equal(box(p,{...p,y:.25}).w,70);
    assert.deepEqual({...box({x:0,y:0})},{x:0,y:0,w:35,h:35});
  }
});

test('灰度检查的亮度直接对应 PNG 透明度，半透明像素不会被再次压暗',()=>{
  const {inspectChannels}=load('inspection','inspectChannels');
  const bytes=new Uint8ClampedArray(256*4);
  for(let i=0;i<256;i++)bytes.set([134,128,40,i],i*4);
  inspectChannels(bytes,null);
  for(let i=0;i<256;i++)assert.deepEqual([...bytes.slice(4*i,4*i+4)],[i,i,i,255]);
});

test('透明度与去色可各自复位，零权重保护色和原片透明洞均不受影响',()=>{
  const env=vm.createContext({$:()=>({}),clamp:sandbox.clamp,inTile:()=>true});
  const apply=vm.runInContext(init+source('selection')+source('repairs')+'\noverlayRepair',env);
  const bytes=new Uint8ClampedArray([255,255,1,2,3,255,255,0,222,222,222,0,255,255,111,111,111,255]);
  const patch={srcW:3,srcH:1,x:0,y:0,w:3,h:1,bytes};
  for(const amount of [0,100])for(const clean of [0,100]){
    const p=new Uint8ClampedArray([17,46,99,255,18,47,100,255,19,48,101,0]);
    const coverage=new Float32Array([.5,.25,0]);
    apply({w:3,h:1,sx:1,sy:1,ox:0,oy:0},{x:1.5,y:.5,r:0,w:3,h:1},p,coverage,patch,amount,clean);
    assert.deepEqual([...coverage],[amount?1:.5,.25,0]);
    assert.deepEqual([...p],[...(clean?[1,2,3]:[17,46,99]),255,18,47,100,255,19,48,101,0]);
  }
});

test('同样满足正负点的相近候选优先保持原个体，不会压过新标记',()=>{
  const rect=api.inputRect(),mask=(score,values)=>({w:5,h:1,rect,score,alpha:values.map(x=>255*x)});
  const old=mask(.94,[1,1,1,0,0]),same=mask(.88,[1,1,1,0,0]),other=mask(.92,[1,0,0,0,1]);
  const first={x:.1,y:.5,label:1},negative={x:.7,y:.5,label:0};
  const comparable=api.pointOptions([other,same],[first,negative],rect,old);
  assert.equal(comparable[0].score,same.score);
  const forced=api.pointOptions([other,same],[first,{...negative,x:.3}],rect,old);
  assert.equal(forced[0].score,other.score);
  assert.equal(forced[1].missed.length,1);
});

test('原片检查、精修、导出共享同一解码，仅最后一位使用者释放，失败后可重新读取',async()=>{
  let reads=0,closes=0;
  const acquire=new Function('decode',source('files')+'\nreturn acquireSource')(async file=>{
    reads++;
    if(file.fail)throw Error('decode');
    return {close(){closes++}};
  });
  const a={file:{}};
  const [x,y]=await Promise.all([acquire(a),acquire(a)]);
  assert.equal(reads,1);assert.equal(x.src,y.src);
  x.release();x.release();assert.equal(closes,0);
  const z=await acquire(a);assert.equal(z.src,y.src);
  z.release();y.release();assert.equal(closes,1);
  a.file.fail=true;
  await assert.rejects(acquire(a),/decode/);
  a.file.fail=false;
  const last=await acquire(a);
  assert.notEqual(last.src,y.src);last.release();
  assert.equal(reads,3);assert.equal(closes,2);
});

test('精修网格平移半个核心块，公共区域的颜色、透明度和两项权重保持一致',()=>{
  const w=512,h=512,step=192;
  function make(x0){
    const rgba=new Uint8ClampedArray(w*h*4),seed=new Uint8ClampedArray(w*h);
    for(let i=0;i<seed.length;i++){
      const x=i%w+x0,y=Math.floor(i/w),offset=y-256-18*Math.sin(x/47);
      const n=(x*17+y*11)%6;
      rgba.set(offset<0||Math.abs(offset-20)<1?[52+n,36,23,255]:[162+n,193,221,255],4*i);
      seed[i]=Math.max(0,Math.min(255,123-12*offset));
    }
    return estimateDetail({rgba,seed,w,h,style:'hair',automatic:true});
  }
  const a=make(0),b=make(step);
  let changed=0;
  for(let y=64;y<h-64;y++){
    const start=(w*y+64)*6,end=(w*y+448-step)*6;
    assert.deepEqual(a.subarray(start+6*step,end+6*step),b.subarray(start,end));
    for(let i=start;i<end;i+=6)if(b[i+1])changed++;
  }
  assert.ok(changed>500);
});

test('重选与原片精修可合并成一次提交，确认前不写入，新增个体不继承旧编辑',()=>{
  const env=vm.createContext({$:()=>({}),clamp:sandbox.clamp,copy:structuredClone,confirm:()=>true});
  const run=vm.runInContext(init+source('selection')+source('prompts')+`
    let commits=0;
    function transact(fn){commits++;fn()}
    function say(){}
    function clearAI(){}
    function findSplit(){return false}
    const l=layerOf('p1_abc');
    D.layers=[l];sel=l.id;
    l.cuts=[{id:'e1_a'}];l.mask='m1_abc';l.label={text:'第一只'};
    l.strokes=[{hard:56}];l.repairs=[{key:'u1_old'}];
    const m={w:2,h:1,rect:fullPhoto(),alpha:new Uint8ClampedArray([255,0])};
    const d={owner:l,index:0,options:[m],before:false,keep:true,create:false};
    const choice=liveChoice(d);
    const apply=()=>commitSubject(d,choice,t=>{
      t.repairs??=[];t.repairs.push({key:'u2_new'});
    });
    ({apply,d,l,get active(){return active()},get count(){return commits},get size(){return maskStore.size}})
  `,env);
  assert.equal(run.count,0);assert.equal(run.size,0);
  run.apply();
  assert.equal(run.count,1);assert.equal(run.size,1);
  assert.equal(run.active,run.l);assert.equal(run.l.strokes[0].hard,56);
  assert.equal(run.l.repairs.length,2);assert.equal(run.l.cuts.length,1);
  const original=JSON.stringify(run.l);
  run.d.create=true;run.d.keep=false;run.apply();
  assert.equal(run.count,2);assert.equal(run.size,2);
  assert.notEqual(run.active,run.l);assert.equal(JSON.stringify(run.l),original);
  assert.equal(run.active.cuts.length,0);assert.equal(run.active.strokes.length,0);
  assert.equal(run.active.repairs.length,1);assert.equal(run.active.label,undefined);
});

test('冲突提示使用面板上的原编号，切换候选清除旧警告，保留失败原因',()=>{
  const env=vm.createContext({$:()=>({}),clamp:sandbox.clamp});
  const advise=vm.runInContext(init+source('selection')+source('prompts')+'\nadviseCandidate',env);
  const old={rect:api.inputRect(),coverage:.6};
  const d={kind:'select',index:0,frame:{x:.2,y:.2,w:.6,h:.6},
    points:[.1,.3,.85,.7].map((x,i)=>({x,y:.5,label:i===1?1:0})),
    previous:{mask:old},before:true,keep:false,
    options:[{...old,missed:[0,1]},old,{...old,coverage:.03}]};
  advise(d);
  assert.match(d.warning,/第 2、4 点冲突。当前显示上一版/);
  d.before=false;advise(d);
  assert.doesNotMatch(d.warning,/上一版/);
  d.index=1;advise(d);
  assert.equal(d.warning,'');
  d.index=2;advise(d);
  assert.match(d.warning,/很小的区域/);
  d.failed=true;d.warning='模型下载中断';d.index=1;advise(d);
  assert.equal(d.warning,'模型下载中断');
  assert.doesNotThrow(()=>advise({kind:'local'}));
});

test('模型数据持续到达时延长等待，断流和主动停止可区分，过长响应不会写入',async()=>{
  let timer=0,resets=0;
  const timers=new Map();
  const env=vm.createContext({
    AbortController,URL,location:{href:'https://example.test/editor/'},
    abortIfNeeded:signal=>signal.throwIfAborted(),
    setTimeout(fn,ms){assert.equal(ms,45000);timers.set(++timer,fn);resets++;return timer},
    clearTimeout(id){timers.delete(id)}
  });
  const script=source('models').slice(source('models').indexOf('async function downloadComponent('));
  const run=vm.runInContext(script.split('async function getModels')[0]+'\ndownloadComponent',env);
  const meta={file:'test.onnx',size:3};
  let controller=new AbortController();
  const progress=[];
  env.fetch=async(url,{signal,credentials,redirect})=>{
    assert.equal(url.href,'https://example.test/editor/ai/test.onnx');
    assert.equal(credentials,'omit');assert.equal(redirect,'error');
    const parts=[{value:new Uint8Array([5])},{value:new Uint8Array([7,3])},{done:true}];
    return {ok:true,body:{getReader:()=>({read:async()=>{signal.throwIfAborted();return parts.shift()}})}};
  };
  const bytes=await run(meta,controller.signal,n=>progress.push(n));
  assert.deepEqual([...new Uint8Array(bytes)],[5,7,3]);
  assert.deepEqual(progress,[1,3]);assert.equal(timers.size,0);assert.equal(resets,4);
  await assert.rejects(run({...meta,size:1},controller.signal,()=>{}),/长度/);
  assert.equal(timers.size,0);
  env.fetch=(_,opts)=>new Promise((resolve,reject)=>{
    opts.signal.addEventListener('abort',()=>reject(opts.signal.reason));
  });
  const stalled=run(meta,controller.signal,()=>{});
  timers.get(timer)();
  await assert.rejects(stalled,/下载超时/);
  assert.equal(timers.size,0);assert.ok(!controller.signal.aborted);
  const stopped=run(meta,controller.signal,()=>{});
  controller.abort();
  await assert.rejects(stopped,{name:'AbortError'});
  assert.equal(timers.size,0);
});
