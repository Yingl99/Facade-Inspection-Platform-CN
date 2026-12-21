// 以下项目资料与拍摄时间均为虚构示例。
window.A4 = {
  gallery: [0, 1, 2, 3, 4, 0].map((face, i) => [
    'SIM_20000101090' + i + '00_' + i + '.svg', 'demo', face,
    face === 4 ? 0 : 90 * face, face === 4 ? -90 : 0, 10
  ]),
  included: [0, 1, 2, 3, 4, 5],
  aerial: Array.from({length: 5}, (_, i) => 'air' + i + '.svg')
};
