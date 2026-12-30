// Explicit LAN-only HTTP mode. Never authorize based on a forwarded address.
export const DEFAULT_INTERNAL_PORT=28080;
export const validInternalPort=port=>Number.isInteger(port)&&port>=20000&&port<=49151;
export function internalOrigin(port=DEFAULT_INTERNAL_PORT){if(!validInternalPort(port))throw Error('Puerto interno invalido');return 'http://sistemaary:'+port;}
export function ipv4(value){
 if(typeof value!=='string')return null;
 const v=value.replace(/^::ffff:/i,'');
 if(!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(v))return null;
 const parts=v.split('.').map(Number);
 return parts.every(n=>n>=0&&n<=255)?parts:null;
}
export function privateHost(value){
 const a=ipv4(value);
 return !!a&&a[3]>0&&a[3]<255&&(a[0]===10||(a[0]===172&&a[1]>=16&&a[1]<=31)||(a[0]===192&&a[1]===168));
}
export function internalRequestAllowed(request,address,bind,port){
 const a=ipv4(address),b=ipv4(bind);
 if(!validInternalPort(port)||!a||!b||!privateHost(bind)||a[3]===0||a[3]===255||a.slice(0,3).some((n,i)=>n!==b[i]))return false;
 const headers=request.headers;
 if(['forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','x-forwarded-port'].some(k=>headers.has(k)))return false;
 const host=(headers.get('host')||'').toLowerCase();
 return host==='sistemaary:'+port||host===bind+':'+port;
}
