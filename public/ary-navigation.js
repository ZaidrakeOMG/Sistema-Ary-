(()=>{'use strict';
 if(window.__aryNavigationMounted)return;window.__aryNavigationMounted=true;
 const features={
 'examen':['Evaluaciones','Resultados','Formación'],
 'capacitacion-nuevos':['Personal de nuevo ingreso','Seguimiento','Capacitación'],
 'revision-encargados':['Revisión semanal','Bitácoras','Reportes'],
 'evaluacion-promotores':['Checklists','Firmas','Seguimiento'],
 'auditoria-estacion':['Evidencias','Pendientes','Aprobaciones'],
 'inventarios-combustible':['Existencias','Pipas','Costos'],
 'flotillas-vencimientos':['Clientes activos','Vencimientos','Reporte'],
 'facturacion-monitor':['Solicitudes','Folios','Bitácora'],
 'reuniones':['Sala de equipo','Recordatorios','Google Meet']
 };
 const selector='a[data-ary-preview]',key='ary.navigation.v1',reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let tooltip=null,dialog=null,anchor=null,hoverTimer=0,loading=null,watchdog=0,touchUntil=0,navigating=false;
 const el=(tag,cls,content)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content)n.textContent=content;return n;};
 function fill(box,a){
  box.replaceChildren();box.append(el('span','ary-preview-kicker',a.dataset.previewGroup||'Sistema ARY'));
  const art=el('div','ary-preview-art'),ico=el('span','ary-preview-icon');
  const svg=a.querySelector('svg');if(svg)ico.append(svg.cloneNode(true));else ico.textContent='ARY';
  art.append(ico,el('span','ary-preview-art-copy','SISTEMA ARY · MÓDULO'));
  box.append(art,el('strong','ary-preview-title',a.dataset.previewTitle||'Aplicación'),el('p','ary-preview-description',a.dataset.previewDescription||''));
  const chips=el('div','ary-preview-chips');for(const name of features[a.dataset.aryPreview]||[])chips.append(el('span','',name));box.append(chips);
  box.append(el('small','ary-preview-note','Vista informativa · sin datos en vivo'));
 }
 function hidePreview(){clearTimeout(hoverTimer);hoverTimer=0;if(tooltip){tooltip.remove();tooltip=null;}}
 function hoverPreview(a){hidePreview();if(!a||dialog?.open||navigating)return;hoverTimer=setTimeout(()=>{
  if(!a.isConnected||!a.getClientRects().length)return;
  tooltip=el('div','ary-preview-popover');tooltip.setAttribute('role','tooltip');fill(tooltip,a);document.body.append(tooltip);
  const b=a.getBoundingClientRect(),v=tooltip.getBoundingClientRect(),pad=12;
  let x=b.right+12;if(x+v.width>innerWidth-pad)x=b.left-v.width-12;if(x<pad)x=Math.max(pad,Math.min(b.left,innerWidth-v.width-pad));
  let y=b.top;if(y+v.height>innerHeight-pad)y=innerHeight-v.height-pad;
  if(x<b.right&&x+v.width>b.left&&y<b.bottom&&y+v.height>b.top)y=b.bottom+12+v.height<innerHeight?b.bottom+12:Math.max(pad,b.top-v.height-12);
  tooltip.style.left=Math.max(pad,x)+'px';tooltip.style.top=Math.max(pad,y)+'px';
 },180);}
 function mobilePreview(a){
  hidePreview();anchor=a;
  if(!dialog){dialog=el('dialog','ary-preview-dialog');dialog.setAttribute('aria-label','Vista previa del módulo');
   const content=el('div','ary-preview-content'),actions=el('div','ary-preview-actions'),cancel=el('button','ary-preview-cancel','Cerrar'),open=el('button','ary-preview-open','Abrir módulo');
   cancel.type=open.type='button';cancel.addEventListener('click',()=>dialog.close());open.addEventListener('click',()=>{const a=anchor;dialog.close();if(a)navigate(a);});
   actions.append(cancel,open);dialog.append(content,actions);document.body.append(dialog);
   dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
   dialog.addEventListener('close',()=>{anchor?.focus({preventScroll:true});anchor=null;});
  }
  fill(dialog.querySelector('.ary-preview-content'),a);if(!dialog.open)dialog.showModal();
 }
 function target(a){try{const u=new URL(a.href,location.href);if(u.origin!==location.origin||u.hash||a.hasAttribute('download')||a.target&&a.target!=='_self')return null;return u;}catch{return null;}}
 function reset(){clearTimeout(watchdog);navigating=false;if(loading){loading.remove();loading=null;}document.documentElement.classList.remove('ary-route-loading');}
 function showLoading(title){
  if(loading)return;hidePreview();loading=el('div','ary-route-splash');loading.setAttribute('role','status');loading.setAttribute('aria-live','polite');
  const img=el('img','ary-route-logo');img.src='/ary-splash.webp';img.alt='ARY Gasolineras';
  const track=el('div','ary-route-track');track.append(el('span'));
  loading.append(img,el('p','ary-route-caption',title||'Cargando Sistema ARY'),track);
  document.body.append(loading);document.documentElement.classList.add('ary-route-loading');
 }
 function navigate(a){
  const u=target(a);if(!u)return;if(navigating)return;
  if(u.pathname===location.pathname&&u.search===location.search)return;
  navigating=true;const title=a.dataset.previewTitle||'Centro de aplicaciones';
  try{sessionStorage.setItem(key,JSON.stringify({path:u.pathname.replace(/\/$/,'')||'/',at:Date.now(),title}));}catch{}
  showLoading(title);watchdog=setTimeout(reset,10000);
  setTimeout(()=>location.assign(u.href),reduce.matches?0:100);
 }
 document.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')touchUntil=Date.now()+1200;},true);
 document.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse')return;const a=e.target.closest?.(selector);if(a&&!a.contains(e.relatedTarget))hoverPreview(a);});
 document.addEventListener('pointerout',e=>{const a=e.target.closest?.(selector);if(a&&!a.contains(e.relatedTarget))hidePreview();});
 document.addEventListener('focusin',e=>{if(Date.now()<touchUntil)return;const a=e.target.closest?.(selector);if(a&&matchMedia('(hover: hover)').matches)hoverPreview(a);});
 document.addEventListener('focusout',hidePreview);document.addEventListener('scroll',hidePreview,true);window.addEventListener('resize',hidePreview);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hidePreview();});
 document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const a=e.target.closest?.(selector+',a.ary-home-shortcut');if(!a)return;
  const u=target(a);if(!u||u.pathname===location.pathname&&u.search===location.search)return;
  e.preventDefault();e.stopPropagation();
  if(a.matches(selector)&&(Date.now()<touchUntil||e.detail!==0&&matchMedia('(hover: none) and (pointer: coarse)').matches)&&typeof HTMLDialogElement!=='undefined'&&HTMLDialogElement.prototype.showModal){mobilePreview(a);return;}
  navigate(a);
 },true);
 window.addEventListener('pageshow',e=>{if(e.persisted)reset();});
 try{const pending=JSON.parse(sessionStorage.getItem(key)||'null');sessionStorage.removeItem(key);if(pending&&Date.now()-pending.at<12000&&(location.pathname.replace(/\/$/,'')||'/')===pending.path){showLoading(String(pending.title||'Sistema ARY'));setTimeout(reset,reduce.matches?0:240);}}catch{}
})();