import {login,setSession,sameOrigin,session} from '../../lib/auth.mjs';
import {loginFallbackCandidate,validLoginProof} from '../../lib/login-origin.mjs';
import pkg from '../../../package.json';
import {recordPresence} from '../../lib/cobranza.mjs';
import {EXAM_PATH} from '../../lib/modules.mjs';
const attempts=new Map();
const headers={'Cache-Control':'no-store','X-ARY-Login-Version':'3'};
export async function GET({url,cookies}){
 if(url.searchParams.get('session')==='1')return Response.json({authenticated:Boolean(await session(cookies))},{headers});
 return Response.json({service:'ARY Login',version:3,release:pkg.version,examen:EXAM_PATH},{headers});}
export async function POST({request,cookies,redirect}){
 const json=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()==='application/json';
 const fail=(code,msg,status)=>json?Response.json({error:msg,code},{status,headers}):redirect('/login?error='+code,303);
 // The ordinary path requires the exact Origin. A missing or opaque Origin
 // may use only the same-target, same-browser login proof; never a foreign Origin.
 const direct=sameOrigin(request);
 if(!direct&&!loginFallbackCandidate(request))return fail('origen','Origen no autorizado. Usa la dirección configurada de Sistema ARY.',403);
 const length=Number(request.headers.get('content-length')||0);
 if(length>8192)return fail('datos','Solicitud demasiado grande.',413);
 let email,pass,proof;
 try{const f=json?await request.json():Object.fromEntries(await request.formData());email=String(f.email||'').trim().toLowerCase();pass=String(f.password||'');proof=typeof f.proof==='string'?f.proof:'';}catch{return fail('datos','Solicitud incorrecta.',400);}
 if(!direct&&!validLoginProof(request,cookies,proof)){
  console.warn('Login origen móvil: prueba de acceso ausente, inválida o expirada. Recargar /login.');
  return fail('origen','No se pudo verificar esta sesión de acceso. Recarga la página de Sistema ARY e intenta de nuevo.',403);
 }
 if(!email||email.length>100||!pass||pass.length>256)return fail('datos','Escribe tu correo y contraseña.',400);
 const now=Date.now();for(const [key,v] of attempts)if(v.until<now)attempts.delete(key);
 const key=email;const prev=attempts.get(key)||{count:0,until:now+600000};
 if(prev.count>=8)return fail('limite','Demasiados intentos. Intenta más tarde.',429);
 prev.count++;attempts.set(key,prev);
 try{const u=await login(email,pass);if(!u)return fail('datos','Correo o contraseña incorrectos, o cuenta inactiva.',401);
 attempts.delete(key);setSession(cookies,u);try{await recordPresence(u,true);}catch(e){console.error('Cobranza: registro de acceso no disponible');}return json?Response.json({ok:true,redirect:'/'},{headers}):redirect('/login?check=1',303);
 }catch(e){console.error('Login SQL:',e.message);return fail('servicio','No se pudo conectar al servicio de autenticación.',503);}
}
