// 标注和墙面坐标均归一到左上角原点。仅用于复核位置。
(() => {
 'use strict';
 const rect = ([x,y,w,h])=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 // 解 8 个未知量的平面单应矩阵，检查退化点组和投影无穷远。
 function map(from,to) {
   if(from.length!==4||to.length!==4)throw Error('两张图各需要 4 个对应点');
   const rows=from.flatMap(([x,y],i)=>{
     const [a,b]=to[i];
     return [[x,y,1,0,0,0,-a*x,-a*y,a],[0,0,0,x,y,1,-b*x,-b*y,b]]
   });
   for(let i=0;i<8;i++){
     let j=i;
     for(let k=i+1;k<8;k++)if(Math.abs(rows[k][i])>Math.abs(rows[j][i]))j=k;
     [rows[i],rows[j]]=[rows[j],rows[i]];
     const d=rows[i][i];
     if(Math.abs(d)<1e-9)throw Error('对应点太接近或共线，请重新选择');
     rows[i]=rows[i].map(x=>x/d);
     for(let k=0;k<8;k++)if(k!==i){
       const f=rows[k][i];rows[k]=rows[k].map((v,n)=>v-f*rows[i][n])
     }
   }
   const [a,b,c,d,e,f,g,h]=rows.map(r=>r[8]);
   return ([x,y])=>{
     const z=g*x+h*y+1;
     if(!Number.isFinite(z)||Math.abs(z)<1e-8)throw Error('无法投影，请检查对应点');
     return [(a*x+b*y+c)/z,(d*x+e*y+f)/z]
   };
 }
 // 合成全景图中立面区域的四角，坐标单位为画布像素。
 const air=Array.from({length:5},(_,i)=>map(rect([0,0,1,1]),
   i===4 ? rect([360,120,880,960]) : rect([200,300,1200,600])));
 function project(from,to,points){
   function sign(p){
     const s=p.map(([x,y],i)=>{
       const [u,v]=p[(i+1)%4],[a,b]=p[(i+2)%4];return (u-x)*(b-y)-(v-y)*(a-x)
     });
     if(s.every(n=>n>0.000001))return 1;
     if(s.every(n=>n<-.000001))return -1;
     throw Error('请沿四边形依次点选，避免交叉、共线或重复');
   }
   if(sign(from)!==sign(to))throw Error('两张图的点选顺序不一致');
   const fn=map(from,to),out=points.map(fn);
   if(out.flat().some(n=>!Number.isFinite(n)||n<0||n>1))throw Error('标注落在贴图外，请重新核对匹配点');
   return out
 }
 function traceFor(r,p){
   const orig=window.A4.initial.find(a=>a.id===r.id&&a.face===r.face);
   if(!orig?.photos.some(q=>q.i===p.i&&q.box.every((v,k)=>p.box[k]===v)))return null;
   return window.A4Traces[p.i]||null
 }
 // 示例四点配准，中心落在演示标记处。
 const example=window.A4.initial[0], sample=example.photos[0];
 example.registration={i:sample.i,face:example.face,box:sample.box.slice(),
   from:rect([0,0,1,1]),to:rect([example.uv[0]-.12,example.uv[1]-.12,.24,.24])};
 window.A4Geo={rect,map,air,project,traceFor}
})();
