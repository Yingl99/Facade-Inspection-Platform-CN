(() => {
'use strict';
const $=id=>document.getElementById(id), all=(selector,root=document)=>[...root.querySelectorAll(selector)];
const esc=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const paths={
 scan:'M3 8V4a1 1 0 011-1h4M16 3h4a1 1 0 011 1v4M21 16v4a1 1 0 01-1 1h-4M8 21H4a1 1 0 01-1-1v-4M15.7 15.7l3 3M16 11a5 5 0 11-10 0 5 5 0 0110 0Z',
 build:'M2 21h20M4 21V5l10-3v19M14 8h6v13M8 7h2M8 11h2M8 15h2M17 12h.4M17 16h.4',
 grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
 play:'M6 3 21 12 6 21Z',pause:'M6 4h4v16H6ZM14 4h4v16h-4Z',
 layers:'m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 full:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
 more:'M5 12h.1M12 12h.1M19 12h.1',
 list:'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
 camera:'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 11-8 0 4 4 0 018 0Z',
 cube:'M3 7 12 2 21 7 21 17 12 22 3 17ZM3 7l9 5 9-5M12 12v10M8 4.3l9 5',
 up:'M12 16V3M6 9l6-6 6 6M3 15v6h18v-6',down:'M12 3v13M6 10l6 6 6-6M3 15v6h18v-6',
 info:'M12 11v6M12 7v.3M22 12a10 10 0 11-20 0 10 10 0 0120 0Z',
 chev:'m6 9 6 6 6-6',left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',
 expand:'M14 4h6v6M20 4l-7 7M4 14v6h6M11 13l-7 7',
 focus:'M20 12a8 8 0 11-16 0 8 8 0 0116 0ZM12 1v6M12 17v6M1 12h6M17 12h6M12 12h.1',
 pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1116 0ZM15 10a3 3 0 11-6 0 3 3 0 016 0Z',
 plus:'M4 12h16M12 4v16',minus:'M4 12h16',x:'m5 5 14 14M19 5 5 19',
 line:'m5 7 10-4 5 13-12 5ZM3 6h3v3H3ZM14 2h3v3h-3ZM18 15h3v3h-3ZM7 19h3v3H7Z',
 rotate:'M20 9a8 8 0 1 0-1 9M20 3v6h-6',
 check:'m4 12 5 5 11-11'
};
const icon=name=>`<svg class="ico" viewBox="0 0 24 24" fill="${['play','pause'].includes(name)?'currentColor':'none'}" stroke="currentColor" stroke-width="${name==='more'?4:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
all('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
const faces=['南立面','东立面','北立面','西立面','屋面'],status=['待复核','已核对','已排除'];
const G=ParkDemo.gallery,root=$('stage'),box=$('pop'),files=new Map(),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const src=i=>files.get(i)||parkPhoto(i);
const date=i=>G[i][1];
let records=ParkDemoStore.read(),cur=records[0],shot=0,mode='inspect',side=-1,filter=-1,shown=true,outline=true,timer=null,tipTimer,cleanup,registration=null;
const selected=()=>records.filter(r=>filter===-1||r.face===filter||filter===5&&r.face!==4);
const same=(a,b)=>a?.length===4&&b?.length===4&&a.every((n,k)=>n===b[k]);
function photo(r=cur,j=shot){
 const p=r.photos[j];return {...p,trace:ParkDemoGeo.traceFor(r,p)};
}
const air=f=>parkPhoto(BLD.views[f].i),plane=f=>parkTexture(f);
function tip(text){
 clearTimeout(tipTimer);$('toast').textContent=text;$('toast').hidden=false;
 tipTimer=setTimeout(()=>$('toast').hidden=true,3700)
}
function save(){
 if(!ParkDemoStore.save(records)){tip('未能写入浏览器，请从更多工具备份数据。');return false}
 return true
}
function dialog(title,inside,kind='',extra=''){
 stop();box.className=kind;
 box.innerHTML=`<div class="dlghead"><h2>${esc(title)}</h2>${extra}<button class="dismiss" aria-label="关闭">${icon('x')}</button></div>${inside}`;
 box.querySelector('.dismiss').onclick=()=>box.close();
 box.showModal();box.scrollTop=0
}
box.addEventListener('close',()=>{cleanup?.();cleanup=null;box.replaceChildren()});
box.onclick=e=>{
 if(e.target!==box)return;
 const b=box.getBoundingClientRect();
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)box.close()
};
const model=new ParkDemoModel($('building'),frame);
const view=new EvidenceView($('closeup'),z=>$('photoTools').querySelector('output').textContent=z+'%');
function getRegistration(r){
 const s=r.registration;
 if(!s||s.face!==r.face)return null;
 const j=r.photos.findIndex(t=>t.i===s.i&&same(t.box,s.box));if(j<0)return null;
 const p=photo(r,j);
 try{
   const pts=ParkDemoGeo.project(s.from,s.to,p.trace?.points||ParkDemoGeo.rect(p.box));
   return {points:pts,line:p.trace?.kind==='line'}
 }catch{return null}
}
function frame(){
 $('needle').setAttribute('transform','rotate('+model.yaw*180/Math.PI+' 30 30)');
 const visible=shown&&mode==='inspect';
 const projected=visible&&registration&&model.locate(cur)[2]
   ?registration.points.map(uv=>model.locate({uv,face:cur.face}).slice(0,2)):null;
 const width=$('building').clientWidth,height=$('building').clientHeight;
 $('markers').hidden=!visible;
 if(visible)for(const el of $('markers').children){
   const r=records[+el.dataset.index];
   let [x,y,seen]=r.uv?model.locate(r):[0,0,false];
   if(projected&&r===cur){
     // 保持标签在轮廓上方，避免遮住实拍线痕。
     const top=projected.reduce((a,b)=>a[1]<b[1]?a:b);
     x=top[0];y=top[1]-4;
   }
   el.hidden=!seen||x<0||y<0||x>width||y>height;
   if(seen){el.style.left=x+'px';el.style.top=y+'px'}
 }
 const path=$('patch').firstElementChild;
 if(projected){
   path.setAttribute('d','M'+projected.join('L')+(registration.line?'':'Z'));path.style.fill=registration.line?'none':''
 }else path.removeAttribute('d')
}
function markers(){
 registration=cur?getRegistration(cur):null;
 $('markers').replaceChildren();
 for(const r of selected()){
   const b=document.createElement('button');
   b.className='pin '+(r===cur?'current ':'')+(registration&&r===cur?'aligned ':'')+['','reviewed','excluded'][r.status];b.dataset.index=records.indexOf(r);
   b.textContent=r===cur?r.id:parseInt(r.id.slice(1),10);b.title=r.id+' · '+r.title;
   b.setAttribute('aria-label',b.title);b.hidden=true;b.onclick=()=>choose(r);
   $('markers').append(b)
 }
 model.request();
}
function outlineSvg(p){
 const path=p.trace?.points||ParkDemoGeo.rect(p.box);
 return `<path class="trace" d="M${path.map(([x,y])=>[x*1024,y*768]).join('L')}${p.trace?.kind==='line'?'':'Z'}" style="fill:${p.trace?.kind==='line'?'none':'#fa59121a'}"/>`
}
function crop(r,small=false){
 const p=photo(r,0),[x,y,w,h]=p.box,url=src(p.i,true),aspect=small?1:1.72;
 let width=Math.min(1024,768*aspect,Math.max(w*1024,h*768*aspect)*(small?1.06:1.35)),height=width/aspect;
 const l=clamp((x+w/2)*1024-width/2,0,1024-width),t=clamp((y+h/2)*768-height/2,0,768-height);
 return `<svg class="${small?'thumb':''}" viewBox="${[l,t,width,height].join(' ')}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${url?'<image href="'+esc(url)+'" width="1024" height="768"/>'+outlineSvg(p):''}</svg>`
}
function fold(open){
 $('drawer').hidden=!open;root.classList.toggle('open',open);$('fold').setAttribute('aria-expanded',open);
 model.request()
}
function list(){
 const current=selected(),items=$('items'),y=items.scrollTop;
 $('count').textContent=current.length;
 $('filter').innerHTML=[-1,5,0,1,2,3,4].map(f=>{
 const n=records.filter(r=>f<0||r.face===f||f===5&&r.face!==4).length;
 return `<option value="${f}" ${f===filter?'selected':''} ${!n?'disabled':''}>${f===-1?'全部楼栋与部位':(f===5?'仅看外墙':(f===4?'仅看屋面':faces[f]))+'　'+n+' 处'}</option>`}).join('');
 items.innerHTML=current.map(r=>`<button aria-pressed="${r===cur}" title="${esc(r.id+' '+r.title)}">${crop(r,true)}<div><strong>${esc(r.title)}</strong><small><b>${r.id}</b>${faces[r.face]} · ${r.photos.length} 张</small></div></button>`).join('');
 all('button',items).forEach((b,i)=>b.onclick=()=>choose(current[i]));
 items.scrollTop=y;
 const active=items.querySelector('[aria-pressed=true]');
 if(active&&!$('drawer').hidden){
   const a=active.getBoundingClientRect(),b=items.getBoundingClientRect();
   if(a.bottom>b.bottom)items.scrollTop+=a.bottom-b.bottom;
   if(a.top<b.top)items.scrollTop-=b.top-a.top
 }
}
function orientation(n){
 side=n;
 $('orient').innerHTML=['全楼','南面','东面','北面','西面','屋面'].map((t,i)=>`<button class="${i===n+1?'on':''}" aria-pressed="${i===n+1}">${t}</button>`).join('');
 all('button',$('orient')).forEach((b,i)=>b.onclick=()=>{
   stop();if(i===0)return home();
   const f=i-1;
   if(filter>=0&&filter!==f&&!(filter===5&&f!==4))filter=-1;
   const r=cur.face===f?cur:records.find(r=>r.face===f);
   if(r)choose(r,'face');else{orientation(f);model.face(f);list();markers()}
 })
}
function home(){
 stop();filter=-1;orientation(-1);model.home();list();markers();
 if(mode==='compare')compare(-1);
}
function choose(r,where='focus',automatic=false){
 if(!r)return;
 if(!automatic)stop();
 cur=r;shot=0;shown=true;outline=true;
 $('pins').setAttribute('aria-pressed','true');
 if(!selected().includes(r))filter=-1;
 if(innerWidth<1220)fold(false);
 orientation(where==='home'?-1:r.face);
 if(where==='home')model.home();else if(where==='face')model.face(r.face);else model.focus(r);
 list();markers();details();
}
function step(n,auto=false){
 const rr=selected();
 choose(rr[(rr.indexOf(cur)+n+rr.length)%rr.length],'focus',auto)
}
function wireBar(el,v,local){
 const keys=[['line','轮廓'],['rotate','旋转 90°'],['minus','缩小照片'],['plus','放大照片'],['full','查看整张原片'],['focus','放大标注区域']];
 el.innerHTML=keys.map(([k,t],i)=>`${i===3?'<output>—</output>':''}<button title="${t}" aria-label="${t}">${icon(k)}${i<2?t:''}</button>`).join('');
 const buttons=all('button',el);let on=local?true:outline;
 const toggle=()=>{buttons[0].classList.toggle('on',on);buttons[0].setAttribute('aria-pressed',on);v.outline(on)};
 toggle();
 const ops=[()=>{on=!on;if(!local)outline=on;toggle()},()=>v.rotate(),()=>v.zoom(.8),()=>v.zoom(1.25),()=>v.fit(),()=>v.detail()];
 buttons.forEach((b,i)=>b.onclick=()=>{stop();ops[i]()})
}
function aerial(el,full=false){
 const f=cur.face, fn=ParkDemoGeo.air[f],corners=ParkDemoGeo.rect([0,0,1,1]).map(fn),pos=cur.uv?fn(cur.uv):fn([.5,.5]);
 const mid=fn([.5,.48]).map((u,k)=>u*.63+pos[k]*.37),a=f===4?975:885;
 const l=clamp(mid[0]-a/2,0,1600-a),t=clamp(mid[1]-a*.27,0,1200-a*.54);
 el.setAttribute('viewBox',full?'0 0 1600 1200':[l,t,a,a*.54].join(' '));
 el.innerHTML=`<image href="${air(f)}" width="1600" height="1200"/><polygon points="${corners.join(' ')}" fill="#ff8c3613" stroke="#ffce87" stroke-width="2.5" stroke-dasharray="10 7"/>${!cur.uv?'':'<g transform="translate('+pos.join(' ')+')"><circle r="26" fill="#ff671530" stroke="#ff651b" stroke-width="3"/><circle r="10" fill="#fa5810" stroke="white" stroke-width="4"/></g>'}`
}
function details(){
 const r=cur,p=photo(),meta=G[p.i],label=p.trace?(p.trace.kind==='line'?'人工描线':'人工描边'):'人工框选';
 $('tabs').innerHTML=r.photos.map((_,j)=>`<button class="${shot===j?'on':''}" aria-pressed="${shot===j}">${j?'复核视图 '+j:'主视图'}</button>`).join('');
 all('button',$('tabs')).forEach((b,j)=>b.onclick=()=>{stop();shot=j;details()});
 $('prev').disabled=$('next').disabled=selected().length<=1;
 $('filename').innerHTML=icon('camera')+esc(meta[0].slice(-10))+' · '+esc(date(p.i));
 $('filename').title=meta[0];
 $('sourceLabel').textContent='标注局部 · '+label;
 aerial($('aerial'));
 wireBar($('photoTools'),view,false);view.set(src(p.i),p);view.outline(outline);
 const w=Math.round(4032*p.box[2]),h=Math.round(3024*p.box[3]);
 const msg=r.remark?'复核备注　'+r.remark:r.note;
 $('facts').innerHTML=`<div class="statusrow"><h2><b>${r.id}</b>${esc(r.title)}</h2><span class="state s${r.status}">${status[r.status]}</span></div>
 <div class="sub between"><span>示例园区 · ${BLD.label} · ${faces[r.face]}</span><button class="link" id="original">查看原片 ${icon('expand')}</button></div>
 <div class="metrics"><div>关联航片<strong>${r.photos.length} <small>张</small></strong></div><div>标注框宽<strong>${w} <small>px</small></strong></div><div>标注框高<strong>${h} <small>px</small></strong></div></div>
 <p class="desc">${esc(msg||'暂无观察说明')}</p>
 <div class="actions"><button class="link" id="pairup">${icon('focus')}${registration?'已对点 · 校对':'四点对照'}</button><button class="border" id="archive">记录详情</button><button class="blue" id="review">${icon('check')}复核处理</button></div>`;
 $('facts').parentElement.scrollTop=0;
 $('original').onclick=()=>openPhoto('fit');$('review').onclick=review;$('archive').onclick=recordInfo;$('pairup').onclick=register;
}

function openPhoto(mode){
 const p=photo();dialog(cur.id+' · '+G[p.i][0],'<div class="bigpic"><canvas id="large" aria-label="高清航片"></canvas></div><div class="bar" id="tools2"></div>','viewer');
 const big=new EvidenceView($('large'),z=>$('tools2').querySelector('output').textContent=z+'%');
 wireBar($('tools2'),big,true);big.set(src(p.i),p,mode);cleanup=()=>big.destroy()
}
function recordInfo(){
 const r=cur,p=photo(),m=G[p.i];
 dialog('记录详情 · '+r.id,`<div class="dlgbody"><p><b>${esc(r.title)} · ${faces[r.face]}</b><br>${esc(r.note)}</p>
 <p>示例分组　${esc(date(p.i))}<br>配对文件名　${esc(m[0])}<br>演示网格　4032 × 3024 px</p>
 <p>定位方式　${registration?'人工四点投影，来自 '+esc(G[r.registration.i][0]):r.uv?'简模示意点':'尚未定位'}<br>点云坐标　${r.xyz?r.xyz.map(x=>x.toFixed(3)).join('，')+'（文件原单位）':'未绑定'}<br>量测状态　尚未核实尺度和配准精度</p>
 <p>复核结果　${status[r.status]}<br>${esc(r.remark||'暂无复核备注')}</p>
 <div class="actions"><button class="blue" id="editRec">编辑记录与位置 ${icon('right')}</button></div></div>`)
}
function review(){
 dialog('复核处理 · '+cur.id,`<div class="dlgbody"><p>${faces[cur.face]} · ${esc(cur.title)}</p><label>复核状态<select id="state">${status.map((s,i)=>'<option value="'+i+'" '+(cur.status===i?'selected':'')+'>'+s+'</option>').join('')}</select></label><label>复核备注<textarea rows="4" id="memo" maxlength="360" placeholder="记录可见现象和需要现场核对的位置">${esc(cur.remark)}</textarea></label><div class="actions"><button id="save" class="blue">保存复核结果</button></div></div>`);
 $('save').onclick=()=>{cur.status=+$('state').value;cur.remark=$('memo').value.trim();box.close();if(save())tip('复核结果已保存在此浏览器');list();markers();details()}
}
function register(){
 const r=cur,p=photo(),f=r.face,target=src(p.i);
 if(!target)return tip('请先从影像图库连接照片文件夹');
 const previous=r.registration;
 const match=previous&&previous.i===p.i&&previous.face===f&&same(previous.box,p.box);
 const points=match?[previous.from.slice(),previous.to.slice()]:[[],[]];
 const dims=[[1024,768],BLD.views[f].pixels||(f===4?[1280,1430]:[f%2?1320:1200,660])];
 dialog('四点对照 · '+r.id+' · '+faces[f],`<div class="reg"><p>先在原片上沿顺时针选取同一平面的 4 个角点，再按相同顺序点击贴图中的对应点。尽量围住标注。缺少共同特征时请保留示意点。</p><div class="two">${['原片','立面或屋面贴图'].map((t,i)=>`<div><h3>${i+1}. ${t} <b id="nr${i}"></b></h3><svg id="plane${i}" viewBox="0 0 ${dims[i].join(' ')}"><image width="${dims[i][0]}" height="${dims[i][1]}" href="${esc(i?plane(f):target)}"/>${i?'':outlineSvg(p)}<g/></svg></div>`).join('')}</div>
 <p class="sub" id="alignHint"></p><div class="actions"><button class="border" id="undo">撤销选点</button><button id="resetPoints">重选</button><button id="eraseReg" ${previous?'':'hidden'}>移除投影</button><button id="applyReg" class="blue" disabled>保存投影</button></div></div>`,'register');
 const render=()=>{
   let preview='',ok=false,msg='橙色标注仅用于位置复核。平面贴图不能提供实际面积。';
   if(points[1].length===4){
     try{
       const [w,h]=dims[1],fn=a=>ParkDemoGeo.project(...points,a);
       const part=fn(p.trace?.points||ParkDemoGeo.rect(p.box));
       preview=`<path d="M${part.map(([u,v])=>[u*w,v*h]).join('L')}${p.trace?.kind==='line'?'':'Z'}" fill="none" stroke="#ff4e00" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
       ok=true;msg='请核对橙色投影是否落在正确部位。保存将更新本条记录的投影和示意点。'
     }catch(e){msg=e.message}
   }
   points.forEach((set,i)=>{
     const [w,h]=dims[i],xy=set.map(([u,v])=>[u*w,v*h]);
     $('nr'+i).textContent=set.length+' / 4';
     $('plane'+i).querySelector('g').innerHTML=(i?preview:'')+`<polyline points="${xy.join(' ')}" fill="none" stroke="#2465ff" stroke-width="3"/>`+xy.map(([x,y],n)=>`<circle cx="${x}" cy="${y}" r="17" fill="#234cb7" stroke="white" stroke-width="3"/><text x="${x}" y="${y+7}" text-anchor="middle" font-size="22" font-weight="700" fill="white">${n+1}</text>`).join('')
   });
   $('alignHint').textContent=msg;$('applyReg').disabled=!ok;$('undo').disabled=!points[0].length;
 };
 dims.forEach(([w,h],i)=>$('plane'+i).onclick=e=>{
   if(i===1&&points[0].length!==4){$('alignHint').textContent='请先在原片上选完 4 个点。';return}
   if(points[i].length>=4)return;
   const pos=new DOMPoint(e.clientX,e.clientY).matrixTransform($('plane'+i).getScreenCTM().inverse());
   if(pos.x<0||pos.y<0||pos.x>w||pos.y>h)return;
   points[i].push([pos.x/w,pos.y/h]);render()
 });
 $('undo').onclick=()=>{points[points[1].length?1:0].pop();render()};
 $('resetPoints').onclick=()=>{points[0]=[];points[1]=[];render()};
 $('applyReg').onclick=()=>{
   const [x,y,w,h]=p.box,uv=ParkDemoGeo.map(...points)([x+w/2,y+h/2]);
   if(uv.some(n=>!Number.isFinite(n)||n<0||n>1)){$('alignHint').textContent='标注框中心超出了贴图，请重新核对对应点';return}
   r.registration={i:p.i,face:f,box:p.box.slice(),from:points[0],to:points[1]};r.uv=uv;
   box.close();save();choose(r)
 };
 $('eraseReg').onclick=()=>{delete r.registration;box.close();save();choose(r);tip('已移除轮廓投影，保留最后的示意点')};
 render()
}
function gallery(){
 const roof=records.filter(r=>r.face===4).length,images=new Set(records.flatMap(r=>r.photos.map(p=>p.i)));
 dialog('航片病害复核总览',`<div class="grid"><div class="stats">${BLD.label} · 巡检记录<strong>${records.length} <small>处</small></strong><b>墙面 ${records.length-roof}　 /　屋面 ${roof}</b><p>${images.size} 张关联航片　·　${records.filter(r=>!r.status).length} 处待复核<br>示例园区</p></div>
 ${records.map((r,i)=>`<button class="card" data-card="${i}"><div class="crop">${crop(r)}<span class="overlay">${r.id}　${faces[r.face]}</span></div><div class="between"><strong>${esc(r.title)}</strong><span class="state s${r.status}">${status[r.status]}</span></div><p class="sub">${esc(G[r.photos[0].i][0])} · ${r.photos.length} 张</p></button>`).join('')}</div>`,'gallery',`<button id="toggle" class="border" aria-pressed="true">${icon('line')}轮廓</button><button class="blue" id="return">返回三维</button>`);
 $('return').onclick=()=>box.close();
 $('toggle').onclick=()=>{const hidden=box.querySelector('.grid').classList.toggle('noLines');$('toggle').setAttribute('aria-pressed',!hidden);$('toggle').style.opacity=hidden?.6:1};
 all('[data-card]',box).forEach(b=>b.onclick=()=>{box.close();setMode('inspect');filter=-1;choose(records[+b.dataset.card])})
}
function setMode(next){
 stop();mode=next;const yes=mode==='inspect';
 $('evidence').hidden=!yes;$('comparePanel').hidden=yes;root.classList.toggle('open',yes&&!$('drawer').hidden);
 for(const id of ['panel','legend','orient','focus','pins'])$(id).hidden=!yes;
 for(const id of ['compare','inspect']){
   $(id).classList.toggle('on',id===mode);$(id).setAttribute('aria-pressed',id===mode)
 }
 model.request()
}
function compare(f){
 setMode('compare');side=f;
 if(f<0)model.home();else model.face(f);
 const id=f<0?0:f;
 $('angles').innerHTML=['主体','屋顶','南面','北面','西面','东面'].map((t,j)=>{
   const k=[-1,4,0,2,3,1][j];return `<button class="${k===f?'on':''}" data-angle="${k}">${t}</button>`
 }).join('');
 all('[data-angle]').forEach(b=>b.onclick=()=>compare(+b.dataset.angle));
 const links=f<0?[[air(0),'南侧航拍'],[air(2),'北侧航拍']]:[[air(id),f===4?'屋面俯拍':'斜拍全景'],[plane(id),faces[id]+' · 校正贴图']];
 $('pair').innerHTML=links.map(([url,t])=>`<button><img src="${url}" alt="${t}"><span class="photoCaption">${t}</span></button>`).join('');
 all('button',$('pair')).forEach((b,j)=>b.onclick=()=>dialog(links[j][1],'<div class="bigpic"><img src="'+links[j][0]+'" alt="楼栋航拍"></div>','viewer'));
 const rr=records.filter(r=>f<0||r.face===f);
 $('compareText').innerHTML=`<div class="between"><b>${f<0?'整栋建筑':faces[f]} · ${rr.length} 处记录</b><button class="link" id="inspectSide">${rr.length?'病害检查':'图库标注'} ${icon('right')}</button></div><p class="sub">${esc(BLD.note)}</p><div class="row">${rr.map(r=>'<button>'+r.id+'</button>').join('')}</div>`;
 const jump=r=>{setMode('inspect');filter=f;choose(r)};
 $('inspectSide').onclick=()=>rr.length?jump(rr.includes(cur)?cur:rr[0]):openGallery(f);
 all('button',$('compareText').querySelector('.row')).forEach((b,i)=>b.onclick=()=>jump(rr[i]))
}
function stop(){
 if(timer!==null)clearInterval(timer);
 timer=null;$('tour').classList.remove('running');$('tour').innerHTML=icon('play')+'自动巡览';$('playing').hidden=true
}
function tour(){
 if(timer!==null)return stop();
 if(!records.length){
   let f=0;
   const tick=()=>{const n=f++%5;model.face(n);
     all('[data-angle]').forEach(b=>b.classList.toggle('on',+b.dataset.angle===n));
     $('playing').querySelector('span').textContent=BLD.label+' · '+faces[n];
     side=n; const links=[air(n),plane(n)];
     all('button',$('pair')).forEach((b,j)=>{b.querySelector('img').src=links[j];b.querySelector('span').textContent=j?'校正贴图':'航拍全景';b.onclick=()=>dialog(faces[n],'<div class="bigpic"><img src="'+links[j]+'"></div>','viewer')});
     $('inspectSide').onclick=()=>openGallery(n);
     $('compareText').querySelector('b').textContent=faces[n]+' · 0 处记录';
   };
   compare(0);tick();$('playing').hidden=false;$('tour').classList.add('running');$('tour').innerHTML=icon('pause')+'停止巡览';
   timer=setInterval(()=>{if(!document.hidden)tick()},5000);return;
 }
 setMode('inspect');filter=-1;fold(false);
 function tick(next){
   if(next)step(1,true);else choose(cur,'focus',true);
   $('playing').querySelector('span').textContent=cur.id+'　'+faces[cur.face]+'　'+(records.indexOf(cur)+1)+' / '+records.length
 }
 tick(false);$('playing').hidden=false;$('tour').classList.add('running');$('tour').innerHTML=icon('pause')+'停止巡览';
 timer=setInterval(()=>{if(!document.hidden)tick(true)},6000)
}

function menu(on){$('tools').hidden=!on;$('more').setAttribute('aria-expanded',on)}
$('more').onclick=()=>{stop();menu($('tools').hidden)};
document.addEventListener('click',e=>{
 if(!e.target.closest('#more'))menu(false)
});
$('backup').onclick=()=>{if(!ParkDemoStore.backup(records))tip('无法生成备份，请检查数据')};
$('restore').onclick=()=>$('infile').click();
$('infile').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
   const data=await ParkDemoStore.load(file);
   dialog('恢复巡检数据',`<div class="dlgbody"><p>备份中有 ${data.length} 条 ${BLD.label}记录。恢复会替换本浏览器的 ${records.length} 条记录，不会更改原始照片。</p><div class="actions"><button id="keep" class="border">先备份当前数据</button><button id="replace" class="blue">确认恢复</button></div></div>`);
   $('keep').onclick=()=>ParkDemoStore.backup(records);
   $('replace').onclick=()=>{
     if(!ParkDemoStore.save(data)){box.close();return tip('浏览器无法保存恢复数据，已保留原内容')}
     records=data;cur=records[0];box.close();filter=-1;if(cur){setMode('inspect');choose(cur,'home')}else compare(-1);tip('已恢复 '+records.length+' 条记录')
   }
 }catch(err){tip(err.message)}
};
$('about').onclick=()=>dialog('示例园区 · '+BLD.label,`<div class="dlgbody"><p>演示数据。${esc(BLD.note)} 本楼收录 ${PARK.count[BLD.id]} 张，影像图库可连接其余原片。</p><p>拖动模型旋转，滚轮缩放，按住 Shift 拖动平移。点击编号查看相应部位，方向键切换记录，双击照片放大。</p><p>模型由四面墙和屋顶贴图构成。示意点、手描线、四点对照和原图框仅供目视复核。像素宽高表示原图选框尺寸，无法据此确定病害实际面积或裂缝宽度。</p><p>记录保存在当前浏览器，可在更多工具中备份。请勿将示例当作现场记录。</p></div>`);
$('fold').onclick=()=>fold($('drawer').hidden);
$('filter').onchange=e=>{filter=+e.target.value;const rr=selected();choose(rr.includes(cur)?cur:rr[0]);fold(true)};
$('inspect').onclick=()=>{
 if(!cur)return openGallery(side);
 if(mode==='inspect')return stop();
 const candidates=records.filter(r=>r.face===side);
 filter=candidates.length?side:-1;
 setMode('inspect');choose(candidates.includes(cur)?cur:(candidates[0]||cur),side<0?'home':'focus')
};
$('compare').onclick=()=>compare(-1);$('summary').onclick=()=>cur?gallery():table();
$('tour').onclick=tour;$('stop').onclick=stop;
$('home').onclick=$('back').onclick=home;
$('focus').onclick=()=>choose(cur);
$('pins').onclick=()=>{stop();shown=!shown;$('pins').setAttribute('aria-pressed',shown);model.request()};
$('in').onclick=()=>{stop();model.zoom(1.25)};$('out').onclick=()=>{stop();model.zoom(.8)};
$('building').addEventListener('pointerdown',stop);
$('building').addEventListener('wheel',stop,{passive:true});
$('closeup').addEventListener('pointerdown',stop);
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('locator').onclick=()=>{
 dialog(cur.id+' · '+faces[cur.face]+'定位示意','<div class="bigpic"><svg id="largeAir"></svg></div>','viewer');aerial($('largeAir'),true)
};
$('enlarge').onclick=()=>openPhoto('detail');
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{tip('浏览器未允许全屏，可使用 F11')}};
document.addEventListener('fullscreenchange',()=>{
 const s=document.fullscreenElement?'退出全屏':'全屏展示';$('full').title=s;$('full').setAttribute('aria-label',s)
});
document.addEventListener('keydown',e=>{
 if(box.open||e.altKey||e.ctrlKey||e.metaKey||e.target.matches('select,input,textarea'))return;
 if(e.key==='Escape'){stop();menu(false)}
 if(mode==='inspect'&&['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}
});
const wide=matchMedia('(min-width:1220px)');
wide.addEventListener('change',()=>{if(!timer)fold(wide.matches)});
fold(wide.matches);
const initial=records.find(r=>r.id===new URLSearchParams(location.search).get('id'));
if(cur)choose(initial||cur,initial?'focus':'home');else compare(-1);
function send(m){
 if(parent!==window)parent.postMessage({...m,building:BLD.id},location.protocol==='file:'?'*':location.origin);
 else location.assign('../index.html#'+(m.type==='home'?'':m.next||BLD.id))
}
const sw=$('switchB');
for(const b of Object.values(PARK.buildings))sw.add(new Option(b.label,b.id,false,b.id===BLD.id));
sw.onchange=()=>send({type:'switch',next:sw.value});
$('parkHome').onclick=()=>send({type:'home'});
function openGallery(f=-1){stop();if(box.open)box.close();send({type:'gallery',face:f})}
$('library').onclick=()=>openGallery();
function table(){
 dialog(BLD.label+' · 巡检台账',`<div class="dlgbody"><p>共 ${records.length} 条记录，${records.filter(r=>r.status===0).length} 条待复核。</p>${records.map((r,k)=>'<button class="ledgerRow" data-k="'+k+'"><span>'+r.id+' · '+faces[r.face]+'</span><b>'+esc(r.title)+'</b><small>'+status[r.status]+'</small></button>').join('')}<div class="actions"><button id="csv" class="border" ${records.length?'':'disabled'}>导出 CSV</button><button id="moreRec" class="blue">从图库新增</button></div></div>`);
 all('[data-k]',box).forEach(b=>b.onclick=()=>{box.close();setMode('inspect');filter=-1;choose(records[+b.dataset.k])});
 $('moreRec').onclick=()=>openGallery();
 $('csv').onclick=()=>{
    const rows=[['楼栋','编号','部位','线索','状态','说明','复核备注','照片路径','图框左px','图框上px','图框宽px','图框高px']];
    for(const r of records)for(const p of r.photos)rows.push([BLD.label,r.id,faces[r.face],r.title,status[r.status],r.note,r.remark,G[p.i][1]+'/'+G[p.i][0],...p.box.map((v,j)=>Math.round(v*(j%2?3024:4032)))]);
    const cell=v=>{const t=String(v??'');return '"'+(/^\s*[=+\-@]/.test(t)?"'":"")+t.replaceAll('"','""')+'"'};
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    a.download=BLD.label+'_巡检台账.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),8000)
 }
}
$('ledger').onclick=table;
function editRec(r){
 stop();if(box.open)box.close();
 const i=r.photos[0].i;
 if(!src(i)){tip('请在影像图库中连接原片目录。');return}
 editParkRecord({building:BLD.label,record:JSON.parse(JSON.stringify(r)),src:src(i),name:G[i][0],plane,commit:data=>{
   const next=records.includes(r)?records.map(q=>q===r?data:q):records.concat([data]);
   if(!ParkDemoStore.valid(next)){alert('请检查标题、标注区域和记录内容。');return false}
   if(!ParkDemoStore.save(next)){alert('浏览器无法写入记录，请检查本地存储权限和剩余空间。');return false}
   records=next;filter=-1;setMode('inspect');choose(data);tip('已保存至 '+BLD.label+' · '+data.id);return true
 }})
}
box.addEventListener('click',e=>{if(e.target.closest('#editRec'))editRec(cur)});
const put=(i,file)=>{
 if(!Number.isInteger(i)||!(file instanceof File)||file.name.toLowerCase()!==G[i]?.[0].toLowerCase())return;
 if(files.has(i))URL.revokeObjectURL(files.get(i));files.set(i,URL.createObjectURL(file))
};
window.addEventListener('message',e=>{
 if(window===parent||e.source!==parent||(location.protocol!=='file:'&&location.origin!==e.origin))return;
 const msg=e.data;
 if(!msg||msg.building!==BLD.id)return;
 if(msg.type==='files'){
   for(const [i,f] of msg.items)put(i,f);
   if(cur&&mode==='inspect'){list();details()}
 }
 if(msg.type==='new'){
   const i=msg.i;if(!Number.isInteger(i)||!G[i])return;
   if(msg.file)put(i,msg.file);
   const k=Math.max(0,...records.map(r=>+r.id.slice(1)))+1;
   const f=G[i][2]<5?G[i][2]:side>=0?side:0;
   editRec({id:'D'+String(k).padStart(3,'0'),title:'',face:f,note:'',status:0,photos:[{i,box:[0,0,1,1]}]})
 }
});
send({type:'ready',indices:[...new Set(records.flatMap(r=>r.photos.map(p=>p.i)))]});

})();
