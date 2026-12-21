// 在仓库根目录运行 node facade-demo/tests/cloud.cjs，需 Node.js 20 或更新版本。
'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../dist/cloud.js');
const load = (ext, ...data) => window.readCloud(new File(data, '测试.' + ext));
const absolute = cloud => Array.from(cloud.xyz, (v, i) => v + cloud.origin[i % 3]);
const ply = (format, n, fields) => [
  'ply', 'format ' + format + ' 1.0', 'comment 中文测试', 'element vertex ' + n,
  ...fields.map(f => 'property ' + f), 'element face 1', 'property list uchar int vertex_indices', 'end_header', ''
].join('\r\n');
const pcd = (encoding, type = 'F', n = 1) => [
  '# PCD', 'FIELDS x y z rgb', 'SIZE 4 4 4 4', 'TYPE F F F ' + type,
  'COUNT 1 1 1 1', 'WIDTH ' + n, 'HEIGHT 1', 'POINTS ' + n, 'DATA ' + encoding, ''
].join('\n');
function laser(minor, type, size, rgbOffset) {
  const p = minor === 4 ? 375 : 227;
  const buf = Buffer.alloc(p + size);
  buf.write('LASF'); buf[24] = 1; buf[25] = minor;
  buf.writeUInt16LE(p, 94); buf.writeUInt32LE(p, 96);
  buf[104] = type; buf.writeUInt16LE(size, 105);
  if (minor === 4) buf.writeBigUInt64LE(1n, 247);
  else buf.writeUInt32LE(1, 107);
  for (let k = 0; k < 3; k++) {
    buf.writeDoubleLE(0.01, 131 + k * 8);
    buf.writeDoubleLE(2200000 * k, 155 + k * 8);
    buf.writeInt32LE(-k * 100, p + k * 4);
    if (rgbOffset) buf.writeUInt16LE([65535, 32768, 0][k], p + rgbOffset + k * 2);
  }
  return buf;
}
(async () => {
  let c = await load('XYZ', '# 标题\r\n100000000.002 0 1\n100000000.004 0 3');
  assert(Math.abs(absolute(c)[0] - 100000000.002) < 1e-7);
  assert(Math.abs(c.xyz[3] - c.xyz[0] - .002) < 1e-7);
  assert.deepEqual([...c.rgb], [178, 208, 225, 178, 208, 225]);
  c = await load('txt', '1 2 3 0.5 0 1\n3 2 7 0 0 1');
  assert.deepEqual([...c.rgb], [128, 0, 255, 0, 0, 255]);
  assert.deepEqual(c.origin, [2, 2, 5]);
  assert.deepEqual(c.bounds, [-1, 0, -2, 1, 0, 2]);
  c = await load('csv', '\uFEFFB,X,Y,Z,R,G\n3,5,6,7,1,2\n');
  assert.deepEqual([...c.rgb], [1, 2, 3]);
  assert.deepEqual(absolute(c), [5, 6, 7]);
  c = await load('ply', ply('ascii', 2, ['float y', 'double x', 'float z', 'uchar red', 'uchar blue', 'uchar green']),
    '2 1 3 4 6 5\n0 0 0 0 0 0\n3 0 1 2');
  assert.deepEqual([...c.rgb], [4, 5, 6, 0, 0, 0]);
  assert.deepEqual(absolute(c), [1, 2, 3, 0, 0, 0]);
  for (const le of [true, false]) {
    const buf = new DataView(new ArrayBuffer(17));
    buf.setFloat32(0, 1.25, le); buf.setFloat64(4, 2.5, le); buf.setInt16(12, -8, le);
    [9, 10, 11].forEach((v, k) => buf.setUint8(14 + k, v));
    c = await load('ply', ply(le ? 'binary_little_endian' : 'binary_big_endian', 1,
      ['float x', 'double y', 'short z', 'uchar red', 'uchar green', 'uchar blue']), buf);
    assert.deepEqual(absolute(c), [1.25, 2.5, -8]);
    assert.deepEqual([...c.rgb], [9, 10, 11]);
  }
  const record = Buffer.alloc(16);
  record.writeFloatLE(1, 0); record.writeFloatLE(2, 4); record.writeFloatLE(3, 8);
  record.writeUInt32LE(0x123456, 12);
  for (const data of [
    [pcd('binary'), record],
    [pcd('ascii', 'U'), '1 2 3 ' + 0x123456],
    [pcd('ascii'), '1 2 3 ' + record.readFloatLE(12)]
  ]) {
    c = await load('pcd', ...data);
    assert.deepEqual(absolute(c), [1, 2, 3]);
    assert.deepEqual([...c.rgb], [18, 52, 86]);
  }
  c = await load('pcd', pcd('ascii', 'F', 2), 'nan nan nan 0\n0 1 2 0\n');
  assert.equal(c.count, 1);
  assert.equal(c.total, 2);
  for (const data of [laser(2, 2, 26, 20), laser(4, 7, 36, 30)]) {
    c = await load('las', data);
    assert.deepEqual(absolute(c), [0, 2199999, 4399998]);
    assert.deepEqual([...c.rgb], [255, 128, 0]);
  }
  await assert.rejects(load('laz', 'abc'), /解压/);
  await assert.rejects(load('las', laser(2, 128, 20)), /压缩/);
  await assert.rejects(load('xyz', '3 4 缺失'), /数字/);
  await assert.rejects(load('txt', 'nan nan nan'), /有效坐标/);
  await assert.rejects(load('ply', 'ply'), /文件头/);
  await assert.rejects(load('ply', ply('ascii', 2, ['float x', 'float y', 'float z']), '1 2 3\n'), /不完整/);
  await assert.rejects(load('pcd', pcd('binary_compressed')), /未压缩/);
  await assert.rejects(load('pcd', pcd('binary'), 'abc'), /不完整/);
  await assert.rejects(window.readCloud({size: 256 * 1024 * 1024 + 1}), /256/);
  const large = '0 0 0\n'.repeat(450000) + '10 5 5\n'.repeat(200);
  c = await load('xyz', large);
  assert.equal(c.count, 450000);
  assert.equal(c.total, 450200);
  assert.deepEqual(c.bounds, [-5, -2.5, -2.5, 5, 2.5, 2.5]);
  console.log('本地点云解析与抽样测试通过。');
})();
