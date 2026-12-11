import {allowed,gptReady,validateMessages,takeSlot,askOpenAI} from '../../../../lib/ary-gpt.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function POST({request,locals}){
 const user=locals.user;
 if(!allowed(user))return json({error:'No tienes permiso para ARY GPT.'},403);
 if(!gptReady())return json({error:'El administrador debe configurar la API de OpenAI.'},503);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return json({error:'Formato inválido.'},415);
 if(Number(request.headers.get('content-length')||0)>300000)return json({error:'Solicitud demasiado grande.'},413);
 let messages;
 try{
  const reader=request.body?.getReader();if(!reader)throw Error('Solicitud vacía.');
  const decoder=new TextDecoder();let raw='',size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>300000){await reader.cancel();return json({error:'Solicitud demasiado grande.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
  messages=validateMessages(JSON.parse(raw));
 }catch{return json({error:'Mensaje inválido o conversación demasiado extensa.'},400);}
 if(!takeSlot(user.id))return json({error:'Límite temporal de consultas alcanzado. Intenta en un minuto.'},429);
 try{return json(await askOpenAI(messages,user));}
 catch(e){
  if(e.status===401||e.status===403)return json({error:'La clave o el modelo no están autorizados. Contacta al administrador.'},503);
  if(e.status===429)return json({error:'OpenAI alcanzó un límite de uso o saldo. Contacta al administrador.'},429);
  return json({error:'No se pudo obtener una respuesta de OpenAI. Intenta de nuevo.'},502);
 }
}
