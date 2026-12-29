(()=>{
 if(!document.getElementById('cb-stats-app'))return;
 const $=id=>document.getElementById(id),fmt=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit'}),local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'});
 const dates=(from,to)=>{const result=[];for(let t=Date.parse(from+'T00:00:00Z');t<=Date.parse(to+'T00:00:00Z');t+=86400000)result.push(new Date(t).toISOString().slice(0,10));return result;};
 const date=v=>v.split('-').reverse().join('/'),time=v=>v?fmt.format(new Date(v)):'—';
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const today=local.format(new Date()),start=new Date(today+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-13);$('cb-from').value=start.toISOString().slice(0,10);$('cb-to').value=today;
 function render(d){
  const days=dates(d.from,d.to),access=new Map(d.activity.map(r=>[r.usuario_id+':'+r.fecha,r])),loads=new Map(d.uploads.map(r=>[r.usuario_id+':'+r.fecha,r]));
  const entries=d.uploads.reduce((a,r)=>a+Number(r.reportes),0),todaySeen=d.activity.filter(r=>r.fecha===d.today).length,todayUploads=d.uploads.filter(r=>r.fecha===d.today).reduce((a,r)=>a+Number(r.reportes_del_dia),0);
  const inRange=days.includes(d.today);
  $('cb-stats-kpis').replaceChildren(...[['Colaboradores con seguimiento',d.staff.length],['Reportes cargados en el periodo',entries],['Accesos de hoy',inRange?todaySeen:'Fuera del periodo'],['Cortes del día cargados hoy',inRange?todayUploads:'Fuera del periodo']].map(([a,b])=>{const box=el('article',undefined,'cb-kpi');box.append(el('span',a),el('strong',String(b)));return box;}));
  const totals=days.map(day=>d.uploads.filter(r=>r.fecha===day).reduce((a,r)=>a+Number(r.reportes),0)),max=Math.max(1,...totals);
  $('cb-chart').replaceChildren(...days.map((day,i)=>{const line=el('div',undefined,'cb-bar-row'),track=el('div',undefined,'cb-bar-track'),bar=el('div',undefined,'cb-bar');bar.style.width=(totals[i]/max*100)+'%';track.append(bar);line.append(el('span',date(day)),track,el('b',String(totals[i])));return line;}));
  const trs=[];for(const day of [...days].reverse()){for(const u of d.staff){const a=access.get(u.id+':'+day),l=loads.get(u.id+':'+day),tr=el('tr'),state=el('td');const recent=day===d.today&&a&&Date.now()-new Date(a.ultimo_acceso).getTime()<180000;state.append(el('span',recent?'Acceso reciente':a?'Registrado':'Sin registro','cb-pill '+(a?'cb-vigente':'cb-sin_vencimiento')));
    tr.append(el('td',date(day)),el('td',u.nombre+(u.activo?'':' (inactivo)')),state,el('td',time(a?.primer_login)),el('td',time(a?.primer_acceso)),el('td',time(a?.ultimo_acceso)),el('td',String(l?.reportes||0),'cb-num'),el('td',Number(l?.reportes_del_dia)>0?'Sí':'No'),el('td',time(l?.ultima_carga)));
    trs.push(tr);}}
  if(!trs.length){const r=el('tr'),c=el('td','Todavía no hay colaboradores con seguimiento.');c.colSpan=9;r.append(c);trs.push(r);}$('cb-stats-rows').replaceChildren(...trs);
 }
 let running=false;async function load(){if(running)return;running=true;$('cb-refresh').disabled=true;$('cb-stats-message').textContent='Consultando…';try{const qs=new URLSearchParams({desde:$('cb-from').value,hasta:$('cb-to').value}),r=await fetch('/modulos/cobranza-estadisticas/api/resumen?'+qs),d=await r.json();if(!r.ok)throw new Error(d.error||'No fue posible consultar.');render(d);$('cb-stats-message').textContent='';}catch(e){$('cb-stats-message').textContent=e.message;}finally{running=false;$('cb-refresh').disabled=false;}}
 $('cb-refresh').onclick=load;load();
})();
