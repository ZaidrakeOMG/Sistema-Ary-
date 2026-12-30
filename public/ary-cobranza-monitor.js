(()=>{
 const app=document.getElementById('cb-monitor-app');if(!app)return;
 const $=id=>document.getElementById(id),zone='America/Mexico_City';
 const df=new Intl.DateTimeFormat('es-MX',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
 const tf=new Intl.DateTimeFormat('es-MX',{timeZone:zone,hour:'2-digit',minute:'2-digit'});
 const local=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
 const date=v=>v?v.split('-').reverse().join('/'):'—',stamp=v=>v?df.format(new Date(v)):'Sin registro',time=v=>v?tf.format(new Date(v)):'—';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const days=(a,b)=>{const out=[];for(let t=Date.parse(a+'T00:00:00Z');t<=Date.parse(b+'T00:00:00Z');t+=86400000)out.push(new Date(t).toISOString().slice(0,10));return out;};
 const byDay=rows=>new Map(rows.map(r=>[r.usuario_id+':'+r.fecha,r]));
 const byUser=rows=>new Map(rows.map(r=>[r.usuario_id,r]));
 const num=v=>Number(v)||0;
 const latest=(...values)=>values.filter(Boolean).sort((a,b)=>new Date(b)-new Date(a))[0];
 const badge=(text,good)=>el('span',text,'cb-pill '+(good?'cb-ok':'cb-sin_vencimiento'));
 const cellBadge=(text,good)=>{const td=el('td');td.append(badge(text,good));return td;};
 const userCell=u=>{const td=el('td',u.nombre,'cb-table-user');if(!u.activo)td.append(el('small','Cuenta inactiva'));return td;};
 const empty=(tbody,n,text)=>{const tr=el('tr'),td=el('td',text);td.colSpan=n;tr.append(td);tbody.replaceChildren(tr);};
 let data=null,running=false,applied=null;
 function dateToday(){$('cm-from').value=$('cm-to').value=local.format(new Date());}
 function render(){
  if(!data)return;
  const d=data,chosen=$('cm-user').value,staff=d.staff.filter(u=>!chosen||String(u.id)===chosen),ids=new Set(staff.map(u=>u.id));
  const activity=byDay(d.activity),uploads=byDay(d.uploads),consultations=byDay(d.consultations),
   lastActivity=byUser(d.lastActivity),lastConsultation=byUser(d.lastConsultation),lastUpload=byUser(d.lastUpload);
  const inRange=r=>ids.has(r.usuario_id)&&r.fecha>=d.from&&r.fecha<=d.to;
  const totals=d.uploads.filter(inRange).reduce((s,r)=>s+num(r.reportes),0),reviewCount=d.consultations.filter(inRange).reduce((s,r)=>s+num(r.consultas),0);
  const login=latest(...staff.map(u=>lastActivity.get(u.id)?.ultimo_login));
  const access=latest(...staff.map(u=>latest(lastActivity.get(u.id)?.ultimo_acceso,lastConsultation.get(u.id)?.ultima_consulta,lastUpload.get(u.id)?.ultima_carga)));
  const cards=[['Último inicio de sesión',stamp(login),true],['Última actividad registrada',stamp(access),true],['PDF en el periodo',String(totals),false],['Consultas en el periodo',String(reviewCount),false]];
  $('cm-kpis').replaceChildren(...cards.map(([label,value,isDate])=>{const c=el('article',undefined,'cb-kpi');c.append(el('span',label),el('strong',value,isDate?'cb-date-value':''));return c;}));
  const todayRows=staff.map(u=>{
   const k=u.id+':'+d.today,a=lastActivity.get(u.id),c=lastConsultation.get(u.id),l=lastUpload.get(u.id),review=consultations.get(k),up=uploads.get(k);
   const tr=el('tr');tr.append(userCell(u),el('td',stamp(a?.ultimo_login)),el('td',stamp(latest(a?.ultimo_acceso,c?.ultima_consulta,l?.ultima_carga))),el('td',String(num(up?.reportes)),'cb-num'),cellBadge(review?num(review.consultas)+' consulta(s)':'Sin registro',!!review),el('td',stamp(c?.ultima_consulta)));return tr;
  });
  $('cm-date').textContent=date(d.today);$('cm-range').textContent=date(d.from)+' – '+date(d.to);
  if(todayRows.length)$('cm-today-rows').replaceChildren(...todayRows);else empty($('cm-today-rows'),6,'No hay colaboradores asignados a Bitácoras.');
  const trs=[];
  for(const day of days(d.from,d.to).reverse())for(const u of staff){
   const k=u.id+':'+day,a=activity.get(k),l=uploads.get(k),c=consultations.get(k),seen=!!(a||l||c);
   const tr=el('tr');tr.append(el('td',date(day)),userCell(u),cellBadge(seen?'Registrada':'Sin registro',seen),el('td',time(a?.ultimo_login)),el('td',time(latest(a?.ultimo_acceso,c?.ultima_consulta,l?.ultima_carga))),el('td',String(num(l?.reportes)),'cb-num'),el('td',time(l?.ultima_carga)),el('td',c?String(c.consultas):'Sin registro','cb-num'),el('td',time(c?.ultima_consulta)));trs.push(tr);
  }
  if(trs.length)$('cm-history-rows').replaceChildren(...trs);else empty($('cm-history-rows'),9,'Sin colaboradores con seguimiento.');
 }
 async function load({silent=false}={}){
  if(running||!$('cm-from').value||!$('cm-to').value)return;
  if($('cm-from').value>$('cm-to').value){$('cm-message').textContent='La fecha inicial no puede ser posterior a la final.';return;}
  running=true;$('cm-refresh').disabled=true;if(!silent)$('cm-message').textContent='Consultando actividad…';
  const range={desde:$('cm-from').value,hasta:$('cm-to').value};
  try{
   const r=await fetch('/modulos/cobranza-monitoreo/api/resumen?'+new URLSearchParams(range),{cache:'no-store'}),result=await r.json();
   if(!r.ok)throw Error(result.error||'No fue posible consultar el monitoreo.');
   const previous=$('cm-user').value;data=result;applied=range;
   const options=[new Option('Todos los colaboradores',''),...data.staff.map(u=>new Option(u.nombre+(u.activo?'':' (inactivo)'),String(u.id)))];
   $('cm-user').replaceChildren(...options);if(data.staff.some(u=>String(u.id)===previous))$('cm-user').value=previous;
   render();$('cm-message').classList.remove('cb-error');$('cm-message').textContent='Actualizado: '+df.format(new Date());
  }catch(e){data=null;$('cm-kpis').replaceChildren();empty($('cm-today-rows'),6,'Información no disponible.');empty($('cm-history-rows'),9,'Información no disponible.');$('cm-message').classList.add('cb-error');$('cm-message').textContent=e.message;}
  finally{running=false;$('cm-refresh').disabled=false;}
 }
 $('cm-refresh').onclick=()=>load();$('cm-today').onclick=()=>{dateToday();load();};$('cm-user').onchange=render;
 dateToday();load();
 setInterval(()=>{if(!document.hidden&&applied&&applied.desde===$('cm-from').value&&applied.hasta===$('cm-to').value)load({silent:true});},60000);
})();
