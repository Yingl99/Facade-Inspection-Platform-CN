'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
for (const folder of ['../dist','../../a4-inspect/legacy']) {
  global.window = {};
  require(folder + '/data.js');
  require(folder + '/records.js');
  const {initial: records, gallery, included} = window.A4;
  assert(gallery.length && records.length);
  assert.equal(new Set(gallery.map(r=>r[0])).size, gallery.length);
  const used = new Set();
  for (const rec of records) {
    assert.equal(rec.status, 0);
    assert(rec.uv.every(v=>v>0&&v<1));
    for(const {i, box:[x,y,w,h]} of rec.photos) {
      assert.equal(rec.face, gallery[i][2]);
      assert(x>=0&&y>=0&&w>0&&h>0&&x+w<=1&&y+h<=1);
      const file = path.resolve(__dirname,'../../a4-inspect/demo/p'+i+'.svg');
      const image = fs.readFileSync(file, 'utf8');
      assert(image.includes('<svg') && !/base64,|drone-dji:|Exif|<script/i.test(image));
      used.add(i);
    }
  }
  assert.deepEqual(used, new Set(included));
  assert.deepEqual(new Set(records.map(r=>r.face)), new Set([0,1,2,3,4]));
  console.log(folder, `已核对 ${records.length} 条示例记录和 ${used.size} 张关联示意图。`);
}
