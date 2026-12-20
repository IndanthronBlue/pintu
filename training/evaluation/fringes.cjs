// Run the actual local brush and renderer with identical synthetic guidance.
// Only a disposable, offline test copy exposes this small internal fixture API.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const [input, output, file = path.resolve(__dirname, '../../dist/offline/叠映拼图.html')] = process.argv.slice(2);
if (!input || !output) throw Error('Usage: node fringes.cjs DATA OUT [OFFLINE_EDITOR]');
const records = JSON.parse(fs.readFileSync(path.join(input, 'manifest.json'), 'utf8'));
const anchor = 'readWorkspaceHash();\n\n})();';
const fixture = `readWorkspaceHash();
return {
  reset(){setDocument(project())},
  get ready(){return !!active() && !activeTask && !draftAI?.busy && !queued},
  setSeed(size, raw){
    const layer=active();
    layer.mask='m1_a';
    maskStore.set(layer.mask, {w:size,h:size,rect:fullPhoto(),alpha:Uint8Array.fromBase64(raw)});
    update();
    actions.localAuto();
  },
  accept(){
    // Keep difficult cases in the average. If the editor explicitly reports
    // no usable change, cancel the preview and render the original coarse mask.
    const unchanged=draftAI.warning?.startsWith('这里缺少可区分的背景');
    if(draftAI.warning && !unchanged)throw Error(draftAI.warning);
    if(draftAI.results.some(r=>r.on))actions.confirm();
    else actions.cancel();
    return unchanged;
  },
  alpha(){
    const view=isolated(), layer=view.layers[0], w=view.w, h=view.h;
    const c=buffer(w,h);
    const sources=new Map([[layer.key,picStore.get(layer.key).preview]]);
    withDoc(view,()=>renderTile(tileOf(c,w,h,0,0,w,h,{solo:layer,sources})));
    const data=c.getContext('2d').getImageData(0,0,w,h).data;
    c.width=1;
    return Uint8Array.from({length:w*h},(_,i)=>data[4*i+3]).toBase64();
  }
};
})();`;

async function run(){
  const source = fs.readFileSync(file, 'utf8');
  assert.equal(source.split(anchor).length,2,'Unexpected editor version');
  fs.mkdirSync(output, {recursive:true});
  const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || undefined});
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pintu-test-'));
  const test = path.join(temp, 'fringe.html');
  const errors = [];
  try {
    fs.writeFileSync(test, source.replace(anchor, ()=>fixture));
    const page = await browser.newPage({viewport:{width:1180,height:766}});
    await page.context().setOffline(true);
    page.setDefaultTimeout(90000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{if(/^https?:/.test(req.url())) errors.push('Unexpected request')});
    await page.goto(pathToFileURL(test).href+'#cut', {waitUntil:'domcontentloaded'});
    const ready = async ()=>{
      await page.waitForFunction(()=>studio.ready);
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      assert.deepEqual(errors,[]);
    };
    let count = 0;
    for(const {name,q} of records){
      assert.match(name,/^[a-z]+-\d{4}$/);
      assert.ok([40,48,64,80].includes(q));
      const seed = fs.readFileSync(path.join(input, name+'.seed'));
      assert.equal(seed.byteLength, q*q);
      await page.evaluate(()=>studio.reset());
      await page.locator('#sPick').setInputFiles(path.join(input,name+'.png'));
      await ready();
      await page.evaluate(([q,seed])=>studio.setSeed(q,seed),[q,seed.toString('base64')]);
      await ready();
      if(await page.evaluate(()=>studio.accept()))console.log('kept coarse mask',name);
      await ready();
      const raw = Buffer.from(await page.evaluate(()=>studio.alpha()), 'base64');
      assert.equal(raw.length, 512*512);
      fs.writeFileSync(path.join(output, name+'.alpha'),raw);
      if(++count%10===0)console.log(count,name);
    }
    assert.deepEqual(errors,[]);
    console.log(browser.version(), count, 'rendered, no network requests');
  } finally {
    await browser.close();
    fs.rmSync(temp,{recursive:true, force:true});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
