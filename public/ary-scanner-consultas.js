(()=>{'use strict';
const $=id=>document.getElementById('sc-'+id), base='/modulos/scanner-tickets/api/';
const folderEnabled=!!$('folder-grid'),logEnabled=!!$('log-form');
const folderVisible=()=>folderEnabled&&!document.getElementById('scanner-carpetas').hidden;
const logVisible=()=>logEnabled&&!document.getElementById('scanner-bitacora').hidden;
let trail=[],folderPage=1,folderSeq=0,logPage=1,logSeq=0,active=null,previewUrl='',docSeq=0;
const node=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;if(cls)n.className=cls;return n;};
function btn(label,fn,cls='outline'){const n=node('button',label,cls);n.type='button';n.addEventListener('click',fn);return n;}
async function request(mode,params={},options={}){const url=base+mode+'?'+new URLSearchParams(params);const r=await fetch(url,{...options,cache:'no-store'});if(!r.ok){const j=await r.json().catch(()=>({}));throw Error(j.error||'Error HTTP '+r.status);}return r;}
function glyph(folder){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',folder?'M2 6a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Z':'M5 2h9l5 5v15H5Z M14 2v6h5');p.setAttribute('fill',folder?'#e6b34b':'none');p.setAttribute('stroke',folder?'#ba8525':'currentColor');p.setAttribute('stroke-width','1.3');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg;}
function tile(label,caption,folder,action){const b=btn('',action,'sc-folder-card'),s=node('span');s.append(node('b',label),node('small',caption));b.append(glyph(folder),s);return b;}
let folderTimer,folderPending=false,folderSignature='';
function navigate(next){clearTimeout(folderTimer);trail=next;folderPage=1;$('folder-search').value='';loadFolders();}
function crumbs(){const n=$('breadcrumb');n.replaceChildren(btn('Mis carpetas',()=>navigate([]),''));trail.forEach((x,i)=>{n.append(node('span','›'),btn(x.label,()=>navigate(trail.slice(0,i+1)),''));});$('folder-up').disabled=!trail.length;}
async function loadFolders(background=false){if(!folderVisible()||(background===true&&folderPending))return;const silent=background===true,seq=++folderSeq;folderPending=true;if(!silent){crumbs();$('folder-status').textContent='Consultando carpetas…';$('folder-prev').disabled=$('folder-next').disabled=true;}try{
 const data=await(await request('carpetas',{path:JSON.stringify(trail.map(x=>x.key)),page:folderPage,search:$('folder-search').value.trim()})).json();if(seq!==folderSeq)return;
 const grid=$('folder-grid'),signature=JSON.stringify([trail,folderPage,$('folder-search').value,data]);if(silent&&signature===folderSignature)return;folderSignature=signature;grid.replaceChildren();
 for(const f of data.folders)grid.append(tile(f.label,f.count==null?(trail.length===1?'Conteo no disponible':'Carpeta'):Number(f.count)===0?'Sin documentos':Number(f.count)+' documentos',true,()=>navigate([...trail,{key:f.key,label:f.label}])));
 for(const f of data.files)grid.append(tile(kindLabel(f.type||trail[0]?.key,f.kind)+' · '+(f.folio||'Sin folio'),'Página '+f.page,false,()=>openDoc('carpetas',f)));
 if(!grid.childNodes.length)grid.append(node('p',$('folder-search').value.trim()?'No hay coincidencias en esta carpeta.':'Esta carpeta está vacía.','sc-folder-empty'));
 $('folder-status').textContent=(data.total!=null?data.total+' carpetas · ':'')+'Página '+data.page+(data.clientTotal!=null?' · '+data.clientTotal+' clientes de Polaris por categoría':'')+(data.warning?' · '+data.warning:'');$('folder-prev').disabled=folderPage===1;$('folder-next').disabled=!data.more;
 }catch(e){if(seq===folderSeq){$('folder-status').textContent=e.message;if(!silent)$('folder-grid').replaceChildren();}}finally{if(seq===folderSeq)folderPending=false;}}
if(folderEnabled){
 $('folder-refresh').addEventListener('click',loadFolders);$('folder-up').addEventListener('click',()=>navigate(trail.slice(0,-1)));
 $('folder-search').addEventListener('input',()=>{folderSeq++;clearTimeout(folderTimer);folderPage=1;folderTimer=setTimeout(loadFolders,250);});
 $('folder-prev').addEventListener('click',()=>{if(folderPage>1){folderPage--;loadFolders();}});$('folder-next').addEventListener('click',()=>{folderPage++;loadFolders();});
 for(const mode of ['grid','list'])$('view-'+mode).addEventListener('click',()=>{$('folder-grid').dataset.view=mode;for(const k of ['grid','list'])$('view-'+k).setAttribute('aria-pressed',String(mode===k));});
}
const kindLabel=(type,kind,n=1)=>{if(kind==='Ticket'){const a=n===1?'Ticket':'Tickets';return type==='Flotillas'?a+' flotilla':type==='Vales prepagados'?a+' vale prepagado':a;}return type==='Vales prepagados'?(n===1?'Vale prepagado':'Vales prepagados'):(n===1?'Vale':'Vales');};
function fmtDate(v){if(!v)return '—';const date=new Date(v);return Number.isNaN(+date)?String(v):new Intl.DateTimeFormat('es-MX',{timeZone:'America/Monterrey',dateStyle:'short',timeStyle:'short'}).format(date);}
let logSortKey='scanDate',logSortDir='desc';
const logSortButtons=[...document.querySelectorAll('[data-log-sort]')];
function updateLogSort(){
 for(const b of logSortButtons){
  const current=b.dataset.logSort===logSortKey;
  b.closest('th').setAttribute('aria-sort',current?(logSortDir==='asc'?'ascending':'descending'):'none');
  b.querySelector('span').textContent=current?(logSortDir==='asc'?'↑':'↓'):'↕';
 }
}
function makeLogRow(r,child=false){
 const tr=node('tr');if(child)tr.className='sc-group-child';
 for(const x of [r.scanDate||'—',fmtDate(r.createdAt),r.type==='ARY Vales'?'Ary Vales Credito':r.type,kindLabel(r.type,r.kind),r.folio||'—',r.clientNo??'—',r.client||'—',r.station||'—'])tr.append(node('td',String(x)));
 const td=node('td');td.append(btn('Ver',()=>openDoc('bitacora',r)));tr.append(td);return tr;
}
function makeLogGroup(r){
 const tr=makeLogRow(r);
 if(!$('log-grouped').checked||!r.groupId||r.documentCount<=1)return tr;
 tr.className='sc-group-row';const cell=tr.children[3],wrap=node('div','','sc-group-document');
 const count=r.documentCount,valeCount=r.valeCount,other=count-valeCount;
 const labels=[other?other+' '+kindLabel(r.type,'Ticket',other).toLowerCase():'',valeCount?valeCount+' '+kindLabel(r.type,'Vale',valeCount).toLowerCase():''].filter(Boolean);
 wrap.append(node('strong',labels.join(' + ')),node('small',count+' comprobantes'));
 cell.replaceChildren(wrap);
 if(r.folios?.length){const list=node('div','','sc-folio-group');for(const item of r.folios)list.append(node('span',item.folio||'Sin folio'));tr.children[4].replaceChildren(list);}
 return tr;
}
async function loadLog(){
 if(!logVisible())return;
 const seq=++logSeq;$('log-status').textContent='Consultando SQL Server…';$('log-rows').replaceChildren();$('log-prev').disabled=$('log-next').disabled=true;
 try{
  const params=Object.fromEntries(new FormData($('log-form')));Object.assign(params,{page:logPage,sort:logSortKey,dir:logSortDir,grouped:$('log-grouped').checked?'1':'0'});
  const d=await(await request('bitacora',params)).json();if(seq!==logSeq)return;
  const pages=Math.max(1,Math.ceil(d.total/d.pageSize));if(logPage>pages){logPage=pages;return loadLog();}
  for(const r of d.records)$('log-rows').append(makeLogGroup(r,seq));
  if(!d.records.length){const tr=node('tr'),td=node('td','Sin registros para esta consulta.');td.colSpan=9;tr.append(td);$('log-rows').append(tr);}
  $('log-status').textContent=d.total+(d.grouped?' grupos o comprobantes individuales':' comprobantes')+' · Página '+d.page+' de '+pages;
  $('log-prev').disabled=logPage===1;$('log-next').disabled=logPage>=pages;
 }catch(e){if(seq===logSeq)$('log-status').textContent=e.message;}
}
if(logEnabled){
 for(const b of logSortButtons)b.addEventListener('click',()=>{const key=b.dataset.logSort;logSortDir=key===logSortKey?(logSortDir==='asc'?'desc':'asc'):['scanDate','createdAt','date'].includes(key)?'desc':'asc';logSortKey=key;logPage=1;updateLogSort();loadLog();});
 $('log-grouped').addEventListener('change',()=>{logPage=1;loadLog();});
 $('log-form').addEventListener('submit',e=>{e.preventDefault();logPage=1;loadLog();});
 $('log-form').addEventListener('reset',()=>{logPage=1;setTimeout(loadLog,0);});
 $('log-prev').addEventListener('click',()=>{if(logPage>1){logPage--;loadLog();}});
 $('log-next').addEventListener('click',()=>{logPage++;loadLog();});updateLogSort();
}
let docZoom=1,docFit=false;
function resizeDoc(){const img=$('doc-image'),v=$('doc-viewport');if(img.hidden||!img.naturalWidth||!v.clientWidth)return;const w=Math.max(1,v.clientWidth-16),h=Math.max(1,v.clientHeight-16);img.style.width=Math.round((docFit?Math.min(w,h*img.naturalWidth/img.naturalHeight):w)*docZoom)+'px';$('doc-zoom-label').textContent=Math.round(docZoom*100)+'%';}
$('doc-image').addEventListener('load',resizeDoc);
window.addEventListener('resize',resizeDoc);
$('doc-zoom-out').addEventListener('click',()=>{docZoom=Math.max(.25,docZoom/1.25);resizeDoc();});
$('doc-zoom-in').addEventListener('click',()=>{docZoom=Math.min(5,docZoom*1.25);resizeDoc();});
$('doc-fit').addEventListener('click',()=>{docFit=true;docZoom=1;resizeDoc();});
function clearImage(){docZoom=1;docFit=false;$('doc-tools').hidden=true;$('doc-viewport').scrollTop=0;$('doc-viewport').scrollLeft=0;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl='';$('doc-image').removeAttribute('src');$('doc-image').hidden=true;}
let docPages=[],docPage=0,docAnchor=null,downloadBusy=false;
function downloadMenu(open){$('download-menu').hidden=!open;$('doc-download').setAttribute('aria-expanded',String(open));}
function updatePageNav(){
 $('doc-pages').hidden=docPages.length<=1;
 $('doc-prev').disabled=docPage<=0;
 $('doc-next').disabled=docPage>=docPages.length-1;
 $('doc-page').textContent='Página '+(docPage+1)+' de '+docPages.length;
}
async function openDoc(mode,r){
 const seq=++docSeq;active=null;docPages=[];docPage=0;docAnchor={mode,id:r.id};clearImage();downloadMenu(false);
 $('doc-pages').hidden=true;$('doc-download').disabled=true;$('doc-title').textContent='Comprobante';$('doc-info').textContent='';$('doc-status').textContent='Consultando páginas…';if(logEnabled)$('doc-log').hidden=true;
 if(!$('document').open)$('document').showModal();
 try{
  const data=await(await request(mode,{id:r.id,format:'paginas'})).json();
  if(seq!==docSeq)return;
  docPages=data.pages;if(!docPages?.length)throw Error('No hay páginas en este comprobante.');
  // Clicking an individual row opens its own page; the grouped row opens the ticket first.
  const index=docPages.findIndex(x=>x.id===r.id);await showDocPage(Math.max(0,index));
 }catch(e){if(seq===docSeq)$('doc-status').textContent=e.message;}
}
async function showDocPage(index){
 if(!docAnchor||index<0||index>=docPages.length)return;
 const seq=++docSeq,mode=docAnchor.mode,r=docPages[index];docPage=index;
 active={mode,id:r.id,name:r.name||'documento',ext:r.ext};clearImage();downloadMenu(false);updatePageNav();
 $('doc-title').textContent=docPages.length>1?'Grupo · '+docPages.length+' comprobantes':kindLabel(r.type,r.kind)||'Comprobante';
 $('doc-info').textContent=[kindLabel(r.type,r.kind),r.folio?'Folio '+r.folio:'',r.clientNo,r.client,r.station,r.scanDate].filter(Boolean).join(' · ');
 $('doc-status').textContent='Cargando página…';$('doc-download').disabled=true;if(logEnabled)$('doc-log').hidden=true;
 try{
  const blob=await(await request(mode,{id:r.id,format:'imagen'})).blob();if(seq!==docSeq)return;
  previewUrl=URL.createObjectURL(blob);$('doc-image').src=previewUrl;$('doc-image').hidden=false;$('doc-tools').hidden=false;resizeDoc();$('doc-download').disabled=downloadBusy;$('doc-status').textContent='';
 }catch(e){if(seq===docSeq){$('doc-status').textContent=e.message;$('doc-download').disabled=downloadBusy;}}
 if(mode!=='bitacora'||seq!==docSeq)return;
 try{
  const d=await(await request(mode,{id:r.id,format:'detalle'})).json();if(seq!==docSeq)return;
  const x=d.record;active.name=x.name||'documento';$('doc-info').textContent=[kindLabel(x.type,x.kind),x.folio?'Folio '+x.folio:'Sin folio',x.clientNo,x.client,x.station,x.scanDate?'Fecha comprobante: '+x.scanDate:''].filter(Boolean).join(' · ');
  $('doc-log').hidden=false;$('edit-status').textContent='';
  for(const key of ['type','kind','folio','client','station']){const el=$('edit').elements[key];el.value=x[key]||'';el.disabled=!!x.groupId&&['type','kind'].includes(key)||key==='client'&&!!x.clientNo;}
  $('ocr').textContent=x.ocr||'Sin texto reconocido';$('history').textContent=(x.history||[]).map(v=>[v.at,v.folio,v.client,v.station].join(' | ')).join('\n')||'Sin cambios';
 }catch(e){if(seq===docSeq)$('doc-status').textContent=e.message;}
}
$('doc-prev').addEventListener('click',()=>showDocPage(docPage-1));
$('doc-next').addEventListener('click',()=>showDocPage(docPage+1));
$('doc-close').addEventListener('click',()=>$('document').close());
$('document').addEventListener('close',()=>{docSeq++;active=null;docAnchor=null;docPages=[];clearImage();downloadMenu(false);});
$('doc-download').addEventListener('click',()=>downloadMenu($('download-menu').hidden));
async function downloadDoc(format){
 const a=active,anchor=docAnchor,index=docPage,seq=docSeq;
 if(!a||!anchor||downloadBusy)return;
 downloadBusy=true;downloadMenu(false);$('doc-download').disabled=true;$('doc-status').textContent='Preparando descarga…';
 try{
  const r=await request(a.mode,{id:format==='pdf'?anchor.id:a.id,format}),blob=await r.blob(),url=URL.createObjectURL(blob),link=node('a');
  const stem='ARY-'+anchor.id.slice(0,8);
  link.href=url;link.download=format==='pdf'?stem+'.pdf':format==='original'?a.name:stem+'-pagina-'+(index+1)+(a.ext==='jpg'?'.jpg':'.png');
  link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);if(seq===docSeq)$('doc-status').textContent='';
 }catch(e){if(seq===docSeq)$('doc-status').textContent=e.message;}
 finally{downloadBusy=false;if(active&&$('document').open)$('doc-download').disabled=false;}
}
$('download-pdf').addEventListener('click',()=>downloadDoc('pdf'));
$('download-image').addEventListener('click',()=>downloadDoc('imagen'));
$('download-original').addEventListener('click',()=>downloadDoc('original'));
if(logEnabled)$('edit').addEventListener('submit',async e=>{e.preventDefault();const a=active;if(!a||a.mode!=='bitacora')return;const keys=['type','kind','folio','client','station'],data=Object.fromEntries(keys.map(k=>[k,e.target.elements[k].value]));const button=e.target.querySelector('button[type=submit]');button.disabled=true;try{const r=await(await request('bitacora',{id:a.id},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json();loadLog();if(folderEnabled)loadFolders();if(active?.id===a.id&&active.mode==='bitacora'){await openDoc('bitacora',r);if(active?.id===a.id)$('edit-status').textContent='Cambios guardados.';}}catch(e){if(active?.id===a.id)$('edit-status').textContent=e.message;}finally{button.disabled=false;}});
window.addEventListener('ary-scanner-tab',e=>{if(e.detail?.id==='scanner-carpetas')loadFolders();if(e.detail?.id==='scanner-bitacora')loadLog();});
function refreshSharedFolders(){if(folderVisible()&&!document.hidden&&!$('document').open&&document.activeElement!==$('folder-search'))loadFolders(true);}
window.addEventListener('focus',refreshSharedFolders);
document.addEventListener('visibilitychange',refreshSharedFolders);
window.setInterval(refreshSharedFolders,20000);
window.addEventListener('ary-scanner-saved',()=>{if(folderVisible())loadFolders();if(logEnabled){logPage=1;if(logVisible())loadLog();}});
})();
