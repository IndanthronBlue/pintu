// Bulk operations compute an explicit preview for each target, then submit
// the whole list as one history entry. Blanks never erase an existing label.
function batch(bridge,source){
  const {rows,index}=bridge;
  const dialog=document.createElement('dialog');dialog.className='anBatch';dialog.setAttribute('aria-label','批量标注');
  const q=s=>dialog.querySelector(s);
  dialog.innerHTML=`<div class="anRow anBatchHead"><h2>批量标注</h2><button class="icon" aria-label="关闭" data-batch="cancel">${icon('X')}</button></div>
    <div class="anBatchBody">
      <div class="anMethods" role="group" aria-label="批量方式">
        <button data-method="list">一行一图</button><button data-method="copy">同一标注</button>
        <button data-method="name">用文件名</button><button data-method="style">仅同步样式</button>
      </div>
      <p class="anExplain"></p>
      <div class="anPaste">
        <textarea rows="4" spellcheck="false" aria-label="逐图标注清单" placeholder="白鹭 | Egretta garzetta&#10;普通翠鸟 | Alcedo atthis&#10;苍鹭 | Ardea cinerea"></textarea>
        <div class="anRow"><span>可用竖线 | 分隔两列，空行跳过对应图片</span><button class="link" data-batch="sample">填入示例</button></div>
      </div>
      <div class="anRow anSource"><span></span><label><input type="checkbox" class="anPosCopy" checked>同步位置</label></div>
      <div class="anRow anBatchTitle"><strong>照片与标注预览</strong><span class="space"></span><button class="link" data-batch="all">全选</button><button class="link" data-batch="none">全不选</button></div>
      <div class="anList"></div>
    </div>
    <div class="anRow anBatchFoot"><span role="status"></span><button data-batch="apply" class="primary">应用</button></div>`;
  document.body.append(dialog);
  const close=()=>dialog.close();
  dialog.querySelector('[data-batch=cancel]').onclick=close;
  dialog.onclose=()=>dialog.remove();
  dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}};
  let method='list',changes=[];
  const raw=q('textarea'),notice=q('[role=status]'),apply=q('[data-batch=apply]'),align=q('.anPosCopy');
  const current=source.text.trim();
  const items=rows.map((entry,i)=>{
    const row=document.createElement('label');row.className='anBatchItem';
    row.innerHTML=`<input type="checkbox"><img alt=""><span class="anFile"></span><span class="anExample"></span>`;
    const check=row.querySelector('input'),name=row.querySelector('.anFile'),out=row.querySelector('.anExample');
    name.textContent=String(i+1).padStart(2,'0')+'  '+entry.name;name.title=entry.name;
    check.disabled=!!entry.locked;check.checked=!entry.locked&&!entry.hidden&&!entry.background;
    check.setAttribute('aria-label',name.textContent);
    row.querySelector('img').src=entry.thumb;check.onchange=preview;q('.anList').append(row);
    return {entry,check,out,row};
  });
  if(!items.some(x=>x.check.checked)&&!items[index].check.disabled)items[index].check.checked=true;
  function preview(){
    changes=[];
    const rowsText=raw.value.replace(/\n+$/,'').split('\n');
    const chosen=items.filter(x=>x.check.checked).length;
    let j=0,invalid=false,overwritten=0;
    for(const {entry,check,out,row} of items){
      const old=entry.node.label||defaults();
      const skip=reason=>{out.textContent=reason;out.style.fontFamily='';row.classList.add('anSkipped')};
      if(!check.checked){skip(entry.locked?'已锁定':entry.background?'背景照片':entry.hidden?'图层已隐藏':'未选择');continue}
      const record=rowsText[j++]||'';
      const a={...old,...commonStyle(source)};
      if(align.checked)a.pos=source.pos;
      if(method==='list'){
        const parts=record.split(/[\t|｜]/).map(s=>s.trim());
        if(parts.length>2){invalid=true;skip('请保留一列或两列');continue}
        const [name,latin='']=parts;
        a.text=[name,latin].filter(Boolean).join('\n');a.base=source.base;
        a.bits=String(a.base).repeat(a.text.length-latin.length)+String(a.base|2).repeat(latin.length);
      }else if(method==='name'){
        a.text=baseName(entry.filename);a.base=source.base;a.bits=String(a.base).repeat(a.text.length);
      }else if(method==='copy'){
        a.text=source.text;a.base=source.base;a.bits=source.bits;
      }
      if(method!=='style'){
        if(!a.text.trim()){skip('跳过，保留原标注');continue}
        a.on=true;
        if(old.text&&old.text!==a.text)overwritten++;
      }
      if(!valid(a)){invalid=true;skip('单图最多 '+limit+' 个字符');continue}
      row.classList.remove('anSkipped');
      if(a.text)textSpans(out,a);else out.textContent='预设样式，稍后填字';
      if(JSON.stringify(a)!==JSON.stringify(old))changes.push([entry,a]);
    }
    const extra=method==='list'&&rowsText.slice(chosen).some(s=>s.trim());
    const warning=!chosen?'请选择要标注的照片':invalid?'请检查预览中的无效行':extra?'文字行数超过所选照片数，请核对清单':method==='copy'&&!current?'请先在当前照片上填写标注':method==='list'&&!raw.value.trim()?'按勾选顺序填写，每行对应一张图':'';
    notice.textContent=warning||(!changes.length?'与现有标注一致':'已选 '+chosen+' 张'+(overwritten?'，将替换 '+overwritten+' 张已有文字':'，可一次撤销'));
    notice.classList.toggle('anAlert',!!(invalid||extra||overwritten));
    apply.disabled=!!warning||!changes.length;apply.textContent='应用到 '+changes.length+' 张';
  }
  function changeMethod(value){
    method=value;
    for(const b of dialog.querySelectorAll('[data-method]'))b.setAttribute('aria-pressed',method===b.dataset.method);
    q('.anPaste').hidden=method!=='list';
    q('.anExplain').textContent=({
      list:'从表格粘贴中文名和学名两列，第二列会自动换行并设为斜体。也可以每行只填一个名称。',
      copy:'把当前照片的文字、局部格式和样式一起复制到所选照片。',
      name:'用每张照片自己的文件名标注，自动去掉扩展名。',
      style:'只复制字体、字号、颜色、轮廓、底框和边距。保留各图原有文字、局部格式与显示状态。'
    })[method];
    const fontName=fonts.get(source.font)?.[0]||source.font.slice(source.font.indexOf(':')+1);
    q('.anSource span').textContent='取自第 '+(index+1)+' 张 · '+fontName+' · '+source.size+(align.checked?' · '+positions[source.pos]:'');
    preview();
  }
  for(const b of dialog.querySelectorAll('[data-method]'))b.onclick=()=>changeMethod(b.dataset.method);
  raw.oninput=preview;align.onchange=()=>changeMethod(method);
  q('[data-batch=sample]').onclick=()=>{
    raw.value=['白鹭 | Egretta garzetta','普通翠鸟 | Alcedo atthis','苍鹭 | Ardea cinerea'].slice(0,items.filter(x=>x.check.checked).length||3).join('\n');preview();raw.focus();
  };
  for(const name of ['all','none'])q('[data-batch='+name+']').onclick=()=>{
    for(const {check} of items)if(!check.disabled)check.checked=name==='all';preview();
  };
  apply.onclick=()=>{
    preview();
    if(apply.disabled||!bridge.ready())return;
    const count=changes.length;
    close();bridge.commit(changes,false);bridge.refresh();
    say('已更新 '+count+' 张照片的标注，可一次撤销');
  };
  changeMethod(method);dialog.showModal();
}
return {mount,valid,plan,paint,template,fontWarning,overlapNote};
})();
