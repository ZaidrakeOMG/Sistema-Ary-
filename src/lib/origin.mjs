// Fail closed: never trust Host or X-Forwarded-Host to authorize writes.
export function validOrigin(origin,configured){
 if(!origin||!configured)return false;
 try{const url=new URL(configured);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&origin===url.origin;}catch{return false;}
}

// Both exact authorities are approved for this ARY LAN deployment.
// Other installations keep their configured origin; no wildcard or arbitrary IP.
import {privateHost,validInternalPort} from './internal-access.mjs';
const lanName='http://sistemaary:28080';
const lanIP='http://10.20.20.154:28080';
export function allowedOrigins(configured=process.env.ARY_PUBLIC_ORIGIN,internalBind=process.env.ARY_INTERNAL_HTTP==='true'?process.env.ARY_INTERNAL_BIND:undefined){
 try{
  const url=new URL(configured);
  if(!validOrigin(url.origin,configured))return [];
  if(url.origin==='https://sistemaary:28080'||url.origin==='https://10.20.20.154:28080')return [url.origin,url.hostname==='sistemaary'?'https://10.20.20.154:28080':'https://sistemaary:28080'];
  if(url.protocol!=='http:')return [url.origin];
  if(internalBind&&privateHost(internalBind)&&url.hostname==='sistemaary'&&validInternalPort(Number(url.port))){
   return [url.origin,'http://'+internalBind+':'+url.port];
  }
  if(url.origin===lanName||url.origin===lanIP)return [url.origin,url.origin===lanName?lanIP:lanName];
  return [url.origin];
 }catch{return [];}
}

// With two alternatives, the request must have the same authority as the
// browser's Origin. Never allow one approved site to write to the other.
export function configuredForRequest(request,configured=process.env.ARY_PUBLIC_ORIGIN){
 const allowed=allowedOrigins(configured);
 if(allowed.length<2)return allowed[0]||'';
 try{
  const url=new URL(request.url),host=request.headers.get('host')?.toLowerCase();
  return allowed.find(origin=>{
   const expected=new URL(origin);
   return host===expected.host&&url.protocol===expected.protocol&&(url.origin===origin||url.origin===expected.protocol+'//localhost');
  })||'';
 }catch{return '';}
}
