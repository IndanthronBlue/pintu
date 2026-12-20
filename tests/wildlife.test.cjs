const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = name => fs.readFileSync(__dirname + '/../src/studio/' + name + '.js', 'utf8');
const sandbox = vm.createContext({
  clamp: (x, a, b) => Math.min(b, Math.max(x, a)),
  clamp01: x => Math.min(1, Math.max(x, 0)),
  tensor: (data,dims) => ({data,dims}),
  actions: {}, $: () => ({}), self: {}
});
for (const name of ['selection','components','wildlife-worker','edge-worker','local-process','detail-worker','enhancement']) {
  vm.runInContext(code(name), sandbox, {filename: name});
}
const api = sandbox;
const full = {x:0,y:0,w:640,h:640};
const small = {x:80,y:112,w:128,h:96};
const large = {x:64,y:96,w:340,h:290};
function animal(box, score=.8, hit=()=>true) {
  const map = new Float32Array(6400);
  for(let i=0;i<map.length;i++)map[i]=hit((i%80+.5)*8,((i/80|0)+.5)*8)?10:-10;
  return {cls:0,rect:full,box,score,w:640,h:640,map,flip:false};
}
test('野生动物输入等比缩放、按 BGR 归一化，补边和镜像不改写原片', () => {
  const pixels=Uint8ClampedArray.of(10,20,30,255,90,100,110,255);
  const photo={pixels,w:2,h:1},r={x:0,y:0,w:2,h:1};
  const a=api.wildInput(photo,r,false,false),b=api.wildInput(photo,r,true,false);
  const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5);
  assert.equal(a.w,640);assert.equal(a.h,320);
  assert.deepEqual(Array.from(a.input.dims),[1,3,640,640]);
  near(a.input.data[0],(30-103.53)/57.375);
  near(a.input.data[2*640*640],(10-123.675)/58.395);
  near(a.input.data[639],b.input.data[0]);
  near(a.input.data[320*640],(114-103.53)/57.375);
  api.wildInput(photo,r,true,true);
  assert.deepEqual(Array.from(pixels),[10,20,30,255,90,100,110,255]);
});
test('动态实例蒙版根据该实例的参数解码，复查镜像回投到原片', () => {
  const f=new Float32Array(183),basis=new Float32Array(8*6400);
  f[14+2]=f[14+80]=f[14+144]=1;f[14+168]=-5;
  for(let i=0;i<6400;i++)basis[i]=i%80<40?10:0;
  const item={f,i:0,n:1,cx:200,cy:100,stride:8,box:full,score:.8,cls:0};
  const m=api.wildMask(item,basis,{w:640,h:640,rect:full,flip:true});
  assert.ok(api.wildAt(m,45,145)<.01);
  assert.ok(api.wildAt(m,600,145)>.99);
  assert.equal(api.wildAt(m,640,145),0);
});
test('完整鸟身与局部翅膀同时出现时，保留完整轮廓，即便局部得分较高', () => {
  for(const [a,b] of [[.76,.63],[.46,.77]]){
    const part=animal(small,a),whole=animal(large,b);
    const groups=api.wildCollect([[part,whole]]);
    assert.equal(groups.length,1);
    assert.equal(groups[0].first,whole);
    assert.equal(groups[0].views.length,1);
  }
  assert.equal(api.wildFragment(animal(small),animal(large,.2)),false);
});
test('同一外框内部真正分离的个体不会仅因矩形包含就被当成肢体', () => {
  const body=animal(large,.91,(x,y)=>x>225||y>222),neighbor=animal(small,.81);
  assert.ok(!api.wildFragment(neighbor,body));
  assert.equal(api.wildCollect([[body,neighbor]]).length,2);
});
test('分区拒绝在内接缝被截断的动物，原片外缘仍可保留', () => {
  const r={x:0,y:0,w:400,h:400},q={x:240,y:240,w:400,h:400};
  assert.ok(api.wildInterior({rect:r,box:{x:0,y:0,w:200,h:120}},full));
  assert.ok(!api.wildInterior({rect:r,box:{x:260,y:250,w:140,h:130}},full));
  assert.ok(!api.wildInterior({rect:q,box:{x:240,y:250,w:120,h:130}},full));
  assert.ok(api.wildInterior({rect:q,box:{x:500,y:500,w:140,h:140}},full));
});
test('分区补入漏掉的另一只，保留完整身体和六个个体的上限', () => {
  const body=animal(large,.8),r={x:0,y:0,w:400,h:400};
  const wing={...animal(small,.93),rect:r};
  const far={...animal({x:526,y:512,w:55,h:51},.81),rect:{...r,x:240,y:240}};
  const groups=api.wildCombine([[body]],[[wing],[far]]);
  assert.equal(groups.length,2);
  assert.equal(groups[0].first,body);
  assert.equal(groups[1].first,far);
  const many=Array.from({length:10},(_,i)=>animal({x:60*i,y:40,w:30,h:30}));
  assert.equal(api.wildCollect([many]).length,6);
});
test('局部蒙版与手绘选框复合，个体点选不串位且点击空白不改变选择', () => {
  const u={x:.2,y:.3,w:.5,h:.4};
  const individual=x=>({kind:'individual',crop:{x,y:.1,w:.2,h:.7},w:10,h:7,alpha:new Uint8ClampedArray(70).fill(255)});
  const first=individual(.1),second=individual(.7);
  const union=api.wildUnion([first,second],{w:1280,h:720});
  const masks=api.animalOptions([union,first,second],u);
  const hit=(x,y)=>api.candidateAt(masks,{x,y},1000,800,5);
  assert.equal(hit(.31,.43),1);
  assert.equal(hit(.59,.43),2);
  assert.equal(hit(.46,.43),-1);
  assert.equal(masks[1].rect.x,.25);
  assert.ok(Math.abs(masks[1].rect.w-.1)<1e-12);
  for(const [x,v] of [[.15,255],[.48,0],[.74,255]])assert.equal(union.alpha[100*union.w+Math.floor(x*union.w)],v);
});
test('只减弱远离实心区域的淡残影，保留羽缘和孤立的脚尖', () => {
  const n=96, mask=new Uint8ClampedArray(n*n).fill(28);
  const at=(x,y)=>x+n*y;
  mask[at(20,25)]=255;mask[at(90,91)]=105;
  mask[at(59,50)]=62;
  const before=mask.slice();
  api.wildFringe(mask,n);
  assert.equal(mask[at(20,25)],255);
  assert.equal(mask[at(25,20)],28);
  assert.equal(mask[at(91,89)],28);
  assert.equal(mask[at(90,91)],105);
  assert.equal(mask[at(2,25)],0);
  assert.equal(mask[at(0,0)],0);
  assert.ok(mask[at(32,25)]>0&&mask[at(32,25)]<28);
  assert.ok(mask[at(59,50)]>0&&mask[at(59,50)]<62);
  for(let i=0;i<mask.length;i++){
    assert.ok(mask[i]<=before[i]);
    assert.equal(mask[i]>=128,before[i]>=128);
  }
});

