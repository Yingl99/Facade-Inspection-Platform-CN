(() => {
  'use strict';
  const faces = ['南立面', '东立面', '北立面', '西立面', '屋面', '其他'];
  const pageSize = 12;
  const views = new WeakMap();
  const countText = n => n.toLocaleString('zh-CN');

  function element(tag, className, label) {
    const node = document.createElement(tag);
    node.className = className;
    if (label !== undefined) node.textContent = label;
    return node;
  }

  // 图库仅显示缩略图，查看原图时再加载完整影像。
  async function thumbnail(canvas, url) {
    if (!url) return false;
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    try {
      await image.decode();
      if (!canvas.isConnected) return false;
      const ratio = Math.min(1, 780 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const painter = canvas.getContext('2d');
      painter.imageSmoothingQuality = 'high';
      painter.drawImage(image, 0, 0, canvas.width, canvas.height);
      return true;
    } catch {
      return false;
    } finally {
      image.removeAttribute('src');
    }
  }

  window.renderGallery = function (host, records, openPhoto, createRecord, selected = records[0], fromLink = false) {
    const { gallery: rows, included } = window.A4;
    const linked = new Map();
    // 先展示所选记录的相关机位，同一影像关联多条记录时优先打开当前标注。
    for (const record of [selected, ...records.filter(r => r !== selected)]) {
      for (const { i } of record.photos) {
        if (!rows[i]) continue;
        if (!linked.has(i)) linked.set(i, []);
        if (!linked.get(i).includes(record)) linked.get(i).push(record);
      }
    }
    const groups = {
      linked: [...linked.keys()],
      all: rows.map((_, i) => i),
      bundled: [...new Set(included)].filter(i => rows[i])
    };
    if (fromLink) {
      views.delete(host);
      host.scrollTop = 0;
    }
    const state = views.get(host) || { group: 'linked', face: '', query: '', page: 1 };
    views.set(host, state);
    host.classList.add('gallery');
    host.innerHTML = `
      <div class="gal-content">
        <div class="gal-heading">
          <div>
            <h2>航拍图库</h2>
            <p>分组按云台方向估算，需人工复核。若照片无法显示，请连接包含原图的文件夹。</p>
          </div>
          <button type="button" class="gal-folder">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 19V5a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v3M3 19l3-9h16l-3 9z"/></svg>
            连接照片文件夹
          </button>
          <input type="file" webkitdirectory multiple hidden>
        </div>
        <div class="gal-message" role="status"></div>
        <div class="gal-tools">
          <div class="gal-groups" role="group" aria-label="照片范围"></div>
          <div class="gal-filters">
            <select class="gal-face" aria-label="按拍摄方向筛选"><option value="">全部方向</option></select>
            <label class="gal-search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>
              <input type="search" placeholder="搜索文件名或病害编号" aria-label="搜索文件名或病害编号">
            </label>
          </div>
        </div>
        <div class="gal-line">
          <span class="gal-count" aria-live="polite"></span>
          <div class="gal-pages">
            <button type="button">上一页</button>
            <select aria-label="跳至指定页"></select>
            <span></span>
            <button type="button">下一页</button>
          </div>
        </div>
        <div class="gal-grid"></div>
      </div>`;
    const get = selector => host.querySelector(selector);
    const groupButtons = get('.gal-groups');
    const folder = get('.gal-folder');
    const files = get('input[type=file]');
    const message = get('.gal-message');
    const search = get('input[type=search]');
    const face = get('.gal-face');
    const count = get('.gal-count');
    const pager = get('.gal-pages');
    const [previous, next] = pager.querySelectorAll('button');
    const jump = pager.querySelector('select');
    const grid = get('.gal-grid');
    let version = 0;
    for (const [key, title] of [['linked', '已关联'], ['all', '全部照片'], ['bundled', '随附照片']]) {
      const button = element('button', '', title);
      button.type = 'button';
      button.dataset.group = key;
      button.append(element('span', '', countText(groups[key].length)));
      button.onclick = () => { state.group = key; display(1); };
      groupButtons.append(button);
    }
    faces.forEach((name, k) => face.add(new Option(name, String(k))));
    face.value = state.face;
    search.value = state.query;
    face.onchange = () => { state.face = face.value; display(1); };
    search.oninput = () => { state.query = search.value; display(1); };
    previous.onclick = () => display(state.page - 1);
    next.onclick = () => display(state.page + 1);
    jump.onchange = () => display(Number(jump.value));
    folder.onclick = () => files.click();
    files.onchange = async () => {
      if (!files.files.length) return;
      folder.disabled = true;
      message.textContent = '正在按文件名匹配原图…';
      try {
        const n = await window.linkFolder(files.files);
        message.textContent = n
          ? `已匹配 ${countText(n)} 张照片。`
          : '没有匹配到原图，请选择包含本项目航拍照片的文件夹。';
        if (grid.isConnected) display(state.page);
      } catch {
        message.textContent = '无法读取文件夹，请检查访问权限并重试。';
      } finally {
        files.value = '';
        folder.disabled = false;
      }
    };

    function card(i) {
      const [name, subdir, direction, yaw, pitch, height] = rows[i];
      const tags = linked.get(i) || [];
      const item = element('article', 'gal-card');
      if (tags.includes(selected)) item.setAttribute('aria-current', 'true');
      const preview = element('button', 'gal-preview');
      preview.type = 'button';
      preview.setAttribute('aria-label', '查看照片 ' + name);
      const photo = element('canvas', '');
      const status = element('span', 'gal-status', '读取照片中…');
      const side = element('span', 'gal-side', faces[direction] || '其他');
      preview.append(photo, status, side);
      const info = element('div', 'gal-info');
      const title = element('div', 'gal-title', name);
      title.title = subdir + '/' + name;
      const detail = element('div', 'gal-detail');
      const label = tags.length
        ? tags[0].id + ' · ' + tags[0].title + (tags.length > 1 ? ' 等' + tags.length + '项' : '')
        : (Number.isFinite(height) ? '飞行相对高度 ' + height.toFixed(1) + ' 米' : '未关联病害');
      const note = element('span', tags.length ? 'gal-tag' : '', label);
      note.title = tags.length
        ? tags.map(record => record.id + ' · ' + record.title).join('\n')
        : `云台偏航 ${yaw}°，俯仰 ${pitch}°`;
      const add = element('button', 'gal-add', '新增标注');
      add.type = 'button';
      add.setAttribute('aria-label', '新增标注 ' + name);
      add.disabled = true;
      add.onclick = () => createRecord(i);
      detail.append(note, add);
      info.append(title, detail);
      item.append(preview, info);
      grid.append(item);
      preview.onclick = () => openPhoto(i, tags[0]);
      return async () => {
        const loaded = await thumbnail(photo, window.photoSrc(i));
        if (!item.isConnected) return;
        if (loaded) {
          status.remove();
          for (const record of tags) {
            for (const ref of record.photos) {
              if (ref.i !== i || !Array.isArray(ref.box) || ref.box.length !== 4) continue;
              const [x, y, width, height] = ref.box.map(n => n * 100 + '%');
              const box = element('span', 'gal-box');
              Object.assign(box.style, { left: x, top: y, width, height });
              preview.append(box);
            }
          }
          add.disabled = false;
        } else {
          status.textContent = '点击连接原图文件夹';
          preview.setAttribute('aria-label', '未能读取 ' + name + '，点击连接原图文件夹');
          preview.onclick = () => files.click();
        }
      };
    }

    function display(page) {
      const current = ++version;
      const query = state.query.trim().toLowerCase();
      const filtered = groups[state.group].filter(i => {
        const [name, subdir, direction] = rows[i];
        if (state.face && Number(state.face) !== direction) return false;
        return !query || (subdir + '/' + name).toLowerCase().includes(query) ||
          linked.get(i)?.some(r => (r.id + ' ' + r.title).toLowerCase().includes(query));
      });
      const total = filtered.length;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      state.page = Math.max(1, Math.min(pages, page));
      const start = (state.page - 1) * pageSize;
      for (const button of groupButtons.children) {
        button.setAttribute('aria-pressed', String(button.dataset.group === state.group));
      }
      count.textContent = '共 ' + countText(total) + ' 张' +
        (pages > 1 ? `　当前显示第 ${start + 1}–${Math.min(start + pageSize, total)} 张` : '');
      pager.hidden = pages === 1;
      previous.disabled = state.page === 1;
      next.disabled = state.page === pages;
      if (jump.length !== pages) {
        jump.replaceChildren();
        for (let n = 1; n <= pages; n++) jump.add(new Option(String(n)));
      }
      jump.value = String(state.page);
      pager.querySelector('span').textContent = '/ ' + pages + ' 页';
      grid.replaceChildren();
      if (!total) {
        const empty = element('div', 'gal-empty', '当前条件下没有照片。');
        const reset = element('button', 'gal-add', '查看全部照片');
        reset.type = 'button';
        reset.onclick = () => {
          search.value = face.value = state.query = state.face = '';
          state.group = 'all';
          display(1);
        };
        empty.append(reset);
        grid.append(empty);
        return;
      }
      const jobs = filtered.slice(start, start + pageSize).map(card);
      async function run() {
        while (current === version && grid.isConnected && jobs.length) await jobs.shift()();
      }
      run();
      run();
    }
    display(state.page);
  };
})();
