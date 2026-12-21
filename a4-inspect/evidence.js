/* A4 原片复核。位置随照片保存，不随缩放、画布尺寸或屏幕方向改变。 */
(() => {
  'use strict';

  // 仅供交互演示的合成轮廓，与 demo 中的矢量示意图一致。
  window.A4Traces = {};
  for (const [i, row] of window.A4.gallery.entries()) {
    const points = row[2] % 2
      ? [[.39,.41],[.51,.36],[.64,.5],[.58,.63],[.41,.59]]
      : [[.38,.34],[.45,.48],[.49,.46],[.55,.59],[.62,.66]];
    window.A4Traces[i] = {kind:row[2] % 2 ? 'polygon':'line',points};
  }

  const bound = (x, low, high) => Math.min(high, Math.max(low, x));
  const axes = [[1, 0], [0, 1], [-1, 0], [0, -1]];

  class EvidenceView {
    constructor(canvas, onZoom) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.notify = onZoom;
      this.turn = 0;
      this.mode = 'fit';
      this.shown = true;
      this.message = '';
      this.pointers = new Map();
      this.abort = new AbortController();
      this.oldStyle = [canvas.style.touchAction, canvas.style.cursor];
      canvas.style.touchAction = 'none';
      const listen = (name, fn) => canvas.addEventListener(name, fn, {
        signal: this.abort.signal, passive: false
      });
      listen('wheel', e => {
        if (!this.image) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.h : 1;
        this.zoom(Math.exp(-bound(e.deltaY * unit * .002, -.55, .55)), this._local(e));
      });
      listen('dblclick', e => {
        if (Date.now() - this.touchToggle < 500) return;
        this._toggle(this._local(e));
      });
      listen('pointerdown', e => {
        if (!this.image || e.button !== 0 || this.pointers.size >= 2) return;
        canvas.setPointerCapture(e.pointerId);
        const p = this._local(e);
        this.pointers.set(e.pointerId, p);
        this.tap = this.pointers.size === 1 && e.pointerType === 'touch'
          ? { time: Date.now(), p } : null;
        canvas.style.cursor = 'grabbing';
      });
      listen('pointermove', e => {
        if (!this.pointers.has(e.pointerId)) return;
        const before = this._gesture();
        this.pointers.set(e.pointerId, this._local(e));
        const after = this._gesture();
        if (this.tap && Math.hypot(after.x - this.tap.p.x, after.y - this.tap.p.y) > 6) this.tap = null;
        this._move(before, after, after.span / before.span);
      });
      const release = e => {
        if (!this.pointers.delete(e.pointerId)) return;
        if (!this.pointers.size) canvas.style.cursor = 'grab';
        const now = Date.now();
        if (e.type === 'pointerup' && this.tap && now - this.tap.time < 300) {
          const p = this._local(e), last = this.lastTouch;
          if (last && now - last.time < 320 && Math.hypot(last.x - p.x, last.y - p.y) < 28) {
            this.lastTouch = null;
            this.touchToggle = now;
            this._toggle(p);
          } else this.lastTouch = { ...p, time: now };
        }
        this.tap = null;
      };
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(name, release);
      this.observer = new ResizeObserver(() => this._layout());
      this.observer.observe(canvas);
      this._layout();
    }

    set(src, photo, mode = 'detail') {
      if (this.dead) return;
      this.pointers.clear();
      this.tap = this.lastTouch = null;
      this.turn = 0;
      this.percent = undefined;
      this.photo = photo;
      this.mode = mode === 'detail' && photo?.box ? 'detail' : 'fit';
      if (this.image && src === this.src) {
        this.canvas.style.cursor = 'grab';
        this._layout();
        return;
      }
      this._cancelLoad();
      this.src = src;
      this.image = null;
      this.canvas.style.cursor = 'default';
      this.message = src ? '正在加载原片…' : '未找到原片，请连接照片文件夹';
      this._layout();
      if (!src) return;
      const incoming = new Image();
      incoming.decoding = 'async';
      this.pending = incoming;
      incoming.onload = incoming.onerror = e => {
        if (this.dead || this.pending !== incoming) return;
        this._cancelLoad();
        if (e.type === 'load' && incoming.naturalWidth) {
          this.image = incoming;
          this.message = '';
          this.canvas.style.cursor = 'grab';
        } else this.message = '无法读取原片，请检查照片文件';
        this._layout();
      };
      incoming.src = src;
    }

    _cancelLoad() {
      if (this.pending) this.pending.onload = this.pending.onerror = null;
      this.pending = null;
    }

    rotate() {
      this.turn = (this.turn + 1) % 4;
      this._layout();
    }

    zoom(factor, anchor = { x: this.w / 2, y: this.h / 2 }) {
      if (this.image && this.w && this.h && Number.isFinite(factor) && factor > 0) {
        this._move(anchor, anchor, factor);
      }
    }

    fit() { this.mode = 'fit'; this._layout(); }
    detail() { this.mode = this.photo?.box ? 'detail' : 'fit'; this._layout(); }
    outline(value) { this.shown = Boolean(value); this._request(); }

    destroy() {
      this.dead = true;
      this._cancelLoad();
      this.observer.disconnect();
      this.abort.abort();
      this.pointers.clear();
      this.image = this.notify = null;
      cancelAnimationFrame(this.frame);
      [this.canvas.style.touchAction, this.canvas.style.cursor] = this.oldStyle;
    }

    _local(e) {
      const rect = this.canvas.getBoundingClientRect();
      return { x: (e.clientX - rect.left) * this.w / rect.width,
        y: (e.clientY - rect.top) * this.h / rect.height };
    }

    _gesture() {
      const [a, b] = this.pointers.values();
      return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
        span: Math.max(5, Math.hypot(a.x - b.x, a.y - b.y)) } : { ...a, span: 1 };
    }

    _toggle(p) {
      if (!this.image) return;
      if (this.mode === 'free' && this.scale > this.base * 1.05) this.fit();
      else this._move(p, { x: this.w / 2, y: this.h / 2 }, 2.2);
    }

    // 保持鼠标指针或双指中心指向同一个原图像素。
    _move(before, after, factor) {
      const [c, s] = axes[this.turn];
      const z = bound(this.scale * factor, this.base * .5, this.limit);
      const dx = (before.x - this.w / 2) / this.scale - (after.x - this.w / 2) / z;
      const dy = (before.y - this.h / 2) / this.scale - (after.y - this.h / 2) / z;
      this.cx += c * dx + s * dy;
      this.cy += c * dy - s * dx;
      this.mode = 'free';
      this.scale = z;
      this._clamp();
      this._request();
    }

    _layout() {
      if (this.dead) return;
      const el = this.canvas;
      this.w = el.clientWidth;
      this.h = el.clientHeight;
      if (!this.w || !this.h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3, 8192 / Math.max(this.w, this.h));
      const bw = Math.round(this.w * dpr), bh = Math.round(this.h * dpr);
      if (el.width !== bw || el.height !== bh) { el.width = bw; el.height = bh; }
      if (this.image) {
        const width = this.image.naturalWidth, height = this.image.naturalHeight;
        const cw = this.turn % 2 ? this.h : this.w, ch = this.turn % 2 ? this.w : this.h;
        const previousRatio = this.scale / this.base;
        this.base = Math.min(cw / width, ch / height);
        this.limit = Math.max(6, this.base * 12);
        if (this.mode === 'free' && Number.isFinite(previousRatio)) {
          this.scale = bound(previousRatio * this.base, this.base * .5, this.limit);
        } else if (this.mode === 'detail' && this.photo?.box) {
          const [x, y, w, h] = this.photo.box;
          this.cx = (x + w / 2) * width;
          this.cy = (y + h / 2) * height;
          this.scale = bound(.83 * Math.min(cw / (width * w), ch / (height * h)), this.base, this.limit);
        } else {
          this.cx = width / 2;
          this.cy = height / 2;
          this.scale = this.base;
        }
        this._clamp();
      }
      this._request();
    }

    _clamp() {
      const width = this.image.naturalWidth, height = this.image.naturalHeight;
      const rx = Math.min(width / 2, (this.turn % 2 ? this.h : this.w) / (2 * this.scale));
      const ry = Math.min(height / 2, (this.turn % 2 ? this.w : this.h) / (2 * this.scale));
      this.cx = bound(this.cx, rx, width - rx);
      this.cy = bound(this.cy, ry, height - ry);
    }

    _request() {
      if (this.frame || this.dead) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = null;
        if (!this.dead && this.w && this.h) this._draw();
      });
    }

    _draw() {
      const { ctx: g, image, w, h, canvas } = this;
      g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      g.clearRect(0, 0, w, h);
      if (!image) {
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#e4edf8';
        g.font = '13px "Microsoft YaHei", sans-serif';
        g.fillText(this.message, w / 2, h / 2, Math.max(1,w - 16));
        return;
      }
      const { scale: k, cx, cy } = this;
      const [c, s] = axes[this.turn];
      const iw = image.naturalWidth, ih = image.naturalHeight;
      g.save();
      g.translate(w / 2, h / 2);
      g.transform(c, s, -s, c, 0, 0);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(image, -cx * k, -cy * k, iw * k, ih * k);
      if (this.shown && this.photo) {
        const px = u => (u * iw - cx) * k, py = v => (v * ih - cy) * k;
        this._mark(g, px, py);
      }
      g.restore();
      const percent = Math.round(100 * k / this.base);
      if (percent !== this.percent) {
        this.percent = percent;
        this.notify?.(percent);
      }
    }

    _mark(g, px, py) {
      const { trace, box } = this.photo;
      const orange = '#ff6117';
      g.lineCap = g.lineJoin = 'round';
      const stroke = (width, color) => {
        g.lineWidth = width;
        g.strokeStyle = color;
        g.stroke();
      };
      if (trace?.points?.length > 1) {
        const line = trace.kind === 'line';
        const pts = trace.points;
        g.beginPath();
        for (const [u,v] of pts) g.lineTo(px(u), py(v));
        if (!line) {
          g.closePath();
          g.fillStyle = 'rgba(255,89,0,.12)';
          g.fill();
        }
        stroke(3.5, 'rgba(255,255,255,.72)');
        stroke(1.9, orange);
        if (line) {
          for (const [u,v] of [pts[0], pts[pts.length - 1]]) {
            g.beginPath();
            g.arc(px(u), py(v), 3.1, 0, Math.PI * 2);
            g.fillStyle = orange;
            g.fill();
            stroke(1.25, '#fff');
          }
        }
      } else if (box) {
        const [x,y,w,h] = box;
        const l = px(x), r = px(x+w), t = py(y), b = py(y+h);
        const arm = Math.min(15, (r-l)/4, (b-t)/4);
        g.beginPath();
        g.rect(l,t,r-l,b-t);
        stroke(2.8, 'rgba(255,255,255,.7)');
        stroke(1.3, orange);
        g.beginPath();
        for (const [a,i] of [[l,1],[r,-1]]) {
          for (const [d,j] of [[t,1],[b,-1]]) {
            g.moveTo(a + arm * i,d);
            g.lineTo(a,d);
            g.lineTo(a,d + arm * j);
          }
        }
        stroke(3.2, orange);
      }
    }
  }
  window.EvidenceView = EvidenceView;
})();
