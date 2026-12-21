'use strict';

// 照片索引包含东、北坐标，绝对高度、相对高度和云台偏航角、俯仰角。
// 世界坐标 z 和绝对高度须采用同一高程基准。
function project([_,x,y,h,d,yaw,pitch], [X,Y,z], {width,height,focal}) {
  if (![x,y,h,yaw,pitch,X,Y,z,width,height,focal].every(Number.isFinite)
      || Math.min(width,height,focal) <= 0) return null;
  const a=yaw*Math.PI/180, p=-pitch*Math.PI/180;
  const A=(X-x)*Math.sin(a)+(Y-y)*Math.cos(a), B=(X-x)*Math.cos(a)-(Y-y)*Math.sin(a);
  const t=(h-z)*Math.sin(p)+A*Math.cos(p);
  if (t <= 0) return null;
  const rev=pitch===-90?-1:1;
  return [Math.round(width/2+rev*focal*B/t),
    Math.round(height/2+rev*focal*((h-z)*Math.cos(p)-A*Math.sin(p))/t),t];
}

function rankViews(records,face,camera,accept=()=>true) {
  if (face.length!==4) throw Error('请沿边界依次提供四个顶点。');
  const res=[];
  const {width,height,margin=5,minDepth=1}=camera;
  for (const [i,r] of records.entries()) {
    if (!accept(r)) continue;
    const pp=face.map(vertex=>project(r,vertex,camera));
    if (pp.some(p=>!p || p[0]<margin || p[0]>=width-margin
        || p[1]<margin || p[1]>=height-margin || p[2]<minDepth)) continue;
    const area=Math.abs(pp.reduce((s,[x,y],j)=>s+x*pp[(j+1)%4][1]-y*pp[(j+1)%4][0],0))/2;
    if (area>0) res.push([i,Math.round(area),pp.map(p=>p.slice(0,2))]);
  }
  return res.sort((a,b)=>b[1]-a[1]);
}

function getWarp(q) {
  const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q;
  const dx1=x1-x2,dx2=x3-x2,dy1=y1-y2,dy2=y3-y2;
  const sx=x0-x1+x2-x3,sy=y0-y1+y2-y3;
  const denom=dx1*dy2-dx2*dy1;
  if (!Number.isFinite(denom) || denom===0) throw Error('四边形退化，无法计算投影变换。');
  const g=(sx*dy2-dx2*sy)/denom,h=(dx1*sy-sx*dy1)/denom;
  return [x1-x0+g*x1,x3-x0+h*x3,x0,y1-y0+g*y1,y3-y0+h*y3,y0,g,h];
}

function warp(src,sw,sh,w,h,quad) {
  if (![sw,sh,w,h].every(n=>Number.isInteger(n) && n>0) || src.length!==sw*sh*3)
    throw Error('请使用连续排列的 RGB 字节数据，并将图像宽高设为正整数。');
  const [a,b,c,d,e,f,g,k]=getWarp(quad);
  const out=Buffer.alloc(w*h*3);
  let o=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=(x+.5)/w,v=(y+.5)/h,t=1/(g*u+k*v+1);
    const px=(a*u+b*v+c)*t,py=(d*u+e*v+f)*t;
    const xi=Math.floor(px),yi=Math.floor(py),hx=px-xi,hy=py-yi;
    if(!Number.isFinite(px+py)||xi<0||yi<0||xi>=sw-1||yi>=sh-1) throw Error('采样点或其插值邻域超出原图范围。');
    const p=(yi*sw+xi)*3,q=p+3*sw;
    for(let m=0;m<3;m++)out[o++]=Math.round(((1-hx)*src[p+m]+hx*src[p+3+m])*(1-hy)+((1-hx)*src[q+m]+hx*src[q+3+m])*hy);
  }
  return out;
}

module.exports={project,rankViews,getWarp,warp};
