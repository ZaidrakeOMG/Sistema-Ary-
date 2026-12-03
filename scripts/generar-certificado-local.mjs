import forge from 'node-forge';
import {generateKeyPairSync,randomBytes,X509Certificate} from 'node:crypto';
import {isIP} from 'node:net';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {validateTls} from './local-tls.mjs';

export function createLocalCertificate(origin,now=new Date()){
 const url=new URL(origin),host=url.hostname;
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Origen HTTPS invalido.');
 if(isIP(host)!==4&&(!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(host)||host.length>253))throw Error('IP/DNS invalido.');
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:3072,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 const cert=forge.pki.createCertificate();
 cert.publicKey=forge.pki.publicKeyFromPem(publicKey);
 cert.serialNumber='01'+randomBytes(19).toString('hex');
 cert.validity.notBefore=new Date(now.getTime()-5*60000);
 cert.validity.notAfter=new Date(now.getTime()+365*86400000);
 const dn=[{name:'commonName',value:host}];
 cert.setSubject(dn);cert.setIssuer(dn);
 cert.setExtensions([
  {name:'basicConstraints',cA:false,critical:true},
  {name:'keyUsage',digitalSignature:true,keyEncipherment:true,critical:true},
  {name:'extKeyUsage',serverAuth:true},
  {name:'subjectAltName',altNames:[isIP(host)===4?{type:7,ip:host}:{type:2,value:host}]}
 ]);
 cert.sign(forge.pki.privateKeyFromPem(privateKey),forge.md.sha256.create());
 const certificate=forge.pki.certificateToPem(cert);
 validateTls(origin,certificate,privateKey,now.getTime());
 const x509=new X509Certificate(certificate);
 return {certificate,privateKey,der:x509.raw,fingerprint:x509.fingerprint256};
}
export async function writeLocalCertificate(origin,folder){
 const result=createLocalCertificate(origin);
 await writeFile(path.join(folder,'server-key.pem'),result.privateKey,{flag:'wx',mode:0o600});
 await writeFile(path.join(folder,'server-cert.pem'),result.certificate,{flag:'wx',mode:0o644});
 await writeFile(path.join(folder,'server-cert.cer'),result.der,{flag:'wx',mode:0o644});
 return result.fingerprint;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{if(!process.argv[2]||!process.argv[3])throw Error('Faltan origen y carpeta local.');const fp=await writeLocalCertificate(process.argv[2],process.argv[3]);console.log('Certificado generado localmente. SHA256: '+fp)}
 catch(e){console.error(e.message);process.exitCode=1}
}
