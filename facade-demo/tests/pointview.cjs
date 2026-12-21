// 在仓库根目录运行 node facade-demo/tests/pointview.cjs。以简化画布测试投影、深度、缩放与拾取。
'use strict';
const assert = require('node:assert/strict');
global.window = {};
global.document = {
  createElement: () => ({
    getContext: () => ({
      createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
      putImageData(image) { this.image = image; }
    })
  })
};
require('../dist/cloud.js');
require('../dist/pointview.js');
const ctx = {
  ratio: 1,
  getTransform() { return {a: this.ratio}; },
  drawImage(canvas, x, y, w, h) { this.dest = [x, y, w, h]; }
};
function close(actual, expected) {
  assert(Math.abs(actual - expected) < 1e-6, actual + ' ≠ ' + expected);
}
(async () => {
  const data = [
    '1000000 1999999 1 255 10 0',
    '1000000 2000001 1 0 255 0',
    '999999 2000000 0 50 80 100',
    '1000001 2000000 2 50 80 100'
  ].join('\n');
  const cloud = await window.readCloud(new File([data], '测试.xyz'));
  const front = [1000000, 1999999, 1], back = [1000000, 2000001, 1], high = [1000001, 2000000, 2];
  const view = new window.PointView(cloud);
  assert.equal(view.pick(200, 150), null);
  for (ctx.ratio of [1, 1.5, 2, 4]) {
    view.render(ctx, 400, 300, 0, 0, 1, 0, 0);
    assert.deepEqual(ctx.dest, [0, 0, 400, 300]);
    assert.deepEqual(view.project(front), [200, 150, true]);
    assert.deepEqual(view.project(back), [200, 150, false]);
    assert.deepEqual(view.project(high), [332, 18, true]);
    assert.deepEqual(view.pick(200, 150), front);
    assert.deepEqual(view.pick(208, 150), front);
    assert.equal(view.pick(208, 151), null);
    assert.equal(view.pick(10, 10), null);
    const mid = (view.canvas.height / 2 * view.canvas.width + view.canvas.width / 2) * 4;
    assert.deepEqual([...view.buffer.image.data.slice(mid, mid + 4)], [255, 10, 0, 255]);
    view.render(ctx, 400, 300, Math.PI, 0, 1, 0, 0);
    assert.deepEqual(view.pick(200, 150), back);
    assert.equal(view.project(front)[2], false);
    view.render(ctx, 400, 300, Math.PI/2, 0, 1, 12, 4);
    const [x, y, visible] = view.project(front);
    assert(visible); close(x, 80); close(y, 154);
    assert.deepEqual(view.pick(x, y), front);
    view.render(ctx, 400, 300, 0, Math.PI/2, 1, 0, 0);
    close(view.project(front)[1], 282);
    view.render(ctx, 400, 300, 0, 0, 2, 50, 20);
    assert.equal(view.project(high)[2], false);
    assert.equal(view.pick(200, 150), null);
    assert.deepEqual(view.pick(250, 170), front);
    view.render(ctx, 321, 197, 0.37, 0.1, 1, 0, 0);
    for (const pt of [front, back, high]) {
      const [px, py, show] = view.project(pt);
      assert(show);
      assert.deepEqual(view.pick(px, py), pt);
    }
  }
  const single = new window.PointView(await window.readCloud(new File(['4 3 2'], '单点.txt')));
  single.render(ctx, 400, 300, 0, 0);
  assert.deepEqual(single.pick(200, 150), [4,3,2]);
  single.render(ctx, 0, 0, 0, 0);
  assert.equal(single.pick(0, 0), null);
  // 高密度倾斜立面，检查点间遮挡是否导致无法拾取。
  const count = 450000, xyz = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    xyz[3*i] = i % 750 - 375;
    xyz[3*i + 2] = Math.floor(i / 750) - 300;
  }
  const wall = new window.PointView({xyz, rgb: new Uint8Array(count * 3), count,
    origin: [0,0,0], bounds: [-375,0,-300,375,0,300]});
  for (ctx.ratio of [1, 2]) {
    for (const width of [300, 480, 800]) {
      wall.render(ctx, width, width * .75, 0.4, 0.4, 1);
      const p = wall.pick(width / 2, width * .375);
      assert(p, '倾斜立面应可拾取');
      assert.equal(wall.project(p)[2], true);
    }
  }
  console.log('点云视图投影、遮挡、缩放与拾取测试通过。');
})();
