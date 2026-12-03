import {isIP} from 'node:net';
// Plan conservative: preserve existing HTTPS proxy / certificates, and the current public hostname.
export function tlsPlan(env,localIps){
 if(Boolean(env.SERVER_CERT_PATH)!==Boolean(env.SERVER_KEY_PATH))throw Error('Certificado corporativo incompleto.');
 const url=new URL(env.ARY_PUBLIC_ORIGIN||'http://127.0.0.1:8788');
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('ARY_PUBLIC_ORIGIN invalido.');
 if(url.protocol==='https:'){
  if(env.ARY_SECURE_COOKIE==='false')throw Error('HTTPS existente requiere ARY_SECURE_COOKIE=true.');
  return {kind:'existing'};
 }
 if(env.SERVER_CERT_PATH)throw Error('Certificado existente requiere origen HTTPS.');
 const host=url.hostname,port=Number(env.PORT||8788);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Puerto local invalido.');
 if(Number(url.port||80)!==port)return {kind:'manual',reason:'El puerto publico y el puerto local no coinciden (posible proxy).'};
 const bind=env.HOST||'127.0.0.1';
 // Never guess which network interface should receive intranet connections.
 if(isIP(host)===4&&localIps.includes(host)&&(bind===host||bind==='0.0.0.0'))return {kind:'generate',host,bind:host,port};
 if(host==='localhost'&&bind==='127.0.0.1')return {kind:'generate',host,bind,port};
 if(isIP(bind)===4&&bind!=='0.0.0.0'&&localIps.includes(bind)&&isIP(host)===0&&bind!=='127.0.0.1')return {kind:'manual',reason:'Confirma que el DNS del portal apunta a esta maquina.'};
 return {kind:'manual',reason:'Confirma la IP o el nombre DNS y la interfaz local del portal.'};
}
