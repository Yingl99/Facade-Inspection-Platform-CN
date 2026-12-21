// 仅使用虚构建筑与合成示意图。本地标注依赖图库索引，请保持照片顺序。
(() => {
  const buildings = {}, names = {park:'园区示意'}, photos = [], bundled = {}, count = {park:1};
  const quad = [[0,0],[4032,0],[4032,3024],[0,3024]];
  for (const [id,label,size,color] of [
    ['north','北楼',[1.4,.84,.6],'blue'],
    ['east','东楼',[.88,1.1,.72],'gold'],
    ['west','西楼',[1,.9,.52],'green']
  ]) {
    names[id] = label;
    const views = ['south','east','north','west','top'].map((side, face) => {
      const i = photos.length, file = id+'-'+side+'.jpg';
      const texture = 'demo/'+(face===4?'roof':color)+'.svg';
      photos.push([file,label+'示例',face,face*90,face===4?-90:0,0,id,i]);
      bundled[i] = texture;
      return {file,quad,pixels:[4032,3024],i,texture};
    });
    count[id] = views.length;
    const initial = id==='north' ? [{
      id:'D900',title:'演示 · 窗间墙色块',note:'合成图中的橙色标记可用于练习复核、修改选框和定位。',
      face:0,uv:[.5,.5],status:0,photos:[{i:views[0].i,box:[.46,.42,.08,.16]}]
    }] : [];
    buildings[id] = {id,label,size,views,initial,note:'合成几何与示例贴图。请勿用于实际判断。'};
  }
  bundled[photos.length]='demo/site.svg';
  photos.push(['site.jpg','园区示例',5,0,-90,0,'park',photos.length]);
  window.PARK = {buildings,names,photos,bundled,count};
})();
