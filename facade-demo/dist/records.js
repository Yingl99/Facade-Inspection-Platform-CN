// 以下均为虚构记录。浏览器使用演示版专用的存储键保存本地修改。
(() => {
  const sample = i => ({i, box: [.32, .29, .36, .42]});
  const titles = ['分格缝线痕', '饰面色差', '窗边线痕', '墙面色斑', '屋面线痕'];
  const positions = [[.3, .45], [.5, .7], [.7, .45], [.5, .25], [.25, .7]];
  window.A4.initial = titles.map((title, face) => ({
    id: 'D00' + (face + 1),
    title: title + '（示例）', face, uv: positions[face],
    note: '虚构标记，供练习照片比对和复核状态切换。', status: 0,
    photos: face === 0 ? [sample(0), sample(5)] : [sample(face)]
  }));
})();
