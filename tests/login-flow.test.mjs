import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/ary-login.js',import.meta.url),'utf8');
async function run(responses,fields={email:'user@example.test',password:'fake-password'},timeout=false){
 let submit,location,fetches=[],resolveDone;const done=new Promise(r=>resolveDone=r);const form={action:'https://ary.test/api/login',addEventListener:(name,fn)=>{assert.equal(name,'submit');submit=fn}};const button={disabled:false,textContent:'Ingresar'};const status={dataset:{},hidden:true};
 const fetch=async(url,opts)=>{fetches.push([url,opts]);if(timeout){await new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('abort'))));}const response=responses.shift();if(response instanceof Error)throw response;return {ok:response[0]>=200&&response[0]<300,status:response[0],json:async()=>{if(response[1]===null)throw Error('not json');return response[1]}}};
 vm.runInNewContext(source,{document:{getElementById:id=>({'ary-login':form,'ary-login-submit':button,'ary-login-status':status}[id])},fetch,AbortController,FormData:class{get(k){return fields[k]}},window:{location:{assign:v=>{location=v}}},setTimeout:fn=>timeout?setTimeout(fn,1):0,clearTimeout:id=>{if(id)clearTimeout(id);resolveDone()}});
 let prevented=false;submit({preventDefault(){prevented=true}});assert.ok(prevented);if(fields.email&&fields.password){assert.equal(button.disabled,true);assert.match(status.textContent,/Verificando/);await done;}return {button,status,fetches,location};
}
test('accepts credentials only after session check, and navigates',async()=>{const r=await run([[200,{ok:true}],[200,{authenticated:true}]]);assert.equal(r.location,'/');assert.equal(r.fetches.length,2);assert.equal(r.fetches[0][1].credentials,'same-origin');assert.equal(JSON.parse(r.fetches[0][1].body).password,'fake-password');});
for(const [name,code,body,match] of [['wrong password',401,{error:'Credenciales incorrectas'},/incorrectas/],['origin',403,null,/origen/],['server',503,null,/autenticación/],['rate',429,null,/Demasiados/],['unexpected',200,null,/inesperada/]])test(name,async()=>{const r=await run([[code,body]]);assert.match(r.status.textContent,match);assert.equal(r.button.disabled,false);assert.equal(r.location,undefined);});
test('session not saved is explicit',async()=>{const r=await run([[200,{ok:true}],[200,{authenticated:false}]]);assert.match(r.status.textContent,/ARY-SESSION/);assert.equal(r.button.disabled,false);assert.equal(r.location,undefined);});
test('network failure and timeout recover',async()=>{const a=await run([Error('network')]);assert.match(a.status.textContent,/comunicar/);const b=await run([],undefined,true);assert.match(b.status.textContent,/20 s/);assert.equal(b.button.disabled,false);});
test('empty credentials show feedback without request',async()=>{const r=await run([],{email:'',password:''});assert.equal(r.fetches.length,0);assert.match(r.status.textContent,/Escribe/);});