test('局部显著性与动物轮廓低重合时不能把整段树枝混回来', () => {
  const prior=Float32Array.of(1,.8,.2,0),salient=Uint8Array.of(0,0,255,255);
  assert.equal(api.wildMerge(prior,salient),prior);
  const better=api.wildMerge(prior,Uint8Array.of(255,255,0,0));
  assert.ok(better[1]>.8&&better[2]<.2);
});
test('分层仅允许干净独立图层，图像共用、蒙版独立、只记一次历史', () => {
  const owner={id:'old',name:'照片',key:'one',detail:55,strokes:[],cuts:[],label:{text:'观察记录'}};
  const a={kind:'individual',label:'个体 1',alpha:[255,0]},b={...a,label:'个体 2',alpha:[0,255]};
  const d={owner,key:owner.key,asset:{},kind:'select',method:'wild',index:2,options:[{kind:'all'},a,b]};
  let seq=0,history=0,selected;
  const ctx=vm.createContext({
    D:{layers:[owner]},draftAI:d,maskStore:new Map(),hasRetouch:api.hasRetouch,
    active:()=>owner,picStore:new Map([[owner.key,d.asset]]),canSwapPhoto:()=>true,root:{hidden:false},activeTask:null,
    id:k=>k+(++seq),copy:structuredClone,transact:fn=>{history++;fn()},
    pickLayer:k=>{selected=k},clearAI:()=>{},say:()=>{}
  });
  vm.runInContext(code('prompts'),ctx);
  for(const k of ['create','before','busy','raw','failed','status'])assert.equal(ctx.individualMasks({...d,[k]:true}).length,0);
  for(const k of ['mask','base','group','region','grow']){
    owner[k]=true;assert.equal(ctx.individualMasks(d).length,0);delete owner[k];
  }
  ctx.splitIndividuals();
  assert.equal(history,1);assert.equal(ctx.D.layers.length,2);
  const [left,right]=ctx.D.layers;
  assert.equal(left.id,'old');assert.equal(right.id,selected);
  assert.equal(left.key,right.key);assert.notEqual(left.mask,right.mask);
  assert.equal(ctx.maskStore.get(right.mask).alpha,b.alpha);
  assert.ok(left.label);assert.ok(!right.label);
});
test('羽毛模型八通道与训练定义一致，均值在角落仅统计有效像素', () => {
  const w=32,h=24,n=w*h,rgba=Uint8Array.from({length:n*4},(_,i)=>i*31%256);
  const seed=Uint8Array.from({length:n},(_,i)=>i%256);
  const f=api.edgeFeatures(rgba,seed,w,h);
  assert.equal(f.length,n*8);
  for(const [x,y] of [[0,0],[1,22],[16,12],[31,23]]){
    const index=y*w+x;let avg=0;
    for(let c=0;c<3;c++){
      let total=0,num=0;
      for(let j=Math.max(0,y-8);j<=Math.min(h-1,y+8);j++)for(let i=Math.max(0,x-8);i<=Math.min(w-1,x+8);i++){
        total+=rgba[4*(j*w+i)+c];num++;
      }
      const expected=8*(rgba[4*index+c]-total/num)/255;
      assert.ok(Math.abs(expected-f[(4+c)*n+index])<1e-6);
      avg+=Math.abs(expected)/3;
    }
    assert.ok(Math.abs(f[index+3*n]-(seed[index]/127.5-1))<1e-6);
    assert.ok(Math.abs(f[index+7*n]-avg)<1e-6);
  }
});
test('原片计算块按 8 像素对齐，有效边界两侧各留 64 像素', () => {
  const b={x:0,y:0,w:384,h:384},gate=new Uint8ClampedArray(384*384);
  assert.equal(api.edgeWindow(gate,b,-64,-64),null);
  for(const [x,y] of [[0,0],[383,0],[383,383],[0,383],[155,124]]){
    gate.fill(0);gate[y*384+x]=255;
    const r=api.edgeWindow(gate,b,-64,-64);
    for(const n of [r.x,r.y,r.w,r.h])assert.equal(n%8,0);
    assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=512&&r.y+r.h<=512);
    assert.ok(r.x<=x&&r.y<=y&&r.x+r.w>x+128&&r.y+r.h>y+128);
  }
});
test('拒绝损坏的神经网络输出，透明区域不凭空添加纹理', () => {
  const w=24,h=16,rgba=new Uint8ClampedArray(w*h*4),seed=new Uint8ClampedArray(w*h).fill(100);
  const neural=new Uint8ClampedArray(w*h*2).fill(210);
  assert.throws(()=>api.estimateDetail({w,h,seed,rgba,neural:neural.subarray(1)}),/尺寸异常/);
  const out=api.estimateDetail({w,h,seed,rgba,neural});
  assert.ok(out.every(v=>!v));
});
test('停止重算可原样恢复已选精修预览，重复恢复无副作用', () => {
  const initial={learned:true,enhanced:false,results:[{on:false},{on:true}],hideMarks:true,before:false};
  const d={learned:false,results:[],savedPreview:initial};
  assert.equal(api.restorePreview(d),true);
  assert.deepEqual(d,initial);
  assert.equal(api.restorePreview(d),false);
});


