import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {rewriteSource,renderLegacy} from '../src/lib/legacy.mjs';import {moduleById} from '../src/lib/modules.mjs';
const m=moduleById('inventarios-combustible'),user={id:1,activo:true,rol:'contador',apps:[m.permission]};
test('original scripts remain syntactically valid and API requests are namespaced',()=>{for(const name of ['app.js','pipas.js','Costos.js']){const source=readFileSync(new URL('../legacy/inventarios-combustible/'+name,import.meta.url),'utf8');const rewritten=rewriteSource(source,m.id);assert.doesNotThrow(()=>new Function(rewritten));assert.ok(rewritten.includes('/modulos/inventarios-combustible/api/'));}});
test('body reconstruction cannot remove common navigation',()=>{const code=rewriteSource('document.body.innerHTML = `<main>datos</main>`',m.id);assert.ok(code.includes("document.getElementById('ary-legacy-content')"));const html=renderLegacy('<html><head></head><body><script src="pipas.js"></script></body></html>',m,user);assert.ok(html.includes('id="ary-legacy-content"'));assert.ok(html.includes('href="/perfil"'));assert.ok(html.includes('href="/colaboracion"'));});

test('integrated SQL selection reaches the inventory API and not discovery',()=>{
 const source=readFileSync(new URL('../legacy/inventarios-combustible/sql-source.js',import.meta.url),'utf8');
 const rewritten=rewriteSource(source,m.id);
 const data=new Map(),calls=[];
 const window={location:{pathname:'/modulos/inventarios-combustible/'},fetch:async (url,opts)=>{calls.push({url,opts});return {ok:true}}};
 const localStorage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 new Function('window','localStorage','Headers',rewritten)(window,localStorage,Headers);
 window.ArySqlSource.setSelection('sql-test','InventariosCombustible');
 window.fetch('/modulos/inventarios-combustible/api/inventarios');
 window.fetch('/modulos/inventarios-combustible/api/sql-servidores');
 window.fetch('/api/colaboracion');
 assert.equal(calls[0].opts.headers.get('x-sql-server'),'sql-test');
 assert.equal(calls[0].opts.headers.get('x-sql-database'),'InventariosCombustible');
 assert.equal(calls[1].opts.headers,undefined);
 assert.equal(calls[2].opts.headers,undefined); // Portal requests never inherit SQL selection.
 const route=readFileSync(new URL('../src/pages/modulos/[modulo]/[...ruta].js',import.meta.url),'utf8');
 assert.ok(route.includes("if(m.id==='inventarios-combustible')for(const k of ['x-sql-server','x-sql-database'])"));
});
test('all integrated public files match their service copies',()=>{
 for(const name of ['index.html','Costos.html','pipas.html','app.js','pipas.js','Costos.js','styles.css','sql-source.js']){
  const legacy=readFileSync(new URL('../legacy/inventarios-combustible/'+name,import.meta.url),'utf8');
  const service=readFileSync(new URL('../services/inventarios-combustible/public/'+name,import.meta.url),'utf8');
  assert.equal(legacy,service);
 }
});
