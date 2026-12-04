// One persistent desktop preference; mobile remains a temporary overlay.
export function mountSidebar(doc=document,win=window){
 const body=doc.body,btn=doc.getElementById('menu-toggle'),scrim=doc.getElementById('menu-scrim'),side=doc.getElementById('ary-sidebar');
 if(!btn||!scrim||!side)return;
 const media=win.matchMedia('(max-width:900px)'),key='ary.sidebar.collapsed.v1';
 let collapsed=false,mobileOpen=false;
 try{collapsed=win.localStorage.getItem(key)==='1';}catch{}
 function render(){
  const mobile=media.matches,open=mobile?mobileOpen:!collapsed;
  if(!open&&side.contains(doc.activeElement))btn.focus();
  body.classList.toggle('ary-desktop-collapsed',!mobile&&collapsed);
  body.classList.toggle('menu-open',mobile&&mobileOpen);
  btn.setAttribute('aria-expanded',String(open));
  const label=open?'Ocultar menú':'Mostrar menú';btn.setAttribute('aria-label',label);btn.title=label;
  scrim.hidden=!(mobile&&mobileOpen);side.inert=!open;
 }
 function closeMobile(){if(!mobileOpen)return;mobileOpen=false;render();btn.focus();}
 btn.addEventListener('click',()=>{if(media.matches)mobileOpen=!mobileOpen;else{collapsed=!collapsed;try{win.localStorage.setItem(key,collapsed?'1':'0');}catch{}}render();if(media.matches&&mobileOpen)side.querySelector('a')?.focus();});
 scrim.addEventListener('click',closeMobile);
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&media.matches&&mobileOpen)closeMobile();});
 side.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{if(media.matches){mobileOpen=false;render();}}));
 media.addEventListener('change',()=>{mobileOpen=false;render();});
 render();
}
