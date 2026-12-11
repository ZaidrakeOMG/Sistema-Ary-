import {getSqlEvidence} from '../../../../lib/bot-evidence-sql.mjs';
import {isAdmin,canUse,moduleById} from '../../../../lib/modules.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; sandbox"};
const fail=(status,message)=>new Response(message,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
export async function GET({locals,url}){
 if(!isAdmin(locals.user)||!canUse(locals.user,moduleById('facturacion-monitor')))return fail(403,'Acceso reservado al superadministrador.');
 const entries=[...url.searchParams];
 if(entries.length!==1||entries[0][0]!=='id'||!/^[A-F0-9]{32}$/i.test(entries[0][1]))return fail(400,'Referencia inválida.');
 try{
  const result=await getSqlEvidence(entries[0][1]);
  if(result.status==='SIN_REGISTRO')return fail(404,'No existe evidencia registrada en SQL para esta solicitud.');
  if(result.status==='SIN_CAPTURA')return fail(404,'El bot registró el fallo, pero no obtuvo una imagen de Polaris.');
  const bytes=result.bytes;
  return new Response(bytes,{headers:{...headers,'Content-Type':'image/png','Content-Length':String(bytes.length),'Content-Disposition':'inline; filename="evidencia.png"'}});
 }catch{return fail(503,'No fue posible consultar ARY_SISTEMA. Verifica la conexión SQL y la tabla de evidencias.');}
}
