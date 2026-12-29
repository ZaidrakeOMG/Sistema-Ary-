import {modulePath,modules,canUse,visibleModules,canManageUsers} from './modules.mjs';
import {iconSvg,iconForModule} from './icons.mjs';
const rootPattern = /(["'`])\/(?!\/)(?=(?:api(?:[/?]|["'`])|uploads\/|imagenes\/|submit\b|(?:index|abitacora|bitacora|apendientes|pendientesjg|aprobar|ajustes|detalle|reportes|pipas|costos|ayuda)\.html\b|(?:pendientesjg|pendientes|aprobar|ajustes|detalle|bitacora|reportes)(?:[/?]|["'`])|[\w.-]+\.(?:js|css|mp3|png|jpg|ico)\b))/gi;
export function rewriteSource(s,id){
 const prefix=modulePath(id).slice(0,-1);
 const original=['inventarios-combustible','auditoria-estacion'].includes(id)?s.replace(/document\.body\.innerHTML\s*=/g,";(document.getElementById('ary-legacy-content') || document.body).innerHTML ="):s;
 return original.replace(/location\.origin\.includes\(['"]localhost['"]\)\s*\?\s*['"]http:\/\/localhost:3000\/api['"]\s*:\s*['"]\/api['"]/g,"'/api'")
 .replace(/window\.(?:API_BASE|API_URL)\s*\|\|\s*["']["']/g,JSON.stringify(prefix))
 .replace(rootPattern,(_,q)=>q+prefix+'/')
 .replace(/(location\.href\s*=\s*["'])\/(["'])/g,'$1'+prefix+'/$2')
 .replace(/((?:href|action)\s*=\s*["'])\/(["'])/gi,'$1'+prefix+'/$2');
}
export function rewritePayload(value,id){
 const prefix=modulePath(id).slice(0,-1);
 if(typeof value==='string'&&/^\/(?:uploads|imagenes)\//.test(value))return prefix+value;
 if(Array.isArray(value))return value.map(v=>rewritePayload(v,id));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,rewritePayload(v,id)]));
 return value;
}
export const escapeHtml=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
export function renderModuleBar(m,user){
 const available=visibleModules(user);
 const link=x=>'<a href="'+modulePath(x.id)+'"'+(x.id===m.id?' aria-current="page"':'')+' data-ary-preview="'+escapeHtml(x.id)+'" data-preview-title="'+escapeHtml(x.name)+'" data-preview-description="'+escapeHtml(x.description)+'" data-preview-group="'+escapeHtml(x.group)+'"><span class="ary-legacy-glyph">'+iconSvg(iconForModule(x.id))+'</span><span class="ary-legacy-name">'+escapeHtml(x.name)+'</span>'+(x.id==='reuniones'?'<span class="ary-meeting-today" data-meeting-today hidden>Hoy</span>':'')+'</a>';
 const menu=['Formación','Operación','Control'].map(group=>{const items=available.filter(x=>x.group===group);return items.length?'<span class="ary-legacy-group">'+escapeHtml(group)+'</span>'+items.map(link).join(''):'';}).join('')+'<span class="ary-legacy-group">Colaboración</span><a href="/colaboracion"><span class="ary-legacy-glyph">'+iconSvg('chat')+'</span><span class="ary-legacy-name">Contactos y mensajes</span></a>'+available.filter(x=>x.group==='Colaboración').map(link).join('')+'<a href="/pdf"><span class="ary-legacy-glyph">'+iconSvg('tools')+'</span><span class="ary-legacy-name">Herramientas PDF</span></a>'+(canManageUsers(user)?'<span class="ary-legacy-group">Administración</span><a href="/admin"><span class="ary-legacy-glyph">'+iconSvg('audit')+'</span><span class="ary-legacy-name">Usuarios y permisos</span></a>':'');
 const profile='<details class="ary-account-menu" data-account-menu><summary aria-label="Menú de cuenta" title="Mi cuenta"><span class="avatar">'+(user?.foto?'<img class="ary-profile-photo" src="/api/foto/'+Number(user.id)+'" alt="">':escapeHtml(user?.nombre?.slice(0,1)||'A'))+'</span>'+iconSvg('chevron')+'</summary><div class="ary-account-panel"><div class="ary-account-name"><b>'+escapeHtml(user?.nombre||'Mi cuenta')+'</b><small>'+escapeHtml(user?.rol||'')+'</small></div><a href="/perfil">'+iconSvg('user')+'Mi perfil</a><form action="/api/logout" method="post"><button type="submit">'+iconSvg('logout')+'Cerrar sesión</button></form></div></details>';
 return '<nav id="ary-module-bar" aria-label="Sistema ARY"><a class="ary-home-shortcut" href="/" aria-label="Ir a Inicio" title="Ir a Inicio">'+iconSvg('home')+'<span>Inicio ARY</span></a><strong>'+iconSvg(iconForModule(m.id))+escapeHtml(m.name)+'</strong><details class="ary-module-menu"><summary>'+iconSvg('menu')+'<span>Aplicaciones</span>'+iconSvg('chevron')+'</summary><div><input type="search" class="ary-legacy-search" placeholder="Buscar aplicaciones" aria-label="Buscar aplicaciones">'+menu+'</div></details>'+profile+'<button class="ary-theme-toggle" type="button" data-ary-theme-toggle aria-label="Cambiar apariencia" title="Cambiar apariencia">'+iconSvg('moon')+'</button><a class="ary-chat-module" href="/colaboracion" aria-label="Mensajes" title="Mensajes">'+iconSvg('chat')+'</a></nav>';
}
export function renderLegacy(html,m,user){
 const base=modulePath(m.id);
 const bar=renderModuleBar(m,user);
 const wrapped=['inventarios-combustible','auditoria-estacion','examen'].includes(m.id);
 const resize='<script>(()=>{const bar=document.getElementById("ary-module-bar");if(!bar)return;const sync=()=>document.documentElement.style.setProperty("--ary-bar-height",bar.offsetHeight+"px");sync();if(window.ResizeObserver)new ResizeObserver(sync).observe(bar);window.addEventListener("resize",sync);})();</script>';
 let result=rewriteSource(html,m.id);
 result=result.replace(/<head(?:\s[^>]*)?>/i,tag=>tag+'<base href="'+base+'">');
 result=result.replace(/<\/head>/i,'<link rel="stylesheet" href="/ary-shell.css"><link rel="stylesheet" href="/ary-navigation.css?v=0.2.45"><script src="/ary-navigation.js?v=0.2.46"></script><link rel="stylesheet" href="/ary-theme.css?v=0.2.20"><link rel="stylesheet" href="/ary-meetings.css"><script src="/ary-theme.js?v=0.2.48"></script><script src="/ary-meetings.js" defer></script><link rel="stylesheet" href="/ary-workspace.css?v=0.2.48"></head>');
 result=result.replace(/<body(?:\s[^>]*)?>/i,tag=>tag.replace(/>$/,' data-ary-module="'+escapeHtml(m.id)+'">')+bar+resize+(wrapped?'<div id="ary-legacy-content">':''));
 if(wrapped)result=result.replace(/<\/body>/i,'</div></body>');
 if(user)result=result.replace(/<\/body>/i,'<script src="/ary-chat-notify.js" defer></script></body>');
 if(canUse(user,modules.find(m=>m.id==='cobranza')))result=result.replace(/<\/body>/i,'<script src="/ary-cobranza-notify.js?v=1" data-user="'+Number(user.id)+'" defer></script></body>');
 return result;
}
