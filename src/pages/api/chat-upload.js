import {startUpload,uploadChunk,finishUpload,cancelUpload} from '../../lib/chat-storage.mjs';
export async function POST({request,url,locals}){
 try{
  const action=url.searchParams.get('action'),key=url.searchParams.get('key')||'';
  if(action==='start'){const len=Number(request.headers.get('content-length')||0);if(len>16384)return Response.json({error:'Solicitud demasiado grande'},{status:413});const raw=await request.text();if(raw.length>16384)return Response.json({error:'Solicitud demasiado grande'},{status:413});return Response.json(await startUpload(locals.user,JSON.parse(raw)));}
  if(action==='chunk')return Response.json(await uploadChunk(locals.user,key,Number(url.searchParams.get('offset')),request));
  if(action==='finish')return Response.json(await finishUpload(locals.user,key));
  if(action==='cancel')return Response.json(await cancelUpload(locals.user,key));
  return Response.json({error:'Acción inválida'},{status:400});
 }catch(e){console.error('Chat upload:',e.code||e.name);return Response.json({error:/^(El archivo|Nombre de archivo|Archivo|Carga|Bloque|Tamaño|Espacio|Hay cargas|La carga|Mensaje|Contacto)/.test(e.message)?e.message:'No se pudo completar la carga. Comprueba el almacenamiento y SQL.'},{status:400});}
}
