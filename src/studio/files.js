// A project consists of a bounded UTF-8 manifest followed by untouched photo
// files and grayscale masks. A template is plain JSON with no media references.
// Share a full-resolution decode only while it is actually in use. In
// particular, inspecting a 60 MP file and then refining it should not need
// two separate 240 MB bitmaps. Each caller releases its own reference.
const decodedSources=new WeakMap();
async function acquireSource(a){
  let ref=decodedSources.get(a);
  if(!ref){
    ref={pending:decode(a.file),count:0};
    decodedSources.set(a,ref);
  }
  ref.count++;
  let src;
  try{src=await ref.pending}
  catch(e){if(decodedSources.get(a)===ref)decodedSources.delete(a);throw e}
  let open=true;
  return {src,release(){
    if(!open)return;
    open=false;
    if(--ref.count===0){decodedSources.delete(a);src.close?.()}
  }};
}
function releasePreview(a){
  if(a.preview?.getContext)a.preview.width=1;
  else a.preview?.close?.();
}
async function readPhoto(file){
  if(!file||!file.size||!supported(file))throw Error('请选择 JPG、PNG 或 WebP 照片');
  const src=await decode(file),w=src.width,h=src.height;
  try{
    if(!w||!h)throw Error('无法读取照片尺寸');
    function down(limit){
      const k=Math.min(1,limit/Math.max(w,h)),c=buffer(Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k)));
      const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(src,0,0,c.width,c.height);
      return c;
    }
    const tiny=down(118),thumb=tiny.toDataURL('image/png'),preview=down(matchMedia('(pointer:coarse)').matches?1280:1920);
    let hit=null;
    if(!/\.jpe?g$/i.test(file.name)){
      const data=tiny.getContext('2d').getImageData(0,0,tiny.width,tiny.height).data;
      if(data.some((x,i)=>i%4===3&&x<20))hit={w:tiny.width,h:tiny.height,data};
    }
    tiny.width=1;
    return {name:file.name,w,h,thumb,preview,file,hit};
  }finally{src.close?.()}
}
function pickImages(type='add'){
  closeModal();targetPick=type;
  const input=$('sPick');input.multiple=['add','fill'].includes(type);input.value='';input.click();
}
function insertKeys(keys,type='add',p=null){
  if(!keys.length)return;
  const l=active(),k=keys[0];
  if(['replace','fill'].includes(type)&&((type==='replace'&&locked(l))||(type==='fill'&&D.layers.some(l=>l.base&&l.region===region&&locked(l))))){
    say('此图层已锁定，请先解锁');return;
  }
  transact(()=>{
    if(type==='bg'){setBackground(k);return}
    if(type==='logo'){D.logo.key=k;D.logo.on=true;panel='wm';wmTab='logo';return}
    if(type==='copyWm'){copyMarks(k);return}
    for(const key of keys)if(!D.tray.includes(key))D.tray.push(key);
    if(type==='tray')return;
    if(type==='replace'&&l){
      const a=picStore.get(k),prev=l.key;
      if(prev&&!picStore.has(prev)){
        for(const x of [...D.layers,D.bg.photo].filter(Boolean))if(x.key===prev)x.key=k;
        if(D.logo.key===prev)D.logo.key=k;
        D.tray=D.tray.filter(x=>x!==prev);
      }else{
        if(l.key!==k)delete l.label;
        clearAI();l.key=k;l.name=a.name;l.mask='';resetRetouch(l);
        if(l.base)place(l,areaBox(l.region),'cover',false);
        else{const r=l.r;place(l,{x:l.x-l.w/2,y:l.y-l.h/2,w:l.w,h:l.h},'cover',false);l.r=r}
      }
      return;
    }
    clearAI();
    const fill=type==='fill',at=p&&inBoard(p)?locate(p):region;
    const freeSlots=leaves().filter(k=>k!==at&&!D.layers.some(l=>l.base&&l.region===k&&l.key));
    const slots=[at,...freeSlots];
    const placeholders=D.layers.filter(l=>!l.key&&!l.base);
    keys.forEach((key,i)=>{
      const x=p&&inBoard(p)?p:center(),pos=plus(x,pt(i%6*D.w*.026,i%6*D.h*.026));
      if(!fill&&placeholders.length&&!p){
        const item=placeholders.shift();item.key=key;item.name=picStore.get(key).name;
        const w=item.w,h=item.h,ang=item.r;
        place(item,{x:item.x-w/2,y:item.y-h/2,w,h},'cover',false);item.r=ang;pickLayer(item.id);
      }else addPic(key,pos,fill?slots[i]||'':'',fill);
    });
    if(!fill){tool='move';panel=space==='cut'||panel==='ai'?'ai':'photo'}
    else{panel='edge';tool='split';addingEdge=false;region=freeSlots[keys.length-1]||region}
  });
}
async function loadPhotos(files,type='add',p=null){
  const list=[...files];
  if(!list.length||activeTask)return;
  if(pending||draftAI){say('请先应用或取消当前预览');return}
  if(list.length===1&&/\.(dieying|pintu|dylayout|json)$/i.test(list[0].name))return readProject(list[0]);
  const ok=list.filter(supported);
  if(!ok.length){say('支持 JPG、PNG 和 WebP 图片');return}
  await task('读取照片','原始文件仅在本机使用',async(signal,progress)=>{
    const data=[];
    for(const [i,f] of ok.entries()){
      abortIfNeeded(signal);
      try{data.push(await readPhoto(f))}catch(err){console.warn(err)}
      progress((i+1)/ok.length,'已读取 '+(i+1)+' / '+ok.length+' 张');await pause();
    }
    abortIfNeeded(signal);
    if(!data.length)throw Error('图片无法解码，请检查文件后重试');
    const keys=data.map(a=>{const k=id('p');picStore.set(k,a);return k});
    insertKeys(keys,type,p);
    if(data.length!==list.length)say('已跳过 '+(list.length-data.length)+' 张无法读取的图片');
  });
}
function materialDialog(type){
  targetPick=type;
  modal(type==='bg'?'选择背景照片':'填入'+areaName(region),`<div class="sGallery">${D.tray.filter(k=>picStore.has(k)).map(k=>`<button data-action="useMaterial" data-value="${esc(k)}" title="${esc(picStore.get(k).name)}">${thumbs(picStore.get(k))}</button>`).join('')}</div>`);
}
function copyMarks(logoKey){
  D.text={...state.mark,x:5+state.mark.x*90,y:6+state.mark.y*88};
  D.logo={...state.logo,key:logoKey||null,x:5+state.logo.x*90,y:6+state.logo.y*88};
}
function filesMenu(){
  const enhanced=repairKeys(D).size>0;
  const item=(a,ic,title,extra)=>`<button data-action="${a}">${icon(ic)}${title}<small>${extra}</small></button>`;
  modal('工程与个人模板',textEntry('title','作品名称',D.title)+`<div class="sMenu sGap">${item('saveProject','Save',enhanced?'另存精修工程 v2':'保存本地工程','.dieying')+item('saveTemplate','PanelsTopLeft','保存个人模板','.dylayout')+item('open','FolderOpen','打开工程或模板','本地文件')+item('new','FilePlus2','新建画布','')+item('help','CircleHelp','使用帮助','快捷键')}</div>`+(enhanced?note('含局部精修，另存为 v2。旧版编辑器无法打开，请保留旧工程。'):'')+note('工程包含原片和可能的位置信息，请妥善保管。模板中没有照片、抠图结果、标注或水印。关闭页面前请保存工程。'));
}
function templateData(){
  const d=project();d.title='我的拼图模板';d.w=D.w;d.h=D.h;d.splits=copy(D.splits);
  if(['solid','gradient','transparent'].includes(D.bg.type))Object.assign(d.bg,{type:D.bg.type,color:D.bg.color,end:D.bg.end,angle:D.bg.angle});
  d.layers=D.layers.filter(l=>!l.base).map((l,i)=>({
    ...layerOf(''),...pose(l),name:'照片 '+(i+1),cuts:copy(l.cuts),region:l.region,opacity:l.opacity
  }));
  return d;
}
function saveTemplate(){
  flushField();
  const data=JSON.stringify({format:'dieying-layout',version:1,doc:templateData()});
  downloadFile(new Blob([data],{type:'application/json'}),nameFor(D.title)+'-模板.dylayout');closeModal();say('已保存无照片的个人模板');
}
function referenced(d){
  return new Set([...d.tray,d.bg.photo?.key,d.logo.key,...d.layers.map(l=>l.key)].filter(Boolean));
}
const magic='DIEYING1';
async function saveProject(){
  closeModal();flushField();
  await task('保存本地工程','正在整理原始素材和可编辑蒙版',async(signal,progress)=>{
    const entries=[],parts=[],pics=[...referenced(D)],masks=[...new Set(D.layers.map(l=>l.mask).filter(Boolean))];
    const patches=repairKeys(D),version=patches.size?2:1,total=pics.length+masks.length+patches.size;
    if(total>4000||repairBytes(patches)>repairBudget)throw Error('工程素材或局部精修过多，请先精简图层或精修区域');
    for(const k of [...pics,...masks]){
      abortIfNeeded(signal);
      const isMask=masks.includes(k),a=isMask?maskStore.get(k):picStore.get(k);
      if(!a)continue;
      const blob=isMask?await maskFile(a):a.file;
      entries.push({key:k,mask:isMask,name:isMask?'mask.png':a.name,size:blob.size,type:blob.type,
        rect:isMask?a.rect:undefined});parts.push(blob);progress(entries.length/total);await pause();
    }
    for(const key of patches){
      abortIfNeeded(signal);
      const b=repairStore.get(key);
      if(!b)throw Error('找不到局部精修数据，工程未保存');
      const {x,y,w,h,srcW,srcH,photo,bytes}=b;
      const packed=packRepair(bytes),codec=packed===bytes?undefined:'runs';
      entries.push({key,patch:true,photo,x,y,w,h,srcW,srcH,codec,size:packed.byteLength,checksum:repairSum(bytes)});
      parts.push(new Blob([packed]));progress(entries.length/total,'保存原片局部精修');await pause();
    }
    abortIfNeeded(signal);
    const bytes=new TextEncoder().encode(JSON.stringify({format:'dieying-project',version,doc:{...D,version},entries}));
    if(bytes.length>64*1024*1024)throw Error('蒙版笔画过多，请简化编辑记录后再保存');
    const n=new Uint8Array(4);new DataView(n.buffer).setUint32(0,bytes.length,true);
    const file=new Blob([magic,n,bytes,...parts],{type:'application/octet-stream'});
    downloadFile(file,nameFor(D.title)+(version===2?'-精修-v2':'')+'.dieying');changed=false;
    say(version===2?'已另存 v2 工程，旧版无法打开，请保留旧工程':'工程已生成，请将文件保存在本机');
  });
}
function checkDocument(d,version=1){
  const check=(v)=>{if(!v)throw Error('此工程不完整或版本不受支持，当前作品已保留')};
  const key=k=>typeof k==='string'&&/^[a-z][0-9a-z]+_[a-z0-9]+$/.test(k);
  const number=(x,lo=-1e7,hi=1e7)=>Number.isFinite(x)&&x>=lo&&x<=hi;
  const color=s=>typeof s==='string'&&/^#[a-fA-F0-9]{6}$/.test(s);
  const point=p=>number(p?.x)&&number(p?.y);
  const path=k=>typeof k==='string'&&/^r[ab]{0,80}$/.test(k);
  const ids=new Set();
  function unique(k){check(key(k)&&!ids.has(k));ids.add(k)}
  function edge(e){
    check(e&&Object.hasOwn(blends,e.mode)&&Object.hasOwn(kindNames,e.kind)&&Array.isArray(e.pts)&&e.pts.length<=40000&&
      (e.kind==='closed'?e.pts.length>=3:e.pts.length===(e.kind==='line'?2:4))&&e.pts.every(point)&&
      number(e.width,0)&&number(e.stroke,0)&&number(e.alpha,0,100)&&color(e.color)&&['both','inner','outer'].includes(e.dir));
    unique(e.id);
  }
  check(d?.version===version&&number(d.w,1,65000)&&number(d.h,1,65000)&&typeof d.title==='string'&&
    Array.isArray(d.layers)&&d.layers.length<=2000&&Array.isArray(d.tray)&&d.tray.every(key)&&d.groups&&d.splits);
  check(color(d.bg.color)&&color(d.bg.end)&&number(d.bg.angle)&&number(d.bg.blur,0,48)&&['solid','gradient','transparent','photo'].includes(d.bg.type));
  check(color(d.text.color)&&typeof d.text.text==='string'&&(!d.logo.key||key(d.logo.key))&&color(d.out.fill)&&number(d.out.scale,1/65000,65000)&&['JPG','PNG'].includes(d.out.format));
  for(const w of [d.text,d.logo])check(number(w.size,0,100)&&number(w.x,0,100)&&number(w.y,0,100)&&number(w.alpha,0,100));
  for(const [k,g] of Object.entries(d.groups)){unique(k);check(typeof g.name==='string'&&number(g.opacity??100,0,100))}
  for(const [k,e] of Object.entries(d.splits)){check(path(k)&&(k==='r'||Object.hasOwn(d.splits,k.slice(0,-1)))&&!closed(e));edge(e)}
  for(const l of [...d.layers,d.bg.photo].filter(Boolean)){
    unique(l.id);
    if(l.label!==undefined)check(annotations.valid(l.label));
    if(l.repairs!==undefined){
      check(version===2&&l!==d.bg.photo&&l.key&&l.mask&&Array.isArray(l.repairs)&&l.repairs.length<=4000);
      for(const r of l.repairs){
        check(key(r.key)&&number(r.amount,0,100)&&number(r.clean,0,100)&&['hair','soft','hard'].includes(r.style));
        if(r.extra!==undefined)check(Array.isArray(r.extra)&&r.extra.length<=64&&r.extra.every(key));
      }
      check(l.repairs.flatMap(patchIds).length<=4000);
    }
    check(typeof l.name==='string'&&(!l.key||key(l.key))&&(!l.group||key(l.group)&&Object.hasOwn(d.groups,l.group))&&(!l.mask||key(l.mask))&&
      point(l)&&number(l.w,.000001)&&number(l.h,.000001)&&number(l.r)&&number(l.opacity,0,100)&&
      (!l.region||path(l.region))&&Array.isArray(l.cuts)&&Array.isArray(l.strokes));
    for(const v of ['light','temp','detail','fringe','grow','feather'])check(number(l[v],-200,200));
    l.cuts.forEach(edge);
    for(const s of l.strokes)check(Array.isArray(s.pts)&&s.pts.length>0&&s.pts.every(point)&&number(s.size,.00000001,10)&&number(s.hard,0,100));
  }
}
function canReplace(){return !changed||confirm('当前作品有未保存的编辑。继续会替换当前作品，是否继续？')}
function setDocument(d,pics=new Map(),masks=new Map(),repairs=new Map()){
  past.length=next.length=0;edit=draw=pending=null;clearAI();chosen.clear();multi=movingGroup=addingEdge=false;lastAI=null;targetPick=null;
  for(const [key,a] of picStore)if(pics.get(key)!==a)releasePreview(a);
  picStore.clear();maskStore.clear();repairStore.clear();
  for(const [k,a] of repairs)repairStore.set(k,a);
  for(const [k,a] of pics)picStore.set(k,a);
  for(const [k,a] of masks)maskStore.set(k,a);
  D=d;invalidate();blurred=null;region=leaves()[0];edgeId='';pickLayer(D.layers[0]?.id||'');
  panel=D.splits.r?'edge':D.layers.length?'photo':space==='cut'?'ai':'paper';tool=D.splits.r?'split':'move';kind='line';
  changed=false;resetView();update(true);
}
async function readProject(file){
  if(!file||!canReplace())return;
  closeModal();
  await task('打开工程','正在检查文件并恢复照片',async(signal,progress)=>{
    const head=new Uint8Array(await file.slice(0,12).arrayBuffer()),isBin=new TextDecoder().decode(head.slice(0,8))===magic;
    if(isBin&&head.length<12)throw Error('工程文件头不完整，当前作品已保留');
    const n=isBin?new DataView(head.buffer).getUint32(8,true):file.size;
    if(n>64*1024*1024||n<16)throw Error('文件格式不受支持');
    let at=isBin?12:0;
    if(at+n>file.size)throw Error('工程清单不完整，当前作品已保留');
    const data=JSON.parse(await file.slice(at,at+n).text());at+=n;
    if((data.version!==1&&!(isBin&&data.version===2))||data.format!==(isBin?'dieying-project':'dieying-layout'))throw Error('这不是叠映工程或个人模板');
    checkDocument(data.doc,data.version);
    const pics=new Map(),masks=new Map(),repairs=new Map(),d=data.doc;
    d.version=1;
    if(isBin){
      if(!Array.isArray(data.entries)||data.entries.length>4000)throw Error('工程素材清单错误');
      const seen=new Set();let patchSize=0;
      for(const [i,r] of data.entries.entries()){
        abortIfNeeded(signal);
        if(!Number.isSafeInteger(r.size)||r.size<1||typeof r.key!=='string'||!Number.isSafeInteger(at+r.size))throw Error('素材长度异常');
        if(at+r.size>file.size)throw Error('工程文件被截断，当前作品已保留');
        if(seen.has(r.key))throw Error('工程素材清单包含重复记录');
        seen.add(r.key);
        const b=file.slice(at,at+r.size);at+=r.size;
        if(r.patch){
          patchSize+=r.w*r.h*repairStride;
          if(data.version!==2||!repairValid(r)||r.mask||patchSize>repairBudget||b.size!==r.size)throw Error('局部精修数据不完整或超出范围，当前作品已保留');
          const block=new Uint8ClampedArray(await b.arrayBuffer());
          const bytes=r.codec==='runs'?unpackRepair(block,r.w*r.h*repairStride):block;
          if(repairSum(bytes)!==r.checksum)throw Error('局部精修校验失败，当前作品已保留');
          const {x,y,w,h,srcW,srcH,photo}=r;
          repairs.set(r.key,{x,y,w,h,srcW,srcH,photo,bytes});
        }else if(b.size===r.size){
          try{
            if(r.mask)masks.set(r.key,await readMask(b,r.rect));
            else pics.set(r.key,await readPhoto(new File([b],String(r.name),{type:r.type})));
          }catch(err){console.warn('素材读取失败',err.message)}
        }
        progress((i+1)/data.entries.length);await pause();
      }
    }
    abortIfNeeded(signal);
    assertRepairLinks(d,pics,repairs);
    const missing=[...referenced(d)].filter(k=>!pics.has(k)).length;
    const lost=d.layers.filter(l=>l.mask&&!masks.has(l.mask));
    if(lost.some(l=>l.repairs?.length))throw Error('精修图层缺少基础蒙版，当前作品已保留');
    // Missing alpha must not reveal the original, even if a hidden layer is
    // later selected for single-subject export. Keep manual strokes editable.
    for(const l of lost){l.visible=false;l.mask=id('m');masks.set(l.mask,emptyMask())}
    setDocument(d,pics,masks,repairs);
    if(missing||lost.length)alertFail('部分素材未恢复',[
      missing?missing+' 个图片文件缺失，选中对应图层重新关联。':'',
      lost.length?lost.length+' 个图层缺少蒙版，已隐藏并换成空蒙版。显示后可重新抠图。':''
    ].join(''));
    else if([...d.layers,d.bg.photo].some(l=>l?.label&&annotations.fontWarning(l.label.font)))say('部分标注使用本机字体。请在“标注”中确认本机字体或重新导入字体文件。',6000);
    else say(isBin?'工程已打开，可继续编辑':'已打开模板，可填入新照片');
  });
}

