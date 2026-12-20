// Optional browser regression using only the two public, resized samples.
// This opens the unmodified offline distribution and uses its normal controls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const editor = process.argv[2] || path.join(root, 'dist/offline/叠映拼图.html');
const url = pathToFileURL(editor).href + '#cut';
const sample = i => fs.readFileSync(path.join(root, 'src/samples/bird-' + i + '.jpg')).toString('base64');

async function pair(page) {
  // Put the two central crops side by side, in memory. Their centres are
  // separated by exactly half the width for an unambiguous export check.
  const data = await page.evaluate(async images => {
    const canvas = document.createElement('canvas');
    canvas.width = 1620;
    canvas.height = 810;
    const ctx = canvas.getContext('2d');
    for (const [i, src] of images.entries()) {
      const image = new Image();
      image.src = 'data:image/jpeg;base64,' + src;
      await image.decode();
      ctx.drawImage(image, 315, 0, 810, 810, 810 * i, 0, 810, 810);
    }
    return canvas.toDataURL().split(',')[1];
  }, [sample(1), sample(2)]);
  return {name:'birds.png', mimeType:'image/png', buffer:Buffer.from(data, 'base64')};
}

async function measure(page, buffer) {
  return page.evaluate(async encoded => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + encoded;
    await image.decode();
    const canvas = document.createElement('canvas');
    const w = canvas.width = image.naturalWidth;
    const h = canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const count = [0, 0];
    for (let i = 0; i < w*h; i++) {
      if (rgba[4*i+3] >= 128) count[i % w < w/2 ? 0 : 1]++;
    }
    return {w,h,count};
  }, buffer.toString('base64'));
}

async function run() {
  const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || undefined});
  const context = await browser.newContext({offline:true, acceptDownloads:true,
    viewport:{width:1360, height:910}});
  const failures = [];
  context.on('request', req => {
    if (/^https?:/.test(req.url())) failures.push(req.url());
  });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', error => failures.push(error.message));
  const open = async () => {
    await page.goto(url, {waitUntil:'domcontentloaded'});
    await page.locator('#sPanel [data-action=add]').first().waitFor();
  };
  const button = (action, area = '#sPanel') => page.locator(area+' [data-action="'+action+'"]:enabled').first();
  const layers = page.locator('#sLayers [data-layer]');
  const checkLayers = async n => {
    await page.waitForFunction(count => document.querySelectorAll('#sLayers [data-layer]').length === count, n);
  };
  const download = async action => {
    const ready = page.waitForEvent('download');
    await button(action, '#sDialog').click();
    const dl = await ready;
    const result = [];
    for await (const chunk of await dl.createReadStream()) result.push(chunk);
    await dl.delete();
    return Buffer.concat(result);
  };
  const choose = async i => {
    await layers.nth(i).locator('[data-action=choose]').click();
    await page.locator('[data-panel=ai]').click();
  };
  const png = async () => {
    await button('single').click();
    const data = await download('saveImage');
    assert.equal(data.subarray(1,4).toString(), 'PNG');
    return data;
  };
  try {
    await open();
    await page.locator('#sPick').setInputFiles(await pair(page));
    await checkLayers(1);
    await button('wildAI').click();
    await button('aiSeparate').waitFor();
    assert.match(await button('aiSeparate').innerText(),/2 个图层/);
    await button('aiSeparate').click();
    await checkLayers(2);
    await page.locator('#sUndo').click();
    await checkLayers(1);
    await page.locator('#sRedo').click();
    await checkLayers(2);
    const sides = [];
    let before;
    for (let i = 0; i < 2; i++) {
      await choose(i);
      before = await png();
      const {w,h,count} = await measure(page, before);
      assert.deepEqual([w,h],[1620,810]);
      const largest = Math.max(...count);
      assert.ok(largest > 8000 && largest < w*h*.4 && Math.min(...count) < largest*.01);
      sides.push(count.indexOf(largest));
    }
    assert.deepEqual(sides.sort(), [0,1]);
    console.log('Two individual birds, undo, redo and two isolated transparent PNGs passed.');
    await button('localAuto').click();
    await button('localToggle').waitFor();
    assert.match(await page.locator('#sPanel').innerText(), /羽毛与毛发模型/);
    await button('confirm').click();
    const refined = await png();
    assert.ok(!refined.equals(before), 'Refinement had no effect on the exported bird');
    await page.locator('#sFiles').click();
    const project = await download('saveProject');
    await page.goto('about:blank');
    await open();
    await checkLayers(0);
    await page.locator('#sLoad').setInputFiles({name:'birds.dieying', mimeType:'application/octet-stream', buffer:project});
    await checkLayers(2);
    await choose(1);
    assert.ok(refined.equals(await png()), 'Reopening changed the exported PNG');
    assert.deepEqual(failures, []);
    console.log('Learned refinement, exact project round trip, no network requests.',browser.version());
  } catch (error) {
    console.error(failures, (await page.locator('#sPanel').innerText()).slice(0, 400));
    throw error;
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
