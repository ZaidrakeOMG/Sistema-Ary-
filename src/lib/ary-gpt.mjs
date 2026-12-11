import {createHash} from 'node:crypto';
import {canUse,moduleById} from './modules.mjs';
const LIMIT=48000, MAX_MESSAGES=19, WINDOW=60000, PER_USER=8, GLOBAL=40;
const slots=new Map();let global=[];
export const modelName=()=>process.env.ARY_GPT_MODEL?.trim()||'gpt-5.4-mini';
export const gptReady=()=>Boolean(process.env.OPENAI_API_KEY?.trim());
export const allowed=user=>user?.activo===true&&canUse(user,moduleById('chatgpt-contabilidad'));
export function validateMessages(body){
 const m=body?.messages;
 if(!Array.isArray(m)||m.length<1||m.length>MAX_MESSAGES||m.length%2!==1)throw Error('Conversación inválida.');
 let total=0;
 return m.map((v,i)=>{
  const role=i%2===0?'user':'assistant';
  if(v?.role!==role||typeof v.content!=='string'||!v.content.trim()||v.content.length>16000)throw Error('Mensaje inválido o demasiado largo.');
  total+=v.content.length;if(total>LIMIT)throw Error('Conversación demasiado larga. Inicia un chat nuevo.');
  return {role,content:v.content};
 });
}
export function takeSlot(id,now=Date.now()){
 for(const [key,times] of slots){const recent=times.filter(t=>now-t<WINDOW);if(recent.length)slots.set(key,recent);else slots.delete(key);}
 global=global.filter(t=>now-t<WINDOW);
 const key=String(id),times=slots.get(key)||[];
 if(times.length>=PER_USER||global.length>=GLOBAL)return false;
 times.push(now);global.push(now);slots.set(key,times);return true;
}
export async function askOpenAI(messages,user,{fetcher=fetch,key=process.env.OPENAI_API_KEY,model=modelName()}={}){
 const response=await fetcher('https://api.openai.com/v1/responses',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({model,store:false,max_output_tokens:2200,
   safety_identifier:createHash('sha256').update('ary-gpt:'+String(user.id)).digest('hex'),
   instructions:'Eres ARY GPT, un asistente de trabajo general. Responde en el idioma del usuario. No tienes acceso a los sistemas, bases de datos ni archivos de ARY salvo el texto que el usuario envía. No inventes datos; en asuntos fiscales o legales distingue información general de asesoría profesional y recomienda verificar la normativa vigente. No solicites contraseñas ni secretos.',
   input:messages})
 });
 if(!response.ok){const e=Error('Proveedor no disponible');e.status=response.status;throw e;}
 const data=await response.json();
 const text=(data.output||[]).filter(x=>x.type==='message').flatMap(x=>x.content||[]).filter(x=>x.type==='output_text'||x.type==='refusal').map(x=>x.text||x.refusal||'').join('\n').trim();
 if(!text)throw Error('Respuesta vacía.');
 return {text,incomplete:data.status==='incomplete'};
}
