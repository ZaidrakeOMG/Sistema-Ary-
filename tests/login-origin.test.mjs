import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loginProof,loginFallbackCandidate,validLoginProof} from '../src/lib/login-origin.mjs';
const origin='http://10.20.20.154:28080';
const secret='test-only-secret-not-used-in-production';
function request(headers={},url=origin+'/api/login'){
 return {url,headers:new Headers({host:'10.20.20.154:28080',...headers})};
}
function jar(){
 const values=new Map(),options=new Map();
 return {get:k=>values.has(k)?{value:values.get(k)}:undefined,set(k,v,o){values.set(k,v);options.set(k,o)},values,options};
}
test('login fallback uses an unpredictable same-browser proof for absent or opaque origin',()=>{
 const cookies=jar(),proof=loginProof(cookies,false,secret,origin);
 assert.match(proof,/^[a-f0-9]{64}\.\d{13}\.[a-f0-9]{64}$/);
 assert.equal(loginProof(cookies,false,secret,origin),proof);
 assert.deepEqual(cookies.options.get('ary_login_proof'),{path:'/',httpOnly:true,sameSite:'strict',secure:false,maxAge:900});
 for(const headers of [{},{origin:'null'},{referer:origin+'/login','sec-fetch-site':'same-origin'}]){
  const r=request(headers);
  assert.equal(loginFallbackCandidate(r,origin),true);
  assert.equal(validLoginProof(r,cookies,proof,origin,false,secret),true);
  assert.equal(validLoginProof(r,cookies,'0'.repeat(64),origin,false,secret),false);
  assert.equal(validLoginProof(r,jar(),proof,origin,false,secret),false);
 }
 assert.equal(validLoginProof(request({},'http://localhost/api/login'),cookies,proof,origin,false,secret),true);
 assert.equal(validLoginProof(request({host:'evil.example'},'http://localhost/api/login'),cookies,proof,origin,false,secret),false);
 assert.notEqual(loginProof(jar(),false,secret,origin),proof);
 const fake='0'.repeat(64)+'.'+(Date.now()+600000)+'.'+'0'.repeat(64);
 const forged=jar();forged.set('ary_login_proof',fake,{});
 assert.equal(validLoginProof(request(),forged,fake,origin,false,secret),false);
 assert.equal(validLoginProof(request(),cookies,proof,origin,false,'other-test-secret-not-used-in-production'),false);
});
test('foreign explicit origins, foreign referrers, cross-site requests and wrong hosts stay blocked',()=>{
 const cookies=jar(),proof=loginProof(cookies,false,secret,origin);
 for(const r of [
  request({origin:'http://evil.example'}),request({origin:'https://10.20.20.154:28080'}),
  request({origin:'http://10.20.20.154:9999'}),request({origin:origin}),
  request({origin:'null',referer:'http://evil.example/login'}),
  request({'sec-fetch-site':'cross-site'}),request({'sec-fetch-site':'same-site'}),
  request({host:'evil.example'}),request({},'http://evil.example/api/login'),
  request({},'https://10.20.20.154:28080/api/login')
 ])assert.equal(validLoginProof(r,cookies,proof,origin,false,secret),false);
 assert.equal(validLoginProof(request(),cookies,proof,undefined,false,secret),false);
});
test('HTTPS uses a host-only secure cookie without disabling secure sessions',()=>{
 const https='https://ary.example.test:8788';
 const cookies=jar(),proof=loginProof(cookies,true,secret,https);
 assert.equal(cookies.options.get('__Host-ary_login_proof').secure,true);
 const req={url:https+'/api/login',headers:new Headers({host:'ary.example.test:8788',origin:'null'})};
 assert.equal(validLoginProof(req,cookies,proof,https,true,secret),true);
 assert.equal(validLoginProof(req,cookies,proof,https,false,secret),false);
});

test('mobile proof is bound to the approved address actually opened, regardless of configured primary',()=>{
 const named='http://sistemaary:28080',ip='http://10.20.20.154:28080';
 for(const configured of [named,ip]){
  for(const actual of [named,ip]){
   const cookies=jar(),proof=loginProof(cookies,false,secret,actual);
   const r={url:'http://localhost/api/login',headers:new Headers({host:new URL(actual).host,origin:'null',referer:actual+'/login'})};
   assert.equal(loginFallbackCandidate(r,configured),true);
   assert.equal(validLoginProof(r,cookies,proof,configured,false,secret),true);
   const other=actual===ip?named:ip;
   assert.equal(validLoginProof({...r,headers:new Headers({host:new URL(other).host,origin:'null',referer:other+'/login'})},cookies,proof,configured,false,secret),false);
   assert.equal(validLoginProof({...r,headers:new Headers({host:new URL(actual).host,origin:'null',referer:other+'/login'})},cookies,proof,configured,false,secret),false);
  }
 }
});

test('HTTPS mobile fallback accepts signed proof on the IP when the configured primary is the name',()=>{
 const primary='https://sistemaary:28080',target='https://10.20.20.154:28080';
 const cookies=jar(),proof=loginProof(cookies,true,secret,target);
 const req={url:'https://localhost/api/login',headers:new Headers({host:'10.20.20.154:28080',origin:'null',referer:target+'/login','sec-fetch-site':'same-origin'})};
 assert.equal(validLoginProof(req,cookies,proof,primary,true,secret),true);
 const bad={...req,headers:new Headers({host:'10.20.20.154:28080',origin:'null',referer:primary+'/login'})};
 assert.equal(validLoginProof(bad,cookies,proof,primary,true,secret),false);
});
