import {readFile} from 'node:fs/promises';
import {X509Certificate,createPrivateKey} from 'node:crypto';
import {createSecureContext} from 'node:tls';
import {isIP} from 'node:net';
import path from 'node:path';

export function validateTls(origin,certPem,keyPem,now=Date.now()){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('HTTPS requiere un origen HTTPS exacto.');
 const cert=new X509Certificate(certPem);
 const host=url.hostname.replace(/^\[|\]$/g,'');
 const match=isIP(host)?cert.checkIP(host):cert.checkHost(host,{subject:'never'});
 if(!match)throw Error('El certificado no coincide con el nombre/IP del portal.');
 if(now<Date.parse(cert.validFrom)||now>=Date.parse(cert.validTo))throw Error('Certificado fuera de vigencia. Renueva el certificado local.');
 if(!cert.checkPrivateKey(createPrivateKey(keyPem)))throw Error('La llave no corresponde al certificado.');
 createSecureContext({cert:certPem,key:keyPem,minVersion:'TLSv1.2'});
 return {origin:url.origin,expires:cert.validTo};
}
export async function loadLocalTls(root=process.cwd()){
 const dir=path.resolve(root,'.ary-local');
 let raw;
 try{raw=await readFile(path.join(dir,'tls.json'),'utf8')}catch(e){if(e.code==='ENOENT')return null;throw e}
 const config=JSON.parse(raw.replace(/^\uFEFF/,''));
 const resolveFile=value=>{
  if(typeof value!=='string'||!value)throw Error('Falta ruta TLS local.');
  const target=path.resolve(dir,value);
  const relative=path.relative(dir,target);
  if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw Error('El certificado debe permanecer en .ary-local.');
  return target;
 };
 const certPath=resolveFile(config.cert),keyPath=resolveFile(config.key);
 const cert=await readFile(certPath),key=await readFile(keyPath);
 const info=validateTls(config.origin,cert,key);
 if(!isIP(config.bind))throw Error('Configura una IP local de enlace válida.');
 const port=Number(new URL(info.origin).port||443);
 return {...info,certPath,keyPath,bind:config.bind,port,localTrust:config.localTrust===true};
}
export function applyLocalTls(env,config){
 if(!config)return env;
 return {...env,HOST:config.bind,PORT:String(config.port),ARY_PUBLIC_ORIGIN:config.origin,ARY_SECURE_COOKIE:'true',SERVER_CERT_PATH:config.certPath,SERVER_KEY_PATH:config.keyPath};
}
