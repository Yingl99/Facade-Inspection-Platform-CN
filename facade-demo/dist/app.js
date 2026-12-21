(()=>{
'use strict';
const $=id=>document.getElementById(id), q=(s,o=document)=>o.querySelectorAll(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths={
 cube:'M3 7 12 2 21 7 21 17 12 22 3 17Z M3 7 12 12 21 7 M12 12V22 M8 4.3 17 9.2',
 list:'M4 4H20V20H4Z M8 9h.2 M11 9h5 M8 14h.2 M11 14h5',
 images:'M3 5H21V19H3Z M3 16l5-5 5 5 3-3 5 5 M16 9h.2',
 info:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0 M12 11v5 M12 8v.1',
 download:'M12 3v12 m-5-5 5 5 5-5 M4 15v5h16v-5',
 camera:'M3 7h4l2-3h6l2 3h4v13H3Z M16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
 cloud:'M6 17a4 4 0 0 1-.5-8A6.5 6.5 0 0 1 18 8a4.5 4.5 0 0 1 .3 9 M12 21V10 M8 14l4-4 4 4',
 home:'M3 11 12 3 21 11 M5 10v10h5v-6h4v6h5V10',
 plus:'M4 12H20 M12 4V20',minus:'M4 12H20',pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0 M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 expand:'M4 9V4H9 M15 4H20V9 M20 15V20H15 M9 20H4V15',left:'M15 5 8 12 15 19',right:'M9 5 16 12 9 19',
 close:'M5 5 19 19 M19 5 5 19',eye:'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',edit:'M14 5 19 10 M4 20l5-1 12-12-4-4L5 15Z',check:'M4 13l5 5L20 6'
};
const icon=k=>'<i data-ic="'+k+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg></i>';
q('i[data-ic]').forEach(i=>i.outerHTML=icon(i.dataset.ic));
const faces=['南立面','东立面','北立面','西立面','屋面'], states=['待复核','已核对','已排除'];
const G=A4.gallery, key=A4.storageKey || 'facade-original-demo-v1',local=new Map();
function photoSrc(i){
 if(A4.included.includes(i))return (A4.media || '../../a4-inspect/demo/')+'p'+i+(A4.extension || '.svg');
 if(local.has(i))return local.get(i);
 return '';
}
window.photoSrc=photoSrc;
window.linkFolder=async files=>{
 const indexes=new Map(G.map((v,i)=>[v[0],i]));
 let count=0;
 for(const file of files){
  const i=indexes.get(file.name);
  if(i===undefined)continue;
  if(local.has(i))URL.revokeObjectURL(local.get(i));
  local.set(i,URL.createObjectURL(file));count++
 }
 return count
};
let records=A4.initial,tab='model',active=0,shot=0,boxes=true,pins=true,picking=false,cloud=null,cloudId='',cloudName='',toastTimer;
try{const saved=JSON.parse(localStorage.getItem(key));if(saved?.length)records=saved}catch{}
const current=()=>records[active];
const time=i=>G[i][0].slice(12,18).replace(/(..)(..)(..)/,'$1:$2:$3');
const date=i=>G[i][0].slice(4,12).replace(/(....)(..)(..)/,'$1-$2-$3');
const badge=r=>'<span class="tag '+(r.status?'':'wait')+'">'+states[r.status]+'</span>';
const box=(a,label)=>'<div class="box" style="left:'+100*a[0]+'%;top:'+100*a[1]+'%;width:'+100*a[2]+'%;height:'+100*a[3]+'%">'+(label?'<span>'+esc(label)+'</span>':'')+'</div>';
const options=(arr,n)=>arr.map((s,i)=>'<option value="'+i+'" '+(n===i?'selected':'')+'>'+s+'</option>').join('');
function toast(s){const t=$('toast');t.textContent=s;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3500)}
function save(){try{localStorage.setItem(key,JSON.stringify(records))}catch{toast('浏览器未能保存更改，请导出台账备份。')}}
const scene=new InspectionScene($('view'),refreshScene,pick),markerRoot=$('markers');
function buildMarkers(){
 markerRoot.innerHTML=records.map((r,i)=>'<button hidden data-r="'+i+'" aria-label="'+esc(r.id+' '+r.title)+'" title="'+esc(r.title)+'" class="'+(i===active?'active ':'')+(r.status===2?'excluded':r.status?'checked':'')+'"><b>'+r.id+'</b></button>').join('');
 q('button',markerRoot).forEach((el,i)=>el.onclick=()=>select(i,false));
 scene.request()
}
$('faces').innerHTML=['环视',...faces].map((f,i)=>'<button data-face="'+(i-1)+'">'+f+'</button>').join('');
q('[data-face]').forEach(btn=>btn.onclick=()=>{
 const f=Number(btn.dataset.face);scene.toFace(f);
 const i=records.findIndex(r=>r.face===f);
 if(i>=0&&current().face!==f)select(i,false);
});
function refreshScene(){
 const using=!!scene.cloud;
 $('compass').style.display=using?'none':'grid';
 $('compass').querySelector('svg').style.transform='rotate('+(scene.yaw*180/Math.PI)+'deg)';
 q('[data-face]').forEach(btn=>btn.classList.toggle('on',Number(btn.dataset.face)===scene.face));
 [...markerRoot.children].forEach((el,i)=>{
  const r=records[i],pt=scene.locate(r);
  el.hidden=!pins||!pt[2]||(using&&r.cloudId!==cloudId);
  if(!el.hidden){el.style.left=pt[0]+'px';el.style.top=pt[1]+'px'}
 });
 $('pins').classList.toggle('on',pins)
}
function select(i,orient=true){
 cancelPick();active=(i+records.length)%records.length;shot=0;boxes=true;pins=true;
 if(orient&&!scene.cloud)scene.toFace(current().face);
 show('model')
}
function show(next){
 tab=next;
 q('[data-tab]').forEach(btn=>btn.classList.toggle('on',btn.dataset.tab===tab));
 for(const t of ['model','list','photos'])$(t).hidden=t!==tab;
 if(tab==='model'){renderDetails();buildMarkers()}
 else if(tab==='list')renderList();
 else renderGallery($('photos'),records,openPhoto,createRecord);
}
q('[data-tab]').forEach(b=>b.onclick=()=>{cancelPick();show(b.dataset.tab)});
function renderDetails(){
 const r=current(),photo=r.photos[shot],i=photo.i,meta=G[i],using=!!scene.cloud;
 $('subtitle').innerHTML=using?'<em>本地点云</em>'+cloud.cloud.count.toLocaleString('zh-CN')+' 点 · 坐标轴按文件显示':'<em>演示简模</em>点位示意 · 待点云校准';
 $('mode').hidden=!cloud;$('mode').textContent=using?'返回简模':'查看点云';
 $('cloudbtn').innerHTML=icon('cloud')+(cloud?'更换点云':'接入点云');
 $('faces').hidden=using;
 $('summary').textContent='待复核 '+records.filter(r=>r.status===0).length+' / '+records.length+' 处';
 $('details').innerHTML=`
 <div class="paneltitle between"><h2>病害复核</h2><div class="step line"><button id="prev" aria-label="上一处">${icon('left')}</button>${active+1} / ${records.length}<button id="next" aria-label="下一处">${icon('right')}</button></div></div>
 <div class="kicker"><b>${esc(r.id)}</b>示例楼　/　${faces[r.face]}</div>
 <div class="between titleRow"><h2>${esc(r.title)}</h2>${badge(r)}</div>
 <button class="photo" id="preview" title="放大查看影像"><img alt="${esc(r.title)}" src="${esc(photoSrc(i))}">${boxes?box(photo.box,r.id):''}<span class="enlarge">${icon('expand')}</span></button>
 <div class="caption between"><span>关联影像 · ${r.photos.length} 张</span><button id="toggleBox">${icon('eye')}${boxes?'隐藏':'显示'}标注</button></div>
 ${r.photos.length>1?'<div class="film">'+r.photos.map((v,j)=>'<button title="机位 '+(j+1)+' · '+time(v.i)+'" class="'+(j===shot?'on':'')+'"><img src="'+esc(photoSrc(v.i))+'" alt="机位 '+(j+1)+'"></button>').join('')+'</div>':''}
 <p class="desc">${esc(r.note||'暂无复核说明。')}</p>
 <dl><dt>拍摄时间</dt><dd>${date(i)}　${time(i)}</dd><dt>原图文件</dt><dd style="font-size:13px">${esc(meta[0])}</dd>
 <dt>${using?'点云定位':'简模位置'}</dt><dd>${using?(r.cloudId===cloudId?'已选点':'未绑定'):(r.uv?'示意位置':'未标记')}　<button id="locate">${using?'点选坐标':'调整位置'}</button></dd></dl>
 ${using&&r.cloudId===cloudId?'<p class="note">'+r.xyz.map((v,k)=>'XYZ'[k]+' '+v.toFixed(3)).join('　')+'</p>':''}
 <div class="actions"><button class="ghost" id="edit">${icon('edit')}编辑记录</button><button class="primary" id="review">${icon('check')}复核处理</button></div>`;
 $('prev').onclick=()=>select(active-1);$('next').onclick=()=>select(active+1);
 $('toggleBox').onclick=()=>{boxes=!boxes;renderDetails()};
 $('preview').onclick=()=>openPhoto(i,r);
 q('.film button').forEach((b,j)=>b.onclick=()=>{shot=j;renderDetails()});
 $('edit').onclick=()=>editRecord(r,shot);
 $('review').onclick=()=>review(r);
 $('locate').onclick=()=>{if(!using)scene.toFace(r.face);picking=true;$('scene').classList.add('picking');$('picktip').hidden=false;if(innerWidth<=850)scrollTo(0,0)};
}
function cancelPick(){picking=false;$('scene').classList.remove('picking');$('picktip').hidden=true}
$('cancelpick').onclick=cancelPick;
function pick(x,y){
 if(!picking)return;
 const r=current(),using=!!scene.cloud,pt=using?scene.cloud.pick(x,y):scene.uvAt(r.face,x,y);
 if(!pt){toast(using?'请在可见点上单击。':'请点选当前墙面或屋面内部。');return}
 if(using){r.xyz=pt;r.cloudId=cloudId;r.cloudName=cloudName}
 else r.uv=pt;
 cancelPick();pins=true;save();show('model');toast(using?'已保存所选点的原始坐标。':'已更新示意位置。')
}
$('home').onclick=()=>scene.reset();$('plus').onclick=()=>scene.scale(1.2);$('minus').onclick=()=>scene.scale(1/1.2);
$('pins').onclick=()=>{pins=!pins;scene.request()};
$('expand').onclick=()=>$('model').classList.toggle('big');
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modal').open){cancelPick();$('model').classList.remove('big')}});
const dlg=$('modal');
function modal(title,body,wide=false){
 dlg.className=wide?'wide':'';
 dlg.innerHTML='<div class="between"><h2>'+esc(title)+'</h2><button class="close" aria-label="关闭">'+icon('close')+'</button></div>'+body;
 dlg.querySelector('.close').onclick=()=>dlg.close();if(!dlg.open)dlg.showModal();
 dlg.scrollTop=0
}
dlg.addEventListener('click',e=>{if(e.target===dlg){const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close()}});

function openPhoto(i,r,air=-1){
 const isAir=air>=0;
 if(!isAir&&!r)r=records.find(x=>x.photos.some(y=>y.i===i));
 const img=isAir?(A4.media || '../../a4-inspect/demo/')+'air'+air+(A4.extension || '.svg'):photoSrc(i),ref=r?.photos.find(t=>t.i===i);
 const file=isAir?A4.aerial[air]:G[i][0];
 modal((isAir?'航拍全景':r?r.id+' · '+r.title:'航拍照片')+'　'+file,`
 <div class="zoom" id="zoom"><div class="zoomed" id="zoomed"><img id="raw" alt="航拍影像" src="${esc(img)}">${ref?box(ref.box,r.id):''}</div></div>
 <div class="zoomtools"><button class="ghost" id="zin" aria-label="放大影像">${icon('plus')}</button><button class="ghost" id="zout" aria-label="缩小影像">${icon('minus')}</button><button class="ghost" id="fit">还原</button>
 ${ref?'<button class="outline" id="mark">隐藏标注</button>':''}
 ${isAir?[0,2,3,4].map((n,k)=>'<button data-air="'+n+'" class="'+(n===air?'outline':'ghost')+'">'+['东南视角','东北视角','西北视角','俯视'][k]+'</button>').join(''):r?'<button class="ghost" id="go">查看记录</button>':'<button class="primary" id="add">新增标注</button>'}
 </div><p id="imageinfo" class="note">${isAir?'示例楼周边环境 · 缩略全景':date(i)+'　'+time(i)+'　·　云台偏航 '+G[i][3]+'°　·　俯仰 '+G[i][4]+'°　·　'+esc(G[i][1])}　｜　滚轮缩放，拖动平移</p>`,true);
 const pane=$('zoom'),inner=$('zoomed');let z=1,x=0,y=0;
 const adjust=(factor,dx=0,dy=0)=>{
  const nz=Math.max(1,Math.min(12,z*factor)),k=nz/z;
  x=dx*(1-k)+x*k;y=dy*(1-k)+y*k;z=nz;
  const limit=(n,max)=>Math.min(Math.max(0,max),Math.max(-Math.max(0,max),n));
  x=limit(x,(z*inner.offsetWidth-pane.offsetWidth)/2);y=limit(y,(z*inner.offsetHeight-pane.offsetHeight)/2);
  inner.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';
 };
 $('raw').onerror=()=>{$('imageinfo').textContent='未读到原图。请到航拍图库重新连接照片文件夹。'};
 pane.onwheel=e=>{e.preventDefault();const b=pane.getBoundingClientRect();adjust(e.deltaY<0?1.26:.8,e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)};
 pane.onpointerdown=e=>{let X=e.clientX,Y=e.clientY;pane.setPointerCapture(e.pointerId);pane.onpointermove=v=>{x+=v.clientX-X;y+=v.clientY-Y;X=v.clientX;Y=v.clientY;adjust(1)}};
 pane.onlostpointercapture=()=>pane.onpointermove=null;
 $('zin').onclick=()=>adjust(1.4);$('zout').onclick=()=>adjust(.714);$('fit').onclick=()=>adjust(1/z);
 if(ref)$('mark').onclick=()=>{const mark=inner.querySelector('.box');mark.hidden=!mark.hidden;$('mark').textContent=mark.hidden?'显示标注':'隐藏标注'};
 if($('go'))$('go').onclick=()=>{dlg.close();select(records.indexOf(r));shot=r.photos.indexOf(ref);renderDetails()};
 if($('add'))$('add').onclick=()=>createRecord(i);
 q('[data-air]').forEach(b=>b.onclick=()=>openPhoto(null,null,+b.dataset.air))
}
$('aerial').onclick=()=>openPhoto(null,null,0);
function createRecord(i){
 const r={id:'D'+String(records.length+1).padStart(3,'0'),title:'',note:'',face:G[i][2],photos:[{i,box:null}],status:0};
 editRecord(r,0,true)
}
function editRecord(r,j,adding=false){
 const ref=r.photos[j];let area=ref.box;
 modal((adding?'新增标注':'编辑记录')+' · '+r.id,`
 <p class="note">在照片上拖动框选疑似区域。位置核实后可在三维视图中点选。</p>
 <div class="crop" id="crop"><img id="editorimg" src="${esc(photoSrc(ref.i))}" alt="待标注照片"><div id="drawn">${area?box(area):''}</div></div>
 <div class="fields"><label>现象名称<input id="name" maxlength="36" value="${esc(r.title)}" placeholder="如窗下深色挂痕"></label>
 <label>所在部位<select id="side"><option value="-1">请选择</option>${options(faces,r.face)}</select></label>
 <label>观察说明<textarea id="memo" rows="2" maxlength="500">${esc(r.note)}</textarea></label></div>
 ${adding?'<select aria-label="关联已有记录" id="attach" style="max-width:100%"><option value="">新建独立记录</option>'+records.map((d,k)=>d.photos.every(t=>t.i!==ref.i)?'<option value="'+k+'">追加机位至 '+d.id+' · '+esc(d.title)+'</option>':'').join('')+'</select>':''}
 <p class="note" id="warning"></p><div class="foot line"><button class="primary" id="submit">保存标注</button></div>`);
 if(adding)$('attach').onchange=()=>{dlg.querySelector('.fields').hidden=$('attach').value!==''};
 const crop=$('crop');
 crop.onpointerdown=e=>{
  const b=crop.getBoundingClientRect(),limit=v=>Math.min(1,Math.max(0,v)),pos=v=>[limit((v.clientX-b.left)/b.width),limit((v.clientY-b.top)/b.height)];
  const [x,y]=pos(e);crop.setPointerCapture(e.pointerId);
  crop.onpointermove=v=>{const [u,w]=pos(v);area=[Math.min(x,u),Math.min(y,w),Math.abs(u-x),Math.abs(w-y)];$('drawn').innerHTML=box(area)}
 };
 crop.onlostpointercapture=()=>crop.onpointermove=null;
 $('submit').onclick=()=>{
  const title=$('name').value.trim(),face=+$('side').value;
  if(!$('editorimg').naturalWidth||!area||area[2]<.002||area[3]<.002){$('warning').textContent='请在可见照片上拖出一个标注框。';return}
  if(adding&&$('attach').value!==''){
   const to=records[+$('attach').value];to.photos.push({i:ref.i,box:area});to.status=0;
   active=records.indexOf(to);shot=to.photos.length-1;
  }else{
   if(!title||face<0){$('warning').textContent='请填写现象名称并选择所在部位。';return}
   if(face!==r.face){delete r.uv;delete r.xyz;delete r.cloudId;delete r.cloudName}
   ref.box=area;r.title=title;r.face=face;r.note=$('memo').value.trim();r.status=0;
   if(adding)records.push(r);active=records.indexOf(r);shot=j
  }
  dlg.close();cancelPick();save();boxes=true;if(!scene.cloud)scene.toFace(current().face);show('model');
  if(!current().uv&&!scene.cloud)toast('已保存。请使用“调整位置”在简模上选点。');
 }
}
function review(r){
 modal('复核处理 · '+r.id,`<p>${esc(r.title)}　·　${faces[r.face]}</p>
 <p class="note">记录人工查看的结果。现场结论另行核实。</p>
 <div class="fields"><label>复核状态<select id="state">${options(states,r.status)}</select></label><div></div><label>复核备注<textarea id="reason" rows="3" maxlength="360">${esc(r.remark)}</textarea></label></div>
 <div class="foot line"><button class="primary" id="ok">保存复核结果</button></div>`);
 $('ok').onclick=()=>{r.status=+$('state').value;r.remark=$('reason').value.trim();save();dlg.close();show(tab);toast('复核结果已保存在此浏览器。')}
}
function renderList(){
 $('list').innerHTML=`<div class="kicker">演示园区　/　示例楼</div><h1>病害台账</h1>
 <p class="note">共 ${records.length} 处记录，${records.reduce((a,r)=>a+r.photos.length,0)} 条影像关联。点击记录可定位到对应立面。</p>
 <div class="filters"><input id="query" type="search" aria-label="搜索" placeholder="搜索编号、现象或文件名"><select id="lf" aria-label="部位"><option value="-1">全部部位</option>${options(faces)}</select><select id="ls" aria-label="状态"><option value="-1">全部状态</option>${options(states)}</select><button id="new" class="outline">${icon('plus')}从图库新增</button></div>
 <div class="tablebox"><table><thead><tr><th>编号</th><th>影像</th><th>现象</th><th>部位</th><th>关联照片</th><th>点云坐标</th><th>复核状态</th><th>操作</th></tr></thead><tbody id="rows"></tbody></table></div>`;
 function filter(){
  const key=$('query').value.trim().toLowerCase(),f=+$('lf').value,st=+$('ls').value;
  $('rows').innerHTML=records.map((r,i)=>{
   if(f>=0&&r.face!==f||st>=0&&r.status!==st||![r.id,r.title,r.note,...r.photos.map(t=>G[t.i][0])].join(' ').toLowerCase().includes(key))return '';
   return '<tr><td><button data-id="'+i+'">'+r.id+'</button></td><td><button data-id="'+i+'"><img loading="lazy" src="'+esc(photoSrc(r.photos[0].i))+'" alt="定位"></button></td><td><button data-id="'+i+'">'+esc(r.title)+'</button></td><td>'+faces[r.face]+'</td><td>'+r.photos.length+' 张</td><td>'+(r.xyz?'已选点':'未绑定')+'</td><td>'+badge(r)+'</td><td><button data-review="'+i+'">复核</button></td></tr>'
  }).join('')||'<tr><td colspan="8">未找到匹配记录，请调整筛选条件。</td></tr>';
  q('[data-id]').forEach(b=>b.onclick=()=>{scene.cloud=null;select(+b.dataset.id)});
  q('[data-review]').forEach(b=>b.onclick=()=>review(records[+b.dataset.review]))
 }
 $('new').onclick=()=>show('photos');$('query').oninput=$('lf').onchange=$('ls').onchange=filter;filter()
}
$('export').onclick=()=>{
 const rows=[['楼栋','病害编号','部位','现象','复核状态','观察说明','复核备注','拍摄时间','照片相对路径','左像素','上像素','宽像素','高像素','示意横向比例','示意纵向比例','点云文件','点云指纹','点云X','点云Y','点云Z']];
 for(const r of records)for(const t of r.photos)rows.push(['示例楼',r.id,faces[r.face],r.title,states[r.status],r.note,r.remark,date(t.i)+' '+time(t.i),G[t.i][1]+'/'+G[t.i][0],...t.box.map((v,k)=>Math.round(v*((G[t.i][6] || [1024,768])[k%2]))),...(r.uv||['','']),r.cloudName,r.cloudId,...(r.xyz||['','',''])]);
 const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 const blob=new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='示例楼_巡检台账.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
};

$('help').onclick=()=>modal('数据说明',`
<h3>合成演示</h3><p>本示例使用虚构场景、合成示意图和练习记录。拍摄参数仅用于界面演示。</p>
<h3>简模与点位</h3><p>四面墙和屋面由平面贴图构成，凹进、遮挡和附属结构会失真。小圆点是可调整的示意位置。照片框是人工筛选的复核线索，不代表检测结论或实测范围。</p>
<h3>如何演示</h3><p>先旋转楼体，点击橙色标记，再切换关联影像并放大查看。选择第一条示例记录，切换两张关联图像。经核对的记录显示为青色，排除项显示为灰色并保留在台账。</p>
<h3>数据保存</h3><p>记录保存在当前浏览器。请及时导出表格备份。原图不会被修改，网页不会上传照片。请将真实的巡检数据保留在本地。</p>`);
$('mode').onclick=()=>{cancelPick();scene.cloud=scene.cloud?null:cloud;scene.reset();show('model')};
$('cloudbtn').onclick=()=>{
 cancelPick();
 modal('接入本地点云',`<p>请选择 示例楼点云。建议先裁剪出单栋，按 Z 轴向上导出，保留原单位。</p>
 <h3>支持的格式</h3><p>PLY、未压缩 LAS、未压缩或文本 PCD、XYZ、XYZRGB、TXT、CSV。文件不超过 256 MiB，预览最多抽样 45 万点。</p>
 <h3>如何关联</h3><p>选中病害记录，点击“点选坐标”，再点模型中的对应位置。坐标按原文件保存。更换模型后应重新核对。简模位置不会自动套用到点云。</p>
 <div class="foot line"><input id="choose" aria-label="选择本地点云" type="file" accept=".ply,.las,.xyz,.xyzrgb,.txt,.csv,.pcd,.laz"></div><p class="note" id="progress"></p>`);
 $('choose').onchange=async e=>{
  const f=e.target.files[0],msg=$('progress');if(!f)return;
  e.target.disabled=true;msg.textContent='正在读取点云…';
  try{
   const data=await readCloud(f);
   const digest=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
   if(!dlg.open||!msg.isConnected)return;
   cloudId=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
   cloudName=f.name;cloud=new PointView(data);scene.cloud=cloud;scene.reset();dlg.close();show('model');toast('已读取 '+data.total.toLocaleString('zh-CN')+' 个点，使用“点选坐标”关联影像。')
  }catch(err){msg.textContent='读取失败。'+err.message;e.target.disabled=false}
 }
};
show('model');
})();


