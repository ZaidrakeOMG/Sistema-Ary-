import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {moduleById,modulePath,canUse} from '../src/lib/modules.mjs';
test('acceso ChatGPT registrado y asignable mediante permisos existentes',()=>{
 const m=moduleById('chatgpt-contabilidad');
 assert.equal(m.permission,'ChatGPT Contabilidad');
 assert.equal(modulePath(m.id),'/modulos/chatgpt-contabilidad/');
 assert.equal(canUse(null,m),false);
 assert.equal(canUse({rol:'contador',activo:true,apps:[]},m),false);
 assert.equal(canUse({rol:'contador',activo:true,apps:[m.permission]},m),true);
});
test('enlace fijo oficial sin proxy ni iframe',async()=>{
 const page=await readFile(new URL('../src/pages/modulos/chatgpt-contabilidad/index.astro',import.meta.url),'utf8');
 assert.match(page,/href="https:\/\/chatgpt\.com\/" target="_blank" rel="noopener noreferrer"/);
 assert.doesNotMatch(page,/<iframe\b/i);
});

test('interfaz interna sin abrir ventanas al enviar',async()=>{
 const page=await readFile(new URL('../src/pages/modulos/chatgpt-contabilidad/index.astro',import.meta.url),'utf8');
 assert.match(page,/id="ag-form"/);
 assert.match(page,/fetch\('\/modulos\/chatgpt-contabilidad\/api\/chat'/);
 assert.match(page,/body.textContent=item.content/);
 assert.doesNotMatch(page,/window\.open|OPENAI_API_KEY|\.innerHTML/);
});
import {allowed,validateMessages,takeSlot,askOpenAI} from '../src/lib/ary-gpt.mjs';
import {POST} from '../src/pages/modulos/chatgpt-contabilidad/api/chat.js';
test('endpoint protege acceso y no admite roles privilegiados',async()=>{
 assert.equal(allowed({id:1,activo:false,apps:['ChatGPT Contabilidad']}),false);
 assert.equal((await POST({locals:{user:null}})).status,403);
 assert.throws(()=>validateMessages({messages:[{role:'system',content:'no'}]}));
 assert.throws(()=>validateMessages({messages:[{role:'user',content:'x'.repeat(16001)}]}));
 assert.throws(()=>validateMessages({messages:[{role:'user',content:'a'},{role:'assistant',content:'b'}]}));
 assert.deepEqual(validateMessages({messages:[{role:'user',content:'hola'}]}),[{role:'user',content:'hola'}]);
});
test('envía al proveedor oficial, no almacena Responses y devuelve texto',async()=>{
 const result=await askOpenAI([{role:'user',content:'hola'}],{id:123},{key:'fake-test-key',model:'test-model',fetcher:async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(options.headers.Authorization,'Bearer fake-test-key');
  const b=JSON.parse(options.body);assert.equal(b.store,false);assert.equal(b.max_output_tokens,2200);assert.equal(b.model,'test-model');assert.match(b.safety_identifier,/^[0-9a-f]{64}$/);assert.equal(b.input[0].content,'hola');
  return Response.json({output:[{type:'message',content:[{type:'output_text',text:'Hola'}]}]});
 }});
 assert.deepEqual(result,{text:'Hola',incomplete:false});
});
test('limita solicitudes por empleado',()=>{
 for(let i=0;i<8;i++)assert.equal(takeSlot('test-rate',1000),true);
 assert.equal(takeSlot('test-rate',1000),false);
 assert.equal(takeSlot('test-rate',61001),true);
});
