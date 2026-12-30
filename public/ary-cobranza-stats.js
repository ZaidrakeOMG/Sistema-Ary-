(()=>{
 if(!document.getElementById('cb-stats-app'))return;
 const $=id=>document.getElementById(id),local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'});
 const dates=(from,to)=>{const result=[];for(let t=Date.parse(from+'T00:00:00Z');t<=Date.parse(to+'T00:00:00Z');t+=86400000)result.push(new Date(t).toISOString().slice(0,10));return result;};
 const date=v=>v.split('-').reverse().join('/'),num=v=>Number(v)||0;
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const today=local.format(new Date()),start=new Date(today+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-13);$('cb-from').value=start.toISOString().slice(0,10);$('cb-to').value=today;
 function render(d){
  const days=dates(d.from,d.to),loads=new Map(d.uploads.map(r=>[r.fecha,r]));
  const entries=d.uploads.reduce((a,r)=>a+num(r.reportes),0),documents=d.uploads.reduce((a,r)=>a+num(r.documentos),0),todayUploads=num(loads.get(d.today)?.reportes_del_dia);
  $('cb-stats-kpis').replaceChildren(...[['PDF cargados en el periodo',entries],['Días con cargas',d.uploads.length],['Documentos importados',documents],['Cortes del día cargados hoy',days.includes(d.today)?todayUploads:'Fuera del periodo']].map(([a,b])=>{const box=el('article',undefined,'cb-kpi');box.append(el('span',a),el('strong',String(b)));return box;}));
  const totals=days.map(day=>num(loads.get(day)?.reportes)),max=Math.max(1,...totals);
  $('cb-chart').replaceChildren(...days.map((day,i)=>{const line=el('div',undefined,'cb-bar-row'),track=el('div',undefined,'cb-bar-track'),bar=el('div',undefined,'cb-bar');bar.style.width=(totals[i]/max*100)+'%';track.append(bar);line.append(el('span',date(day)),track,el('b',String(totals[i])));return line;}));
  const trs=[];for(const day of [...days].reverse()){const l=loads.get(day),tr=el('tr');tr.append(el('td',date(day)),el('td',String(num(l?.reportes)),'cb-num'),el('td',String(num(l?.reportes_del_dia)),'cb-num'),el('td',String(num(l?.documentos)),'cb-num'));trs.push(tr);}
  $('cb-stats-rows').replaceChildren(...trs);
 }
 let running=false;async function load(){if(running)return;running=true;$('cb-refresh').disabled=true;$('cb-stats-message').textContent='Consultando…';try{const qs=new URLSearchParams({desde:$('cb-from').value,hasta:$('cb-to').value}),r=await fetch('/modulos/cobranza-estadisticas/api/resumen?'+qs),d=await r.json();if(!r.ok)throw new Error(d.error||'No fue posible consultar.');render(d);$('cb-stats-message').textContent='';}catch(e){$('cb-stats-message').textContent=e.message;}finally{running=false;$('cb-refresh').disabled=false;}}
 $('cb-refresh').onclick=load;load();
})();
