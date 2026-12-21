// 与经典模式共用原始记录数组。备份只含巡检记录，不含照片和点云文件。
(() => {
  'use strict';
  const key = 'synthetic-park-'+BLD.id.toLowerCase()+'-inspect-v1';
  const project = '示例园区 · '+BLD.label;
  const maxBytes = 5 * 1024 * 1024;
  const maxRecords = 5000;
  const recordFields = new Set([
    'id', 'title', 'face', 'uv', 'note', 'photos', 'status', 'remark',
    'xyz', 'cloudId', 'cloudName', 'registration'
  ]);
  const photoFields = new Set(['i', 'box']);
  const registrationFields = new Set(['i', 'face', 'box', 'from', 'to']);
  const backupFields = new Set(['format', 'project', 'createdAt', 'records']);

  function requireValue(ok, message) {
    if (!ok) throw new Error(message);
  }
  function fields(value, allowed) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return (proto === null || Object.getPrototypeOf(proto) === null) &&
      Object.getOwnPropertyNames(value).every(k => allowed.has(k));
  }
  function text(value, limit) {
    return typeof value === 'string' && value.length <= limit &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
  }
  const face = n => Number.isInteger(n) && n >= 0 && n < 5;
  const index = n => Number.isInteger(n) && n >= 0 && n < window.ParkDemo.gallery.length;
  const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
  function tuple(value, length, check) {
    if (!Array.isArray(value) || value.length !== length) return false;
    for (const item of value) if (!check(item)) return false;
    return true;
  }
  const point = p => tuple(p, 2, unit);
  function box(b) {
    return tuple(b, 4, unit) && b[2] > 0 && b[3] > 0 &&
      b[0] + b[2] <= 1 + Number.EPSILON && b[1] + b[3] <= 1 + Number.EPSILON;
  }
  function controls(points) {
    return tuple(points, 4, point) && new Set(points.map(p => p.join(','))).size === 4;
  }
  function checkRecords(records) {
    requireValue(Array.isArray(records) && records.length <= maxRecords,
      '备份须包含 0 至 5,000 条巡检记录。');
    const ids = new Set();
    let links = 0;
    for (const r of records) {
      requireValue(fields(r, recordFields) && typeof r.id === 'string' && /^D[0-9]{1,12}$/.test(r.id),
        '巡检记录的字段或编号无效。编号应为 D 后接数字。');
      requireValue(!ids.has(r.id), '发现重复编号 ' + r.id + '。');
      ids.add(r.id);
      requireValue(text(r.title, 120) && r.title.trim() &&
        (!('note' in r) || text(r.note, 2000)) && (!('remark' in r) || text(r.remark, 2000)),
        r.id + ' 的标题或说明文字无效或过长。');
      requireValue(face(r.face) && [0, 1, 2].includes(r.status) && (!('uv' in r) || point(r.uv)),
        r.id + ' 的部位、复核状态或简模坐标无效。');
      if ('xyz' in r || 'cloudId' in r || 'cloudName' in r) {
        requireValue(tuple(r.xyz, 3, Number.isFinite) && text(r.cloudName, 512) && r.cloudName.trim() &&
          typeof r.cloudId === 'string' && /^[a-f0-9]{64}$/i.test(r.cloudId),
          r.id + ' 的点云文件名、指纹或坐标无效。');
      }
      requireValue(Array.isArray(r.photos) && r.photos.length && r.photos.length <= window.ParkDemo.gallery.length,
        r.id + ' 的关联照片列表无效。');
      links += r.photos.length;
      requireValue(links <= 50000, '备份中的照片关联超过 50,000 条。');
      const photos = new Set();
      for (const p of r.photos) {
        requireValue(fields(p, photoFields) && index(p.i) && box(p.box),
          r.id + ' 的照片索引或标注框超出范围。');
        requireValue(!photos.has(p.i), r.id + ' 重复关联了同一张照片。');
        photos.add(p.i);
      }
      if ('registration' in r) {
        const reg = r.registration;
        // 保存配准时的原始面和框，便于核对经典模式后续对标注的修改。
        requireValue(fields(reg, registrationFields) && photos.has(reg.i) && face(reg.face) &&
          box(reg.box) && controls(reg.from) && controls(reg.to),
          r.id + ' 的配准数据无效。请核对所选照片和两组控制点。');
        // 与编辑器共用几何检查，避免恢复交叉、共线或落到贴图外的轮廓。
        const geo = window.ParkDemoGeo;
        if (geo) {
          const shape=geo.traceFor?.({id:r.id,face:reg.face},reg);
          geo.project(reg.from, reg.to, shape?.points||geo.rect(reg.box));
        }
      }
    }
  }
  function encode(records) {
    checkRecords(records);
    const raw = JSON.stringify(records);
    // 为项目、版本、时间等备份元数据预留空间。
    const limit = maxBytes - 512;
    requireValue(raw.length <= limit && new TextEncoder().encode(raw).length <= limit,
      '巡检数据过大，备份文件不能超过 5 MiB。');
    return raw;
  }
  function valid(records) {
    try { encode(records); return true; } catch { return false; }
  }
  function read() {
    try {
      const raw = localStorage.getItem(key);
      if (raw && raw.length <= maxBytes) {
        const rows = JSON.parse(raw);
        if (valid(rows)) return rows;
      }
    } catch { /* 浏览器禁用存储时，仍可在内存中工作并导出备份。 */ }
    return JSON.parse(JSON.stringify(window.ParkDemo.initial));
  }
  function save(records) {
    try {
      const raw = encode(records);
      localStorage.setItem(key, raw);
      return true;
    } catch { return false; }
  }
  function backup(records) {
    if (!valid(records)) return false;
    const createdAt = new Date().toISOString();
    const json = JSON.stringify({ format: key, project, createdAt, records });
    const a = document.createElement('a');
    try {
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
      a.download = '示例园区_'+BLD.label+'_巡检记录_' + createdAt.replace(/[:.]/g, '-') + '.json';
      document.body.append(a);
      a.click();
      return true;
    } catch { return false; }
    finally {
      a.remove();
      if (a.href) setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
  }

  // JSON.parse 对同名键只保留最后一个值。已通过语法校验后，再核对每个对象内的原始键。
  function checkKeys(raw) {
    const stack = [];
    for (let i = 0; i < raw.length; ++i) {
      if (raw[i] === '{') stack.push(new Set());
      else if (raw[i] === '}') stack.pop();
      else if (raw[i] === '"') {
        const start = i++;
        for (; raw[i] !== '"'; ++i) if (raw[i] === '\\') ++i;
        let j = i + 1;
        while (j < raw.length && /\s/.test(raw[j])) ++j;
        if (raw[j] !== ':') continue;
        const k = JSON.parse(raw.slice(start, i + 1));
        const seen = stack[stack.length - 1];
        requireValue(!seen.has(k), '备份包含重复字段，无法确定应恢复的内容。');
        seen.add(k);
      }
    }
  }
  async function load(file) {
    requireValue(file && /\.json$/i.test(file.name) && typeof file.arrayBuffer === 'function',
      '请选择 JSON 格式的巡检备份。');
    requireValue(file.size > 0 && file.size <= maxBytes, '备份文件为空或超过 5 MiB。');
    let raw, data;
    try {
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== file.size) throw new Error();
      raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      data = JSON.parse(raw);
    } catch { throw new Error('无法读取备份，请检查文件是否为完整的 UTF-8 JSON。'); }
    if (Array.isArray(data)) throw new Error('请选择该栋示例楼的完整备份。');
    {
      requireValue(fields(data, backupFields) && (data.format === key) && data.project === project &&
        typeof data.createdAt === 'string' && Number.isFinite(Date.parse(data.createdAt)) &&
        new Date(data.createdAt).toISOString() === data.createdAt,
        '备份的项目、格式版本或备份时间不匹配。');
      data = data.records;
    }
    encode(data);
    checkKeys(raw);
    return data;
  }

  window.ParkDemoStore = Object.freeze({ read, save, backup, load, valid });
})();
