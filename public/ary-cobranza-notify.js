(()=>{
 if(window.__aryCobranzaNotify)return;window.__aryCobranzaNotify=true;
 const user=document.currentScript?.dataset.user||'local',href='/modulos/cobranza/';
 const CSS='#ary-cb-toast{position:fixed;right:18px;top:84px;z-index:39999;width:min(365px,calc(100vw - 36px));padding:16px;background:var(--ary-surface,#fff);color:var(--ary-ink,#252529);border:1px solid var(--ary-line,#dedee3);border-left:4px solid #2563eb;border-radius:12px;box-shadow:0 8px 24px #0002;font:14px/1.45 system-ui}#ary-cb-toast strong{display:block;margin-bottom:5px}#ary-cb-toast a{display:block;margin-top:8px;color:#2563eb}#ary-cb-toast button{float:right;background:none;border:0;color:inherit;font-size:20px}';
 const style=document.createElement('style');style.textContent=CSS;document.head.append(style);const seen=new Set();
 function fresh(key){const k='ary-cobranza:'+user+':'+key;if(seen.has(k))return false;seen.add(k);try{if(localStorage.getItem(k))return false;localStorage.setItem(k,'1');}catch{}return true;}
 function show(title,body,tag){document.getElementById('ary-cb-toast')?.remove();const box=document.createElement('aside');box.id='ary-cb-toast';box.setAttribute('role','status');const x=document.createElement('button');x.type='button';x.setAttribute('aria-label','Cerrar aviso');x.textContent='×';x.onclick=()=>box.remove();const h=document.createElement('strong');h.textContent=title;const p=document.createElement('div');p.textContent=body;const link=document.createElement('a');link.href=href;link.textContent='Abrir cartera de clientes';box.append(x,h,p,link);document.body.append(box);
  if(document.hidden&&window.isSecureContext&&'Notification'in window&&Notification.permission==='granted'){try{const n=new Notification(title,{body,tag:'ary-cobranza-'+tag});n.onclick=()=>{window.focus();location.href=href;};}catch{}}
 }
 let running=false;async function poll(){if(running)return;running=true;try{const r=await fetch('/modulos/cobranza/api/avisos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:document.visibilityState==='visible'})});if(r.status===401||r.status===403){clearInterval(timer);return;}if(!r.ok)return;const d=await r.json(),messages=[];
  if(d.tracked&&!d.loaded&&fresh(d.today+':falta'))messages.push('Falta cargar tu reporte de cartera de clientes de hoy.');
  if(d.latest&&(d.vencidos||d.hoy||d.proximos)&&fresh(d.today+':vencimientos:'+d.latest.id))messages.push(d.vencidos+' vencidos, '+d.hoy+' vencen hoy y '+d.proximos+' próximos. Corte: '+d.latest.fecha_contable+'.');
  if(messages.length)show('Cartera de clientes',messages.join(' '),d.today);
 }catch{}finally{running=false;}}
 const timer=setInterval(poll,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});window.addEventListener('ary-cobranza-refresh',poll);poll();
})();
