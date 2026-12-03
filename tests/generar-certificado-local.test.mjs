import {test} from 'node:test';
import assert from 'node:assert/strict';
import {X509Certificate} from 'node:crypto';
import {createLocalCertificate} from '../scripts/generar-certificado-local.mjs';
import {validateTls} from '../scripts/local-tls.mjs';
test('genera certificado IP sin openssl.exe y valida clave, SAN y firma',()=>{
 const origin='https://10.20.20.154:8788',r=createLocalCertificate(origin);
 const x=new X509Certificate(r.certificate);
 assert.equal(x.checkIP('10.20.20.154'),'10.20.20.154');assert.equal(x.ca,false);
 assert.ok(x.verify(x.publicKey));assert.equal(r.der.compare(x.raw),0);
 assert.equal(validateTls(origin,r.certificate,r.privateKey).origin,origin);
 assert.throws(()=>validateTls('https://10.20.20.155:8788',r.certificate,r.privateKey));
});
test('DNS local tiene SAN correcto',()=>{
 const r=createLocalCertificate('https://ary.example.test:8788');
 assert.equal(new X509Certificate(r.certificate).checkHost('ary.example.test',{subject:'never'}),'ary.example.test');
});
