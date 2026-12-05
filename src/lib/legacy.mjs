import {modulePath,modules,canUse,canManageUsers} from './modules.mjs';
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
 const menu=modules.filter(x=>x.id!=='reuniones'&&canUse(user,x)).map(x=>'<a href="'+modulePath(x.id)+'"'+(x.id===m.id?' aria-current="page"':'')+' data-ary-preview="'+escapeHtml(x.id)+'" data-preview-title="'+escapeHtml(x.name)+'" data-preview-description="'+escapeHtml(x.description)+'" data-preview-group="'+escapeHtml(x.group)+'">'+iconSvg(iconForModule(x.id))+escapeHtml(x.name)+'</a>').join('')+'<a href="/colaboracion">'+iconSvg('chat')+'Contactos y mensajes</a>'+(modules.some(x=>x.id==='reuniones'&&canUse(user,x))?'<a href="/reuniones" data-ary-preview="reuniones" data-preview-title="Reuniones" data-preview-description="Sala semanal de Google Meet y recordatorios." data-preview-group="Colaboración">'+iconSvg('video')+'Reuniones <span class="ary-meeting-today" data-meeting-today hidden>Hoy</span></a>':'')+'<a href="/pdf">'+iconSvg('tools')+'Herramientas PDF</a>'+(canManageUsers(user)?'<a href="/admin">'+iconSvg('audit')+'Usuarios y permisos</a>':'');
 const profile='<a class="ary-profile-link" href="/perfil">'+(user?.foto?'<img class="ary-profile-photo" src="/api/foto/'+Number(user.id)+'" alt="">':iconSvg('user'))+'<span>Mi perfil</span></a>';
 return '<nav id="ary-module-bar" aria-label="Sistema ARY"><a class="ary-home-shortcut" href="/" aria-label="Ir a Inicio" title="Ir a Inicio">'+iconSvg('home')+'<span>Inicio ARY</span></a><strong>'+iconSvg(iconForModule(m.id))+escapeHtml(m.name)+'</strong><details class="ary-module-menu"><summary>'+iconSvg('menu')+'<span>Aplicaciones</span>'+iconSvg('chevron')+'</summary><div>'+menu+'</div></details>'+profile+'<button class="ary-theme-toggle" type="button" data-ary-theme-toggle aria-label="Cambiar apariencia" title="Cambiar apariencia">'+iconSvg('moon')+'</button><a class="ary-chat-module" href="/colaboracion" aria-label="Mensajes" title="Mensajes">'+iconSvg('chat')+'</a><form action="/api/logout" method="post"><button type="submit">'+iconSvg('logout')+'<span>Cerrar sesión</span></button></form></nav>';
}
export function renderLegacy(html,m,user){
 const base=modulePath(m.id);
 const bar=renderModuleBar(m,user);
 const wrapped=['inventarios-combustible','auditoria-estacion','examen'].includes(m.id);
 const resize='<script>(()=>{const bar=document.getElementById("ary-module-bar");if(!bar)return;const sync=()=>document.documentElement.style.setProperty("--ary-bar-height",bar.offsetHeight+"px");sync();if(window.ResizeObserver)new ResizeObserver(sync).observe(bar);window.addEventListener("resize",sync);})();</script>';
 let result=rewriteSource(html,m.id);
 result=result.replace(/<head(?:\s[^>]*)?>/i,tag=>tag+'<base href="'+base+'">');
 result=result.replace(/<\/head>/i,'<link rel="stylesheet" href="/ary-shell.css"><link rel="preload" as="image" href="/ary-splash.webp"><link rel="stylesheet" href="/ary-navigation.css?v=0.2.40"><script src="/ary-navigation.js?v=0.2.40"></script><link rel="stylesheet" href="/ary-theme.css?v=0.2.20"><link rel="stylesheet" href="/ary-meetings.css"><script src="/ary-theme.js?v=0.2.27"></script><script src="/ary-meetings.js" defer></script></head>');
 result=result.replace(/<body(?:\s[^>]*)?>/i,tag=>tag.replace(/>$/,' data-ary-module="'+escapeHtml(m.id)+'">')+bar+resize+(wrapped?'<div id="ary-legacy-content">':''));
 if(wrapped)result=result.replace(/<\/body>/i,'</div></body>');
 if(user)result=result.replace(/<\/body>/i,'<script src="/ary-chat-notify.js" defer></script></body>');
 return result;
}
