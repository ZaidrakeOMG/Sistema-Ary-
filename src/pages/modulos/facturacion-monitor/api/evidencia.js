import {getMonitorEvidence} from '../../../../lib/bot-monitor.mjs';
import {isAdmin,canUse,moduleById} from '../../../../lib/modules.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; sandbox"};
const fail=(status,message)=>new Response(message,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
export async function GET({locals,url}){
 if(!isAdmin(locals.user)||!canUse(locals.user,moduleById('facturacion-monitor')))return fail(403,'Acceso reservado al superadministrador.');
 const entries=[...url.searchParams];
 if(entries.length!==1||entries[0][0]!=='ref'||!/^[A-F0-9]{12}$/i.test(entries[0][1]))return fail(400,'Referencia inválida.');
 try{
  const bytes=await getMonitorEvidence(url.searchParams);
  if(!bytes)return fail(404,'Sin captura disponible para esta solicitud.');
  return new Response(bytes,{headers:{...headers,'Content-Type':'image/png','Content-Length':String(bytes.length),'Content-Disposition':'inline; filename="evidencia.png"'}});
 }catch{return fail(503,'No fue posible consultar la evidencia del bot.');}
}
