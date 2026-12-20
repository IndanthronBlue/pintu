// Run production segmentation in a local browser. Playwright is a test-only dependency.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '../..');
const editor = path.join(root, 'dist/offline/叠映拼图.html');
const [input, output, ...flags] = process.argv.slice(2);
if (!input || !output) throw Error('Usage: node infer.cjs DATA OUT [--dev] [--multi] [--deep]');
const records = JSON.parse(fs.readFileSync(path.join(input,'items.json'), 'utf8'));
const components = fs.readFileSync(path.join(root, 'src/studio/components.js'), 'utf8');
const separate = Function(components+'\nreturn separatedOptions;')();
const segment = flags.includes('--deep')?'deep':'wild';
const shards = Number(process.env.EVAL_SHARDS || 1);
const shard = Number(process.env.EVAL_SHARD || 0);
assert.ok(Number.isInteger(shards) && Number.isInteger(shard) && shard>=0 && shard<shards);
fs.mkdirSync(output, {recursive:true});

function setup() {
  const body = document.getElementById('sSegWorker').textContent;
  const worker = new Worker(URL.createObjectURL(new Blob([body], {type:'text/javascript'})));
  const models = {};
  for (const k of ['wasm','quick','wild']) {
    const base64 = document.getElementById('sOffline-'+k).textContent;
    models[k] = Uint8Array.fromBase64(base64).buffer;
  }
  window.predict = (method, input) => new Promise((resolve,reject)=>{
    const timeout = setTimeout(()=>reject(Error('inference timed out')),120000);
    worker.onerror = e=>{clearTimeout(timeout);reject(Error(e.message))};
    worker.onmessage = ({data})=>{
      if (data.step) return;
      clearTimeout(timeout);
      if (data.error) reject(Error(data.error));
      else resolve(data.candidates);
    };
    worker.postMessage({method,input,models}, [input.pixels.buffer]);
    for (const k of Object.keys(models)) delete models[k];
  });
}
async function processImage({src,segment}) {
  const bytes=Uint8Array.fromBase64(src);
  const source = await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
  const {width:W,height:H}=source, scale=1280/Math.max(W,H);
  const data = {W,H};
  // The wild pass initializes both networks in this shared test worker.
  for (const method of [segment,'quick']) {
    const w=method==='quick'?320:Math.max(1,Math.round(W*scale));
    const h=method==='quick'?320:Math.max(1,Math.round(H*scale));
    const canvas=document.createElement('canvas');
    canvas.getContext('2d',{willReadFrequently:true});
    canvas.width=w;canvas.height=h;
    const g=canvas.getContext('2d');
    g.fillStyle='#eee';g.fillRect(0,0,w,h);g.imageSmoothingQuality='high';
    g.drawImage(source,0,0,w,h);
    const pixels=g.getImageData(0,0,w,h).data;
    canvas.width=1;
    const items=await window.predict(method==='quick'?method:'wild',{w,h,pixels,deep:method==='deep'});
    data[method]=items.map(({w,h,crop,kind,alpha})=>({
      w,h,crop,kind,alpha:new Uint8Array(alpha.buffer,alpha.byteOffset,alpha.length).toBase64()
    }));
  }
  source.close();
  return data;
}
async function run() {
  const b = await chromium.launch({headless:true, channel:process.env.CHROME_CHANNEL || undefined});
  const requests = [];
  try {
    const page = await b.newPage();
    await page.context().setOffline(true);
    page.on('request',req=>{if(/^https?:/.test(req.url())) requests.push(req.url())});
    await page.goto(pathToFileURL(editor).href, {waitUntil:'domcontentloaded'});
    await page.evaluate(setup);
    let count=0;
    for (const [i, row] of records.entries()) {
      if (i%shards!==shard || (i%10===0)!==flags.includes('--dev') || (flags.includes('--multi') && !(row.count>1))) continue;
      assert.match(row.name,/^[a-zA-Z0-9_-]+$/);
      const file = path.join(output,row.name+'.json');
      const src = fs.readFileSync(path.join(input,row.name+'.jpg')).toString('base64');
      const result = await page.evaluate(processImage,{src,segment});
      if (result.quick.length) {
        const m=result.quick[0],arr=separate({...m,alpha:Buffer.from(m.alpha,'base64')});
        result.quick=arr.map(({w,h,alpha},j)=>({
          w,h,kind:!j&&arr.length>1?'all':'individual',alpha:Buffer.from(alpha).toString('base64')
        }));
      }
      fs.writeFileSync(file, JSON.stringify(result));
      if (++count%25===1) console.log(count,'images processed');
    }
    assert.equal(requests.length,0);
    console.log(b.version(), count, 'images, no network requests');
  } finally { await b.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1});
