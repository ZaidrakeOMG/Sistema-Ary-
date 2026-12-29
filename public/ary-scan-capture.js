(()=>{'use strict';
const $=id=>document.getElementById('scan-'+id);
const api='/modulos/scanner-tickets/api/documentos',agent='http://127.0.0.1:8791';
let client=null,seq=0,timer=null,busy=false,count=0,queue=[],selected=-1,groupId=null,startedSaving=false,checking=false,connected=false;
const installKey='ary-canon-setup-v3';let setupRequested=false;
try{setupRequested=localStorage.getItem(installKey)==='1';}catch{}
function rememberSetup(){setupRequested=true;try{localStorage.setItem(installKey,'1');}catch{}}
function installActions(){ $('install').hidden=setupRequested;$('run').hidden=!setupRequested;$('reinstall').hidden=!setupRequested; }
const maxFiles=20,maxBytes=100*1024*1024;
function uuid(){const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;const h=Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');}
function status(msg){$('message').textContent=msg;}
function label(kind,type=$('type').value,plural=false){if(kind==='Ticket'){const name=plural?'tickets':'ticket';return type==='Flotillas'?name+' flotilla':type==='Vales prepagados'?name+' vale prepagado':name;}return type==='Vales prepagados'?(plural?'vales prepagados':'vale prepagado'):(plural?'vales':'vale');}
function counts(){const docs=queue.flatMap(x=>x.documents||[]),t=docs.filter(x=>x.kind==='Ticket').length,v=docs.filter(x=>x.kind==='Vale').length;return [t?t+' '+label('Ticket',$('type').value,t!==1):'',v?v+' '+label('Vale',$('type').value,v!==1):''].filter(Boolean).join(' · ')||'Sin comprobantes reconocidos';}
function complete(x){return x.saved||!!x.analysisId&&x.documents?.length>0&&x.documents.every(d=>d.folio.trim());}
function updateSummary(){$('summary').textContent=queue.length?counts()+' · '+queue.length+(queue.length===1?' captura':' capturas')+' · '+queue.filter(x=>x.saved).reduce((n,x)=>n+(x.documents?.length||0),0)+' guardados':'Sin documentos. Coloca los comprobantes en el escáner.';}
function buttons(){const ready=!!client&&!!$('station').value&&$('date').checkValidity()&&!busy,first=queue.length===0;$('find-client').disabled=busy||!first;for(const id of ['client','type','station','date'])$(id).disabled=busy||!first;$('start').textContent='Escanear comprobantes';$('start').disabled=!ready||!connected||checking||startedSaving||queue.length>=maxFiles;$('file').disabled=!ready||startedSaving||queue.length>=maxFiles;$('save').disabled=!ready||!queue.some(x=>!x.saved)||!queue.every(complete);$('discard').disabled=busy||selected<0||queue[selected]?.saved||queue[selected]?.attempted;$('reset').disabled=busy||!queue.length||queue.some(x=>x.saved||x.attempted);$('check').disabled=busy||checking;$('ocr-run').disabled=busy||!queue[selected]||queue[selected].saved;}

async function response(r){if(!r.ok){const j=await r.json().catch(()=>({}));throw Object.assign(Error(j.error||'Error HTTP '+r.status),{installed:j.installed===true});}return r;}

let zoom=1,fitPage=false,editorItem=null,cropMode=false,selection=null,drag=null,editorRevision=0;
const viewport=$('viewport'),stage=$('image-stage'),image=$('image');
function canCrop(x){return !!x&&!x.pdf&&!x.saved&&!x.attempted&&!busy&&!startedSaving;}
function layoutImage(){
 if(stage.hidden||!image.naturalWidth||!viewport.clientWidth)return;
 const w=Math.max(1,viewport.clientWidth-18),h=Math.max(1,viewport.clientHeight-18);
 const fit=fitPage?Math.min(w,h*image.naturalWidth/image.naturalHeight):w;
 stage.style.width=Math.max(1,Math.round(fit*zoom))+'px';
 $('zoom-label').textContent=Math.round(zoom*100)+'%';
}
function setZoom(value,fit=false){zoom=Math.max(.25,Math.min(5,value));fitPage=fit;layoutImage();}
function clearSelection(){selection=null;drag=null;$('crop-box').hidden=true;$('crop-apply').disabled=true;}
function cancelCrop(){editorRevision++;cropMode=false;clearSelection();stage.dataset.cropping='false';}
function editorRender(x){
 if(editorItem!==x){cancelCrop();editorItem=x;zoom=1;fitPage=false;viewport.scrollTop=0;viewport.scrollLeft=0;}
 if(cropMode&&!canCrop(x))cancelCrop();
 const show=!!x&&!x.pdf;
 stage.hidden=!show;$('editor').hidden=!show;
 if(show){
  const src=cropMode?x.url:(x.cropUrl||x.url);
  if(image.getAttribute('src')!==src)image.src=src;
  layoutImage();
 }else image.removeAttribute('src');
 $('crop').disabled=!canCrop(x)||cropMode;$('crop-reset').hidden=!x?.crop||cropMode;$('crop-reset').disabled=!canCrop(x);
 $('crop-actions').hidden=!cropMode;stage.dataset.cropping=String(cropMode);
 $('editor-note').textContent=x?.crop?'Recorte aplicado. El escaneo original se conserva.':'Acerca el ticket o recorta los márgenes. El original se conserva.';
}
image.addEventListener('load',layoutImage);
window.addEventListener('resize',layoutImage);
$('zoom-out').addEventListener('click',()=>setZoom(zoom/1.25,fitPage));
$('zoom-in').addEventListener('click',()=>setZoom(zoom*1.25,fitPage));
$('zoom-fit').addEventListener('click',()=>setZoom(1,true));
$('crop').addEventListener('click',()=>{
 const x=queue[selected];if(!canCrop(x))return;
 cropMode=true;clearSelection();zoom=1;fitPage=true;viewport.scrollTop=0;viewport.scrollLeft=0;editorRender(x);
});
$('crop-cancel').addEventListener('click',()=>{cancelCrop();editorRender(queue[selected]);});
$('crop-reset').addEventListener('click',async()=>{
 const x=queue[selected];if(!canCrop(x)||!x.crop)return;
 if(x.cropUrl)URL.revokeObjectURL(x.cropUrl);delete x.cropUrl;delete x.crop;cancelCrop();zoom=1;fitPage=false;editorRender(x);busy=true;try{await analyze(x);}finally{busy=false;render();}
});
function point(e){const r=image.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};}
function selectionFrom(a,b){
 selection={left:Math.min(a.x,b.x),top:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)};
 const box=$('crop-box');for(const k of ['left','top','width','height'])box.style[k]=selection[k]*100+'%';box.hidden=false;
 $('crop-apply').disabled=selection.width*image.naturalWidth<8||selection.height*image.naturalHeight<8;
}
stage.addEventListener('pointerdown',e=>{if(!cropMode||!canCrop(queue[selected])||!image.naturalWidth||e.button!==0)return;e.preventDefault();drag={id:e.pointerId,start:point(e)};stage.setPointerCapture(e.pointerId);selectionFrom(drag.start,drag.start);});
stage.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)selectionFrom(drag.start,point(e));});
stage.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId){selectionFrom(drag.start,point(e));drag=null;}});
stage.addEventListener('pointercancel',()=>{clearSelection();});
$('crop-apply').addEventListener('click',async()=>{
 const x=queue[selected];if(!cropMode||!selection||!canCrop(x))return;
 const w=image.naturalWidth,h=image.naturalHeight,l=Math.floor(selection.left*w),t=Math.floor(selection.top*h),r=Math.min(w,Math.ceil((selection.left+selection.width)*w)),b=Math.min(h,Math.ceil((selection.top+selection.height)*h));
 if(r-l<8||b-t<8)return;
 if((r-l)*(b-t)>50_000_000){status('La imagen es demasiado grande para recortar.');return;}
 const revision=++editorRevision;
 try{
  $('crop-apply').disabled=true;
  const canvas=document.createElement('canvas');canvas.width=r-l;canvas.height=b-t;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('No se pudo preparar el recorte.');
  ctx.drawImage(image,l,t,r-l,b-t,0,0,r-l,b-t);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(revision!==editorRevision||queue[selected]!==x||!cropMode||!canCrop(x))return;
  if(!blob)throw Error('No se pudo preparar el recorte.');
  if(x.cropUrl)URL.revokeObjectURL(x.cropUrl);
  x.crop=[l,t,r-l,b-t];x.cropUrl=URL.createObjectURL(blob);
  cancelCrop();zoom=1;fitPage=false;viewport.scrollTop=0;viewport.scrollLeft=0;editorRender(x);status('Recorte aplicado. Leyendo folios del recorte…');busy=true;try{await analyze(x);}finally{busy=false;render();}status('Recorte aplicado. Se conserva el original.');
 }catch(e){if(revision===editorRevision){$('crop-apply').disabled=false;status(e.message);}}
});
function releaseCapture(x){URL.revokeObjectURL(x.url);if(x.cropUrl)URL.revokeObjectURL(x.cropUrl);}
function queryFor(x){const q=new URLSearchParams({type:$('type').value,station:$('station').value,kind:x.kind,name:x.name});if(x.crop)q.set('crop',JSON.stringify(x.crop));return q;}
async function analyze(x,preserve=false){
 const saved=x.documents?.map(d=>({...d})),q=queryFor(x);q.set('analizar','1');
 x.analysisId='';x.analysisError='';$('ocr-status').textContent='Leyendo los folios de la captura…';
 try{const res=await response(await fetch(api+'?'+q,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:x.blob}));const d=await res.json();
  x.analysisId=d.analysisId;x.documents=d.documents;
  if((x.attempted||preserve)&&saved?.length&&saved.every(d=>x.documents.some(s=>s.source===d.source&&s.page===d.page)))x.documents=saved;
 }catch(e){x.analysisError=e.message;x.documents=saved||[];}
 render();
}
function docNode(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function renderDocuments(x){
 $('ocr-panel').hidden=!x;$('ocr-docs').replaceChildren();if(!x)return;
 $('ocr-status').textContent=x.analysisError||(!x.analysisId?'Leyendo comprobantes…':x.documents.some(d=>!d.folio.trim())?'Completa los folios que el OCR no pudo leer.':'Verifica los folios y la cantidad antes de guardar.');
 const locked=busy||x.saved||x.attempted;
 for(const [i,d] of (x.documents||[]).entries()){
  const row=docNode('div',undefined,'scan-ocr-row'),heading=docNode('div','Comprobante '+(i+1)+' · Hoja '+d.page,'scan-ocr-title'),kindLabel=docNode('label','Documento'),kind=docNode('select');
  for(const k of ['Ticket','Vale']){const option=docNode('option',label(k));option.value=k;kind.append(option);}kind.value=d.kind;kind.disabled=locked;kind.onchange=()=>{d.kind=kind.value;updateSummary();buttons();};kindLabel.append(kind);
  const folioLabel=docNode('label','Folio'),folio=docNode('input');folio.value=d.folio;folio.maxLength=100;folio.required=true;folio.placeholder='Escribe el folio';folio.disabled=locked;folio.oninput=()=>{d.folio=folio.value;buttons();};folioLabel.append(folio);
  const actions=docNode('div',undefined,'scan-ocr-actions'),add=docNode('button','+ Otro','outline'),remove=docNode('button','Quitar','outline');add.type=remove.type='button';add.disabled=locked||x.documents.length>=100;remove.disabled=locked||x.documents.length<=1;
  add.onclick=()=>{x.documents.splice(i+1,0,{...d,folio:'',warning:'Folio agregado manualmente. Se conserva la misma imagen.'});render();};remove.onclick=()=>{x.documents.splice(i,1);render();};actions.append(add,remove);
  row.append(heading,kindLabel,folioLabel,actions);if(d.warning)row.append(docNode('small',d.warning));$('ocr-docs').append(row);
 }
}
$('ocr-run').addEventListener('click',async()=>{const x=queue[selected];if(!x||x.saved||busy)return;busy=true;render();try{await analyze(x,true);}finally{busy=false;render();}});


function render(){
 const x=queue[selected];editorRender(x);$('pdf').hidden=!x||!x.pdf;$('placeholder').hidden=!!x;if(x?.pdf)$('pdf').href=x.url;else $('pdf').removeAttribute('href');
 updateSummary();renderDocuments(x);
 $('preview-nav').hidden=!queue.length;$('preview-position').textContent=x?'Captura '+(selected+1)+' de '+queue.length+(x.saved?' · Guardado':''):'';
 $('preview-prev').disabled=busy||selected<=0;$('preview-next').disabled=busy||selected>=queue.length-1;
 buttons();
}
$('preview-prev').addEventListener('click',()=>{if(!busy&&selected>0){selected--;render();}});
$('preview-next').addEventListener('click',()=>{if(!busy&&selected<queue.length-1){selected++;render();}});
function reset(){for(const x of queue)releaseCapture(x);queue=[];selected=-1;groupId=null;startedSaving=false;$('file').value='';setDate();render();}
async function add(b,name){if(!b.size||b.size>25*1024*1024)throw Error('Archivo vacío o mayor de 25 MiB.');if(queue.length>=maxFiles||queue.reduce((s,x)=>s+x.blob.size,0)+b.size>maxBytes)throw Error('Límite del grupo: 20 capturas o 100 MiB. Guarda antes de continuar.');if(!groupId)groupId=uuid();const kind=$('type').value==='ARY Vales'&&queue.length?'Vale':'Ticket';const x={blob:b,name,kind,pdf:b.type==='application/pdf'||/\.pdf$/i.test(name),url:URL.createObjectURL(b),id:uuid(),saved:false,attempted:false,documents:[]};queue.push(x);selected=queue.length-1;$('file').value='';render();await analyze(x);}

let dateManual=false;
function setDate(){dateManual=false;const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Monterrey',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const o=Object.fromEntries(p.map(x=>[x.type,x.value]));$('date').value=o.year+'-'+o.month+'-'+o.day;}
$('client').addEventListener('input',()=>{client=null;const id=++seq;clearTimeout(timer);const n=$('client').value.trim();$('client-name').textContent=n?'Buscando cliente…':'Escribe el número de cliente';buttons();if(!/^\d{1,10}$/.test(n)){if(n)$('client-name').textContent='Número inválido';return;}timer=setTimeout(async()=>{try{const c=await(await response(await fetch(api+'?cliente='+encodeURIComponent(n),{cache:'no-store'}))).json();if(id!==seq)return;client=c;$('client-name').textContent=c.name;status('Cliente listo para escanear.');}catch(e){if(id===seq)$('client-name').textContent=e.message;}finally{if(id===seq)buttons();}},350);});

const clientDialog=$('client-dialog'),clientQuery=$('client-query'),clientResults=$('client-results'),clientSearchStatus=$('client-search-status');
let clientSearchSeq=0,clientSearchTimer=null,clientSearchPage=1,clientSearchAbort=null;
function resetClientSearch(){
 clearTimeout(clientSearchTimer);clientSearchAbort?.abort();clientSearchSeq++;clientResults.replaceChildren();$('client-pages').hidden=true;
}
function makeClientButton(label,cls,fn){
 const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.addEventListener('click',fn);return b;
}
function clientRow(item){
 const row=document.createElement('div');row.className='scan-client-result';
 const info=document.createElement('div');info.className='scan-client-result-info';
 const name=document.createElement('strong');name.textContent=item.name;
 const no=document.createElement('input');no.type='text';no.readOnly=true;no.value=String(item.number);no.setAttribute('aria-label','Número del cliente '+item.name);no.addEventListener('focus',()=>no.select());
 info.append(name,no);
 const actions=document.createElement('div');actions.className='scan-client-result-actions';
 actions.append(makeClientButton('Copiar número','outline',async()=>{
  try{await navigator.clipboard.writeText(no.value);clientSearchStatus.textContent='Número '+no.value+' copiado.';}
  catch{no.focus();no.select();clientSearchStatus.textContent='Número seleccionado. Presiona Ctrl+C para copiarlo.';}
 }),makeClientButton('Usar cliente','primary',()=>{
  if(busy||queue.length)return;
  $('client').value=no.value;clientDialog.close();$('client').dispatchEvent(new Event('input',{bubbles:true}));$('client').focus();
 }));
 row.append(info,actions);return row;
}
async function runClientSearch(page=1){
 resetClientSearch();const query=clientQuery.value.trim();if(!clientDialog.open)return;
 if(query.length<2){clientSearchStatus.textContent='Escribe al menos dos caracteres.';return;}
 const id=clientSearchSeq;clientSearchPage=page;clientSearchAbort=new AbortController();clientSearchStatus.textContent='Consultando Polaris…';
 try{
  const q=new URLSearchParams({buscarCliente:query,page:String(page)});
  const data=await(await response(await fetch(api+'?'+q,{cache:'no-store',signal:clientSearchAbort.signal}))).json();
  if(id!==clientSearchSeq||!clientDialog.open)return;
  for(const item of data.clients)clientResults.append(clientRow(item));
  clientSearchStatus.textContent=data.total?data.total+' clientes encontrados.':'No se encontraron clientes.';
  $('client-pages').hidden=!data.total||(!data.more&&page===1);$('client-prev').disabled=page===1;$('client-next').disabled=!data.more;$('client-page').textContent='Página '+page+' de '+Math.ceil(data.total/30);
 }catch(e){if(id===clientSearchSeq&&e.name!=='AbortError')clientSearchStatus.textContent=e.message;}
}
$('find-client').addEventListener('click',()=>{
 if(busy||queue.length)return;
 resetClientSearch();clientQuery.value='';clientSearchPage=1;clientSearchStatus.textContent='Escribe al menos dos caracteres.';clientDialog.showModal();clientQuery.focus();
});
$('client-close').addEventListener('click',()=>clientDialog.close());
clientDialog.addEventListener('close',resetClientSearch);
clientQuery.addEventListener('input',()=>{resetClientSearch();clientSearchStatus.textContent=clientQuery.value.trim().length<2?'Escribe al menos dos caracteres.':'Buscando…';clientSearchTimer=setTimeout(()=>runClientSearch(1),300);});
$('client-prev').addEventListener('click',()=>{if(clientSearchPage>1)runClientSearch(clientSearchPage-1);});
$('client-next').addEventListener('click',()=>runClientSearch(clientSearchPage+1));

async function local(path,method='GET'){try{return await response(await fetch(agent+path,{method,headers:{'X-ARY-Scanner':'1'},cache:'no-store',signal:AbortSignal.timeout(path==='/status'?15000:150000)}));}catch(e){if(e instanceof TypeError)throw Error('No se puede conectar al agente Canon. Si estaba configurado con HTTP, usa Instalar o reparar agente para HTTPS. Permite acceso local en el navegador si se solicita.');throw e;}}
async function checkDevice(){if(document.getElementById('scanner-captura').hidden||busy||checking)return;checking=true;buttons();try{$('device-status').textContent='Detectando Canon…';const d=await(await local('/status')).json();if(!d.name)throw Error('El agente no confirmó el Canon.');connected=true;if(d.installed===true)rememberSetup();$('quality-update').hidden=d.version==='0.2.70';$('device-status').textContent=d.name+' · conectado'+(d.version==='0.2.70'?' · Agente actualizado':'');}catch(e){connected=false;$('quality-update').hidden=true;if(e.installed)rememberSetup();$('device-status').textContent=e.message;}finally{$('device-panel').dataset.connected=String(connected);$('connect').hidden=connected;installActions();checking=false;buttons();}}
$('check').addEventListener('click',checkDevice);
window.addEventListener('focus',()=>{if(!busy&&!checking)checkDevice();});
$('install').addEventListener('click',()=>{rememberSetup();installActions();status('Abre INSTALAR_CANON_ARY_0270.bat desde Descargas, acepta el permiso de administrador y vuelve a esta pantalla.');});
$('run').addEventListener('click',()=>{status('Autoriza abrir el agente ARY si Windows o Chrome lo solicitan. Se comprobará la conexión automáticamente.');});
$('reinstall').addEventListener('click',()=>{$('install').hidden=false;$('install').click();});
installActions();
window.setInterval(()=>{if(!document.hidden&&(!connected||!$('quality-update').hidden)&&!busy&&!checking)checkDevice();},15000);

$('start').addEventListener('click',async()=>{if(!queue.length&&!dateManual)setDate();if(!client||!$('station').value||!$('date').checkValidity()||!connected||busy||checking||startedSaving)return;busy=true;buttons();status('Escaneando… no muevas el documento.');try{const r=await local('/scan','POST');await add(await r.blob(),'Canon-'+Date.now()+'.png');status('Captura agregada. Revisa los folios detectados o escanea otra hoja.');}catch(e){status(e.message);connected=false;}finally{busy=false;render();if(!connected)checkDevice();}});
$('file').addEventListener('change',async()=>{if(!queue.length&&!dateManual)setDate();if(!client||!$('station').value||!$('date').checkValidity()||busy||startedSaving)return;const f=$('file').files[0];if(!f)return;busy=true;buttons();try{if(!/\.(pdf|png|jpe?g)$/i.test(f.name))throw Error('Solo PDF, PNG o JPG.');await add(f,f.name);status('Captura agregada. Revisa los folios detectados.');}catch(e){status(e.message);}finally{busy=false;render();}});

$('discard').addEventListener('click',()=>{const x=queue[selected];if(!x||x.saved||x.attempted||busy)return;releaseCapture(x);queue.splice(selected,1);selected=Math.min(selected,queue.length-1);if(!queue.length){groupId=null;startedSaving=false;}if(queue.length&&queue.every(x=>x.saved)){reset();window.dispatchEvent(new Event('ary-scanner-saved'));status('Grupo guardado; se retiró la captura duplicada. Coloca el siguiente ticket.');return;}render();status('Captura retirada.');});
$('reset').addEventListener('click',()=>{if(!busy&&!queue.some(x=>x.saved||x.attempted)&&queue.length&&confirm('¿Descartar todas las capturas sin guardar?')){reset();status('Grupo cancelado.');}});
$('save').addEventListener('click',async()=>{if(!client||!$('station').value||!$('date').checkValidity()||busy||!queue.length||!queue.every(complete))return;busy=true;startedSaving=true;render();try{for(const [i,x] of queue.entries()){if(x.saved)continue;x.attempted=true;status('Guardando '+(i+1)+' de '+queue.length+' capturas…');const q=queryFor(x);q.set('clientNo',String(client.number));q.set('archiveDate',$('date').value);q.set('groupId',groupId);q.set('captureId',x.id);const docs=x.documents.map(({source,folio,kind})=>({source,folio:folio.trim(),kind}));const r=await fetch(api+'?'+q,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-ARY-Analysis':x.analysisId,'X-ARY-Documents':encodeURIComponent(JSON.stringify(docs))},body:x.blob});if(r.status===409){x.attempted=false;await response(r);}const result=await(await response(r)).json();x.saved=true;count+=result.added+result.duplicates;$('count').textContent=String(count);render();}const summary=counts(),n=queue.flatMap(x=>x.documents).length;reset();window.dispatchEvent(new Event('ary-scanner-saved'));status('Grupo guardado correctamente: '+n+' comprobantes · '+summary+'.');}catch(e){status(e.message+' Se conservan las capturas. Reintenta guardar o vuelve a leer OCR.');}finally{busy=false;render();}});

window.addEventListener('beforeunload',e=>{if(queue.some(x=>!x.saved)){e.preventDefault();e.returnValue='';}});
window.addEventListener('ary-scanner-tab',e=>{if(e.detail?.id==='scanner-captura'){layoutImage();checkDevice();}});
$('station').addEventListener('change',buttons);
$('date').addEventListener('input',()=>{dateManual=true;buttons();});
window.addEventListener('focus',()=>{if(!queue.length&&!busy&&!dateManual){setDate();buttons();}});
async function loadStations(){
 try{
  const d=await(await response(await fetch(api+'?estaciones=1',{cache:'no-store'}))).json();
  for(const s of d.stations||[]){
   const option=[...$('station').options].find(o=>o.value===s.key);
   if(option&&s.noEs!=null)option.textContent=s.key+' · '+s.name+(new RegExp('\\b'+s.noEs+'\\b').test(s.name)?'':' · '+s.noEs);
  }
  $('station-note').textContent=$('station').options.length<=1?'No tienes estaciones autorizadas. Solicita acceso al administrador.':d.warning||'Catálogo confirmado desde Polaris.';
 }catch(e){$('station-note').textContent=$('station').options.length<=1?'No tienes estaciones autorizadas. Solicita acceso al administrador.':'No se pudo consultar Polaris. Selecciona por nombre.';}
}
setDate();render();loadStations();
})();