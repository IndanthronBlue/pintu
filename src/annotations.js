// An annotation belongs to one photo. One digit per UTF-16 code unit keeps
// selections compatible with the DOM and keeps project files plain text.
const annotations=(()=>{
const positions=['左上','上方','右上','左侧','','右侧','左下','下方','右下'];
const limit=1200;
const defaults=()=>({text:'',bits:'',base:0,on:true,pos:6,font:'system',size:34,color:'#ffffff',
  outline:true,stroke:'#15191e',width:1.5,margin:5,box:false,background:'#13171a',alpha:58});
const fonts=new Map([
  ['system',['系统黑体','-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif']],
  ['song',['宋体 / 衬线','"Songti SC", SimSun, "Noto Serif CJK SC", serif']],
  ['kai',['楷体','"Kaiti SC", KaiTi, STKaiti, "Noto Serif CJK SC", serif']],
  ['times',['Times New Roman','"Times New Roman", "Songti SC", SimSun, serif']],
  ['georgia',['Georgia','Georgia, "Songti SC", SimSun, serif']],
  ['arial',['Arial','Arial, "PingFang SC", "Microsoft YaHei", sans-serif']],
  ['mono',['等宽字体','Menlo, Consolas, monospace']]
]);
const installed=new Set(),imports=new Map();
const validName=s=>typeof s==='string'&&s.length>0&&s.length<=260&&!/[\x00-\x1f\x7f]/.test(s);
const validFont=f=>fonts.has(f)||typeof f==='string'&&/^(local|file):/.test(f)&&validName(f.slice(f.indexOf(':')+1));
function valid(a){
  const n=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
  return !!a&&typeof a.text==='string'&&a.text.length<=limit&&!a.text.includes('\r')&&
    typeof a.bits==='string'&&a.bits.length===a.text.length&&/^[0-7]*$/.test(a.bits)&&Number.isInteger(a.base)&&n(a.base,0,7)&&
    [a.on,a.outline,a.box].every(b=>typeof b==='boolean')&&Number.isInteger(a.pos)&&n(a.pos,0,8)&&a.pos!==4&&
    [a.color,a.stroke,a.background].every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c))&&
    validFont(a.font)&&n(a.size,6,180)&&n(a.margin,0,25)&&n(a.width,.25,12)&&n(a.alpha,0,100);
}
function css(f){
  if(fonts.has(f))return fonts.get(f)[1];
  const name=f.startsWith('local:')?f.slice(6):imports.get(f)?.family;
  return (name?'"'+name.replace(/["\\]/g,'\\$&')+'", ':'')+fonts.get('system')[1];
}
function fontWarning(f){
  if(f.startsWith('file:')&&!imports.has(f))return '请重新导入 '+f.slice(5)+'，当前使用系统字体。';
  if(f.startsWith('local:')&&!installed.has(f.slice(6)))return '若本机缺少 '+f.slice(6)+'，将使用系统字体。可读取本机字体进行确认。';
  return '';
}
async function scan(){
  const found=await window.queryLocalFonts();
  for(const entry of found)if(validName(entry.family))installed.add(entry.family);
  return installed.size;
}
let serial=0;
async function addFont(file){
  if(!file?.size||!validName(file.name)||!/\.(otf|ttf|woff2?)$/i.test(file.name))throw Error('请选择 TTF、OTF、WOFF 或 WOFF2 字体文件');
  const id='file:'+file.name;
  const face=new FontFace('DieyingFont'+(++serial),await file.arrayBuffer());
  await face.load();document.fonts.add(face);
  if(imports.has(id))document.fonts.delete(imports.get(id));
  imports.set(id,face);return id;
}
function fontMenu(select,key){
  select.replaceChildren();
  function group(name,list){
    if(!list.length)return;
    const g=document.createElement('optgroup');g.label=name;
    for(const [id,title] of list)g.append(new Option(title,id));
    select.append(g);
  }
  group('常用字体',[...fonts].map(([key,[name]])=>[key,name]));
  group('导入字体',[...imports.keys()].map(id=>[id,id.slice(5)]));
  group('本机字体',[...installed].sort((a,b)=>a.localeCompare(b,'zh')).map(name=>['local:'+name,name]));
  if(fontWarning(key))select.append(new Option(key.slice(key.indexOf(':')+1)+' · 待确认',key));
  select.value=key;
}
function pieces(a,visit){
  let start=0;
  while(start<a.text.length){
    let end=start+1;
    if(a.text[start]!=='\n')while(end<a.text.length&&a.text[end]!=='\n'&&a.bits[end]===a.bits[start])end++;
    visit(a.text.slice(start,end),+a.bits[start]);start=end;
  }
}
function formatSpan(span,flag){
  span.style.fontWeight=flag&1?'700':'400';
  span.style.fontStyle=flag&2?'italic':'normal';
  span.style.textDecoration=flag&4?'underline':'none';
}
function textSpans(holder,a){
  holder.replaceChildren();holder.style.fontFamily=css(a.font);
  pieces(a,(text,flag)=>{
    const span=document.createElement('span');span.textContent=text;formatSpan(span,flag);holder.append(span);
  });
}
// Measure in a fixed em grid. The same line metrics and baselines are used
// in the live canvas, the PNG/JPEG encoders and each tile of a large image.
const measure=document.createElement('canvas').getContext('2d');
const font=(flag,family)=>(flag&2?'italic ':'')+(flag&1?'700 ':'400 ')+'100px '+family;
function measureText(a){
  const family=css(a.font),lines=[];
  let line;
  function newline(){line={runs:[],w:0,left:0,right:0};lines.push(line)}
  let up=88,down=25;
  newline();
  pieces(a,(text,flag)=>{
    if(text==='\n'){newline();return}
    const face=font(flag,family);
    measure.font=face;
    const m=measure.measureText(text);
    up=Math.max(up,m.actualBoundingBoxAscent||0);
    down=Math.max(down,m.actualBoundingBoxDescent||0,flag&4?22:0);
    line.left=Math.max(line.left,(m.actualBoundingBoxLeft||0)-line.w);
    line.right=Math.max(line.right,line.w+(m.actualBoundingBoxRight||m.width));
    line.runs.push({text,face,flag,w:m.width,x:line.w});line.w+=m.width;
  });
  const leading=Math.max(132,up+down+16);
  for(const row of lines)row.width=row.left+Math.max(row.w,row.right);
  const stroke=a.outline?a.width*100/a.size:0;
  const dx=(a.box?32:2)+stroke,dy=(a.box?19:2)+stroke;
  const width=Math.max(...lines.map(r=>r.width));
  for(const row of lines)row.x=dx+row.left+(width-row.width)*(a.pos%3)/2;
  return {lines,leading,stroke,baseline:up+dy,w:width+2*dx,h:(lines.length-1)*leading+up+down+2*dy};
}
// A curved cell can have a narrow tip, a hole, or several disjoint lobes.
// Enumerate maximal interior rectangles on a small mask using a histogram.
// Score them by room for the full text and proximity to the chosen anchor.
const grid=document.createElement('canvas'),probe=grid.getContext('2d',{willReadFrequently:true});
function interior(b,clip,visit){
  if(!clip){visit(b.x,b.y,b.w,b.h,b);return}
  const k=224/Math.max(b.w,b.h),w=grid.width=Math.max(64,Math.ceil(k*b.w)),h=grid.height=Math.max(64,Math.ceil(k*b.h));
  const dx=b.w/w,dy=b.h/h;
  probe.save();probe.setTransform(1/dx,0,0,1/dy,-b.x/dx,-b.y/dy);
  clip(probe);probe.fillRect(b.x,b.y,b.w,b.h);probe.restore();
  const data=probe.getImageData(0,0,w,h).data;
  let left=w,right=0,top=h,bottom=0;
  for(let i=0;i<w*h;i++)if(data[i*4+3]>245){
    const x=i%w,y=Math.floor(i/w);
    if(x<left)left=x;if(x>=right)right=x+1;if(y<top)top=y;bottom=y+1;
  }
  if(left>=right)return;
  const area={x:b.x+left*dx,y:b.y+top*dy,w:(right-left)*dx,h:(bottom-top)*dy};
  const height=new Uint16Array(w+1),stack=new Int32Array(w+1);
  for(let y=top;y<bottom;y++){
    let n=0;
    for(let x=left;x<=right;x++){
      const v=height[x]=x<right&&data[(y*w+x)*4+3]>245?height[x]+1:0;
      while(n&&height[stack[n-1]]>v){
        const high=height[stack[--n]],start=n?stack[n-1]+1:left;
        if(!n||height[stack[n-1]]<high)
          visit(b.x+start*dx,b.y+(y+1-high)*dy,(x-start)*dx,high*dy,area);
      }
      stack[n++]=x;
    }
  }
}
function plan(a,shortSide,b,clip){
  if(!a?.on||!a.text.trim()||b.w<=0||b.h<=0)return null;
  const m=measureText(a),ax=(a.pos%3)/2,ay=Math.floor(a.pos/3)/2;
  const nominal=shortSide*a.size/100000;
  let best=null,score=Infinity;
  interior(b,clip,(x,y,w,h,area)=>{
    const pad=Math.min(Math.min(area.w,area.h)*a.margin/100,Math.min(w,h)*.24);
    const scale=Math.min(nominal,(w-2*pad)/m.w,(h-2*pad)/m.h);
    const width=m.w*scale,height=m.h*scale;
    const goalX=area.x+pad+(area.w-2*pad-width)*ax,goalY=area.y+pad+(area.h-2*pad-height)*ay;
    const px=clamp(goalX,x+pad,x+w-pad-width),py=clamp(goalY,y+pad,y+h-pad-height);
    const d=Math.hypot((px-goalX)/area.w,(py-goalY)/area.h)+1.8*Math.log(nominal/scale);
    if(d<score){score=d;best={x:px,y:py,w:width,h:height,scale,m,a}}
  });
  return best;
}
function paint(g,p){
  if(!p)return;
  const {a,m,scale}=p;
  g.save();g.translate(p.x,p.y);g.scale(scale,scale);
  if(a.box){
    g.save();g.globalAlpha*=a.alpha/100;g.fillStyle=a.background;
    if(g.roundRect){g.beginPath();g.roundRect(0,0,m.w,m.h,16);g.fill()}
    else g.fillRect(0,0,m.w,m.h);
    g.restore();
  }
  g.textAlign='left';g.textBaseline='alphabetic';g.lineJoin='round';
  g.fillStyle=a.color;g.strokeStyle=a.stroke;g.lineWidth=m.stroke*2;
  // Outline first so an adjacent italic run never paints over earlier letters.
  for(const border of a.outline?[true,false]:[false]){
    let y=m.baseline;
    for(const row of m.lines){
      for(const run of row.runs){
        const x=row.x+run.x;
        g.font=run.face;
        if(border)g.strokeText(run.text,x,y);else g.fillText(run.text,x,y);
        if(run.flag&4){
          if(border)g.strokeRect(x,y+13,run.w,5);
          else g.fillRect(x,y+13,run.w,5);
        }
      }
      y+=m.leading;
    }
  }
  g.restore();
}
function template(g,cells,unit,tile){
  for(const c of cells){
    const a=state.items[c.i].label;
    if(!a?.on||!a.text.trim())continue;
    if(c.caption===undefined)c.caption=plan(a,unit,c,c.contour?ctx=>{
      const {vertical,lo,hi,first,last}=c.contour;
      ctx.beginPath();
      for(const edge of [lo,hi])for(let i=0;i<=192;i++){
        const t=first+(last-first)*(edge===lo?i:192-i)/192,u=edge.at(t);
        ctx.lineTo(vertical?u:t,vertical?t:u);
      }
      ctx.closePath();ctx.clip();
    }:null);
    const p=c.caption;
    if(!p||tile&&(p.x+p.w+1<tile.x||p.y+p.h+1<tile.y||p.x>tile.x+g.canvas.width+1||p.y>tile.y+g.canvas.height+1))continue;
    paint(g,p);
  }
}
function overlapNote(plans,marks){
  const collision=marks.some(m=>m&&m.w>0&&m.h>0&&plans.some(p=>p&&p.x<m.x+m.w&&p.x+p.w>m.x&&p.y<m.y+m.h&&p.y+p.h>m.y));
  return collision?'分图标注可能与水印重叠。请查看预览，需要时调整其中一项的位置。':'';
}
function baseName(name){return String(name).replace(/\.[^.]+$/,'').replace(/[\r\n]/g,' ').slice(0,limit)}
const commonStyle=({font,size,color,outline,stroke,width,margin,box,background,alpha})=>({font,size,color,outline,stroke,width,margin,box,background,alpha});
