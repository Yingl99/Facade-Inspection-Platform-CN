/* 离线点云正交视图。点坐标在局部原点附近计算，标注接口使用原文件坐标。 */
(() => {
  'use strict';
  const little = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

  class PointView {
    constructor(cloud) {
      this.cloud = cloud;
      this.canvas = document.createElement('canvas');
      this.buffer = this.canvas.getContext('2d');
      const { bounds, origin, rgb, count } = cloud;
      this.extent = bounds.slice(3).map((value, i) => value - bounds[i]);
      this.center = this.extent.map((len, i) => bounds[i] + len / 2);
      this.epsilon = Math.max(...this.extent) * 1e-6 +
        8 * Number.EPSILON * Math.max(1, ...origin.map(Math.abs));
      this.colors = new Uint32Array(count);
      for (let i = 0, j = 0; i < count; i++, j += 3) {
        let r = rgb[j], g = rgb[j + 1], b = rgb[j + 2];
        // 在深色底上保留暗部轮廓，原 RGB 数组不变。
        const lift = Math.max(0, 58 - Math.max(r, g, b));
        r += lift; g += lift; b += lift;
        this.colors[i] = little ? (255 << 24 | b << 16 | g << 8 | r) : (r << 24 | g << 16 | b << 8 | 255);
      }
    }

    render(ctx, width, height, yaw, pitch, zoom = 1, panX = 0, panY = 0) {
      if (!(width > 0 && height > 0 && zoom > 0)) { this.view = null; return; }
      // 限制高分屏上的缓冲区体积。投影、平移和拾取仍按 CSS 像素计算。
      const dpr = Math.abs(ctx.getTransform?.().a) || ctx.canvas?.width / width || 1;
      const ratio = Math.min(dpr, 2, Math.sqrt(2000000 / (width * height)), 4096 / Math.max(width, height));
      const w = Math.ceil(width * ratio), h = Math.ceil(height * ratio);
      if (!this.image || this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
        this.image = this.buffer.createImageData(w, h);
        this.pixels = new Uint32Array(this.image.data.buffer);
        this.depth = new Float32Array(w * h);
        this.ids = new Uint32Array(w * h);
      }
      const { pixels, depth, ids, colors } = this;
      pixels.fill(0); // 全透明像素对应空的深度与索引槽位。
      const a = Math.cos(yaw), b = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const c = sp * b, d = -sp * a, e = -cp;
      const f = cp * b, g = -cp * a, k = sp;
      const [dx, dy, dz] = this.extent, [mx, my, mz] = this.center;
      const spanX = Math.abs(a) * dx + Math.abs(b) * dy;
      const spanY = Math.abs(c) * dx + Math.abs(d) * dy + Math.abs(e) * dz;
      const floor = (Math.max(dx, dy, dz) || 1) * 1e-6;
      const scale = zoom * 0.88 * Math.min(width / Math.max(floor, spanX), height / Math.max(floor, spanY));
      const cx = width / 2 + panX - scale * (a * mx + b * my);
      const cy = height / 2 + panY - scale * (c * mx + d * my + e * mz);
      const sx = w / width, sy = h / height;
      this.view = {a,b,c,d,e,f,g,k,scale,cx,cy,sx,sy,width,height,w};
      const { xyz, count } = this.cloud;
      const spacing = Math.sqrt(width * height / Math.max(1, count));
      const size = Math.max(1, Math.round(ratio * Math.min(3.6, Math.max(1.6, 1.1 * spacing)) *
        Math.min(1.7, Math.max(1, Math.sqrt(zoom)))));
      const half = (size - 1) / 2;
      const inset = new Uint8Array(size);
      for (let i = 0; i < size; i++) {
        inset[i] = Math.ceil(half - Math.sqrt(size * size / 4 - (i - half) ** 2));
      }

      // 逐点写入最近表面，同步记录点索引，拾取无需再次遍历全云。
      for (let i = 0, j = 0; i < count; i++, j += 3) {
        const x = xyz[j], y = xyz[j + 1], z = xyz[j + 2];
        const left = Math.floor((cx + scale * (a * x + b * y)) * sx - half);
        if (left + size <= 0 || left >= w) continue;
        const top = Math.floor((cy + scale * (c * x + d * y + e * z)) * sy - half);
        if (top + size <= 0 || top >= h) continue;
        const dist = f * x + g * y + k * z, color = colors[i];
        const end = Math.min(h, top + size);
        for (let row = Math.max(0, top); row < end; row++) {
          const pad = inset[row - top];
          const stop = row * w + Math.min(w, left + size - pad);
          for (let p = row * w + Math.max(0, left + pad); p < stop; p++) {
            if (!pixels[p] || dist > depth[p]) {
              depth[p] = dist;
              pixels[p] = color;
              ids[p] = j;
            }
          }
        }
      }
      this.buffer.putImageData(this.image, 0, 0);
      ctx.drawImage(this.canvas, 0, 0, width, height);
    }

    project(absolute) {
      const v = this.view;
      if (!v) return [0, 0, false];
      const o = this.cloud.origin;
      const x = absolute[0] - o[0], y = absolute[1] - o[1], z = absolute[2] - o[2];
      const px = v.cx + v.scale * (v.a * x + v.b * y);
      const py = v.cy + v.scale * (v.c * x + v.d * y + v.e * z);
      if (!(px >= 0 && py >= 0 && px < v.width && py < v.height)) return [px, py, false];
      const p = Math.floor(py * v.sy) * v.w + Math.floor(px * v.sx);
      const depth = v.f * x + v.g * y + v.k * z;
      if (!this.pixels[p] || depth + this.epsilon >= this.depth[p]) return [px, py, true];
      // 相邻采样点的圆斑可以盖住同一斜面上的点心。按两点的投影间距
      // 放宽深度容差。两点恰好同一视线时仍严格区分前后。
      const j = this.ids[p], cloud = this.cloud.xyz;
      const dx = x - cloud[j], dy = y - cloud[j + 1], dz = z - cloud[j + 2];
      const separation = Math.hypot(v.a * dx + v.b * dy, v.c * dx + v.d * dy + v.e * dz);
      return [px, py, depth + this.epsilon + 3 * separation >= this.depth[p]];
    }

    pick(x, y) {
      const v = this.view;
      if (!v || x < 0 || y < 0 || x >= v.width || y >= v.height) return null;
      const left = Math.max(0, Math.floor((x - 8) * v.sx));
      const right = Math.min(v.w - 1, Math.floor((x + 8) * v.sx));
      const top = Math.max(0, Math.floor((y - 8) * v.sy));
      const bottom = Math.min(this.canvas.height - 1, Math.floor((y + 8) * v.sy));
      const { xyz, origin } = this.cloud;
      let result = null, best = 64, near = -Infinity;
      const tested = new Set();
      for (let row = top; row <= bottom; row++) {
        for (let p = row * v.w + left; p <= row * v.w + right; p++) {
          if (!this.pixels[p]) continue;
          const j = this.ids[p];
          if (tested.has(j)) continue;
          tested.add(j);
          const point = [xyz[j] + origin[0], xyz[j + 1] + origin[1], xyz[j + 2] + origin[2]];
          const [px, py, visible] = this.project(point);
          const distance = (px - x) ** 2 + (py - y) ** 2;
          if (visible && (distance < best || (distance === best && this.depth[p] > near))) {
            best = distance;
            near = this.depth[p];
            result = point;
          }
        }
      }
      return result;
    }
  }
  window.PointView = PointView;
})();
