'use strict';
const $=id=>document.getElementById(id);
const API=location.protocol+'//'+location.hostname+':4000';
const APP='Tarjetas por vencer';
const token=localStorage.getItem('token');
const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
let rows=[],pending=[],meta=null;
const now=new Date();
$('month').value=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
function message(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error)}
async function get(path){
 const response=await fetch(API+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'});
 if(response.status===401||response.status===403)throw new Error('Sesión o permiso no válido. Solicita acceso a un administrador.');
 if(response.status===404)throw new Error('El servidor aún no tiene habilitado el servicio de flotillas.');
 if(!response.ok)throw new Error('No se pudo consultar el servidor ('+response.status+').');
 return response.json();
}
function fmt(code){return months[code%100-1]+' de '+(2000+Math.floor(code/100))}
function validCode(code){return Number.isInteger(code)&&code>=1&&code<=9912&&code%100>=1&&code%100<=12}
function normalize(r){
 const code=Number(r.FechaExpiracion);
 if(!validCode(code)||r.NoCliente==null||r.NoVehiculo==null||!['INCLUIR','REVISAR'].includes(r.Resultado))throw new Error('El servidor devolvió datos con un formato inválido.');
 return {id:String(r.NoCliente),name:String(r.NombreCompleto??''),vehicle:String(r.NoVehiculo),card:String(r.NoTarjeta??''),model:String(r.Modelo??''),plates:String(r.Placas??''),economic:String(r.NumeroEconomico??''),code,status:r.Resultado,reason:String(r.Motivo??'')};
}
function priority(code){
 const base=Number(meta.currentCode), next=(base%100===12?base+89:base+1);
 return code<base?['Vencida','urgent']:code===base?['Urgente','urgent']:code===next?['Prioridad alta','high']:['Preventiva','normal'];
}
function td(tr,value,cls){const el=document.createElement('td');if(cls)el.className=cls;el.textContent=String(value??'');tr.append(el);return el}
function fill(id,data,columns,draw){const body=$(id);body.replaceChildren();if(!data.length){const tr=document.createElement('tr');const cell=td(tr,'Sin registros para mostrar');cell.colSpan=columns;body.append(tr);return}for(const item of data){const tr=document.createElement('tr');draw(tr,item);body.append(tr)}}
function badge(tr,code){const p=priority(code),cell=td(tr,''),span=document.createElement('span');span.className='pill '+p[1];span.textContent=p[0];cell.append(span)}
function render(){
 if(!meta)return;
 const q=$('search').value.trim().toLocaleLowerCase('es');
 const match=r=>[r.id,r.name,r.vehicle,r.card,r.model,r.plates,r.economic].some(x=>x.toLocaleLowerCase('es').includes(q));
 const selected=rows.filter(match), review=pending.filter(match);
 const groups=new Map();
 for(const r of selected){const k=JSON.stringify([r.id,r.code]);if(!groups.has(k))groups.set(k,{...r,vehicles:new Set()});groups.get(k).vehicles.add(r.vehicle)}
 const summary=[...groups.values()].sort((a,b)=>a.code-b.code||b.vehicles.size-a.vehicles.size||Number(a.id)-Number(b.id));
 const unique=a=>new Set(a.map(r=>JSON.stringify([r.id,r.vehicle]))).size;
 $('total').textContent=unique(selected);$('clients').textContent=new Set(selected.map(r=>r.id)).size;
 $('urgent').textContent=unique(selected.filter(r=>priority(r.code)[1]==='urgent'));$('high').textContent=unique(selected.filter(r=>priority(r.code)[1]==='high'));
 fill('summary',summary,5,(tr,r)=>{td(tr,r.id);td(tr,r.name);td(tr,r.vehicles.size,'num');td(tr,fmt(r.code));badge(tr,r.code)});
 fill('detail',selected,9,(tr,r)=>{[r.id,r.name,r.vehicle,r.card,r.model,r.plates,r.economic,fmt(r.code)].forEach(x=>td(tr,x));badge(tr,r.code)});
 fill('review',review,6,(tr,r)=>{[r.id,r.name,r.vehicle,r.card,fmt(r.code),r.reason].forEach(x=>td(tr,x))});
 $('reviewPanel').hidden=!review.length;$('reviewNote').hidden=!pending.length;$('reviewNote').textContent=pending.length+' registro(s) por verificar en el periodo completo, no incluidos en el reporte. Los criterios por estación y tipo de tarjeta aún requieren validación operativa.';
 $('summaryPanel').hidden=$('view').value==='detail';$('detailPanel').hidden=$('view').value==='summary';
 $('printMeta').textContent=$('period').textContent+(q?' | Filtro: '+$('search').value.trim():'')+' | Generado: '+new Date().toLocaleString('es-MX');
}
async function load(e){
 e.preventDefault();$('load').disabled=true;$('report').hidden=true;rows=[];pending=[];meta=null;message('Consultando Polaris…');
 try{
 const from=$('month').value,n=Number($('months').value);
 const data=await get('/api/flotillas/vencimientos?'+new URLSearchParams({desde:from,meses:String(n)}));
 if(!Array.isArray(data.rows)||!validCode(Number(data.currentCode))||!validCode(Number(data.fromCode))||!validCode(Number(data.toCode)))throw new Error('Respuesta del servidor incompleta.');
 meta=data;const normalized=data.rows.map(normalize).sort((a,b)=>a.code-b.code||Number(a.id)-Number(b.id)||Number(a.vehicle)-Number(b.vehicle));
 rows=normalized.filter(r=>r.status==='INCLUIR');pending=normalized.filter(r=>r.status==='REVISAR');
 $('period').textContent=fmt(Number(meta.fromCode))+' — '+fmt(Number(meta.toCode));
 $('search').value='';$('report').hidden=false;render();message('Consulta completada. Solo lectura; los casos por verificar se muestran aparte.');
 }catch(err){message(err.message||'Error de conexión.',true)}finally{$('load').disabled=false}
}
$('filters').addEventListener('submit',load);$('search').addEventListener('input',render);$('view').addEventListener('change',render);$('pdf').addEventListener('click',()=>{render();window.print()});
(async()=>{
 if(!token){location.replace('/login.html');return}
 try{
 const data=await get('/api/me'),user=data.user;
 if(!user)throw new Error('No se pudo validar la sesión.');
 if(!['admin','superadmin'].includes(String(user.rol||'').trim().toLowerCase().replace(/[ _-]/g,''))){
 const perms=await get('/api/apps-permitidas/'+encodeURIComponent(String(user.correo||'').trim().toLowerCase()));
 if(!Array.isArray(perms.apps)||!perms.apps.includes(APP))throw new Error('No tienes permiso para este módulo.');
 }
 $('load').disabled=false;message('Selecciona el periodo y consulta. La base Polaris no se modifica.');
 }catch(err){message(err.message||'No se pudo verificar el acceso.',true)}
})();
