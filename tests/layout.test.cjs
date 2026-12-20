const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = ['engine', 'shapes', 'blend'].map(file =>
  fs.readFileSync(path.resolve(__dirname, '../src/' + file + '.js'), 'utf8')
).join('\n');

const app = vm.createContext({ assets: new Map(), state: {} });
vm.runInContext(source, app);

test('2 到 16 张照片的每组 18 款布局都有完整的分区', () => {
  for (let count = 2; count <= 16; count++) {
    const layouts = app.patterns(count);
    assert.equal(layouts.length, 18);
    for (const [title, tree] of layouts) {
      for (const [w, h] of [[1200, 800], [720, 1280]]) {
        const { cells, bars } = app.geometry(tree, w, h, 20);
        assert.equal(cells.length, count, title);
        assert.equal(bars.length, count - 1, title);
        for (const [i, cell] of cells.entries()) {
          assert.equal(cell.i, i);
          assert.ok(cell.w > 0 && cell.h > 0);
          assert.doesNotMatch(app.outline(cell), /NaN|Infinity/);
        }
        // Sample across the whole canvas, including both sides of curved edges.
        for (let x = 0.5; x < w; x += 53) {
          for (let y = 0.5; y < h; y += 59) {
            assert.equal(cells.filter(c => app.inside(c, { x, y })).length, 1, title);
          }
        }
      }
    }
  }
});

test('原图排版按两张照片的比例分配空间并推算导出尺寸', () => {
  app.assets.set(0, { w: 3000, h: 2000 });
  app.assets.set(1, { w: 1000, h: 2000 });
  app.state.items = [0, 1].map(key => ({ key, cx: 0.5, cy: 0.5, zoom: 1 }));
  app.state.tree = app.patterns(2)[0][1];
  app.adaptOriginal();
  assert.deepEqual([...app.state.tree.sizes], [0.75, 0.25]);
  assert.deepEqual([...app.originalSize()], [4000, 2000]);
});

test('线性、S 形与高斯羽化的权重单调且相邻两侧互补', () => {
  for (const mix of [app.linearMix, app.smoothMix, app.gaussianMix]) {
    assert.equal(mix(0), 0);
    assert.equal(mix(1), 1);
    let previous = 0;
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      assert.ok(mix(t) >= previous);
      assert.ok(Math.abs(mix(t) + mix(1 - t) - 1) < 1e-10);
      previous = mix(t);
    }
  }
});
