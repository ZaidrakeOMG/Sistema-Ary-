import {canUse,moduleById} from '../../../../lib/modules.mjs';
import {getMonitor} from '../../../../lib/bot-monitor.mjs';
export async function GET({params,url,locals}){
 if(!canUse(locals.user,moduleById('facturacion-monitor')))return Response.json({error:'Acceso restringido'},{status:403});
 if(!['estado','folios','logs'].includes(params.vista))return Response.json({error:'Ruta no disponible'},{status:404});
 try{return Response.json(await getMonitor(params.vista,url.searchParams),{headers:{'Cache-Control':'no-store'}})}
 catch(e){const msg=String(e.message||'');const safe=/^(Configuración del monitor inválida|HTTP interno requiere autorización explícita en \.env|Configura las credenciales del monitor en \.env|Credenciales del monitor rechazadas|Red no autorizada por el monitor|Monitor no disponible \(HTTP \d+\)|Respuesta del monitor inválida|Parámetro inválido|Filtro inválido)$/.test(msg);return Response.json({error:safe?msg:'No se pudo conectar al monitor de facturación.'},{status:502,headers:{'Cache-Control':'no-store'}})}
}