test('分区识别按每次实际进展重置超时，停滞和取消都能释放引擎', async () => {
  const timers=new Map(),progress=[];
  let serial=0,worker,stopped=0,revoked=0;
  const env={
    actions:{},$:()=>({textContent:''}),Blob,DOMException,
    URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{revoked++}},
    setTimeout(fn,ms){timers.set(++serial,{fn,ms});return serial},
    clearTimeout(id){timers.delete(id)},
    Worker:class {
      constructor(){worker=this}
      postMessage({method}){assert.equal(method,'wild')}
      terminate(){stopped++}
    },
    matchMedia:()=>({matches:false}),
    abortIfNeeded:s=>s.throwIfAborted()
  };
  const src=code('models').replace('/*AI_MODELS*/','{}');
  const infer=vm.runInNewContext(src+'\ninference',env);
  const controller=new AbortController();
  const start=()=>infer('wild',{},controller.signal,(n,step)=>progress.push([n,step]));
  const job=start();
  const first=serial;
  assert.equal(timers.get(first).ms,120000);
  worker.onmessage({data:{step:'区域 2',progress:.66}});
  assert.equal(timers.size,1);
  assert.ok(!timers.has(first));
  assert.deepEqual(progress,[[.66,'区域 2']]);
  worker.onmessage({data:{candidates:['ok']}});
  assert.deepEqual(await job,['ok']);
  assert.equal(timers.size,1);
  assert.equal(timers.get(serial).ms,30000);
  const next=start();
  assert.equal(timers.size,1);
  assert.equal(timers.get(serial).ms,120000);
  timers.get(serial).fn();
  await assert.rejects(next,/识别超时/);
  assert.equal(stopped,1);
  assert.equal(timers.size,0);
  const cancel=start();
  controller.abort();
  await assert.rejects(cancel,e=>e.name==='AbortError');
  assert.equal(stopped,2);
  assert.equal(revoked,2);
  assert.equal(timers.size,0);
});
