import test from 'node:test';
import assert from 'node:assert/strict';
import {monitorRequest,getMonitorEvidence} from '../src/lib/bot-monitor.mjs';
const env={ARY_BOT_MONITOR_URL:'https://monitor.example.test/',ARY_BOT_MONITOR_USER:'Ary',ARY_BOT_MONITOR_PASSWORD:'test-only'};
const ref=new URLSearchParams({ref:'ABCDEF012345'});
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0]);
test('consulta fija, validación de parámetros y credencial exclusivamente servidor',()=>{
 const r=monitorRequest('evidencia',ref,env);
 assert.equal(r.url.href,'https://monitor.example.test/api/evidencia?ref=ABCDEF012345');
 assert.equal(r.headers.Accept,'image/png');
 assert.throws(()=>monitorRequest('evidencia',new URLSearchParams(),env));
 assert.throws(()=>monitorRequest('evidencia',new URLSearchParams({ref:'../../x'}),env));
 assert.throws(()=>monitorRequest('evidencia',new URLSearchParams('ref=ABCDEF012345&ref=ABCDEF012345'),env));
 assert.throws(()=>monitorRequest('evidencia',new URLSearchParams('ref=ABCDEF012345&url=http://example.com'),env));
});
test('PNG válido y consulta sin redirección',async()=>{
 const result=await getMonitorEvidence(ref,env,async(url,options)=>{
  assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
  return new Response(png,{headers:{'content-type':'image/png'}});
 });
 assert.deepEqual(result,Buffer.from(png));
});
test('404, contenido inválido y límite',async()=>{
 assert.equal(await getMonitorEvidence(ref,env,async()=>new Response(null,{status:404})),null);
 await assert.rejects(getMonitorEvidence(ref,env,async()=>new Response('html',{headers:{'content-type':'text/html'}})));
 await assert.rejects(getMonitorEvidence(ref,env,async()=>new Response('no png',{headers:{'content-type':'image/png'}})));
 await assert.rejects(getMonitorEvidence(ref,env,async()=>new Response(png,{headers:{'content-type':'image/png','content-length':'8388609'}})));
});
