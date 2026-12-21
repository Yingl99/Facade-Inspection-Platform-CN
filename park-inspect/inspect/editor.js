/* 一条巡检记录只编辑首张照片的选框。图像坐标始终相对于完整原图。 */
(() => {
  'use strict';
  const whole = [0, 0, 1, 1];
  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
  const same = (a, b) => a === b || (a && b && a.length === b.length && a.every((n, i) => n === b[i]));
  const percent = x => (x * 100) + '%';
  function relative(img, e) {
    const r = img.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  }

  // HTML 只包含静态控件。楼名、记录和文件名一律通过文本或表单属性显示。
  const markup = `
    <form class="pe-form">
      <div class="pe-head">
        <h2></h2><span class="pe-id"></span>
        <button type="button" class="pe-close" aria-label="关闭">×</button>
      </div>
      <div class="pe-body">
        <section class="pe-left">
          <div class="pe-label"><strong>照片标注</strong><span class="pe-name"></span></div>
          <div class="pe-view">
            <span class="pe-load" role="status">正在加载照片…</span>
            <div class="pe-layer" hidden>
              <img draggable="false" class="pe-photo" alt="巡检照片">
              <div class="pe-box" hidden></div>
            </div>
          </div>
          <div class="pe-tools">
            <div class="pe-modes">
              <button type="button" class="pe-draw" aria-pressed="true">框选</button>
              <button type="button" class="pe-hand" aria-pressed="false">平移</button>
            </div>
            <button type="button" class="pe-minus" aria-label="缩小">−</button>
            <output class="pe-zoom">100%</output>
            <button type="button" class="pe-plus" aria-label="放大">＋</button>
            <button type="button" class="pe-fit">适应</button>
            <button type="button" class="pe-focus">看选框</button>
          </div>
          <div class="pe-readout"><span class="pe-size"></span>
            <button type="button" class="pe-reset">恢复原框</button>
            <button type="button" class="pe-clear">清除选框</button>
          </div>
          <p class="pe-tip"></p>
        </section>
        <section class="pe-fields">
          <label>记录标题<input class="pe-title" maxlength="120" required autocomplete="off"
            placeholder="简述照片中可见的现象"></label>
          <label>巡检部位<select class="pe-face">
            <option value="0">南立面</option><option value="1">东立面</option>
            <option value="2">北立面</option><option value="3">西立面</option>
            <option value="4">屋面</option>
          </select></label>
          <div class="pe-location">
            <div class="pe-label"><strong>模型示意点</strong><span>可选</span>
              <button type="button" class="pe-unset">清除点位</button>
            </div>
            <div class="pe-map">
              <span class="pe-mapmsg" role="status"></span>
              <button type="button" class="pe-plane" aria-label="在贴图上选择位置，可用方向键微调" hidden>
                <img alt="巡检部位贴图" draggable="false"><span class="pe-dot" hidden></span>
              </button>
            </div>
            <p class="pe-where" aria-live="polite"></p>
          </div>
          <label>现象说明<textarea class="pe-note" rows="2" maxlength="2000"
            placeholder="描述位置、形态和需要核实的细节"></textarea></label>
          <label>复核备注<textarea class="pe-remark" rows="2" maxlength="2000"
            placeholder="填写补充信息或现场复核情况"></textarea></label>
        </section>
      </div>
      <div class="pe-foot">
        <p class="pe-feedback" role="status"></p>
        <button type="button" class="pe-cancel border">取消</button>
        <button type="submit" class="blue">保存记录</button>
      </div>
    </form>`;

  window.editParkRecord = function ({ building, record, src, name, plane, commit }) {
    const dlg = document.createElement('dialog');
    dlg.className = 'park-editor';
    dlg.innerHTML = markup;
    const get = selector => dlg.querySelector(selector);
    const form = get('form'), title = get('.pe-title'), note = get('.pe-note');
    const remark = get('.pe-remark'), face = get('.pe-face'), feedback = get('.pe-feedback');
    const view = get('.pe-view'), layer = get('.pe-layer'), photo = get('.pe-photo');
    const rect = get('.pe-box'), map = get('.pe-map'), picker = get('.pe-plane'), dot = get('.pe-dot');
    const first = record.photos[0], original = first.box || whole, reg = record.registration;
    let box = original.slice(), uv = record.uv?.slice();
    let ready = false, hand = false, zoom = 1, cx = .5, cy = .5;
    const pointers = new Map();
    let anchor = null;
    get('h2').textContent = record.title ? '编辑巡检记录' : '新增巡检记录';
    dlg.setAttribute('aria-label', get('h2').textContent);
    get('.pe-id').textContent = building + ' · ' + record.id;
    get('.pe-name').textContent = name;
    get('.pe-name').title = name;
    title.value = record.title || '';
    note.value = record.note || '';
    remark.value = record.remark || '';
    face.value = String([0, 1, 2, 3, 4].includes(record.face) ? record.face : 0);
    title.oninput = () => title.setCustomValidity('');
    get('.pe-close').onclick = get('.pe-cancel').onclick = () => dlg.close();
    dlg.onkeydown = e => e.stopPropagation(); // 不触发底层台账或模型的快捷键，Esc 仍由 dialog 处理。

    function invalidRegistration() {
      if (!reg) return false;
      const target = record.photos.find(p => p.i === reg.i);
      return reg.face !== +face.value || !target || !same(reg.box, reg.i === first.i ? box : target.box)
        || !same(uv, record.uv);
    }
    function message(error = '') {
      feedback.classList.toggle('pe-warn', !!error || !!invalidRegistration());
      feedback.textContent = error || (invalidRegistration() ? '保存后将移除原四点配准。' :
        reg ? '保留原四点配准。' : record.photos.length > 1 ? '仅编辑首张照片的选框。' : '');
    }
    function showPoint() {
      dot.hidden = !uv;
      if (uv) {
        dot.style.left = percent(uv[0]);
        dot.style.top = percent(uv[1]);
      }
      get('.pe-unset').disabled = !uv;
      get('.pe-where').textContent = uv
        ? '横向 ' + Math.round(uv[0] * 100) + '%　纵向 ' + Math.round(uv[1] * 100) + '%（从左上角起）'
        : picker.hidden ? '未指定示意点' : '点击贴图标记位置，位置不确定时可留空。';
      message();
    }

    function fitPlane() {
      const img = picker.querySelector('img');
      if (!img.naturalWidth || !map.clientWidth) return;
      const scale = Math.min(map.clientWidth / img.naturalWidth, map.clientHeight / img.naturalHeight);
      picker.style.width = img.naturalWidth * scale + 'px';
      picker.style.height = img.naturalHeight * scale + 'px';
      picker.hidden = false;
    }
    function loadPlane() {
      const img = new Image(), hint = get('.pe-mapmsg');
      img.alt = face.selectedOptions[0].textContent + '贴图';
      img.draggable = false;
      picker.querySelector('img').replaceWith(img);
      picker.hidden = true;
      hint.textContent = '正在加载贴图…';
      img.onload = () => {
        if (!picker.contains(img)) return;
        hint.textContent = '';
        fitPlane();
        showPoint();
      };
      img.onerror = () => {
        if (picker.contains(img)) hint.textContent = '该部位暂无可用贴图';
      };
      const link = plane?.(+face.value);
      if (link) img.src = link;
      else img.onerror();
      showPoint();
    }
    face.onchange = () => {
      uv = +face.value === record.face && same(box, original) ? record.uv?.slice() : undefined;
      loadPlane();
    };
    get('.pe-unset').onclick = () => { uv = undefined; showPoint(); };
    picker.onclick = e => {
      uv = e.detail ? relative(picker, e) : uv || [.5, .5];
      showPoint();
    };
    picker.onkeydown = e => {
      const offset = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
      if (!offset) return;
      e.preventDefault();
      uv = (uv || [.5, .5]).map((v, i) => clamp(v + offset[i] * .01));
      showPoint();
    };

    function outline(b) {
      rect.hidden = same(b, whole);
      const [x, y, w, h] = b;
      Object.assign(rect.style, {left: percent(x), top: percent(y), width: percent(w), height: percent(h)});
      const size = get('.pe-size');
      size.textContent = ready ? (rect.hidden ? '整张照片' : '选框') + '　' +
        Math.round(w * photo.naturalWidth) + ' × ' + Math.round(h * photo.naturalHeight) + ' 像素' : '';
      get('.pe-clear').disabled = get('.pe-focus').disabled = !ready || rect.hidden;
      get('.pe-reset').disabled = !ready || same(original, b);
    }
    function setBox(next) {
      // 已配准的首张照片改框时，旧投影中心也失效。人工新选的位置优先保留。
      if (reg?.i === first.i && same(uv, record.uv) && !same(next, original)) uv = undefined;
      box = next.slice();
      outline(box);
      showPoint();
    }
    get('.pe-reset').onclick = () => {
      if (reg?.i === first.i && +face.value === record.face) uv = record.uv?.slice();
      setBox(original);
      fit();
    };
    get('.pe-clear').onclick = () => setBox(whole);
    function mode(pan) {
      hand = pan;
      get('.pe-draw').setAttribute('aria-pressed', String(!hand));
      get('.pe-hand').setAttribute('aria-pressed', String(hand));
      view.classList.toggle('pe-panning', hand);
      get('.pe-tip').textContent = (pan ? '拖动平移，切换到框选可重新标注。' : '拖动框选关注区域，未框选时使用整张照片。') +
        '滚轮或双指可缩放。';
    }
    get('.pe-draw').onclick = () => mode(false);
    get('.pe-hand').onclick = () => mode(true);

    // 缩放和平移只改变渲染范围。图像和框共享同一个图层，无需读取跨源画布。
    function render() {
      const w = view.clientWidth, h = view.clientHeight;
      if (!ready || !w || !h) return;
      const scale = Math.min(w / photo.naturalWidth, h / photo.naturalHeight) * zoom;
      const iw = photo.naturalWidth * scale, ih = photo.naturalHeight * scale;
      const dx = Math.min(.5, w / (2 * iw)), dy = Math.min(.5, h / (2 * ih));
      cx = clamp(cx, dx, 1 - dx);
      cy = clamp(cy, dy, 1 - dy);
      Object.assign(layer.style, {width: iw + 'px', height: ih + 'px',
        left: w / 2 - iw * cx + 'px', top: h / 2 - ih * cy + 'px'});
      get('.pe-zoom').textContent = Math.round(zoom * 100) + '%';
      get('.pe-minus').disabled = zoom <= 1;
      get('.pe-plus').disabled = zoom >= 32;
    }
    function fit() {
      zoom = 1;
      cx = cy = .5;
      render();
    }
    function move(factor, from, to) {
      if (!ready) return;
      const next = clamp(zoom * factor, 1, 32);
      if (from) {
        const img = layer.getBoundingClientRect(), frame = view.getBoundingClientRect();
        const mx = frame.left + frame.width / 2, my = frame.top + frame.height / 2;
        cx += ((from.x - mx) - (to.x - mx) * zoom / next) / img.width;
        cy += ((from.y - my) - (to.y - my) * zoom / next) / img.height;
      }
      zoom = next;
      render();
    }
    get('.pe-plus').onclick = () => move(1.5);
    get('.pe-minus').onclick = () => move(1 / 1.5);
    get('.pe-fit').onclick = fit;
    get('.pe-focus').onclick = () => {
      const [x, y, w, h] = box, r = layer.getBoundingClientRect();
      cx = x + w / 2;
      cy = y + h / 2;
      zoom = clamp(.8 * zoom * Math.min(view.clientWidth / (r.width * w), view.clientHeight / (r.height * h)), 1, 32);
      render();
    };

    function gesture() {
      const [a, b] = pointers.values();
      return b ? {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
        span: Math.max(4, Math.hypot(a.x - b.x, a.y - b.y))} : {x: a.x, y: a.y, span: 1};
    }
    function draft(e) {
      const [x, y] = relative(layer, e);
      const w = Math.abs(anchor[0] - x), h = Math.abs(anchor[1] - y);
      if (w * layer.clientWidth < 3 || h * layer.clientHeight < 3) return null;
      // 先对齐原图像素边界，再归一化，避免缩放后的子像素误差。
      const W = photo.naturalWidth, H = photo.naturalHeight;
      const left = Math.round(Math.min(x, anchor[0]) * W), top = Math.round(Math.min(y, anchor[1]) * H);
      const right = Math.round(Math.max(x, anchor[0]) * W), bottom = Math.round(Math.max(y, anchor[1]) * H);
      if (left === right || top === bottom) return null;
      return [left / W, top / H, (right - left) / W, (bottom - top) / H];
    }
    view.onpointerdown = e => {
      if (!ready || e.button !== 0 || pointers.size >= 2) return;
      e.preventDefault();
      view.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
      anchor = !hand && pointers.size === 1 ? relative(layer, e) : null;
      if (!anchor) outline(box);
    };
    view.onpointermove = e => {
      if (!pointers.has(e.pointerId)) return;
      const before = gesture();
      pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
      if (anchor) outline(draft(e) || box);
      else {
        const after = gesture();
        move(after.span / before.span, before, after);
      }
    };
    view.onpointerup = view.onpointercancel = view.onlostpointercapture = e => {
      if (!pointers.delete(e.pointerId)) return;
      const b = anchor && e.type === 'pointerup' && draft(e);
      anchor = null;
      if (b) setBox(b);
      else outline(box);
    };
    view.addEventListener('wheel', e => {
      if (!ready) return;
      e.preventDefault();
      if (pointers.size) return;
      const p = {x: e.clientX, y: e.clientY};
      move(Math.exp(clamp(-e.deltaY * (e.deltaMode ? .07 : .002), -.5, .5)), p, p);
    }, {passive: false});

    form.onsubmit = e => {
      e.preventDefault();
      if (!title.value.trim()) {
        title.setCustomValidity('请填写记录标题');
        title.reportValidity();
        return;
      }
      const next = {...record, title: title.value.trim(), face: +face.value,
        note: note.value.trim(), remark: remark.value.trim(),
        photos: record.photos.map((p, i) => ({...p, box: (i ? p.box : box).slice()}))};
      if (uv) next.uv = uv.slice();
      else delete next.uv;
      if (invalidRegistration()) delete next.registration;
      try {
        if (commit(next) === true) dlg.close();
        else message('未能保存，当前修改已保留。');
      } catch (error) {
        message(error.message || '保存失败，请检查记录后重试。');
      }
    };

    const observer = new ResizeObserver(() => { render(); fitPlane(); });
    dlg.onclose = () => {
      observer.disconnect();
      photo.onload = photo.onerror = null;
      dlg.remove();
    };
    document.body.append(dlg);
    dlg.showModal();
    observer.observe(view);
    observer.observe(map);
    mode(false);
    loadPlane();
    outline(box);
    photo.onload = () => {
      ready = true;
      get('.pe-load').hidden = true;
      layer.hidden = false;
      fit();
      outline(box);
    };
    photo.onerror = () => { get('.pe-load').textContent = '无法加载照片，请检查原片路径。'; };
    if (src) photo.src = src;
    else photo.onerror();
    return dlg;
  };
})();
