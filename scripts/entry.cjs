// Both entrances are relative. The offline editor never needs a server.
module.exports=function addTutorial(html, offline = false) {
 const style=`
#tutorialLink{display:inline-flex;align-items:center;justify-content:center;flex:none;gap:7px;min-width:34px;height:36px;border-radius:8px;padding:0 10px;color:var(--ink);font-weight:550;white-space:nowrap;text-decoration:none}
#tutorialLink:hover,#tutorialLink:focus-visible{color:#ca4826;background:var(--soft)}
#tutorialLink:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
header .brand{flex:none}
header .filename{min-width:0}
header .filename input{min-width:0}
@media(min-width:801px) and (max-width:1010px){header .nameSep,header .filename{display:none}}
@media(max-width:1180px){#tutorialLink{padding:0 6px;gap:4px}#tutorialLink .fullText{display:none}}
@media(min-width:801px) and (max-width:910px),(max-width:389px),(max-height:520px) and (min-width:625px) and (max-width:800px){#tutorialLink{width:32px;min-width:32px;padding:0}#tutorialLink span{display:none}}
@media(max-width:410px){#tutorialLink{font-size:13px;padding:0 3px}header .sep{display:none}}
@media(max-width:365px){header{padding-left:7px;padding-right:7px}header .brand{font-size:17px;gap:4px}header .brand svg{width:21px;height:21px}#sExport,#export{padding:0 9px;margin-left:2px}}
`;
 const link='<a id="tutorialLink" href="./tutorial/" target="_blank" rel="noopener noreferrer" aria-label="使用教程（在新标签页打开）" title="使用教程（在新标签页打开）"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M10 8.5v7l5.5-3.5z"/></svg><span><span class="fullText">使用</span>教程</span></a>';
 const anchor='<div class="studioActions">';
 if(!html.includes(anchor))throw Error('Missing editor toolbar');
 const button=offline?link.replace('./tutorial/','./叠映拼图教程导航.html')
   .replaceAll('使用教程（在新标签页打开）','离线教程（请将导航和视频放在同一目录）'):link;
 return html.replace('</style>',style+'</style>').replace(anchor,button+'\n  '+anchor);
};
