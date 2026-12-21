// 正交投影。立面 UV 是示意图内部的相对位置，不是测量坐标。
window.InspectionScene = class {
 constructor(canvas,change,picked){
  this.c=canvas;this.ctx=canvas.getContext('2d');this.change=change;this.picked=picked;
  this.tex=['plane0','plane1','plane2','plane3','plane4','ground'].map(s=>{
   const img=new Image(); img.onload=()=>this.request();img.src=(A4.media || '../../a4-inspect/demo/')+s+(A4.extension || '.svg');return img
  });
  this.pointers=new Map();this.face=-1;this.reset();this.bind();
  new ResizeObserver(()=>this.request()).observe(canvas)
 }
 reset(){this.yaw=.61;this.pitch=.4;this.zoom=1;this.px=this.py=0;this.face=-1;this.request()}
 toFace(f){
  if(f<0){this.reset();return}
  this.face=f;this.yaw=f===4?0:f*Math.PI/2;this.pitch=f===4?Math.PI/2:0;
  this.px=this.py=0;this.zoom=this.cloud?1:1.05;this.request()
 }
 request(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw()})}
 bind(){
  const c=this.c,P=this.pointers;
  c.oncontextmenu=e=>e.preventDefault();
  c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);P.set(e.pointerId,e);this.dragged=P.size>1;this.start=e};
  c.onpointermove=e=>{
   const last=P.get(e.pointerId);if(!last)return;
   const dx=e.clientX-last.clientX,dy=e.clientY-last.clientY;
   if(Math.hypot(e.clientX-this.start.clientX,e.clientY-this.start.clientY)>3)this.dragged=true;
   if(P.size>1){
    const b=Array.from(P.values()).find(v=>v.pointerId!==e.pointerId);
    const dist=p=>Math.hypot(p.clientX-b.clientX,p.clientY-b.clientY);
    this.scale(dist(e)/Math.max(1,dist(last)));this.px+=dx*.5;this.py+=dy*.5
   }else if(e.buttons===2||e.shiftKey||e.buttons===4){this.px+=dx;this.py+=dy}
   else if(this.dragged){this.yaw-=dx*.009;this.pitch=Math.max(this.cloud?-1.57:0,Math.min(Math.PI/2,this.pitch+dy*.007));this.face=-1}
   P.set(e.pointerId,e);this.request()
  };
  c.onpointerup=e=>{
   P.delete(e.pointerId);if(!this.dragged&&e.button===0)this.picked(e.offsetX,e.offsetY)
  };
  c.onpointercancel=e=>P.delete(e.pointerId);
  c.addEventListener('wheel',e=>{e.preventDefault();this.scale(e.deltaY<0?1.13:1/1.13,e.offsetX,e.offsetY)},{passive:false})
 }
 scale(n,x=this.w/2,y=this.h/2){
  const z=Math.max(.4,Math.min(this.cloud?50:4,this.zoom*n)),k=z/this.zoom;
  this.px=(x-this.w/2)*(1-k)+this.px*k;this.py=(y-this.h/2)*(1-k)+this.py*k;this.zoom=z;this.request()
 }
 draw(){
  const c=this.c, g=this.ctx,w=this.w=c.clientWidth,h=this.h=c.clientHeight;
  if(!w||!h)return;
  const d=Math.min(devicePixelRatio||1,2);
  if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
  g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);
  const a=Math.cos(this.yaw),b=Math.sin(this.yaw),p=Math.sin(this.pitch),q=Math.cos(this.pitch);
  const X=8,Y=7,Z=4;
  const compact=w<600,cy=h*.5+(compact?27:11)+this.py,cx=w/2+this.px;
  const front=this.face>=0, full=front?this.face===4?20:10:20.1;
  const s=Math.min(w*.78/(front?20:27),Math.max(170,h-(compact?160:222))/full)*this.zoom;
  const project=([x,y,z])=>[cx+s*(a*x+b*y),cy+s*(p*(b*x-a*y)-q*z)];
  const path=(pts)=>{g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath()};
  const poly=(pts,color,line,width=1)=>{path(pts);if(color){g.fillStyle=color;g.fill()}if(line){g.lineWidth=width;g.strokeStyle=line;g.stroke()}};
  const flat=(x,y,z)=>[[-x,y,z],[x,y,z],[x,-y,z],[-x,-y,z]].map(project);
  // 屏幕网格只负责提供旋转参照，无测量刻度。
  g.save();g.strokeStyle='rgba(132,185,220,.075)';g.lineWidth=1;g.beginPath();
  const rise=.43;
  for(let i=-32;i<=32;i++)for(const sign of [-1,1]){
   const y=h*.53+i*36;g.moveTo(0,y-sign*w*.5*rise);g.lineTo(w,y+sign*w*.5*rise)
  }
  g.stroke();g.restore();
  if(this.cloud){
   this.cloud.render(g,w,h,this.yaw,this.pitch,this.zoom*.88,this.px,this.py);
   this.change();return
  }
  const stamp=(pts,idx,shade,alpha=1,uv=null)=>{
   const img=this.tex[idx],[[x,y],[x1,y1],,[x2,y2]]=pts;
   g.save();g.transform(x1-x,y1-y,x2-x,y2-y,x,y);
   g.fillStyle='#375066';g.fillRect(0,0,1,1);
   if(img.naturalWidth){
    g.globalAlpha=alpha;g.imageSmoothingQuality='high';
    if(uv)g.drawImage(img,...uv,0,0,1,1);
    else g.drawImage(img,0,0,1,1);
    g.globalAlpha=1
   }
   if(shade){g.fillStyle=shade;g.fillRect(0,0,1,1)}g.restore()
  };
  if(this.face<0&&p>.065){
   const rim=flat(12,11,-Z-.06),base=flat(12,11,-Z-.55);
   g.save();g.shadowColor='#000b';g.shadowBlur=40;g.shadowOffsetY=20;
   poly(base,'#071320');g.restore();
   for(let i=0;i<4;i++){let j=(i+1)%4;poly([rim[i],rim[j],base[j],base[i]],'#0e1e2c','#365b69')}
   stamp(rim,5,'rgba(6,24,37,.29)',.79);
   poly(rim,null,'#6d9ba4',1.2);
   g.save();g.shadowColor='#000d';g.shadowBlur=22;g.shadowOffsetY=6;poly(flat(X+.03,Y+.03,-Z),'#07101e');g.restore()
  }
  const corners=[[-X,-Y],[X,-Y],[X,Y],[-X,Y]];
  const walls=corners.map(([x,y],i)=>{
   const [x1,y1]=corners[(i+1)%4];return [[x,y,Z],[x1,y1,Z],[x1,y1,-Z],[x,y,-Z]].map(project)
  });
  walls.push(flat(X,Y,Z));
  this.walls=walls;this.dots=[a*q,b*q,-a*q,-b*q,p];
  walls.forEach((pts,i)=>{
   if(this.dots[i]<.0001)return;
   const shade=i===4?'#0414230a':'rgba(15,36,60,'+(.045+.19*(1-this.dots[i]))+')';
   stamp(pts,i,shade);
   poly(pts,null,'#eef8ff77',1);
  });
  // 俯拍可透过天井看到地面。开口范围用屋面纹理像素界定，
  // 地面和井壁只作空间示意，不能作为立面尺寸或病害量测依据。
  if(p>.005){
   const opening=[[480,555],[800,555],[800,875],[480,875]];
   const hole=z=>opening.map(([u,v])=>project([X*(2*u/1280-1),Y*(1-2*v/1430),z]));
   const lip=hole(Z),floor=hole(-Z);
   g.save();path(lip);g.clip();
   poly(lip,'#455564');
   stamp(floor,4,'#0c1b2c33',1,[480,555,320,320]);
   const frontWalls=[a,-b,-a,b];
   frontWalls.forEach((n,i)=>{
    if(n<=0)return;
    const j=(i+1)%4;
    const quad=[lip[i],lip[j],floor[j],floor[i]];
    const fill=g.createLinearGradient(...lip[i],...floor[i]);
    fill.addColorStop(0,i%2?'#9b9fa0':'#d0d1d0');fill.addColorStop(.46,i%2?'#6f777f':'#9ca4aa');fill.addColorStop(1,'#404d5b');
    poly(quad,fill,'#31445380');
    g.save();path(quad);g.clip();
    for(let k=1;k<9;k++){
     const t=k/9;
     const edge=m=>[0,1].map(d=>lip[m][d]*(1-t)+floor[m][d]*t);
     g.beginPath();g.moveTo(...edge(i));g.lineTo(...edge(j));g.strokeStyle='#2e3d4822';g.stroke()
    }
    g.restore()
   });
   g.restore();poly(lip,null,'#dfe7e9',1.2)
  }
  this.change()
 }
 locate(rec){
  if(this.cloud)return rec.xyz?this.cloud.project(rec.xyz):[0,0,false];
  if(!rec.uv||!this.walls||this.dots[rec.face]<.09)return [0,0,false];
  const [o,r,,b]=this.walls[rec.face],[u,v]=rec.uv;
  return [0,1].map(k=>o[k]+u*(r[k]-o[k])+v*(b[k]-o[k])).concat(true)
 }
 uvAt(face,x,y){
  if(!this.walls||this.dots[face]<.08)return null;
  const [o,r,,b]=this.walls[face],dx=x-o[0],dy=y-o[1],a=r[0]-o[0],c=r[1]-o[1],e=b[0]-o[0],f=b[1]-o[1],det=a*f-c*e;
  const u=(dx*f-dy*e)/det,v=(dy*a-dx*c)/det;
  return u>=0&&v>=0&&u<=1&&v<=1?[u,v]:null
 }
}
