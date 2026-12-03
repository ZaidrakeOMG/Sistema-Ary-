import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {moduleById,modulePath,EXAM_PATH} from '../../../lib/modules.mjs';
import {rewriteSource,rewritePayload,renderLegacy} from '../../../lib/legacy.mjs';
const aliases={'bitacora':'bitacora.html','pendientes':'apendientes.html','pendientesjg':'pendientesjg.html','aprobar':'aprobar.html','ajustes':'ajustes.html','reportes':'reportes.html','costos.html':'Costos.html','costos.js':'Costos.js'};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.mp3':'audio/mpeg'};
export async function ALL({params,request,url,redirect,locals}){
 const m=moduleById(params.modulo);if(!m)return new Response('Módulo no encontrado',{status:404});
 const route=params.ruta||'';
 if(m.id==='examen'){
  if(!['GET','HEAD'].includes(request.method))return new Response('Método no permitido',{status:405,headers:{Allow:'GET, HEAD'}});
  if(!route||/^(?:index\.html|index|examen\.html)\/?$/i.test(route))return redirect(EXAM_PATH,302);
  // The original HTML is kept only as a reference for the question-bank tests.
  if(!/^imagen[123]\.png$/.test(route))return new Response('Recurso no disponible',{status:404});
 }
 if(/%(?:2e|2f|5c|25)/i.test(route))return new Response('Ruta inválida',{status:400});
 if(route.split('/').some(x=>x==='..'||x.startsWith('.'))||route.includes('\\'))return new Response('Ruta inválida',{status:400});
 if(route.startsWith('detalle/')&&m.id==='auditoria-estacion')return redirect(modulePath(m.id)+'detalle.html?id='+encodeURIComponent(route.slice(8)));
 const target=(Object.hasOwn(aliases,route)?aliases[route]:route)||'index.html';
 if(['GET','HEAD'].includes(request.method)&&mime[path.extname(target).toLowerCase()]&&!target.includes('/')&&m.id!=='evaluacion-promotores'){
  try{const data=await readFile(path.join(process.cwd(),'legacy',m.id,target));const ext=path.extname(target).toLowerCase();const body=ext==='.html'?renderLegacy(data.toString(),m,locals.user):ext==='.js'||ext==='.css'?rewriteSource(data.toString(),m.id):data;return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':mime[ext]}});}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 if(!m.env||!(/^(api\/|uploads\/|imagenes\/)/.test(route)||(m.id==='auditoria-estacion'&&route==='submit'&&request.method==='POST')))return new Response('Ruta no disponible',{status:404});
 if(/^api\/(?:mail\/test|debug|seed)(?:[/-]|$)/i.test(route))return new Response('Ruta de diagnóstico deshabilitada',{status:403});
 let upstream;try{upstream=new URL(process.env[m.env]||m.fallback);}catch{return Response.json({error:'URL interna del módulo inválida',message:'URL interna del módulo inválida'},{status:500});}
 if(!['http:','https:'].includes(upstream.protocol))return new Response('Configuración inválida',{status:500});
 upstream.pathname='/'+route;upstream.search=url.search;
 const headers=new Headers();for(const k of ['content-type','accept','x-admin-pin','x-settings-pin','x-pin','range','if-none-match']){const v=request.headers.get(k);if(v)headers.set(k,v);}
 // SQL selection is only forwarded to the authenticated inventory module.
 if(m.id==='inventarios-combustible')for(const k of ['x-sql-server','x-sql-database']){const v=request.headers.get(k);if(v){if(v.length>128)return new Response('Selección SQL inválida',{status:400});headers.set(k,v);}}
 try{
  const opts={method:request.method,headers,redirect:'manual',signal:AbortSignal.timeout(m.id==='inventarios-combustible'?150000:(['GET','HEAD'].includes(request.method)?40000:120000))};
  if(!['GET','HEAD'].includes(request.method)){opts.body=await request.arrayBuffer();if(opts.body.byteLength>30*1024*1024)return new Response('Archivo demasiado grande',{status:413});}
  const response=await fetch(upstream,opts);
  const out=new Headers();for(const k of ['content-type','content-disposition','accept-ranges','content-range']){const v=response.headers.get(k);if(v)out.set(k,v);}
  const loc=response.headers.get('location');if(loc){const targetUrl=new URL(loc,upstream);if(targetUrl.origin!==upstream.origin)return new Response('Redirección externa bloqueada',{status:502});out.set('location',modulePath(m.id)+targetUrl.pathname.replace(/^\//,'')+targetUrl.search);}
  if(request.method==='HEAD'||[204,304].includes(response.status)||([301,302,303,307,308].includes(response.status)&&loc))return new Response(null,{status:response.status,headers:out});
  const type=out.get('content-type')||'';
  if(route.startsWith('api/')&&type.includes('text/html')){console.error('API '+m.id+' regresó HTML: HTTP '+response.status);return Response.json({error:'La API del módulo respondió con una página en lugar de datos. Revisa el puerto y protocolo.',message:'La API del módulo respondió con HTML. Revisa el puerto y protocolo.'},{status:502});}
  if(type.includes('application/json')){const body=await response.text();try{return new Response(JSON.stringify(rewritePayload(JSON.parse(body),m.id)),{status:response.status,headers:out});}catch{return new Response(body,{status:response.status,headers:out});}}
  if(type.includes('text/html'))return new Response(renderLegacy(await response.text(),m,locals.user),{status:response.status,headers:out});
  return new Response(response.body,{status:response.status,headers:out});
 }catch(e){console.error('Módulo '+m.id+' '+route+':',e.cause?.code||e.message);return Response.json({error:'El servicio del módulo no está disponible. Verifica su proceso, dirección y certificado.',message:'No se pudo conectar al backend de '+m.name+'. Comprueba el servicio, puerto y protocolo.'},{status:502});}
}
