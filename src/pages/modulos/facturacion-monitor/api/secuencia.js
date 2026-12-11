import {getSqlSequence} from '../../../../lib/bot-evidence-sql.mjs';
import {isAdmin,canUse,moduleById} from '../../../../lib/modules.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; sandbox"};
const fail=(status,message)=>new Response(message,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
export async function GET({locals,url}){
 if(!isAdmin(locals.user)||!canUse(locals.user,moduleById('facturacion-monitor')))return fail(403,'Acceso reservado al superadministrador.');
 const entries=[...url.searchParams];
 if(entries.length!==1||entries[0][0]!=='id'||!/^[A-Fa-f0-9]{32}$/.test(entries[0][1]))return fail(400,'Referencia inválida.');
 try{
  const result=await getSqlSequence(entries[0][1]);
  if(result.status==='SIN_SECUENCIA')return fail(404,'Sin secuencia disponible. Puede estar pendiente de sincronizar.');
  return new Response(result.bytes,{headers:{...headers,'Content-Type':'image/gif','Content-Length':String(result.bytes.length),'Content-Disposition':'inline; filename="secuencia.gif"','X-ARY-Frames':String(result.frames)}});
 }catch{return fail(503,'No se pudo consultar la secuencia SQL.');}
}
