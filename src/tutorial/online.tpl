<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="dieying-video-sha256" content="%%FILMHASH%%">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>叠映拼图 · 鸟类摄影实操教程</title>
<link rel="icon" href="%%LOGO%%">
<style>
*{box-sizing:border-box}html{font:15px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#f4f6f3;color:#193936;--ink:#123b39;--faint:#627a76;--line:#dce4df;--accent:#d46b35;--dark:#102628}
body{margin:0}button,input,select{font:inherit;color:inherit}button,select{cursor:pointer}button{background:transparent;border:none;padding:0;display:inline-flex;align-items:center;justify-content:center;gap:7px;line-height:1.35}button:disabled{opacity:.42;cursor:default}input{min-width:0}a{color:inherit;text-decoration:none}a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #d78045;outline-offset:3px}input[type=range]{margin:0;padding:0;cursor:pointer}svg{display:block;width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}h1,h2,p{margin:0}time,.figure{font-variant-numeric:tabular-nums;letter-spacing:.015em}strong{font-weight:600}[hidden]{display:none!important}
.wrap{max-width:1730px;margin:auto;padding:0 clamp(18px,3vw,54px)}
header{display:flex;align-items:center;justify-content:space-between;height:79px;gap:12px}
.brand,.tools,.btn,.bar,.now,.quick,.fileRow{display:flex;align-items:center}.brand{gap:11px;white-space:nowrap}.brand img{height:39px;width:39px;object-fit:contain}.brand strong{color:var(--ink);font-size:21px;letter-spacing:1px}.brand span{border-left:1px solid #c2d1ca;margin-left:5px;padding-left:17px;font-size:15px;color:#516b67}.tools{gap:12px}.btn{border-radius:8px;line-height:1.5;gap:8px;padding:9px 14px;font-size:14px;font-weight:550;white-space:nowrap;background:white;border:1px solid #d6e0d9}.btn svg{width:17px;height:17px}.btn:hover{background:#e8f0ed}.btn.primary{background:#1c5048;color:white;border-color:#1c5048}.btn.primary:hover{background:#103937}
main{display:grid;grid-template-columns:minmax(0,1fr) clamp(343px,26vw,412px);gap:22px;align-items:start}
.player,.nav{box-shadow:0 3px 13px #1229230a;overflow:hidden;border-radius:15px}
.player{background:var(--dark);color:white;position:relative}
.screen{position:relative;display:grid;aspect-ratio:16/9;background:#071717;overflow:hidden}
video{width:100%;height:100%;display:block;position:absolute;object-fit:contain;inset:0;cursor:pointer}
.playBig{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(15,42,41,.82);border-radius:50%;width:67px;height:67px;color:white;box-shadow:0 2px 12px #16302a20;transition:opacity .2s,transform .15s;border:1px solid #ffffff83;opacity:0}
.playBig svg{width:28px;height:28px;fill:currentColor;stroke:none;margin-left:3px}.screen:hover .playBig,.playBig:focus-visible,.player.paused.first .playBig,.player.paused.ended .playBig{opacity:1}.player.ended .screen{background:var(--cover) no-repeat center/contain}.player.ended video{opacity:0;pointer-events:none}.player:not(.paused) .playBig{display:none}.playBig:hover{background:#153f3d;transform:translate(-50%,-50%) scale(1.05)}
.failed{position:absolute;inset:0;background:#112829e8;gap:14px;display:grid;place-content:center;justify-items:center;text-align:center;padding:25px}.failed p{font-size:14px;color:#c7d7d0}.failed .btn{color:#193936;cursor:pointer}
.controls{position:relative;background:var(--dark);flex:none;padding:0 15px 3px;z-index:2}
.scrub{position:relative;height:16px;cursor:pointer;display:flex;align-items:center;margin:0 5px}
.scrubBg{position:absolute;width:100%;height:4px;background:#48615f;border-radius:8px;overflow:hidden;pointer-events:none}
#elapsed{background:#f9b567;height:4px;width:0}#markers i{position:absolute;top:0;width:2px;height:4px;background:#0c2020}
#seek{appearance:none;-webkit-appearance:none;background:transparent;position:absolute;inset:0;height:100%;width:100%;z-index:3}
#seek::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;background:#f9b567;width:12px;height:12px;border-radius:50%}#seek::-moz-range-thumb{background:#f9b567;width:12px;height:12px;border-radius:50%;border:0}
#hoverTime{position:absolute;white-space:nowrap;bottom:19px;transform:translateX(-50%);color:white;background:#0a2323e8;padding:6px 12px;border-radius:6px;font-size:13px;pointer-events:none}
.bar{gap:9px;min-height:43px;padding-bottom:5px}.bar button{height:34px;width:34px;border-radius:6px}.bar button:hover,.bar select:hover{background:#ffffff1a}.bar .mainPlay svg{fill:white;stroke:none;width:24px;height:24px}.bar .figure{color:#b4c6bf;font-size:13px;word-spacing:3px;margin-left:4px}.figure b{font-weight:500;color:white}
.space{flex:1}.bar #vol{width:76px;accent-color:#e8efe7;height:4px;margin-right:5px}
#rate{background:transparent;border:0;border-radius:6px;appearance:none;-webkit-appearance:none;color:white;text-align:center;font-size:14px;font-weight:600;padding:5px 5px;min-width:54px}#rate option{background:#143636;color:white}
.player:fullscreen{border-radius:0;display:flex;flex-direction:column;justify-content:center;background:#050d0c}.player:fullscreen .screen{flex:1;width:100%;min-height:0;aspect-ratio:auto}
.now{margin-top:20px;gap:12px}.chapterNum{color:#ac5328;font-size:16px;border-right:1px solid #bdcbc4;line-height:19px;padding-right:13px;font-weight:650}h1{font-size:clamp(20px,1.56vw,26px);font-weight:640;letter-spacing:.01em}.round{width:34px;height:34px;border:1px solid #d5dfd9;border-radius:50%;background:#fdfffc}.round:not(:disabled):hover{background:#dceae3}
#desc{margin:6px 0 16px;line-height:1.72;color:#5a726e;font-size:15px}.quick{border-top:1px solid #dce5df;padding:14px 0 21px;gap:14px;flex-wrap:wrap;font-size:14px}.quick small{font-size:13px;color:#697c78}.jump{color:#175449;font-weight:550;padding:4px 0;gap:5px}.jump:hover{text-decoration:underline;text-underline-offset:4px}.jump time{color:#647a72;font-size:12px;font-weight:450}
.nav{border:1px solid var(--line);display:flex;flex-direction:column;min-height:488px;height:calc(100vh - 106px);max-height:calc((min(100vw,1730px) - 6vw - clamp(343px,26vw,412px) - 22px) * .5625 + 208px);background:#fff}
.navTop{padding:18px 18px 0}.search{display:flex;gap:10px;align-items:center;border:1px solid #d9e3dd;background:#f8faf8;border-radius:9px;padding:9px 11px;color:#6b827e}.search:focus-within{border-color:#5b9082;box-shadow:0 0 0 3px #dce9e5}.search input{padding:0;outline:none;border:none;background:transparent;color:var(--ink);font-size:14px;line-height:22px;flex:1}.search input::placeholder{color:#839490}.search kbd{font:13px/18px system-ui;border:1px solid #dfE5e0;border-radius:4px;background:white;width:19px;text-align:center;color:#869a94}
.tabs{display:flex;align-items:center;gap:24px;height:55px;border-bottom:1px solid #e4eae6}.tabs button{height:100%;position:relative;color:#667973;font-size:15px;font-weight:500}
.tabs button[aria-pressed=true]{color:var(--ink);font-weight:650}.tabs button[aria-pressed=true]:after{content:"";position:absolute;bottom:-1px;left:0;right:0;height:3px;background:#276d60;border-radius:3px}
#total{margin-left:auto;font-size:12px;color:#627c75}
.list{flex:1;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#cdd9d4 transparent;padding:8px;overscroll-behavior:contain}.entry{display:flex;justify-content:flex-start;align-items:center;padding:10px;width:100%;border-radius:10px;gap:12px;text-align:left;position:relative;margin-bottom:1px}
.entry:hover{background:#f2f6f3}.entry[aria-current=true]{background:#e7f2eb;color:#114536}.entry[aria-current=true]:before{content:"";position:absolute;left:0;top:18%;bottom:18%;width:3px;border-radius:0 2px 2px 0;background:#317864}
.entry img{border-radius:6px;display:block;width:77px;height:47px;object-fit:cover;flex:none}
.entry span{display:block;min-width:0;line-height:1.5}
.entry strong{font-size:14px;color:inherit;font-weight:580;display:block;overflow-wrap:anywhere}
.entry small{font-size:12px;line-height:1.42;display:flex;gap:6px;align-items:center;margin-top:3px;color:#73847f}.entry small i{display:inline-block;width:3px;height:3px;background:currentColor;border-radius:50%;opacity:.6}
.entry[aria-current=true] small{color:#397969}.step{align-items:flex-start;gap:10px;padding:13px 10px}.step strong{font-weight:450}.step time{color:#55756e;font-size:13px;white-space:nowrap;line-height:22px}#list mark{background:#fee4bd;color:#773b19;border-radius:3px}
.empty{font-size:14px;color:#66817a;padding:17px 10px;line-height:1.85}.empty b{display:block;color:#193936;font-weight:550}.keytips{border-top:1px solid #e7ede8;display:flex;gap:16px;align-items:center;padding:12px 18px;color:#6b827a;font-size:12px}.keytips b{font-weight:560;color:var(--ink);padding-right:4px}
dialog{background:white;border:none;width:min(460px,92vw);color:var(--ink);padding:24px;border-radius:16px;box-shadow:0 20px 50px #0e292c25}dialog::backdrop{background:#04151488;backdrop-filter:blur(4px)}dialog h2{font-size:21px}dialog p{margin:8px 0 18px;color:var(--faint);font-size:14px}dialog .fileRow{gap:10px;border-top:1px solid var(--line);padding:14px 2px}.fileRow span{flex:1}.fileRow small{font-size:11px;color:var(--faint)}.fileRow:hover{color:#b3572b}.fileRow svg{width:18px;height:18px}#bundle{justify-content:center;margin-top:10px;padding:11px}
@media(min-width:1000px) and (max-height:820px){header{height:66px}.nav{height:calc(100vh - 82px)}.now{margin-top:14px}#desc{margin-bottom:10px}main{gap:18px}.quick{padding-top:11px;gap:11px}}
@media(max-width:1100px){.wrap{padding:0 18px}main{grid-template-columns:minmax(0,1fr) 325px;gap:16px}header{height:69px}.navTop{padding:14px 14px 0}.entry{gap:10px;padding:9px}.entry img{width:67px;height:44px}.bar{gap:5px}.quick{gap:11px}.keytips{gap:10px}}
@media(max-width:929px){main{grid-template-columns:1fr;gap:12px}.nav{height:62vh;max-height:720px;min-height:395px;margin-bottom:25px}.quick,.keytips{display:none}.brand span{display:none}.now{margin:12px 0 4px}#desc{font-size:14px;margin:3px 0 2px}.entry img{width:80px;height:46px}.bar{gap:9px}.brand strong{font-size:18px}.brand img{height:33px;width:33px}.brand{gap:7px}}
@media(max-width:590px){.wrap{padding:0 10px}header{height:58px}.tools{gap:5px}.btn{padding:6px 8px;gap:5px;font-size:13px}.btn svg{width:15px;height:15px}.brand img{height:29px;width:29px}.brand strong{font-size:16px}.player,.nav{border-radius:10px}.playBig{width:46px;height:46px}.playBig svg{width:23px;height:23px}.bar{gap:2px;min-height:34px}.bar button{width:29px;height:29px}.bar .mainPlay svg{width:21px;height:21px}.bar #vol{display:none}.bar .figure{margin-left:3px;font-size:12px;word-spacing:1px}.controls{padding:0 6px}.bar #rate{font-size:13px;min-width:36px;padding:3px}.now{gap:8px}h1{font-size:17px}.chapterNum{font-size:14px;padding-right:8px}.round{width:28px;height:28px}#desc{font-size:13px}.navTop{padding:12px 12px 0}.tabs{height:47px}.search input{font-size:16px}.search{padding:8px 11px}.search kbd{display:none}.nav{height:46vh;min-height:330px}.entry{padding:8px}.quick{display:none}dialog{padding:18px}.failed{gap:7px;font-size:14px}}
@media(max-width:355px){.tools svg,.brand img,#nextStep{display:none}.btn{font-size:12px;padding:6px}.bar .figure{letter-spacing:0;font-size:11px}.keytips{display:none}}
.info,.info span,.info a,#resume{display:flex;align-items:center}
.info{justify-content:space-between;font-size:13px;gap:8px;flex-wrap:wrap;margin:8px 0 15px}
.info .downloads{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.info span{color:#5a726e;gap:8px}.info i{width:3px;height:3px;border-radius:100%;background:#90a29e}
.info a,#restart{font-weight:600;gap:6px;color:#175449}.info a:hover,#restart:hover{text-decoration:underline;text-underline-offset:3px}
.info svg{width:16px;height:16px}.info small{font-weight:400;color:#5a726e;font-size:12px}
#desc{margin-bottom:8px}
#loading{position:absolute;bottom:15%;justify-self:center;align-self:end;color:white;background:#0d2627dc;padding:6px 12px;border-radius:8px;font-size:13px;pointer-events:none}
#resume{background:#e5efea;border-radius:8px;padding:8px 13px;margin-top:12px;gap:15px;font-size:13px;justify-content:space-between}
#resume b{font-weight:600}
.failed .btn{color:#102628}
.now h1{min-width:0}.round{flex:none}
@media(min-width:930px){.nav{max-height:calc((min(100vw,1730px) - 6vw - clamp(343px,26vw,412px) - 22px)*.5625 + 255px)}}
@media(max-width:590px){.info{font-size:12px;margin:6px 0 2px}.info a{padding:5px 0}.info span{gap:5px}.info small{display:none}#desc{margin-bottom:0}.now{gap:6px}#resume{margin-top:7px;gap:5px;padding:6px 8px;font-size:12px}.failed p{font-size:12px}}
@media(max-width:359px){.info span{font-size:11px}h1{font-size:15px}.chapterNum{padding-right:5px}.now{gap:5px}}
</style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;height:0;width:0;overflow:hidden">
 <symbol id="i-down" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></symbol>
 <symbol id="i-close" viewBox="0 0 24 24"><path d="M6 6l12 12M6 18 18 6"/></symbol>
 <symbol id="i-arrow" viewBox="0 0 24 24"><path d="M6 18 18 6M6 6h12v12"/></symbol>
 <symbol id="i-play" viewBox="0 0 24 24"><path d="M5 4c0-1 .9-1.6 1.8-1.1l14 8.1a1.2 1.2 0 0 1 0 2l-14 8.1C5.9 21.6 5 21 5 20Z"/></symbol>
 <symbol id="i-pause" viewBox="0 0 24 24"><rect x="5" y="3" width="5" height="18" rx="1"/><rect x="14" y="3" width="5" height="18" rx="1"/></symbol>
 <symbol id="i-vol" viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></symbol>
 <symbol id="i-mute" viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/></symbol>
 <symbol id="i-expand" viewBox="0 0 24 24"><path d="M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5"/></symbol>
 <symbol id="i-prev" viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></symbol>
 <symbol id="i-next" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></symbol>
 <symbol id="i-back" viewBox="0 0 24 24"><path d="M5 5v14m14 0L9 12l10-7z"/></symbol>
 <symbol id="i-skip" viewBox="0 0 24 24"><path d="M19 5v14M5 19l10-7L5 5z"/></symbol>
 <symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.6" cy="10.6" r="7.5"/><path d="m16 16 5 5"/></symbol>
</svg>
<div class="wrap">
<header>
 <div class="brand"><img src="%%LOGO%%" alt=""><strong>叠映拼图</strong><span>鸟类摄影实操教程</span></div>
 <div class="tools"><button id="resources" class="btn" aria-haspopup="dialog"><svg><use href="#i-down"/></svg>跟练资料</button><a class="btn primary" id="editor" href="../">打开拼图<svg><use href="#i-arrow"/></svg></a></div>
</header>
<main>
 <section class="left" aria-label="教程视频">
  <div id="player" class="player paused first">
   <div class="screen">
    <video id="video" playsinline preload="none" poster="%%POSTER%%" aria-label="叠映拼图 V1.4 使用教程，含中文语音与字幕"></video>
    <button id="big" class="playBig" title="播放" aria-label="播放"><svg><use href="#i-play"/></svg></button>
    <div id="loading" role="status" hidden>正在加载本章…</div>
    <div id="failed" class="failed" hidden><strong>本章未能加载</strong><p>请检查网络后重试，或下载完整高清版。</p><button id="retry" class="btn">重新加载</button></div>
   </div>
   <div class="controls">
    <div class="scrub" id="scrub"><div class="scrubBg"><div id="elapsed"></div><div id="markers"></div></div><output hidden id="hoverTime"></output><input type="range" id="seek" min="0" max="%%TOTAL%%" value="0" step="0.05" aria-label="播放进度"></div>
    <div class="bar">
     <button id="play" class="mainPlay" aria-label="播放" title="播放或暂停（空格）"><svg><use href="#i-play"/></svg></button>
     <button id="prevStep" aria-label="上一步" title="上一步"><svg><use href="#i-back"/></svg></button>
     <button id="nextStep" aria-label="下一步" title="下一步"><svg><use href="#i-skip"/></svg></button>
     <div class="figure"><b id="cur">00:00</b> / <span id="dur">%%DURATION%%</span></div>
     <div class="space"></div>
     <button id="mute" aria-label="静音" title="静音或取消静音"><svg><use href="#i-vol"/></svg></button>
     <input type="range" min="0" max="1" value="1" step=".01" id="vol" aria-label="音量">
     <select id="rate" title="播放速度" aria-label="播放速度"><option value=".5">0.5×</option><option value=".75">0.75×</option><option selected value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select>
     <button id="fs" title="全屏（F）" aria-label="全屏"><svg><use href="#i-expand"/></svg></button>
    </div>
   </div>
  </div>
  <div id="resume" hidden><span>上次看到 <b id="last"></b></span><button id="restart">从头播放</button></div>
  <div class="now"><span class="chapterNum figure" id="num">00</span><h1 id="current">成图预览</h1><div class="space"></div><button class="round" id="prev" title="上一章" aria-label="上一章"><svg><use href="#i-prev"/></svg></button><button class="round" id="next" title="下一章" aria-label="下一章"><svg><use href="#i-next"/></svg></button></div>
  <p id="desc"></p>
  <div class="info"><span>1080p <i></i> 普通话 <i></i> 中文字幕</span><div class="downloads"><a id="download" href="https://github.com/IndanthronBlue/pintu/releases/download/tutorial-v1.4/dieying-tutorial-1080p.mp4" rel="noopener noreferrer" target="_blank" title="下载 1080p 完整视频，约 %%FILMSIZE%%"><svg><use href="#i-down"/></svg>下载完整高清版<small>%%FILMSIZE%%</small></a><a id="offlineDownload" href="https://github.com/IndanthronBlue/pintu/releases/download/tutorial-v1.4/dieying-offline-v1.4.zip" target="_blank" rel="noopener noreferrer" title="下载离线编辑器、完整教程和导航"><svg><use href="#i-down"/></svg>下载离线版<small>含视频和导航</small></a></div></div>
  <div class="quick"><small>快速定位</small><button class="jump" data-key="labels:17">批量填学名 <time></time></button><button class="jump" data-key="free:6">拖动换图 <time></time></button><button class="jump" data-key="free:31">调整曲线 <time></time></button><button class="jump" data-key="cut:8">一键抠图 <time></time></button><button class="jump" data-key="cut:13">羽毛修边 <time></time></button><button class="jump" data-key="cut:27">保护笔 <time></time></button><button class="jump" data-key="wild:3">林鸟识别 <time></time></button><button class="jump" data-key="wild:24">双鸟分层 <time></time></button></div>
 </section>
 <aside class="nav" aria-label="课程导航">
  <div class="navTop">
   <div class="search"><svg><use href="#i-search"/></svg><input id="searchBox" autocomplete="off" placeholder="搜索学名、林鸟、羽毛、分层…" aria-label="搜索全部章节和讲解"><button hidden id="clear" title="清除搜索" aria-label="清除搜索"><svg><use href="#i-close"/></svg></button><kbd id="slash">/</kbd></div>
   <div class="tabs"><button id="chapters" aria-pressed="true">章节目录</button><button id="steps" aria-pressed="false">本章步骤</button><span id="total" class="figure" role="status">%%COUNT%% 章</span></div>
  </div>
  <div class="list" id="list"></div>
  <div class="keytips"><span><b>空格</b>播放或暂停</span><span><b>← →</b>跳转 5 秒</span><span><b>F</b>全屏</span></div>
 </aside>
</main></div>
<dialog id="dialog" aria-labelledby="heading"><div class="fileRow" style="padding:0;border:0;color:inherit"><h2 id="heading">跟练资料</h2><div class="space"></div><button class="round" id="close" aria-label="关闭"><svg><use href="#i-close"/></svg></button></div><p>使用自己的照片跟练，或在自由拼图的「工程」中打开林间三景模板，再点「从模板取图」使用示例照片。</p><div id="files"></div><a id="bundle" class="btn primary" download="叠映拼图跟练资料.zip" href="%%BUNDLE%%"><svg><use href="#i-down"/></svg>下载全部资料</a></dialog>
<script>
'use strict';
const chapters=%%CHAPTERS%%, cues=%%CUES%%, files=%%FILES%%;
const $=id=>document.getElementById(id), v=$('video'), player=$('player'), list=$('list'), search=$('searchBox');
const pad=n=>String(n).padStart(2,'0'), tc=s=>pad(Math.floor(s/60))+':'+pad(Math.floor(s%60)), clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const total=%%TOTAL%%;
let ci=-1,si=-1,mode='chapters',filter='',dragging=false,manual=0;
function find(arr,now){let lo=0,hi=arr.length;while(hi-lo>1){let m=(lo+hi)>>1;if(arr[m].start<=now+.0005)lo=m;else hi=m}return lo}
function icon(name){return '<svg aria-hidden="true"><use href="#i-'+name+'"></use></svg>'}
function elem(tag,txt){let e=document.createElement(tag);if(txt!=null)e.textContent=txt;return e}
function textMatch(el,txt,needle){
 const p=txt.toLowerCase().indexOf(needle.toLowerCase());
 if(!needle||p<0)el.textContent=txt;
 else el.append(txt.slice(0,p),elem('mark',txt.slice(p,p+needle.length)),txt.slice(p+needle.length))
}
function timeOf(k){return cues.find(c=>c.key===k).start}
function activeRows(scroll){
 let row=null;const hasStep=filter&&list.querySelector('[data-step="'+si+'"]');
 for(const e of list.querySelectorAll('.entry')){
  const on=e.dataset.part!==undefined?!hasStep&&Number(e.dataset.part)===ci:Number(e.dataset.step)===si;
  if(on){e.setAttribute('aria-current','true');row=e}else e.removeAttribute('aria-current')
 }
 if(scroll&&row&&!filter&&Date.now()>manual){
   let a=list.getBoundingClientRect(),b=row.getBoundingClientRect();
   if(b.top<a.top+2||b.bottom>a.bottom-2)list.scrollTop+=b.top-a.top-((a.height-b.height)/2);
 }
}
function normalize(s){return s.toLowerCase().replace(/[\s、“”「」。，？]/g,'')}
function render(scroll=true){
 const hit=!!filter;let n=0;
 $('steps').setAttribute('aria-pressed',!hit&&mode==='steps');$('chapters').setAttribute('aria-pressed',!hit&&mode==='chapters');$('clear').hidden=!hit;$('slash').hidden=hit;list.replaceChildren();
 function pushRow(i,sub=false) {
  const x=sub?cues[i]:chapters[i],ch=sub?chapters[x.id]:x;
  const r=elem('button'), body=elem('span'), small=elem('small'), name=elem('strong');r.className='entry'+(sub?' step':'');r.dataset[sub?'step':'part']=i;
  if(!sub){
   const img=elem('img');img.src=x.img;img.alt='';r.append(img);textMatch(name,x.title,filter);
   small.append(elem('time',tc(x.start)),elem('i'),document.createTextNode(i===0?'开场':i===chapters.length-1?'回顾':'第 '+pad(i)+' 章'))
  }else{
   r.append(elem('time',tc(x.start)));textMatch(name,x.text,filter);
   if(hit)small.textContent=pad(x.id)+'  '+ch.title;
  }
  body.append(name);if(!sub||hit)body.append(small);
  r.append(body);r.onclick=()=>go(x.start,true);list.append(r);n++;
 }
 if(!hit){
  if(mode==='steps') cues.forEach((c,i)=>{if(c.id===ci)pushRow(i,true)});
  else chapters.forEach((_,i)=>pushRow(i))
 }else{
  const terms=filter.toLowerCase().split(/\s+/).map(normalize).filter(Boolean);
  const has=s=>terms.length&&terms.every(w=>normalize(s).includes(w));
  const resultCues=cues.map((c,i)=>({i,val:has(c.text)?2:has(c.tags+' '+c.text)?1:0})).filter(x=>x.val);
  const match=chapters.map((x,i)=>({i,val:has(x.title)})).filter(x=>x.val);
  match.forEach(x=>pushRow(x.i));resultCues.forEach(x=>pushRow(x.i,true));
  if(!n)chapters.forEach((x,i)=>{if(has(x.desc))pushRow(i)});
 }
 if(!n){let e=elem('div');e.className='empty';e.append(elem('b','没有找到这个操作'),'试试“分区”“标注”“水印”或“抠图”。');list.append(e)}
 $('total').textContent=hit?n+' 项':mode==='steps'?n+' 步':n+' 章';list.scrollTop=0;activeRows(scroll)
}
function update(now){
 let ch=find(chapters,now),s=find(cues,now),change=ci!==ch,step=si!==s;
 ci=ch;si=s;
 if(change){
  $('current').textContent=chapters[ch].title;$('desc').textContent=chapters[ch].desc;$('num').textContent=pad(ch);
  $('prev').disabled=ch===0;$('next').disabled=ch===chapters.length-1
 }
 if(step){$('prevStep').disabled=si===0;$('nextStep').disabled=si===cues.length-1}
 if(change&&(!filter&&mode==='steps'||!list.childElementCount))render();
 else if(change||step)activeRows(change||mode==='steps');
 if(!dragging)$('seek').value=now;
 $('cur').textContent=tc(now>=total?Math.round(total):now);$('elapsed').style.width=(100*now/total)+'%';
 $('seek').setAttribute('aria-valuetext',tc(now)+' '+chapters[ch].title)
}
%%PLAYER%%
async function full(){
 try{if(document.fullscreenElement){await document.exitFullscreen()}else if(player.requestFullscreen){await player.requestFullscreen()}else if(v.webkitEnterFullscreen)v.webkitEnterFullscreen()}catch{if(v.webkitEnterFullscreen)v.webkitEnterFullscreen()}
}
for(let ch of chapters.slice(1)){let m=elem('i');m.style.left=ch.start/total*100+'%';$('markers').append(m)}
for(let b of document.querySelectorAll('.jump')){const when=timeOf(b.dataset.key);b.querySelector('time').textContent=tc(when);b.onclick=()=>{show('chapters');manual=0;go(when,true);activeRows(true)}}
function show(m){mode=m;filter='';search.value='';manual=0;render()}
$('steps').onclick=()=>show('steps');$('chapters').onclick=()=>show('chapters');
$('clear').onclick=()=>{show(mode);search.focus()};
search.addEventListener('input',()=>{filter=search.value.trim();render(!filter)});
search.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'){show(mode);search.blur()}if(e.key==='Enter'){e.preventDefault();search.blur();list.querySelector('.entry')?.click()}});
for(let evt of ['wheel','touchstart'])list.addEventListener(evt,()=>{manual=Date.now()+3200},{passive:true});
$('prev').onclick=()=>go(chapters[Math.max(0,ci-1)].start,true);$('next').onclick=()=>go(chapters[Math.min(chapters.length-1,ci+1)].start,true);
$('prevStep').onclick=()=>go(cues[Math.max(0,si-1)].start,true);$('nextStep').onclick=()=>go(cues[Math.min(cues.length-1,si+1)].start,true);
$('play').onclick=$('big').onclick=v.onclick=playPause;
$('mute').onclick=()=>{v.muted=!v.muted&&v.volume>0;if(!v.volume){v.volume=.7;v.muted=false}};
$('vol').oninput=e=>{v.volume=Number(e.target.value);v.muted=false};
v.onvolumechange=()=>{let m=v.muted||!v.volume;$('mute').innerHTML=icon(m?'mute':'vol');$('mute').setAttribute('aria-label',m?'取消静音':'静音');$('vol').value=m?0:v.volume};
$('fs').onclick=full;
$('scrub').addEventListener('pointermove',e=>{let b=$('scrub').getBoundingClientRect(),x=clamp(e.clientX-b.left,0,b.width),s=x/b.width*total,d=$('hoverTime');
 d.hidden=false;d.textContent=tc(s)+'  '+chapters[find(chapters,s)].title;d.style.left=clamp(x,d.offsetWidth/2,b.width-d.offsetWidth/2)+'px'});
$('scrub').addEventListener('pointerleave',()=>{$('hoverTime').hidden=true});
document.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||$('dialog').open||e.target.matches('input,select,textarea'))return;
 if(e.key===' '&&!e.target.closest('button,a')){e.preventDefault();playPause()}
 if(e.key==='/'&&!document.fullscreenElement){e.preventDefault();search.focus()}
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(globalTime()+(e.key==='ArrowRight'?5:-5),!v.paused)}
 if(e.key.toLowerCase()==='f'){e.preventDefault();full()}
});
for(let f of files){let a=elem('a');a.className='fileRow';a.href=f.uri;a.download=f.name;a.append(elem('span',f.label),elem('small',f.type));a.insertAdjacentHTML('beforeend',icon('down'));$('files').append(a)}
const film=$('download').cloneNode(true);
film.removeAttribute('id');film.className='fileRow';
film.replaceChildren(elem('span','完整高清教程'),elem('small','MP4 · %%FILMSIZE%%'));
film.insertAdjacentHTML('beforeend',icon('down'));
const kit=film.cloneNode(true);
kit.href=$('offlineDownload').href;
kit.title='下载离线编辑器、完整教程和导航';
kit.firstChild.textContent='离线编辑器、视频和导航';kit.children[1].textContent='ZIP';
$('files').after(film,kit);$('bundle').lastChild.textContent='下载跟练资料包（不含视频）';
$('resources').onclick=()=>{$('dialog').showModal()};$('close').onclick=()=>$('dialog').close();
$('dialog').addEventListener('click',e=>{if(e.target===$('dialog')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close()}});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(e.detail&&b&&b.matches('.entry,.jump,.bar button,.tabs button,#prev,#next'))b.blur();
});
player.style.setProperty('--cover','url("'+v.poster+'")');
initPlayer()
</script>
</body></html>
