import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {validateTls,loadLocalTls,applyLocalTls} from '../scripts/local-tls.mjs';
test('TLS is opt-in and preserves old installation if not configured',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'ary-tls-'));
 try{assert.equal(await loadLocalTls(root),null);const env={HOST:'127.0.0.1',PORT:'8788'};assert.equal(applyLocalTls(env,null),env);
 await mkdir(path.join(root,'.ary-local'));await writeFile(path.join(root,'.ary-local','tls.json'),JSON.stringify({cert:'../secret',key:'key.pem'}));
 await assert.rejects(loadLocalTls(root),/permanecer/);
 }finally{await rm(root,{recursive:true,force:true})}
});
test('certificate validates SAN, expiry and matching key; local setup forces secure cookies',async t=>{
 try{execFileSync('openssl',['version'],{stdio:'ignore'})}catch{t.skip('OpenSSL no disponible en PATH');return}
 const root=await mkdtemp(path.join(tmpdir(),'ary-cert-'));const dir=path.join(root,'.ary-local');await mkdir(dir);
 try{const cert=path.join(dir,'cert.pem'),key=path.join(dir,'key.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
 const c=await readFile(cert),k=await readFile(key),origin='https://127.0.0.1:8788';
 assert.equal(validateTls(origin,c,k).origin,origin);assert.throws(()=>validateTls('https://127.0.0.2:8788',c,k),/no coincide/);
 assert.throws(()=>validateTls(origin,c,k,Date.now()+3*86400000),/vigencia/);
 assert.throws(()=>validateTls('http://127.0.0.1:8788',c,k),/HTTPS/);
 await writeFile(path.join(dir,'tls.json'),JSON.stringify({origin,bind:'127.0.0.1',cert:'cert.pem',key:'key.pem',localTrust:true}));
 const loaded=await loadLocalTls(root);const env=applyLocalTls({ARY_SECURE_COOKIE:'false'},loaded);assert.equal(env.ARY_SECURE_COOKIE,'true');assert.equal(env.SERVER_KEY_PATH,key);assert.equal(env.ARY_PUBLIC_ORIGIN,origin);
 }finally{await rm(root,{recursive:true,force:true})}
});
