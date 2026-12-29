(()=>{
 const app=document.getElementById('cb-app');if(!app)return;
 const $=id=>document.getElementById(id),api='/modulos/cobranza/api/reportes';
 const money=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
 const date=v=>v?v.split('-').reverse().join('/'):'—';
 const timestamp=v=>v?new Date(v).toLocaleString('es-MX',{timeZone:'America/Mexico_City',dateStyle:'short',timeStyle:'short'}):'—';
 const states={vencido:'Vencido',hoy:'Vence hoy',proximo:'Próximo a vencer',vigente:'Vigente',sin_vencimiento:'Sin vencimiento'};
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 let data=null,loading=false;
 function message(text,error=false){$('cb-message').textContent=text;$('cb-message').classList.toggle('cb-error',error);}
 const sum=rows=>rows.reduce((a,r)=>a+Math.round(Number(r.saldo)*100),0)/100;
 function kpis(){
  const rows=data.rows,values=[['Saldo total',money.format(sum(rows))],['Vencidos',rows.filter(r=>r.estado==='vencido')],['Vencen hoy',rows.filter(r=>r.estado==='hoy')],['Próximos ('+data.threshold+' días)',rows.filter(r=>r.estado==='proximo')],['Vigentes',rows.filter(r=>r.estado==='vigente')],['Sin vencimiento',rows.filter(r=>r.estado==='sin_vencimiento')]];
  $('cb-kpis').replaceChildren(...values.map(([label,value])=>{const box=el('article',undefined,'cb-kpi');box.append(el('span',label),el('strong',Array.isArray(value)?String(value.length):value));if(Array.isArray(value))box.append(el('small',money.format(sum(value))));return box;}));
 }
 function tables(){
  if(!data)return;
  const station=$('cb-station').value,state=$('cb-state').value,q=$('cb-search').value.trim().toLocaleLowerCase('es-MX');
  const filtered=data.rows.filter(r=>(!station||String(r.estacion_id)===station)&&(!state||r.estado===state)&&(!q||[r.cliente_id,r.cliente_nombre,r.serie,r.folio,r.tipo].join(' ').toLocaleLowerCase('es-MX').includes(q)));
  const blocks=[];const labels=['Cliente','Tipo','Factura / Folio','Fecha','Vencimiento','Días','Estado','Saldo','Pág.'];
  for(const s of data.stations){
   if(station&&String(s.id)!==station)continue;
   const all=data.rows.filter(r=>r.estacion_id===s.id),rows=filtered.filter(r=>r.estacion_id===s.id);
   if((state||q)&&!rows.length)continue;
   const section=el('section',undefined,'cb-panel cb-station'),head=el('div',undefined,'cb-station-head'),title=el('div');
   title.append(el('h2',all[0]?.estacion_nombre||s.name),el('small','Estación '+s.id+' · '+rows.length+' documentos'));
   head.append(title,el('strong',money.format(sum(rows))));section.append(head);
   if(!rows.length){section.append(el('p',data.report?'Sin documentos en este corte.':'Todavía no hay reportes.','cb-empty'));blocks.push(section);continue;}
   const scroll=el('div',undefined,'cb-scroll'),table=el('table'),thead=el('thead'),tr=el('tr');for(const label of labels)tr.append(el('th',label));thead.append(tr);table.append(thead);
   const body=el('tbody');
   // Primero los vencidos más antiguos; luego fecha de vencimiento; sin vencimiento al final.
   rows.sort((a,b)=>(a.fecha_vencimiento||'9999-12-31').localeCompare(b.fecha_vencimiento||'9999-12-31')||a.cliente_id-b.cliente_id);
   for(const r of rows){const line=el('tr'),client=el('td');client.append(el('b',String(r.cliente_id)),el('div',r.cliente_nombre,'cb-client'));line.append(client,el('td',r.tipo),el('td',[r.serie,r.folio].filter(Boolean).join(' ')||'—'),el('td',date(r.fecha_documento)),el('td',date(r.fecha_vencimiento)),el('td',r.dias==null?'—':r.dias>0?'+'+r.dias:String(r.dias),'cb-num'));const stateCell=el('td');stateCell.append(el('span',states[r.estado]||r.estado,'cb-pill cb-'+r.estado));line.append(stateCell,el('td',money.format(Number(r.saldo)),'cb-num'),el('td',String(r.pagina),'cb-num'));body.append(line);}
   table.append(body);scroll.append(table);section.append(scroll);blocks.push(section);
  }
  $('cb-tables').replaceChildren(...(blocks.length?blocks:[el('p','No hay documentos que coincidan con los filtros.','cb-empty')]));
 }
 function show(){
  const selected=$('cb-history').value;
  $('cb-history').replaceChildren(el('option','Último reporte'));
  $('cb-history').firstChild.value='';
  for(const r of data.history){const opt=el('option',date(r.fecha_contable)+' · '+timestamp(r.creado_en)+' · '+r.usuario);opt.value=r.id;$('cb-history').append(opt);}
  if(selected&&data.history.some(r=>String(r.id)===selected))$('cb-history').value=selected;
  const report=data.report;
  $('cb-info').textContent=report?'Corte '+date(report.fecha_contable)+' · '+report.total_documentos+' documentos · '+report.paginas+' páginas · Cargado: '+timestamp(report.creado_en)+' · '+report.usuario+' · Vencimientos al '+date(data.asOf):'No hay ningún reporte cargado.';
  $('cb-info').classList.toggle('cb-warning',Boolean(report&&report.fecha_contable!==data.asOf));
  $('cb-pdf').hidden=!report;if(report)$('cb-pdf').href='/modulos/cobranza/api/pdf?id='+report.id;
  const old=$('cb-station').value;$('cb-station').replaceChildren(el('option','Todas las estaciones'));$('cb-station').firstChild.value='';for(const s of data.stations){const opt=el('option',s.name+' ('+s.id+')');opt.value=s.id;$('cb-station').append(opt);}$('cb-station').value=old;
  kpis();tables();
 }
 async function load(){if(loading)return;loading=true;try{const id=$('cb-history').value,r=await fetch(api+(id?'?id='+encodeURIComponent(id):''),{cache:'no-store'}),body=await r.json();if(!r.ok)throw new Error(body.error||'No fue posible consultar la información');data=body;show();}catch(e){message(e.message,true);}finally{loading=false;}}
 $('cb-history').addEventListener('change',load);for(const id of ['cb-station','cb-state','cb-search'])$(id).addEventListener(id==='cb-search'?'input':'change',tables);
 $('cb-clear').onclick=()=>{for(const id of ['cb-station','cb-state','cb-search'])$(id).value='';tables();};
 $('cb-form').onsubmit=async e=>{e.preventDefault();const file=$('cb-file').files[0];if(!file)return;
  $('cb-submit').disabled=true;message('Leyendo y validando el PDF…');
  try{const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/pdf','X-ARY-Filename':encodeURIComponent(file.name)},body:file}),body=await res.json();if(!res.ok)throw new Error(body.error||'No se pudo guardar.');
   $('cb-file').value='';$('cb-history').value='';message('Reporte guardado: '+body.total_documentos+' documentos · '+money.format(body.total_saldo)+' · '+body.estaciones+' estaciones.');await load();window.dispatchEvent(new Event('ary-cobranza-refresh'));
  }catch(err){message(err.message,true);}finally{$('cb-submit').disabled=false;}
 };
 $('cb-notif').onclick=async()=>{if(!window.isSecureContext||!('Notification'in window)){message('Para los avisos de escritorio, abre ARY por HTTPS confiable.',true);return;}
  const p=await Notification.requestPermission();message(p==='granted'?'Avisos de escritorio activados.':'Permite las notificaciones desde la configuración de tu navegador.',p!=='granted');window.dispatchEvent(new Event('ary-cobranza-refresh'));
 };
 load();
})();
