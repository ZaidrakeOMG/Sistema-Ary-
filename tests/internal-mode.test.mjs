import {test} from 'node:test';
import assert from 'node:assert/strict';
import {internalMode,applyInternalMode} from '../scripts/internal-mode.mjs';
import {internalRequestAllowed} from '../src/lib/internal-access.mjs';
const interfaces={Ethernet:[{address:'10.20.20.154',netmask:'255.255.255.0',internal:false}]};
const args=['--interno=10.20.20.154'];
test('internal HTTP is explicit, private, local /24 and preserves normal TLS config on disk',()=>{
 assert.equal(internalMode([],interfaces),null);
 assert.throws(()=>internalMode(['--interno'],interfaces));
 for(const ip of ['0.0.0.0','8.8.8.8','10.20.20.155','127.0.0.1'])assert.throws(()=>internalMode(['--interno='+ip],interfaces));
 assert.throws(()=>internalMode(args,{Ethernet:[{address:'10.20.20.154',netmask:'255.255.0.0',internal:false}]}));
 const mode=internalMode(args,interfaces),old={SERVER_CERT_PATH:'cert',SERVER_KEY_PATH:'key',ARY_SECURE_COOKIE:'true'};
 const env=applyInternalMode(old,mode);
 assert.equal(env.ARY_PUBLIC_ORIGIN,'http://sistemaary');assert.equal(env.PORT,'80');assert.equal(env.HOST,'10.20.20.154');assert.equal(env.ARY_SECURE_COOKIE,'false');assert.equal(env.SERVER_KEY_PATH,undefined);assert.equal(old.SERVER_KEY_PATH,'key');
 assert.equal(applyInternalMode(old,null).ARY_SECURE_COOKIE,'true');
});
test('HTTP alias rejects other hosts, other subnets and forwarded address headers',()=>{
 const req=(host='sistemaary',extra={})=>({headers:new Headers({host,...extra})});
 const check=(r,addr)=>internalRequestAllowed(r,addr,'10.20.20.154');
 assert.equal(check(req(),'10.20.20.162'),true);
 assert.equal(check(req('sistemaary:80'),'::ffff:10.20.20.154'),true);
 for(const address of ['10.20.21.1','26.148.131.49','8.8.8.8','10.20.20.255',undefined])assert.equal(check(req(),address),false);
 for(const host of ['10.20.20.154','sistemaary.duckdns.org','sistemaary:8788'])assert.equal(check(req(host),'10.20.20.162'),false);
 assert.equal(check(req('sistemaary',{'x-forwarded-for':'10.20.20.1'}),'10.20.20.162'),false);
});
