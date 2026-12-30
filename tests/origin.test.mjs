import {test} from 'node:test';import assert from 'node:assert/strict';import {validOrigin} from '../src/lib/origin.mjs';
const expected='http://10.20.20.154:8788';
test('allows the exact configured origin',()=>{assert.ok(validOrigin(expected,expected));assert.ok(validOrigin(expected,expected+'/'));});
test('rejects absent or foreign origin and incorrect ports or schemes',()=>{for(const o of [null,'null','http://127.0.0.1:8788','http://10.20.20.154:9999','https://10.20.20.154:8788','http://10.20.20.154.evil.test:8788'])assert.equal(validOrigin(o,expected),false);});
test('missing or malformed configuration fails closed',()=>{for(const cfg of [undefined,'','invalid','file:///tmp/','http://user@10.20.20.154:8788',expected+'/login'])assert.equal(validOrigin(expected,cfg),false);});

test('both configured ARY HTTP addresses permit their own writes, not cross-origin writes',async()=>{
 const {sameOrigin}=await import('../src/lib/auth.mjs');
 const previous=process.env.ARY_PUBLIC_ORIGIN,internal=process.env.ARY_INTERNAL_HTTP;
 try{
  const named='http://sistemaary:28080',ip='http://10.20.20.154:28080';
  process.env.ARY_INTERNAL_HTTP='false';
  const req=(target,origin)=>new Request('http://localhost/api/login',{method:'POST',headers:{host:new URL(target).host,origin}});
  for(const configured of [named,ip]){
   process.env.ARY_PUBLIC_ORIGIN=configured;
   for(const own of [named,ip])assert.equal(sameOrigin(req(own,own)),true,configured+' -> '+own);
   assert.equal(sameOrigin(req(named,ip)),false);
   assert.equal(sameOrigin(req(ip,named)),false);
   for(const foreign of ['http://sistemaary:28081','https://sistemaary:28080','http://10.20.20.155:28080','http://evil.example:28080'])assert.equal(sameOrigin(req(ip,foreign)),false);
  }
  process.env.ARY_PUBLIC_ORIGIN='https://sistemaary:28080';
  assert.equal(sameOrigin(req(ip,ip)),false);
 }finally{
  if(previous===undefined)delete process.env.ARY_PUBLIC_ORIGIN;else process.env.ARY_PUBLIC_ORIGIN=previous;
  if(internal===undefined)delete process.env.ARY_INTERNAL_HTTP;else process.env.ARY_INTERNAL_HTTP=internal;
 }
});

test('an explicit LAN launcher uses its own private bind address and custom port, not the deployment IP',async()=>{
 const {sameOrigin}=await import('../src/lib/auth.mjs');
 const keys=['ARY_PUBLIC_ORIGIN','ARY_INTERNAL_HTTP','ARY_INTERNAL_BIND'];
 const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  Object.assign(process.env,{ARY_PUBLIC_ORIGIN:'http://sistemaary:28081',ARY_INTERNAL_HTTP:'true',ARY_INTERNAL_BIND:'10.20.30.40'});
  const req=(host,origin)=>new Request('http://localhost/api/login',{method:'POST',headers:{host,origin}});
  assert.equal(sameOrigin(req('10.20.30.40:28081','http://10.20.30.40:28081')),true);
  assert.equal(sameOrigin(req('sistemaary:28081','http://sistemaary:28081')),true);
  assert.equal(sameOrigin(req('10.20.20.154:28081','http://10.20.20.154:28081')),false);
 }finally{for(const k of keys){if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];}}
});


test('HTTPS LAN accepts each exact hostname and rejects cross-origin and foreign writes',async()=>{
 const {sameOrigin}=await import('../src/lib/auth.mjs');
 const saved=process.env.ARY_PUBLIC_ORIGIN;
 try{
  const a='https://sistemaary:28080',b='https://10.20.20.154:28080';
  const req=(host,origin)=>new Request('https://localhost/api/login',{method:'POST',headers:{host:new URL(host).host,origin}});
  for(const cfg of [a,b]){process.env.ARY_PUBLIC_ORIGIN=cfg;
   assert.equal(sameOrigin(req(a,a)),true);assert.equal(sameOrigin(req(b,b)),true);
   assert.equal(sameOrigin(req(a,b)),false);assert.equal(sameOrigin(req(b,a)),false);
   assert.equal(sameOrigin(req(b,'https://10.20.20.155:28080')),false);
   assert.equal(sameOrigin(req(b,'http://10.20.20.154:28080')),false);
  }
 }finally{if(saved===undefined)delete process.env.ARY_PUBLIC_ORIGIN;else process.env.ARY_PUBLIC_ORIGIN=saved;}
});
