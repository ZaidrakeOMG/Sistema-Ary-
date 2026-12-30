import { defineMiddleware } from 'astro:middleware';
import {internalRequestAllowed} from './lib/internal-access.mjs';
import { session,sameOrigin } from './lib/auth.mjs';
import {loginFallbackCandidate} from './lib/login-origin.mjs';
import {allowedOrigins} from './lib/origin.mjs';
import { moduleById,canUse,canOpenModule,isAdmin,canManageUsers,EXAM_PATH } from './lib/modules.mjs';
export const onRequest=defineMiddleware(async(ctx,next)=>{
 const path=ctx.url.pathname;
 if(process.env.ARY_INTERNAL_HTTP==='true'){
  let allowed=false;try{allowed=internalRequestAllowed(ctx.request,ctx.clientAddress,process.env.ARY_INTERNAL_BIND,Number(process.env.PORT));}catch{}
  if(!allowed)return new Response('Acceso reservado a sistemaary o la IP autorizada y a la red local.',{status:403,headers:{'Cache-Control':'no-store'}});
 }
 if(!['GET','HEAD','OPTIONS'].includes(ctx.request.method)&&!sameOrigin(ctx.request)&&!(path==='/api/login'&&ctx.request.method==='POST'&&loginFallbackCandidate(ctx.request))){
  if(path==='/api/login'&&ctx.request.method==='POST'){
   const origin=ctx.request.headers.get('origin');
   const safeOrigin=value=>{if(value===null||value===undefined)return '(ausente)';if(value==='null')return '(nulo)';try{return new URL(value).origin;}catch{return '(formato inválido)';}};
   console.warn('Login origen rechazado: recibido='+safeOrigin(origin)+'; configurado='+allowedOrigins().join(', '));
   const json=(ctx.request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()==='application/json';
   if(json)return Response.json({error:'Origen no autorizado. Usa la dirección configurada de Sistema ARY.',code:'origen'},{status:403,headers:{'Cache-Control':'no-store'}});
   // Preserve the 403 security rejection even for the non-JavaScript fallback.
   return new Response('Origen no autorizado. Abre Sistema ARY desde la direccion configurada en ARY_PUBLIC_ORIGIN.',{status:403,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}});
  }
  return new Response('Origen no autorizado. Abre Sistema ARY desde la direccion configurada en ARY_PUBLIC_ORIGIN.',{status:403});
 }
 if(path.startsWith('/_astro/')||path==='/ary-logo.png'||(['GET','HEAD'].includes(ctx.request.method)&&['/ary-splash.webp','/ary-navigation.css','/ary-navigation.js','/ary-workspace.css'].includes(path))||path==='/ary-shell.css'||path==='/ary.css'||path==='/ary-theme.css'||path==='/ary-theme.js'||path==='/ary-login.js'||(['GET','HEAD'].includes(ctx.request.method)&&['/ary.webmanifest','/ary-install.js','/ary-install.css','/ary-app-192.png','/ary-app-512.png','/ary-app-192-v2.png','/ary-app-512-v2.png','/ary-app-180-v2.png'].includes(path)))return next();
 if(path==='/login'||path==='/api/login'||path==='/registro'||path==='/api/registro'){const r=await next();r.headers.set('Cache-Control','no-store');return r;}
 const user=await session(ctx.cookies);ctx.locals.user=user;
 if(!user){if(path.startsWith('/api/')||/\/api\//.test(path))return new Response(JSON.stringify({error:'Sesión requerida'}),{status:401,headers:{'Content-Type':'application/json'}});return ctx.redirect('/login');}
 if(path.startsWith('/admin')||path.startsWith('/api/admin')){if(!canManageUsers(user))return new Response('Acceso restringido',{status:403});}
 if(/^\/reuniones(?:\/|$)/.test(path)&&!canUse(user,moduleById('reuniones')))return new Response('No tienes permiso para Reuniones',{status:403});
 if(path.startsWith('/modulos/')){const id=path.split('/')[2];if(!canOpenModule(user,moduleById(id)))return new Response('No tienes permiso para esta aplicación',{status:403});if(/\/api\/settings(?:\/|$)/i.test(path)&&!isAdmin(user))return new Response('Solo administradores',{status:403});}
 if(['GET','HEAD'].includes(ctx.request.method)&&/^\/modulos\/examen(?:\/(?:index(?:\.html)?|examen\.html))?\/?$/i.test(path))return new Response(null,{status:302,headers:{Location:EXAM_PATH,'Cache-Control':'no-store'}});
 const r=await next();r.headers.set('Cache-Control','no-store');r.headers.set('X-Content-Type-Options','nosniff');r.headers.set('Referrer-Policy','same-origin');r.headers.set('X-Frame-Options','DENY');return r;
});
