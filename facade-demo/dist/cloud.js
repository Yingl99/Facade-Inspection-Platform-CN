/* 本地预览用。输入按 Z 轴向上解释，坐标单位不变。 */
(() => {
  'use strict';
  const MAX_POINTS = 450000, MAX_BYTES = 256 * 1024 * 1024;
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }

  // 先以双精度保留原坐标。固定随机种子的蓄水池抽样避免按行抽样产生条纹。
  function collector(capacity = MAX_POINTS) {
    const cap = Math.min(MAX_POINTS, capacity);
    const xyz64 = new Float64Array(cap * 3), color = new Float32Array(cap * 3);
    let total = 0, valid = 0, seed = 83137, brightest = 0;
    function add(x, y, z, r, g, b) {
      total++;
      if (![x, y, z].every(Number.isFinite)) {
        // 有序 PCD 常用 NaN 标示无回波。
        if ([x, y, z].some(Number.isNaN)) return;
        throw new Error('点云坐标超出有效范围。');
      }
      if (r !== undefined) {
        check(Math.min(r, g, b) >= 0 && Math.max(r, g, b) <= 65535, '颜色值无效，请检查红、绿、蓝三列。');
        brightest = Math.max(brightest, r, g, b);
      }
      let i = valid++;
      if (i >= cap) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        i = Math.floor(seed * valid / 4294967296);
        if (i >= cap) return;
      }
      i *= 3;
      xyz64[i] = x; xyz64[i + 1] = y; xyz64[i + 2] = z;
      color[i] = r; color[i + 1] = g; color[i + 2] = b;
    }
    function finish(normalized = false) {
      const count = Math.min(valid, cap);
      check(count, '没有可显示的有效坐标，请检查点云内容。');
      const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      const xyz = new Float32Array(count * 3), rgb = new Uint8Array(count * 3);
      const factor = normalized && brightest <= 1 ? 255 : brightest > 255 ? 1 / 256 : 1;
      const fallback = [178, 208, 225];
      for (let i = 0; i < xyz.length; i++) {
        const axis = i % 3;
        bounds[axis] = Math.min(bounds[axis], xyz64[i]);
        bounds[axis + 3] = Math.max(bounds[axis + 3], xyz64[i]);
        rgb[i] = Number.isNaN(color[i]) ? fallback[axis] : Math.min(255, Math.round(color[i] * factor));
      }
      const origin = [0, 1, 2].map(k => (bounds[k] + bounds[k + 3]) / 2);
      for (let k = 0; k < 6; k++) bounds[k] = Math.fround(bounds[k] - origin[k % 3]);
      check(bounds.every(Number.isFinite), '坐标跨度超出浏览器预览范围。');
      for (let i = 0; i < xyz.length; i++) xyz[i] = xyz64[i] - origin[i % 3];
      return { xyz, rgb, origin, count, total, bounds };
    }
    return { add, finish };
  }

  const pause = () => new Promise(resolve => setTimeout(resolve, 0));
  // 限制每次解码的文本大小，避免为整个文件同时构造字符串和行数组。
  async function rows(bytes, start, consume, expected) {
    const decoder = new TextDecoder(), step = 512 * 1024;
    let tail = '', n = 0, lineNumber = 0, last = performance.now();
    for (let p = start; p < bytes.length; p += step) {
      const end = Math.min(p + step, bytes.length);
      const lines = (tail + decoder.decode(bytes.subarray(p, end), {stream: end < bytes.length})).split('\n');
      tail = end === bytes.length ? '' : lines.pop();
      check(tail.length < 65536, '文本行过长，请检查换行符和点云格式。');
      for (let line of lines) {
        lineNumber++;
        line = line.trim();
        if (!line || line.startsWith('#') || line.startsWith('//')) continue;
        const fields = line.includes(',') ? line.split(',').map(s => s.trim()) : line.split(/\s+/);
        if (consume(fields, lineNumber) === false) continue;
        if (++n === expected) return;
      }
      if (performance.now() - last > 35) { await pause(); last = performance.now(); }
    }
    check(expected === undefined || expected === n, '点云数据不完整，点数少于文件头声明的数量。');
  }

  function columnIndices(names) {
    const index = (...keys) => names.findIndex(s => keys.includes(s));
    const pos = [index('x'), index('y'), index('z')];
    check(!pos.includes(-1), '文件中找不到 X、Y、Z 坐标列。');
    const rgb = [index('r', 'red', 'diffuse_red'), index('g', 'green', 'diffuse_green'), index('b', 'blue', 'diffuse_blue')];
    check(rgb.every(i => i < 0) || rgb.every(i => i >= 0), '红、绿、蓝三列不完整。');
    return { pos, rgb: rgb[0] < 0 ? null : rgb };
  }

  function value(s, line) {
    if (s && !Number.isNaN(+s)) return +s;
    if (/^[+-]?nan$/i.test(s)) return NaN;
    throw new Error('点云数据第 ' + line + ' 行不是有效数字。');
  }
  async function plain(bytes) {
    const output = collector();
    let cols, width;
    await rows(bytes, 0, (fields, line) => {
      if (!cols) {
        width = fields.length;
        const names = fields.map(s => s.toLowerCase());
        if (names.includes('x')) {
          cols = columnIndices(names);
          return false;
        }
        check([3, 4, 6].includes(width), '文本点云请使用 XYZ、XYZ 加强度或 XYZRGB，多列数据请提供列名。');
        cols = { pos: [0, 1, 2], rgb: width === 6 ? [3, 4, 5] : null };
      }
      check(fields.length === width, '点云数据第 ' + line + ' 行列数不一致。');
      const get = k => value(fields[k], line);
      const [x, y, z] = cols.pos, c = cols.rgb;
      if (c) output.add(get(x), get(y), get(z), get(c[0]), get(c[1]), get(c[2]));
      else output.add(get(x), get(y), get(z));
    });
    return output.finish(true);
  }

  function header(bytes, ply) {
    // latin1 单字节解码使索引与二进制起点严格对应，包括含中文注释的文件。
    const s = new TextDecoder('iso-8859-1').decode(bytes.subarray(0, 1024 * 1024));
    const match = (ply ? /^[ \t]*end_header[ \t]*\r?\n/im : /^[ \t]*data[ \t]+\w+[ \t]*\r?\n/im).exec(s);
    check(match, '文件头缺失、不完整或超过 1 MiB。');
    const start = match.index + match[0].length;
    const lines = s.slice(0, start).trim().toLowerCase().split('\n').map(l => l.trim().split(/\s+/));
    return { start, lines };
  }
  const scalar = {
    char: 'Int8', int8: 'Int8', uchar: 'Uint8', uint8: 'Uint8',
    short: 'Int16', int16: 'Int16', ushort: 'Uint16', uint16: 'Uint16',
    int: 'Int32', int32: 'Int32', uint: 'Uint32', uint32: 'Uint32',
    float: 'Float32', float32: 'Float32', double: 'Float64', float64: 'Float64'
  };
  function plyLayout(bytes) {
    const { start, lines } = header(bytes, true);
    check(lines[0][0] === 'ply', '文件头不是 PLY。');
    const format = lines.find(t => t[0] === 'format')?.[1];
    check(['ascii', 'binary_little_endian', 'binary_big_endian'].includes(format), '不支持此 PLY 编码。');
    let n;
    const fields = [];
    for (const [key, a, b] of lines) {
      if (key === 'element') {
        if (n !== undefined) break; // 后续面片等元素不参与预览
        if (a === 'vertex') n = +b;
        else check(+b === 0, '请先导出顶点数据在前的 PLY 文件。');
      } else if (key === 'property' && n !== undefined) {
        check(Object.hasOwn(scalar, a) && b, '不支持该 PLY 顶点属性，请导出常规 XYZ 或 XYZRGB。');
        fields.push({ name: b, type: scalar[a], count: 1 });
      }
    }
    return { start, fields, n, ascii: format === 'ascii', little: format !== 'binary_big_endian' };
  }
  function pcdLayout(bytes) {
    const { start, lines } = header(bytes, false);
    const get = key => lines.find(t => t[0] === key)?.slice(1) || [];
    const encoding = get('data')[0];
    check(['ascii', 'binary'].includes(encoding), '请将 PCD 导出为 ASCII 或未压缩二进制格式。');
    const names = get('fields'), sizes = get('size'), types = get('type'), counts = get('count');
    check(names.length && names.length === sizes.length && names.length === types.length &&
      (!counts.length || names.length === counts.length), 'PCD 文件头的字段、类型或长度不一致。');
    const fields = names.map((name, i) => {
      const kind = { i: 'int', u: 'uint', f: 'float' }[types[i]];
      const type = scalar[kind + (+sizes[i] * 8)];
      check(type, '不支持该 PCD 数据类型。');
      return {name, type, count: +(counts[i] ?? 1)};
    });
    const area = +get('width')[0] * +(get('height')[0] ?? 1);
    const n = +(get('points')[0] ?? area);
    check(Number.isNaN(area) || area === n, 'PCD 的宽度、高度和点数不一致。');
    return { start, fields, n, ascii: encoding === 'ascii', little: true, pcd: true };
  }

  async function binary(bytes, start, stride, n, read) {
    check(stride > 0 && n <= Math.floor((bytes.length - start) / stride), '二进制点云数据不完整，点数或记录长度有误。');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let last = performance.now();
    for (let i = 0; i < n; i++) {
      read(view, start + i * stride);
      if ((i & 65535) === 0 && performance.now() - last > 35) { await pause(); last = performance.now(); }
    }
  }

  async function structured(bytes, layout) {
    const { start, fields, n, ascii, little, pcd } = layout;
    check(Number.isSafeInteger(n) && n > 0, '文件头没有有效点数。');
    const output = collector(n);
    let stride = 0, width = 0;
    for (const f of fields) {
      check(Number.isSafeInteger(f.count) && f.count > 0, '文件头中的字段长度无效。');
      f.index = width;
      f.offset = stride;
      f.get = DataView.prototype['get' + f.type];
      width += f.count;
      stride += f.count * parseInt(f.type.match(/\d+$/)[0], 10) / 8;
    }
    const names = fields.map(f => f.name);
    const {pos, rgb} = columnIndices(names);
    const packed = pcd && !rgb && fields.find(f => f.name === 'rgb' || f.name === 'rgba');
    if (packed) check(['Float32', 'Uint32', 'Int32'].includes(packed.type), 'PCD 合并颜色列需为 32 位。');
    function reader(i) {
      const f = fields[i];
      check(f.count === 1, '坐标或颜色属性应为标量。');
      return ascii ? (row, line) => value(row[f.index], line) : (view, off) => f.get.call(view, off + f.offset, little);
    }
    const [x, y, z] = pos.map(reader), [r, g, b] = rgb ? rgb.map(reader) : [];
    const bits = new DataView(new ArrayBuffer(4));
    function read(src, off) {
      if (ascii) check(src.length === width, '点云数据第 ' + off + ' 行与文件头列数不符。');
      if (packed) {
        let c;
        if (ascii) {
          c = value(src[packed.index], off);
          if (packed.type === 'Float32' && !(Number.isInteger(c) && c >= 1)) {
            bits.setFloat32(0, c);
            c = bits.getUint32(0);
          }
        } else c = src.getUint32(off + packed.offset, little);
        output.add(x(src, off), y(src, off), z(src, off), c >>> 16 & 255, c >>> 8 & 255, c & 255);
      } else if (rgb) output.add(x(src, off), y(src, off), z(src, off), r(src, off), g(src, off), b(src, off));
      else output.add(x(src, off), y(src, off), z(src, off));
    }
    if (ascii) await rows(bytes, start, read, n);
    else await binary(bytes, start, stride, n, read);
    return output.finish(rgb && fields[rgb[0]].type.startsWith('Float'));
  }

  async function las(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    check(v.byteLength >= 227 && v.getUint32(0) === 0x4c415346, 'LAS 文件头不完整或格式错误。');
    const minor = v.getUint8(25);
    check(v.getUint8(24) === 1 && minor <= 4, '仅支持 LAS 1.0 至 1.4。');
    const headerSize = v.getUint16(94, true), start = v.getUint32(96, true);
    const minHeader = minor === 4 ? 375 : minor === 3 ? 235 : 227;
    check(headerSize >= minHeader && start >= headerSize && start <= bytes.length, 'LAS 文件头长度或点数据位置有误。');
    const format = v.getUint8(104), stride = v.getUint16(105, true);
    check(!(format & 192), '请先将压缩点云转换为未压缩 LAS。');
    check(stride >= [20, 28, 26, 34, 57, 63, 30, 36, 38, 59, 67][format], 'LAS 点记录格式或长度有误。');
    const n = (minor === 4 && Number(v.getBigUint64(247, true))) || v.getUint32(107, true);
    check(n && Number.isSafeInteger(n), 'LAS 点数无效。');
    const scale = [131, 139, 147].map(k => v.getFloat64(k, true));
    const offset = [155, 163, 171].map(k => v.getFloat64(k, true));
    check(scale.every(s => Number.isFinite(s) && s !== 0) && offset.every(Number.isFinite), 'LAS 比例或偏移量无效。');
    const colorOffset = {2: 20, 3: 28, 5: 28, 7: 30, 8: 30, 10: 30}[format];
    const output = collector(n);
    await binary(bytes, start, stride, n, (view, p) => {
      const x = view.getInt32(p, true) * scale[0] + offset[0];
      const y = view.getInt32(p + 4, true) * scale[1] + offset[1];
      const z = view.getInt32(p + 8, true) * scale[2] + offset[2];
      const q = p + colorOffset;
      if (colorOffset) output.add(x, y, z, view.getUint16(q, true), view.getUint16(q + 2, true), view.getUint16(q + 4, true));
      else output.add(x, y, z);
    });
    return output.finish();
  }

  window.readCloud = async file => {
    check(file?.size > 0, '请选择非空点云文件。');
    check(file.size <= MAX_BYTES, '文件超过 256 MiB，请先按楼栋裁剪或抽稀。');
    const ext = file.name.split('.').pop().toLowerCase();
    check(['ply', 'pcd', 'las', 'xyz', 'xyzrgb', 'txt', 'csv'].includes(ext),
      '请选择 PLY、PCD、未压缩 LAS 或 XYZ 文本，LAZ 需要先解压。');
    let bytes;
    try { bytes = new Uint8Array(await file.arrayBuffer()); }
    catch { throw new Error('无法读取文件，请确认文件已下载到本机且可访问。'); }
    if (ext === 'las') return las(bytes);
    if (ext === 'ply') return structured(bytes, plyLayout(bytes));
    if (ext === 'pcd') return structured(bytes, pcdLayout(bytes));
    return plain(bytes);
  };
})();
