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
 doc.getElementById('ary-side-close')?.addEventListener('click',()=>{if(media.matches){closeMobile();}else if(!collapsed){collapsed=true;try{win.localStorage.setItem(key,'1');}catch{}render();btn.focus();}});
 scrim.addEventListener('click',closeMobile);
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&media.matches&&mobileOpen)closeMobile();});
 side.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{if(media.matches){mobileOpen=false;render();}}));
 media.addEventListener('change',()=>{mobileOpen=false;render();});
 render();
}

// Persist only presentation preferences; authorization and active route remain server-controlled.
export function mountSidebarGroups(doc=document,win=window){
 const side=doc.getElementById('ary-sidebar'),scroll=side?.querySelector('.ary-side-scroll');
 if(!scroll||scroll.dataset.ready)return;
 const key='ary.sidebar.groups.v2:'+String(side.dataset.menuOwner||'local');
 const groups=[...scroll.querySelectorAll('[data-nav-group]')].filter(g=>!g.hidden);
 const route=String(win.location?.pathname||'/');
 let saved={};try{const v=JSON.parse(win.localStorage.getItem(key)||'{}');if(v&&typeof v==='object')saved=v;}catch{}
 const closed=new Set(Array.isArray(saved.closed)?saved.closed.filter(x=>typeof x==='string'):[]);
 const current=scroll.querySelector('[aria-current="page"]');
 const currentGroup=current?.closest('[data-nav-group]')?.dataset.navGroup;
 if(currentGroup&&saved.route!==route)closed.delete(currentGroup);
 function setGroup(group,collapsed){
  const id=group.dataset.navGroup,button=group.querySelector('.ary-group-toggle'),panel=group.querySelector('.ary-group-panel');
  if(!button||!panel)return;
  if(collapsed&&panel.contains(doc.activeElement))button.focus();
  collapsed?closed.add(id):closed.delete(id);
  group.dataset.collapsed=String(collapsed);button.setAttribute('aria-expanded',String(!collapsed));panel.inert=collapsed;
 }
 function save(){try{win.localStorage.setItem(key,JSON.stringify({closed:[...closed],scroll:Math.max(0,Math.round(scroll.scrollTop)),route}));}catch{}}
 for(const g of groups){
  g.dataset.current=String(g.dataset.navGroup===currentGroup);
  setGroup(g,closed.has(g.dataset.navGroup));
  g.querySelector('.ary-group-toggle')?.addEventListener('click',()=>{setGroup(g,!closed.has(g.dataset.navGroup));save();});
 }
 // Restore before animating; reveal the new active item only if needed.
 const restore=()=>{
  scroll.scrollTop=Number.isFinite(saved.scroll)?Math.max(0,saved.scroll):0;
  if(current&&saved.route!==route){const r=current.getBoundingClientRect(),s=scroll.getBoundingClientRect();if(r.top<s.top)scroll.scrollTop+=r.top-s.top-8;else if(r.bottom>s.bottom)scroll.scrollTop+=r.bottom-s.bottom+8;}
  scroll.dataset.ready='true';
 };
 restore();
 let timer=0;
 scroll.addEventListener('scroll',()=>{win.clearTimeout(timer);timer=win.setTimeout(save,120);},{passive:true});
 win.addEventListener('pagehide',()=>{win.clearTimeout(timer);save();});
}
