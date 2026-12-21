'use strict';
window.BLD=PARK.buildings[location.hash.slice(1)]||Object.values(PARK.buildings)[0];
window.parkTexture=f=>'../'+BLD.views[f].texture;
window.ParkDemo={gallery:PARK.photos,initial:BLD.initial,included:Object.keys(PARK.bundled).map(Number),aerial:BLD.views.map(v=>v.file)};
document.title=BLD.label+' · 建筑外立面巡检 | 示例园区';
document.querySelector('#comparePanel h2 span').textContent=BLD.label;
document.querySelector('#stage').setAttribute('aria-label',BLD.label+'立面模型');
document.querySelector('#building').setAttribute('aria-label',BLD.label+'可旋转的航拍简模');
window.parkPhoto=i=>PARK.bundled[i]?'../'+PARK.bundled[i]:'';
