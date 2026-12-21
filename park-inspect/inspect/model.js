/* 本地贴图简模
 * 东、北、天为坐标正向，长宽高按贴图比例给出，几何单位不代表实测米数。
 * 正交相机把三维平行四边形映射为二维平行四边形，用 Canvas 的仿射变换
 * 做纹理采样。这样双击 file:// 时也能直接使用本地贴图，不依赖 GPU 或服务器。
 */
(() => {
  'use strict';
  const [X,Y,H]=BLD.size.map(m=>10*m), DECK=H;
  const DX = X+3.92, DY = Y+3.95, HALF = Math.PI / 2;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const mix = (a,b,f) => a + (b-a)*f;
  const flat = (x0,y0,x1,y1,z) => [[x0,y1,z],[x1,y1,z],[x1,y0,z],[x0,y0,z]];
  const box = (x0,y0,x1,y1,z0,z1) => {
    const corners = [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
    const sides = corners.map(([x,y], i) => {
      const [xx,yy]=corners[(i+1)%4];
      return [[x,y,z1],[xx,yy,z1],[xx,yy,z0],[x,y,z0]];
    });
    sides.push(flat(x0,y0,x1,y1,z1));
    return sides;
  };
  const walls = box(-X,-Y,X,Y,-H,H);
  walls[4] = flat(-X,-Y,X,Y,DECK);
  const point = (face,u,v) => {
    const [o,r,,b]=walls[face];
    return o.map((n,i) => n + (r[i]-n)*u + (b[i]-n)*v);
  };
  const overhead = () => ({ yaw:.55, pitch:.5, center:[0,0,-1.1], width:(DX*1.72+DY*1.12)*1.07, height:Math.max(27,2*H+.63*DX+DY), style:1 });
  const sky = ['#dae1ea','#afbdcd','#b8c3ce','#e1e5ea','#f6f7f8'];
  const base = ['#eef2f5','#c7d2dc','#c3cdd6','#f1f5f8','#ebeff2'];
  const sep = ['#9eacbb','#7f92a6','#8192a3','#a0b0bd','#c2cad5'];
  window.ParkDemoModel = class ParkDemoModel {
    constructor(canvas, onFrame) {
      this.c = canvas;
      this.g = canvas.getContext('2d');
      this.onFrame = onFrame || (() => {});
      this.frame=0;
      this.panX=this.panY=0;
      this.mult=1;
      this.cam=overhead();
      this.yaw=this.cam.yaw;
      this.pending=null;
      this.dragged=false;
      this.images=BLD.views.map((view,i)=>{
        const image=new Image();
        image.onload=()=>this.request();
        image.src=parkTexture(i);
        return image;
      });
      this.bind();
      this.resize = new ResizeObserver(() => this.request());
      this.resize.observe(canvas);
      this.request();
    }
    home(){ this.go(overhead()); }
    face(f){
      if(!walls[f]) return this.home();
      this.go({yaw:f===4?0:f*HALF,pitch:f===4?HALF:0,center:[0,0,0],
        width:(f%2?Y:X)*2.36,height:(f===4?Y:H)*2.42,style:0});
    }
    focus(rec){
      if(!rec || !walls[rec.face])return this.home();
      if(!rec.uv)return this.face(rec.face);
      const {face:f,uv:[u,v]}=rec;
      const aim=point(f,clamp(u,.22,.78),clamp(v,.28,.72));
      this.go({yaw:f===4?.07:f*HALF+(u>=.5?.15:-.15),
        pitch:f===4?1.43:.12, center:aim, width:13.7,height:8.4,style:0});
    }
    go(dest){
      const start={...this.cam}, diff=dest.yaw-start.yaw;
      dest.yaw=start.yaw+Math.atan2(Math.sin(diff),Math.cos(diff));
      this.pending={start,dest,t0:performance.now(),px:this.panX,py:this.panY,m:this.mult,
        duration:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 570};
      this.request();
    }
    advance(){
      if(!this.pending)return;
      const {start,dest,t0,px,py,m,duration}=this.pending;
      const t=duration?Math.min(1,(performance.now()-t0)/duration):1;
      const a=t*t*(3-2*t);
      for(const k of ['yaw','pitch','width','height','style'])this.cam[k]=mix(start[k],dest[k],a);
      this.cam.center=start.center.map((n,i)=>mix(n,dest.center[i],a));
      this.panX=px*(1-a);this.panY=py*(1-a);this.mult=mix(m,1,a);
      if(t===1)this.pending=null;else this.request();
    }
    zoom(factor,x=this.c.clientWidth/2,y=this.c.clientHeight/2){
      if(!Number.isFinite(factor)||factor<=0)return;
      this.pending=null;
      const z=clamp(this.mult*factor,.42,7.5), ratio=z/this.mult;
      this.panX=this.panX*ratio+(x-this.c.clientWidth/2)*(1-ratio);
      this.panY=this.panY*ratio+(y-this.c.clientHeight/2)*(1-ratio);
      this.mult=z;this.request();
    }
    bind(){
      const c=this.c, pointers=new Map();
      let down;
      c.style.touchAction='none';
      c.addEventListener('contextmenu',e=>e.preventDefault());
      c.addEventListener('pointerdown',e=>{
        pointers.set(e.pointerId,e); c.setPointerCapture(e.pointerId);
        this.dragged=pointers.size>1; down=e;
      });
      c.addEventListener('pointermove',e=>{
        const prev=pointers.get(e.pointerId);
        if(!prev)return;
        if(!this.dragged && Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)<4)return;
        this.dragged=true; this.pending=null;
        const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
        if(pointers.size>1){
          const b=[...pointers.values()].find(q=>q.pointerId!==e.pointerId);
          const dist=p=>Math.hypot(p.clientX-b.clientX,p.clientY-b.clientY);
          this.zoom(dist(e)/Math.max(1,dist(prev)),(prev.offsetX+b.offsetX)/2,(prev.offsetY+b.offsetY)/2);
          this.panX+=dx/2;this.panY+=dy/2;
        }else if((e.buttons&6)||e.shiftKey){
          this.panX+=dx;this.panY+=dy;
        }else{
          this.cam.yaw-=dx*.008;
          this.cam.pitch=clamp(this.cam.pitch+dy*.006,0,HALF);
        }
        pointers.set(e.pointerId,e);this.request();
      });
      for(const k of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(k,e=>pointers.delete(e.pointerId));
      c.addEventListener('wheel',e=>{
        e.preventDefault();
        const n=e.deltaMode?e.deltaY*32:e.deltaY;
        this.zoom(Math.exp(clamp(-n*.0016,-.32,.32)),e.offsetX,e.offsetY);
      },{passive:false});
    }
    request(){
      if(this.frame)return;
      this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw();});
    }
    locate(r){
      if(!r?.uv || !this.proj || !(this.facing[r.face]>.056))return [0,0,false];
      return [...this.proj(point(r.face,...r.uv)),true];
    }
    uvAt(f,x,y){
      if(!this.proj||!(this.facing[f]>.056))return null;
      const [[x0,y0],[x1,y1],,[x3,y3]]=walls[f].map(this.proj);
      const a=x1-x0,b=y1-y0,c=x3-x0,d=y3-y0,det=a*d-b*c;
      const u=((x-x0)*d-(y-y0)*c)/det,v=((y-y0)*a-(x-x0)*b)/det;
      return u>=0&&v>=0&&u<=1&&v<=1?[u,v]:null;
    }
    draw(){
      const c=this.c, g=this.g, w=c.clientWidth, h=c.clientHeight;
      if(!w||!h)return;
      this.advance();
      const d=Math.min(2,window.devicePixelRatio||1);
      if(c.width!==Math.round(w*d))c.width=Math.round(w*d);
      if(c.height!==Math.round(h*d))c.height=Math.round(h*d);
      g.setTransform(d,0,0,d,0,0);
      g.clearRect(0,0,w,h);
      g.imageSmoothingEnabled=true;g.imageSmoothingQuality='medium';
      const {yaw,pitch,center:[ox,oy,oz],width,height,style}=this.cam;
      this.yaw=yaw;
      const a=Math.cos(yaw),b=Math.sin(yaw),p=Math.sin(pitch),q=Math.cos(pitch);
      const s=Math.min(w/width,h/height)*this.mult;
      const cx=w*.5+this.panX,cy=h*.5+this.panY;
      const proj=this.proj=([x,y,z])=>[cx+s*(a*(x-ox)+b*(y-oy)),cy+s*(p*(b*(x-ox)-a*(y-oy))-q*(z-oz))];
      const facing=this.facing=[a*q,b*q,-a*q,-b*q,p];
      const path=quad=>{
        g.beginPath();
        for(let i=0;i<quad.length;i++){
          const [x,y]=proj(quad[i]);
          if(i)g.lineTo(x,y);else g.moveTo(x,y);
        }
        g.closePath();
      };
      const poly=(quad,fill,line=null,weight=1)=>{
        path(quad);
        if(fill){g.fillStyle=fill;g.fill();}
        if(line){g.strokeStyle=line;g.lineWidth=weight;g.stroke();}
      };
      const stamp=(quad,id,cut)=>{
        const img=this.images[id];
        if(!img.naturalWidth){poly(quad,'#c6d2dc');return;}
        const [[x,y],[X1,Y1],,[X2,Y2]]=quad.map(proj);
        g.save();
        g.transform(X1-x,Y1-y,X2-x,Y2-y,x,y);
        if(cut)g.drawImage(img,...cut,0,0,1,1);
        else g.drawImage(img,0,0,1,1);
        g.restore();
      };
      const block=(faces,palette,edge,top=true)=>{
        for(let i=0;i<(top?5:4);i++)if(facing[i]>.0001)poly(faces[i],palette[i],edge,.65);
      };
      const shadow=(quad,alpha,blur,offset=0)=>{
        g.save();
        // 把投影源平移到可见范围之外，只绘制柔和阴影，避免硬边。
        const shift=2*(w+h+s*40)+Math.abs(this.panX);
        g.translate(-shift,0);
        g.shadowColor='rgba(22,42,61,'+alpha+')';g.shadowBlur=blur*d;
        g.shadowOffsetX=shift*d;g.shadowOffsetY=offset*d;
        poly(quad,'#14283a');
        g.restore();
      };
      if(style>.001){
        g.save();g.globalAlpha=style;
        const lower=box(-DX+.09,-DY+.09,DX-.09,DY-.09,-H-.76,-H-.34);
        const upper=box(-DX,-DY,DX,DY,-H-.39,-H);
        const foot=flat(-DX,-DY,DX,DY,-H-.72);
        shadow(foot,.26,s*1.5,s*.8);
        shadow(foot,.22,s*.52,s*.22);
        block(lower,sep,null,false);block(upper,base,'#dce6ed',false);
        if(p>.0001){
            poly(upper[4],'#ccd7de');
            for(let x=-DX+1;x<DX;x+=2)poly(flat(x,-DY,x+.04,DY,-H),'#e2ebf2');
            for(let y=-DY+1;y<DY;y+=2)poly(flat(-DX,y,DX,y+.04,-H),'#e2ebf2');
          poly(upper[4],'rgba(245,250,255,.09)','#fcfdff',1.12);
          g.save();path(upper[4]);g.clip();
          // 东北方向的落影用同一组世界坐标生成，随场地旋转。
          for(let k=0;k<7;k++){
            const dx=1.56+k*.09,dy=.92+k*.07;
            poly([[-X,-Y,-H],[X,-Y,-H],[X+dx,-Y+dy,-H],[X+dx,Y+dy,-H],
                  [-X+dx,Y+dy,-H],[-X,Y,-H]],'rgba(15,36,56,.045)');
          }
          shadow(flat(-X-.04,-Y-.04,X+.04,Y+.04,-H),.55,s*.36);
          g.restore();
        }
        g.restore();
      }
      // 建筑外墙。方向光叠加渐变遮蔽，不修改原图或标注。
      for(let i=0;i<4;i++){
        if(facing[i]<.0001)continue;
        const face=walls[i];
        stamp(face,i);
        const shade=[.015,.16,.125,.055][i]+(1-facing[i])*.045;
        const color=t=>'rgba(16,39,65,'+(shade+t)+')';
        const grad=g.createLinearGradient(...proj(face[0]),...proj(face[3]));
        grad.addColorStop(0,color(.035));grad.addColorStop(.16,color(0));
        grad.addColorStop(.83,color(.02));grad.addColorStop(1,color(.17));
        poly(face,grad,'rgba(97,111,122,.44)',.75);
        const cap=face.map(([x,y,z])=>[x,y,z===H?H:H-.08]);
        poly(cap,i%2?'#abb6c0':'#cdd4dc');
      }
      if(p>.0001){
        // 屋面贴图
        const lip=flat(-X,-Y,X,Y,H);
        g.save();path(lip);g.clip();
        poly(lip,'#606873');
        stamp(walls[4],4);
        poly(lip,null,'#dedede',1);
        g.restore();
      }
      this.onFrame();
    }
  };
})();
