const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('../scripts/build.cjs');
const { meta } = require('../scripts/ai-bundle.cjs');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const text = file => read(file).toString('utf8');
const site = file => text('dist/site/' + file);
const offline = file => text('dist/offline/' + file + '.html');
function block(html, id) {
  const marker = '<script id="' + id + '" type="text/plain">';
  const start = html.indexOf(marker);
  assert.notEqual(start, -1, id);
  const pos = start + marker.length;
  const end = html.indexOf('</script>', pos);
  assert.ok(end > pos, id);
  return html.slice(pos, end);
}
test.before(() => build());

test('源码构建的两个网页与仓库发布页一致', () => {
  for (const file of ['index.html', 'tutorial/index.html']) {
    assert.ok(read(file).equals(read('dist/site/' + file)), '请运行 npm run pages 更新 ' + file);
    assert.ok(site(file).includes(text('LICENSE')));
  }
  const html = site('index.html');
  assert.ok(html.includes('href="./tutorial/"'));
  assert.ok(html.includes('tutorial-v1.4/dieying-offline-v1.4.zip'));
  assert.ok(Buffer.from(block(html, 'sEdgeModel'), 'base64').equals(read('ai/' + meta.edge.file)));
  assert.ok(!html.includes('id="sOffline-'));
  for (const id of ['stripWorker', 'sSegWorker', 'sDetailWorker']) new vm.Script(block(html, id));
});

test('离线编辑器包含完整模型、引擎和许可', () => {
  const html = offline('叠映拼图');
  assert.ok(html.includes('href="./叠映拼图教程导航.html"'));
  assert.ok(!html.includes('href="./tutorial/"'));
  assert.ok(!html.includes('id="sEdgeModel"'));
  for (const [key, file] of Object.entries(meta)) {
    const bytes = Buffer.from(block(html, 'sOffline-' + key), 'base64');
    assert.ok(bytes.equals(read('dist/site/ai/' + file.file)), file.file);
  }
  const notices = Buffer.from(block(html, 'sLicenses'), 'base64');
  assert.ok(notices.equals(read('ai/LICENSES.txt')));
  assert.ok(html.includes(text('LICENSE')));
});

test('教程每条讲解都能定位到对应章节，离线导航含跟练资料', () => {
  const { chapters, duration, sha256, sizeMB } = require('../src/tutorial/chapters.json');
  const cues = require('../src/tutorial/cues.json');
  assert.match(sha256,/^[a-f0-9]{64}$/);
  assert.ok(Number.isInteger(sizeMB) && sizeMB > 0);
  assert.equal(chapters.length, 19);
  assert.equal(chapters[0].start, 0);
  assert.equal(cues.length, 252);
  assert.equal(new Set(cues.map(c => c.key)).size, cues.length);
  for (const html of [offline('叠映拼图教程导航'), site('tutorial/index.html')]) {
    assert.ok(!/%%[A-Z]+%%|undefined MB|V1\.3/.test(html));
    for (const m of html.matchAll(/class="jump" data-key="([^"]+)"/g)) {
      assert.ok(cues.some(c => c.key === m[1]), m[1]);
    }
    assert.ok(html.includes(String(duration)));
    assert.ok(html.includes('name="dieying-video-sha256" content="' + sha256 + '"'));
    assert.ok(html.includes(chapters.length + ' 章'));
  }
  for (let i = 0; i < chapters.length; i++) {
    if (i) assert.ok(chapters[i].start > chapters[i-1].start);
    const file = 'dist/site/tutorial/media/ch' + String(i).padStart(2, '0') + '.mp4';
    assert.ok(fs.statSync(path.join(root, file)).size > 0);
    assert.ok(cues.some(cue => cue.id === i));
  }
  for (const cue of cues) {
    assert.ok(cue.start >= chapters[cue.id].start);
    assert.ok(cue.start < (chapters[cue.id + 1]?.start ?? duration));
  }
  const guide = offline('叠映拼图教程导航');
  const web = site('tutorial/index.html');
  assert.ok(web.includes(sizeMB + ' MB'));
  assert.ok(web.includes('tutorial-v1.4/dieying-tutorial-1080p.mp4'));
  assert.ok(web.includes('tutorial-v1.4/dieying-offline-v1.4.zip'));
  assert.equal(cues.find(c => c.key === 'wild:24').id, 17);
  assert.equal(cues.find(c => c.key === 'cut:13').id, 12);
  assert.equal(cues.find(c => c.key === 'wild:3').id, 15);
  assert.ok(guide.includes('叠映拼图使用教程.mp4'));
  assert.ok(guide.includes(read('tutorial/practice.zip').toString('base64')));
  assert.ok(site('tutorial/index.html').includes('./practice.zip'));
  const layout = JSON.parse(text('src/tutorial/practice/林间三景.dylayout')).doc;
  assert.ok(!layout.layers.length && !layout.tray.length && !layout.bg.photo);
});
