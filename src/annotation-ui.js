// The editable surface only accepts text. Formatting is represented by our
// own flags and all untrusted strings go through textContent, never innerHTML.
function rangeIn(el){
  const selection=window.getSelection();
  if(!selection?.rangeCount)return null;
  const r=selection.getRangeAt(0);
  if(!el.contains(r.startContainer)||!el.contains(r.endContainer))return null;
  const pre=document.createRange();pre.selectNodeContents(el);
  pre.setEnd(r.startContainer,r.startOffset);
  const start=pre.toString().length;
  return [start,start+r.toString().length];
}
function selectText(el,start,end=start){
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),r=document.createRange();
  function point(index){
    walker.currentNode=el;
    let node;
    while(node=walker.nextNode()){
      if(index<=node.length)return [node,index];
      index-=node.length;
    }
    return [el,el.childNodes.length];
  }
  r.setStart(...point(start));r.setEnd(...point(end));
  const s=window.getSelection();s.removeAllRanges();s.addRange(r);
}
document.addEventListener('selectionchange',()=>document.activeElement?.labelSelection?.());
function editor(root,get,save,bridge){
  const el=root.querySelector('.anText'),buttons=[...root.querySelectorAll('[data-format]')];
  let selection=[0,0],before=null,composing=false;
  function show(caret){
    const y=el.scrollTop,a=get();textSpans(el,a);
    // A real trailing break gives the last empty line a caret position in WebKit and Blink.
    if(a.text.endsWith('\n'))el.append(document.createElement('br'));
    el.dataset.empty=String(!a.text);
    if(caret){
      el.focus({preventScroll:true});selectText(el,...caret);selection=caret;
      el.scrollTop=y;
      const r=window.getSelection().getRangeAt(0).getBoundingClientRect(),box=el.getBoundingClientRect();
      if(r.height&&r.bottom>box.bottom-4)el.scrollTop+=r.bottom-box.bottom+6;
      else if(r.height&&r.top<box.top+4)el.scrollTop+=r.top-box.top-6;
    }
    toolbar();
  }
  function toolbar(){
    const a=get(),[x,y]=selection,selected=x!==y;
    const flags=selected?a.bits.slice(x,y):a.bits;
    for(const btn of buttons){
      const bit=Number(btn.dataset.format),arr=flags||String(a.base);
      const n=[...arr].filter(c=>c&bit).length;
      btn.setAttribute('aria-pressed',n===arr.length?'true':n?'mixed':'false');
    }
    root.querySelector('.anScope').textContent=selected?'选中文字':'整段文字';
  }
  el.labelSelection=()=>{
    if(composing)return;
    const range=rangeIn(el);if(range){selection=range;toolbar()}
  };
  function format(bit){
    if(composing)return;
    const a=get(),range=rangeIn(el)||selection;
    let [x,y]=range;
    if(x===y){x=0;y=a.text.length}
    if(x>0&&/[\udc00-\udfff]/.test(a.text[x]))x--;
    if(y<a.text.length&&/[\udc00-\udfff]/.test(a.text[y]))y++;
    const segment=a.bits.slice(x,y);
    const remove=segment?[...segment].every(v=>v&bit):!!(a.base&bit);
    const toggle=v=>remove?v&~bit:v|bit;
    const bits=a.bits.slice(0,x)+[...segment].map(toggle).join('')+a.bits.slice(y);
    save({bits,base:!x&&y===a.text.length?toggle(a.base):a.base});
    show(range);
  }
  for(const btn of buttons){
    btn.onmousedown=e=>e.preventDefault();
    btn.onclick=()=>format(+btn.dataset.format);
  }
  function write(start,end,s,key='typing',caret=null){
    const a=get();
    s=s.replace(/\r\n?/g,'\n').replace(/\u0000/g,'');
    const space=limit-a.text.length+(end-start);
    if(s.length>space){
      s=s.slice(0,space).replace(/[\ud800-\udbff]$/,'');say('每张图最多输入 '+limit+' 个字符');
      caret=null;
    }
    const text=a.text.slice(0,start)+s+a.text.slice(end);
    const flag=(start<end&&!(start===0&&end===a.text.length))?a.bits[start]:
      start&&a.text[start-1]!=='\n'?a.bits[start-1]:a.text[start]&&end===start?a.bits[start]:String(a.base);
    const bits=a.bits.slice(0,start)+flag.repeat(s.length)+a.bits.slice(end);
    save({text,bits,on:text?a.on||!a.text:true},key);
    const at=start+s.length;
    show(caret||[at,at]);before=null;
  }
  function replace(s){
    const [x,y]=rangeIn(el)||selection;write(x,y,s,'');
  }
  function read(){
    if(composing)return;
    const old=get().text,value=el.textContent,caret=rangeIn(el);
    if(old===value){before=null;show(caret);return}
    const max=Math.min(old.length,value.length);
    let from=0,suffix=0;
    while(from<max&&old[from]===value[from])from++;
    if(before&&before[0]<from&&before[1]<=old.length)from=before[0];
    while(suffix<max-from&&old[old.length-suffix-1]===value[value.length-suffix-1])suffix++;
    write(from,old.length-suffix,value.slice(from,value.length-suffix),'typing',caret);
  }
  el.addEventListener('compositionstart',()=>{before=rangeIn(el);composing=true});
  el.addEventListener('compositionend',()=>{composing=false;queueMicrotask(()=>{if(el.isConnected&&get().text!==el.textContent)read()})});
  el.onbeforeinput=e=>{
    if(composing||e.isComposing)return;
    before=rangeIn(el);
    if(['insertParagraph','insertLineBreak'].includes(e.inputType)){e.preventDefault();replace('\n')}
    else if(e.inputType.startsWith('format')){
      e.preventDefault();const n=({formatBold:1,formatItalic:2,formatUnderline:4})[e.inputType];if(n)format(n);
    }else if(['historyUndo','historyRedo'].includes(e.inputType)){e.preventDefault();bridge.undo(e.inputType==='historyRedo')}
    else if(['insertFromDrop','insertFromPasteAsQuotation','insertHTML'].includes(e.inputType))e.preventDefault();
  };
  el.oninput=e=>{if(!e.isComposing)read()};
  el.onpaste=e=>{e.preventDefault();e.stopPropagation();const s=e.clipboardData.getData('text/plain');if(s)replace(s)};
  el.ondrop=e=>{e.preventDefault();e.stopPropagation()};
  el.ondragover=e=>{e.preventDefault();e.stopPropagation()};
  el.onkeydown=e=>{
    e.stopPropagation();
    if(e.isComposing||composing)return;
    const k=e.key.toLowerCase(),ctrl=e.metaKey||e.ctrlKey,bit=({b:1,i:2,u:4})[k];
    if(ctrl&&bit){e.preventDefault();format(bit)}
    else if(ctrl&&(k==='z'||k==='y')){
      e.preventDefault();const [x,y]=rangeIn(el)||selection;
      bridge.undo(k==='y'||e.shiftKey);
      const next=bridge.holder.querySelector('.anText');
      if(next?.isContentEditable){next.focus({preventScroll:true});selectText(next,Math.min(x,next.textContent.length),Math.min(y,next.textContent.length))}
    }else if(k==='enter'){e.preventDefault();replace('\n')}
    else if(k==='escape')el.blur();
  };
  show();
  return {show,replace};
}
function mount(bridge){
  const {holder,rows,index}=bridge;
  const root=document.createElement('div');root.className='anPanel';
  holder.replaceChildren(root);
  if(!rows.length){
    root.innerHTML=`<div class="anBlank">${icon('Captions')}<h2>分图标注</h2>添加照片后即可填写名称和学名，<br>也可以从表格批量粘贴。</div>`;
    return;
  }
  const q=s=>root.querySelector(s),entry=rows[index],n=rows.length;
  const btn=(id,ic,title)=>`<button type="button" class="anIcon" data-an="${id}" title="${title}" aria-label="${title}">${icon(ic)}</button>`;
  const range=(id,title,min,max,step=1,unit='')=>`<label class="anRange"><span>${title}</span><input type="range" min="${min}" max="${max}" step="${step}" data-slider="${id}" aria-label="${title}"><span class="anNum"><input type="number" min="${min}" max="${max}" step="${step}" data-num="${id}" aria-label="${title}数值">${unit}</span></label>`;
  const swatch=(id,title)=>`<label class="anColor">${title}<input type="color" data-color="${id}" aria-label="${title}"></label>`;
  const toggle=(id,title)=>`<button type="button" class="switch" role="switch" data-an="${id}" aria-label="${title}"></button>`;
  root.innerHTML=`<div class="anRow anHead"><h2>分图标注</h2><button class="link anLaunch" data-an="batch">${icon('ListPlus')}批量标注</button></div>
    <div class="anRow anTarget">
      <img alt="" draggable="false"><select aria-label="选择标注照片" class="anChoose"></select>
      ${btn('prev','ChevronLeft','上一张')+btn('next','ChevronRight','下一张')}
    </div>
    <p class="anWarn" hidden data-hint="photo"></p>
    <fieldset class="anSettings">
      <div class="anEditor">
        <div class="anRow anTools">
          ${[['Bold','加粗',1],['Italic','斜体',2],['Underline','下划线',4]].map(([i,title,v])=>`<button class="anIcon" data-format="${v}" aria-label="${title}" title="${title} (⌘/Ctrl + ${i[0]})">${icon(i)}</button>`).join('')}
          <span class="anScope"></span><span class="space"></span>
          ${btn('show','Eye','显示标注')+btn('clear','Trash2','清空这张图的标注')}
        </div>
        <div role="textbox" aria-label="标注文字" aria-multiline="true" class="anText" contenteditable="true" spellcheck="false" autocapitalize="off" autocorrect="off" data-placeholder="输入中文名、学名或其他文字"></div>
      </div>
      <div class="anRow anTips"><span>选中文字可单独设置格式</span><button class="link" data-an="filename" title="用照片文件名替换标注文字">用文件名</button></div>
      <div class="anSection">
        <div class="anRow anHeading"><strong>固定位置</strong><small>随照片移动</small></div>
        <div class="anPositions" role="group" aria-label="标注位置">${positions.map((name,i)=>name?`<button data-pos="${i}" aria-label="${name}">${name}</button>`:`<span>${icon('Image')}</span>`).join('')}</div>
        ${range('margin','边距',0,25,1,'%')}
      </div>
      <div class="anSection">
        <div class="anRow anHeading"><strong>字体</strong><span class="space"></span>
          <button class="link" data-an="local" title="在浏览器授权后列出本机字体">本机字体</button>
          <button class="link" data-an="file" title="选择 TTF、OTF、WOFF 或 WOFF2 文件">${icon('Upload')}导入字体</button>
        </div>
        <input type="file" accept=".ttf,.otf,.woff,.woff2" hidden>
        <select class="anFont" aria-label="字体"></select>
        <p data-hint="font" class="anWarn" hidden></p>
        ${range('size','字号',6,180)}
        <div class="anRow anColors">${swatch('color','文字颜色')}</div>
      </div>
      <div class="anSection">
        <div class="anRow anHeading"><strong>文字轮廓</strong><span class="space"></span>${swatch('stroke','轮廓颜色')+toggle('outline','文字轮廓')}</div>
        <div class="anStroke">${range('width','宽度',.25,12,.25)}</div>
        <p class="anTips">字号和轮廓宽度以画布短边 1000 px 为基准，导出时等比缩放。空间不足会自动缩小。</p>
      </div>
      <div class="anSection">
        <div class="anRow anHeading"><strong>文字底框</strong><span class="space"></span>${swatch('background','底框颜色')+toggle('box','文字底框')}</div>
        <div class="anBox">${range('alpha','不透明度',0,100,1,'%')}</div>
      </div>
    </fieldset>`;
  root.addEventListener('click',e=>e.stopPropagation());
  const action=id=>q('[data-an="'+id+'"]');
  const current=()=>entry.node.label||defaults();
  let batchKey='',lastTime=0;
  function save(changes,key=''){
    if(entry.locked||!root.isConnected||!bridge.ready())return;
    const label={...current(),...changes};
    if(!valid(label)||JSON.stringify(label)===JSON.stringify(current()))return;
    const now=performance.now(),merge=key&&batchKey===key&&now-lastTime<1100;
    bridge.commit([[entry,label]],merge);
    batchKey=key;lastTime=now;sync();
  }
  root.addEventListener('focusout',e=>{if(!e.target.closest('.anTools'))batchKey=''});
  const target=q('.anChoose');
  for(const [i,row] of rows.entries()){
    const name=String(i+1).padStart(2,'0')+'  '+row.name;
    target.append(new Option(name,i));
  }
  target.value=index;target.title=entry.name;
  q('.anTarget img').src=entry.thumb;
  const go=i=>{if(bridge.ready())bridge.choose(i)};
  target.onchange=()=>go(+target.value);
  action('prev').onclick=()=>go((index+n-1)%n);
  action('next').onclick=()=>go((index+1)%n);
  action('prev').disabled=action('next').disabled=n===1;
  function hint(key,value){
    const p=q('[data-hint="'+key+'"]');p.textContent=value;p.hidden=!value;
  }
  hint('photo',entry.locked?'当前图层已锁定。请先解锁或选择其他照片。':entry.hidden?'当前图层已隐藏，重新显示后可查看标注。':'');
  if(entry.locked){q('fieldset').disabled=true;q('.anText').contentEditable='false'}
  const rich=editor(root,current,save,bridge);
  function freshText(text){
    const a=current();
    save({text,bits:String(a.base).repeat(text.length),on:true});rich.show([text.length,text.length]);
  }
  action('filename').onclick=()=>freshText(baseName(entry.filename));
  action('clear').onclick=()=>freshText('');
  action('show').onclick=()=>save({on:!current().on});
  action('batch').onclick=()=>{batchKey='';if(bridge.ready())batch(bridge,current())};
  for(const button of root.querySelectorAll('[data-pos]'))button.onclick=()=>save({pos:+button.dataset.pos});
  for(const key of ['outline','box'])action(key).onclick=()=>save({[key]:!current()[key]});
  for(const field of root.querySelectorAll('[data-color]')){
    const key=field.dataset.color;
    field.oninput=field.onchange=()=>save({[key]:field.value},key);
  }
  for(const f of root.querySelectorAll('[data-slider]')){
    const key=f.dataset.slider,num=q('[data-num="'+key+'"]');
    f.oninput=f.onchange=()=>save({[key]:+f.value},key);
    num.oninput=()=>{if(num.value&&num.validity.valid)save({[key]:+num.value},key)};
    num.onchange=num.onblur=()=>{
      if(num.value){f.value=num.value;save({[key]:+f.value},key)}
      num.value=current()[key];
    };
    num.onkeydown=e=>{if(e.key==='Enter')num.blur()};
  }
  const fontSelect=q('.anFont'),pick=q('input[type=file]');
  fontMenu(fontSelect,current().font);
  fontSelect.onchange=()=>{save({font:fontSelect.value});hint('font',fontWarning(current().font))};
  action('file').onclick=()=>{pick.value='';pick.click()};
  pick.onchange=async()=>{
    if(!pick.files.length)return;
    try{
      const font=await addFont(pick.files[0]);
      if(!root.isConnected)return;
      fontMenu(fontSelect,font);save({font});sync();bridge.redraw();
      hint('font','字体仅在本页使用，重新打开工程时需再次导入。');
    }catch{hint('font','字体无法读取，请选择有效的 TTF、OTF、WOFF 或 WOFF2 文件。')}
  };
  action('local').onclick=async()=>{
    if(!window.queryLocalFonts){hint('font','此浏览器不支持列出本机字体，可以直接导入字体文件。');return}
    const button=action('local');button.disabled=true;
    try{
      const count=await scan();
      if(!root.isConnected)return;
      fontMenu(fontSelect,current().font);
      hint('font',count?'已列出 '+count+' 个本机字体，请从下方选择。':'未读取到本机字体，可直接导入字体文件。');
    }catch{hint('font','未获本机字体访问权限，可使用常用字体或直接导入文件。')}
    finally{button.disabled=false}
  };
  function sync(){
    const a=current();
    for(const b of root.querySelectorAll('[data-pos]'))b.setAttribute('aria-pressed',+b.dataset.pos===a.pos);
    for(const k of ['outline','box'])action(k).setAttribute('aria-checked',a[k]);
    q('.anStroke').hidden=!a.outline;q('.anBox').hidden=!a.box;
    for(const f of root.querySelectorAll('[data-color]')){
      f.value=a[f.dataset.color];
      f.closest('label').hidden=f.dataset.color==='stroke'?!a.outline:f.dataset.color==='background'?!a.box:false;
    }
    for(const f of root.querySelectorAll('[data-slider]')){
      const key=f.dataset.slider;
      f.value=a[key];f.style.setProperty('--progress',100*(a[key]-f.min)/(f.max-f.min)+'%');
      const num=q('[data-num="'+key+'"]');if(num!==document.activeElement)num.value=a[key];
    }
    const show=action('show');
    show.disabled=action('clear').disabled=!a.text;
    show.innerHTML=icon(a.on?'Eye':'EyeOff');show.title=a.on?'隐藏标注':'显示标注';
    show.setAttribute('aria-label',show.title);show.setAttribute('aria-pressed',a.on);
    q('.anEditor').classList.toggle('anOff',!a.on);
    q('.anText').style.fontFamily=css(a.font);
  }
  hint('font',fontWarning(current().font));sync();
}
