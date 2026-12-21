(()=>{
'use strict';
const $=s=>document.getElementById(s),all=s=>Array.from(document.querySelectorAll(s));
const icons={
 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zm6-2v16m6 2V5',
 camera:'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 11-8 0 4 4 0 018 0Z',
 folder:'M3 6V4h6l2 2h10v14H3zM3 10h18',
 info:'M12 11v6m0-10v.1M22 12a10 10 0 11-20 0 10 10 0 0120 0Z',
 layers:'m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 focus:'M20 12a8 8 0 11-16 0 8 8 0 0116 0ZM12 1v6M12 17v6M1 12h6M17 12h6M12 12h.1',
 plus:'M12 5v14M5 12h14',minus:'M5 12h14',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',close:'m5 5 14 14M5 19 19 5'
};
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" class="ico" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`;
all('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));
const {buildings:B,names,photos:P,count,bundled}=PARK;
const ids=Object.keys(B),faces=['南立面','东立面','北立面','西立面','屋面','航拍 / 其他'];
const isBuilding=id=>ids.includes(id),num=n=>n.toLocaleString('zh-CN');
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const files=new Map(),lookup=new Map(P.map((r,i)=>[r[0].toUpperCase(),i]));
const area=$('map'),map=$('scene'),tags=[];
let active='',frame=null,ready=false,recordFiles=[],pending=null,noticeTimer;
function notice(text){
 clearTimeout(noticeTimer);$('notice').textContent=text;$('notice').hidden=false;
 noticeTimer=setTimeout(()=>$('notice').hidden=true,4100);
}
function highlight(id){all('[data-b]').forEach(e=>e.classList.toggle('active',e.dataset.b===id))}
for(const id of ids){
 const corners=MAP.roofs[id],sum=j=>corners.reduce((s,p)=>s+p[j],0)/4;
 const shape=document.createElementNS('http://www.w3.org/2000/svg','polygon');
 shape.setAttribute('points',corners.join(' '));$('roofs').append(shape);
 const tag=document.createElement('button');tag.className='tag';
 tag.innerHTML=names[id]+icon('right');tag.setAttribute('aria-label','地图进入'+names[id]);
 $('labels').append(tag);tags.push([tag,sum(0),sum(1)]);
 const card=document.createElement('button');card.className='card';
 const b=B[id],url=b.views[0].texture;
 card.innerHTML='<img class="cover" alt="" src="'+url+'"><span><b>'+b.label+'</b><small>'+num(count[id])+' 张 · 合成示例</small></span>'+icon('right');
 $('buildings').append(card);
 for(const el of [tag,card,shape]){
   el.dataset.b=id;el.onpointerenter=()=>highlight(id);el.onpointerleave=()=>highlight('');
   el.onfocus=()=>highlight(id);el.onblur=()=>highlight('');
   el.onclick=()=>navigate(id)
 }
}
$('shared').querySelector('span').textContent=num(P.length-ids.reduce((s,id)=>s+count[id],0))+' 张';
let scale=1,cx=0,cy=0,base=1;
function place(){
 const w=area.clientWidth,h=area.clientHeight;if(!w||!h)return;
 const W=MAP.width*scale,H=MAP.height*scale;
 cx=clamp(cx,Math.min(w-W,(w-W)/2),Math.max(0,(w-W)/2));
 cy=clamp(cy,Math.min(h-H,(h-H)/2),Math.max(0,(h-H)/2));
 map.style.transform=`translate(${cx}px,${cy}px) scale(${scale})`;
 for(const [tag,x,y] of tags){tag.style.left=cx+x*scale+'px';tag.style.top=cy+y*scale+'px'}
 $('minus').disabled=scale<=base+.00001;$('plus').disabled=scale>=base*5-.00001;
}
function reset(){
 const w=area.clientWidth,h=area.clientHeight;if(!w||!h)return;
 const cover=Math.max(w/MAP.width,h/MAP.height),fit=Math.min(w/MAP.width,h/MAP.height);
 scale=base=Math.min(cover,fit);
 cx=w/2-scale*MAP.width/2;cy=h/2-scale*MAP.height/2;place()
}
function zoom(f,x=area.clientWidth/2,y=area.clientHeight/2){
 const old=scale;scale=clamp(old*f,base,base*5);cx=x-(x-cx)*scale/old;cy=y-(y-cy)*scale/old;place()
}
new ResizeObserver(reset).observe(area);reset();
$('reset').onclick=reset;$('plus').onclick=()=>zoom(1.28);$('minus').onclick=()=>zoom(.78);
area.addEventListener('wheel',e=>{
 e.preventDefault();const r=area.getBoundingClientRect();zoom(Math.exp(clamp(-e.deltaY*.002,-.36,.36)),e.clientX-r.left,e.clientY-r.top)
},{passive:false});
let dragged=false;
const points=new Map();
area.onpointerdown=e=>{
 if(e.target.closest('button'))return;
 if(!points.size)dragged=false;
 points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size>1)dragged=true
};
area.onpointermove=e=>{
 const from=points.get(e.pointerId);if(!from)return;
 const x=e.clientX,y=e.clientY,dx=x-from[0],dy=y-from[1];
 if(!dragged&&Math.hypot(dx,dy)<4)return;
 dragged=true;area.setPointerCapture(e.pointerId);
 if(points.size>1){
   const [u,v]=Array.from(points.values()).find(p=>p!==from);
   const r=area.getBoundingClientRect();
   zoom(Math.hypot(x-u,y-v)/Math.max(5,Math.hypot(from[0]-u,from[1]-v)),u-r.left,v-r.top);
 }else{cx+=dx;cy+=dy;place()}
 points.set(e.pointerId,[x,y])
};
area.addEventListener('click',e=>{if(dragged&&e.target.closest('polygon'))e.stopPropagation();dragged=false},true);
for(const evt of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(evt,e=>points.delete(e.pointerId));
function navigate(id){
 if(active===id)return;
 if(id&&!isBuilding(id))return;
 if(id)location.hash=id;
 else {location.hash='';route()}
}
function route(){
 const raw=location.hash.slice(1),id=isBuilding(raw)?raw:'';
 if(active===id)return;
 active=id;ready=false;frame=null;recordFiles=[];highlight('');
 $('inspector').replaceChildren();$('inspector').hidden=!id;$('campus').hidden=!!id;
 document.title=(id?names[id]+' · ':'')+'示例园区 · 建筑外立面巡检';
 window.scrollTo(0,0);
 if(!id){pending=null;reset();return}
 frame=document.createElement('iframe');frame.title=names[id]+'巡检';frame.src='inspect/index.html#'+id;
 frame.allowFullscreen=true;$('inspector').append(frame)
}
window.addEventListener('hashchange',route);
function send(m){if(frame&&ready)frame.contentWindow.postMessage({...m,building:active},location.protocol==='file:'?'*':location.origin)}
function supply(){
 const items=recordFiles.filter(i=>files.has(i)).map(i=>[i,files.get(i)]);
 if(items.length)send({type:'files',items});
 if(pending&&pending.id===active&&ready){send({type:'new',i:pending.i,file:files.get(pending.i)});pending=null}
}
window.addEventListener('message',e=>{
 if(!frame||e.source!==frame.contentWindow||(location.protocol!=='file:'&&location.origin!==e.origin))return;
 const m=e.data;if(!m||m.building!==active)return;
 if(m.type==='ready'){ready=true;recordFiles=m.indices;supply()}
 if(m.type==='home')navigate('');
 if(m.type==='switch')navigate(m.next);
 if(m.type==='gallery')library(active,m.face)
});
route();
$('help').onclick=()=>$('about').showModal();
$('shared').onclick=()=>library('other');$('album').onclick=()=>library('');
all('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
all('.connect').forEach(b=>b.onclick=()=>$('dir').click());
$('dir').onchange=e=>{
 let n=0;
 for(const file of e.target.files){
    const i=lookup.get(file.name.toUpperCase());if(i===undefined||!file.size)continue;
    files.set(i,file);n++
 }
 e.target.value='';
 if(!n){alert('这个文件夹没有匹配的航片。请选择含有目录中同名文件的文件夹。');return}
 all('.connect span').forEach(el=>el.textContent='已连接 '+num(files.size)+' 张');
 supply();if($('gallery').open)filter(false);
 if($('viewer').open)show(current);else if(!$('gallery').open)notice('已在本机匹配 '+num(files.size)+' 张原片')
};
function options(el,pairs){el.replaceChildren();for(const [id,label] of pairs)el.add(new Option(label,id))}
options($('which'),[['','全部园区'],...ids.map(id=>[id,names[id]]),['other','园区及周边'],...['park'].map(id=>[id,names[id]])]);
options($('target'),[['','选择标注楼栋'],...ids.map(id=>[id,names[id]])]);
options($('facade'),[['','全部部位'],...faces.map((f,k)=>[k,f])]);
const dirs=Array.from(new Set(P.map(r=>r[1]))).sort();
const flightName=s=>s;
function belongs(r,b){return !b||(b==='other'?!isBuilding(r[6]):r[6]===b)}
function flights(){
 const possible=new Set(P.filter(r=>belongs(r,$('which').value)).map(r=>r[1]));
 options($('flight'),[['','全部航次'],...dirs.filter(k=>possible.has(k)).map(k=>[k,flightName(k)])])
}
let results=[],page=1,pages=1,current=-1,previewUrl='',view=null,loadToken=0;
const per=48;
function library(b='',f=-1){
 $('which').value=b;flights();$('facade').value=f<0?'':String(f);$('query').value=$('present').value='';
 filter(true);
 if(!results.length&&f!==-1){$('facade').value='';filter(true)}
 $('gallery').showModal()
}
function filter(first=true){
 const b=$('which').value,f=$('facade').value,d=$('flight').value,which=$('present').value,q=$('query').value.trim().toLowerCase();
 if(first)page=1;results=[];
 for(let i=0;i<P.length;i++){
   const r=P[i];
   if(!belongs(r,b)||(f!==''&&+f!==r[2])||(d&&d!==r[1])||(which==='packed'&&!bundled[i])||(which==='linked'&&!files.has(i))||q&&!r[0].toLowerCase().includes(q))continue;
   results.push(i)
 }
 results.sort((a,b)=>(Number(!!bundled[b])-Number(!!bundled[a]))||P[a][7]-P[b][7]);
 pages=Math.max(1,Math.ceil(results.length/per));render()
}
function thumb(i){
 const url=bundled[i]||'demo/site.svg';
 return '<span class="thumb" style="background-image:url('+url+');background-size:cover"><b>'+(files.has(i)?'已连接':'示例')+'</b></span>'

}
function render(){
 page=clamp(page,1,pages);const start=(page-1)*per;
 $('page').value=page;$('page').max=pages;$('prevPage').disabled=page===1;$('nextPage').disabled=page>=pages;
 $('paging').querySelector('b').textContent='/ '+pages;
 $('total').textContent=num(results.length)+' 张';
 $('tiles').innerHTML=results.slice(start,start+per).map(i=>{
   const [file,dir,f,,,,id]=P[i];
   return `<button class="tile" data-i="${i}" title="${file}">${thumb(i)}<span>${names[id]} · ${faces[f]}<small>${flightName(dir)}　#${file.slice(0,-4)}</small></span></button>`
 }).join('')||'<p>没有匹配的照片，请调整筛选条件。</p>';
 $('tiles').scrollTop=0
}
$('tiles').onclick=e=>{const tile=e.target.closest('.tile');if(tile)show(+tile.dataset.i)};
$('which').onchange=()=>{flights();filter()};
for(const id of ['facade','flight','present'])$(id).onchange=()=>filter();
$('query').oninput=()=>filter();
$('page').onchange=e=>{page=Math.trunc(+e.target.value)||1;render()};
$('prevPage').onclick=()=>{page--;render()};$('nextPage').onclick=()=>{page++;render()};
function clearPreview(){
 loadToken++;if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=''}
 view?.destroy();view=null
}
$('viewer').addEventListener('close',clearPreview);
function show(i){
 if(!P[i])return;
 clearPreview();const load=loadToken;
 current=i;const pos=results.indexOf(i),[name,dir,f,yaw,pitch,,id]=P[i];
 if(!$('viewer').open)$('viewer').showModal();
 $('imageName').textContent=name;$('counter').textContent=(pos+1)+' / '+results.length;
 $('meta').textContent=flightName(dir)+' · 合成图像';
 $('source').textContent=names[id]+' · '+faces[f]+'　/　'+(files.has(i)?'已连接原片':bundled[i]?'内置示例':'本机原片');
 $('left').disabled=pos<1;$('right').disabled=pos>=results.length-1;
 $('target').value=isBuilding(id)?id:'';
 $('missing').hidden=true;$('toolbar').hidden=false;$('add').disabled=true;
 $('target').onchange=()=>{$('add').disabled=!view?.image||!isBuilding($('target').value)};
 const url=files.has(i)?(previewUrl=URL.createObjectURL(files.get(i))):bundled[i]||'';
 function fail(){
   if(load!==loadToken)return;
   $('missing').hidden=false;$('toolbar').hidden=true;
   $('source').textContent=names[id]+' · '+faces[f]+'　/　缩略预览';
   $('missing').querySelector('.thumb')?.remove();
   $('missing').insertAdjacentHTML('afterbegin',thumb(i))
 }
 if(!url)return fail();
 view=new EvidenceView($('photoCanvas'),n=>{$('toolbar').querySelector('output').textContent=n+'%';$('target').onchange()});
 view.set(url,null,'fit');
 view.pending?.addEventListener('error',fail,{once:true});
}
const step=n=>show(results[results.indexOf(current)+n]);
$('left').onclick=()=>step(-1);$('right').onclick=()=>step(1);
$('fit').onclick=()=>view?.fit();$('grow').onclick=()=>view?.zoom(1.3);$('shrink').onclick=()=>view?.zoom(1/1.3);
$('add').onclick=()=>{
 const id=$('target').value;
 if(!view?.image||!isBuilding(id))return;
 pending={id,i:current};
 $('viewer').close();$('gallery').close();
 if(active!==id)navigate(id);else supply()
};
document.addEventListener('keydown',e=>{
 if($('viewer').open&&!e.target.matches('select,input')&&['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();step(e.key==='ArrowRight'?1:-1)
 }
});
})();
