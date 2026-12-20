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
  assert.ok(!html.includes('id="sOffline-'));
  for (const id of ['stripWorker', 'sSegWorker', 'sDetailWorker']) new vm.Script(block(html, id));
});

test('离线编辑器包含完整模型、引擎和许可', () => {
  const html = offline('叠映拼图');
  assert.ok(!html.includes('id="tutorialLink"'));
  for (const [key, file] of Object.entries(meta)) {
    const bytes = Buffer.from(block(html, 'sOffline-' + key), 'base64');
    assert.ok(bytes.equals(read('dist/site/ai/' + file.file)), file.file);
  }
  const notices = Buffer.from(block(html, 'sLicenses'), 'base64');
  assert.ok(notices.equals(read('ai/LICENSES.txt')));
  assert.ok(html.includes(text('LICENSE')));
});

test('教程每条讲解都能定位到对应章节，离线导航含跟练资料', () => {
  const { chapters, duration } = require('../src/tutorial/chapters.json');
  const cues = require('../src/tutorial/cues.json');
  assert.equal(chapters.length, 15);
  assert.equal(chapters[0].start, 0);
  assert.equal(cues.length, 211);
  for (let i = 0; i < chapters.length; i++) {
    const file = 'dist/site/tutorial/media/ch' + String(i).padStart(2, '0') + '.mp4';
    assert.ok(fs.statSync(path.join(root, file)).size > 0);
    assert.ok(cues.some(cue => cue.id === i));
  }
  for (const cue of cues) {
    assert.ok(cue.start >= chapters[cue.id].start);
    assert.ok(cue.start < (chapters[cue.id + 1]?.start ?? duration));
  }
  const guide = offline('叠映拼图教程导航');
  assert.ok(guide.includes('叠映拼图使用教程.mp4'));
  assert.ok(guide.includes(read('tutorial/practice.zip').toString('base64')));
  assert.ok(site('tutorial/index.html').includes('./practice.zip'));
  const layout = JSON.parse(text('src/tutorial/practice/林间三景.dylayout')).doc;
  assert.ok(!layout.layers.length && !layout.tray.length && !layout.bg.photo);
});
