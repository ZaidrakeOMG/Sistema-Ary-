import * as c from '../../lib/collab.mjs';
export async function GET({locals,url}){
 try{const u=locals.user,action=url.searchParams.get('action');if(action==='avisos')return Response.json(await c.notices(u));if(action==='buscar')return Response.json(await c.search(u,url.searchParams.get('email')));if(action==='mensajes')return Response.json(await c.conversation(u,url.searchParams.get('other'),url.searchParams.get('before')));return Response.json(await c.contacts(u));}catch(e){console.error('Colaboración:',e.message);return Response.json({error:'Consulta no disponible.'},{status:400})}
}
export async function POST({locals,request}){
 try{const len=Number(request.headers.get('content-length'));if(!Number.isFinite(len)||len<1||len>c.FILE_MAX+65536)return Response.json({error:'Archivo demasiado grande o longitud inválida.'},{status:413});
 const f=await request.formData(),a=f.get('action'),u=locals.user;
 if(a==='agregar')await c.requestContact(u,f.get('other'));else if(a==='aceptar'||a==='rechazar')await c.accept(u,f.get('other'),a==='aceptar');else if(a==='leido')await c.markRead(u,f.get('other'),f.get('through'));else if(a==='enviar')await c.send(u,f);else if(a==='perfil')await c.profile(u,f);else throw new Error('Acción inválida');return Response.json({ok:true});
 }catch(e){console.error('Colaboración:',e.message);return Response.json({error:/^(Foto máxima|Foto JPEG|Nombre inválido|Tipo de archivo|Mensaje demasiado|Escribe un mensaje|Contacto no|Solicitud no)/.test(e.message)?e.message:'No se pudo completar. Verifica la conexión SQL y los datos.'},{status:400})}
}
