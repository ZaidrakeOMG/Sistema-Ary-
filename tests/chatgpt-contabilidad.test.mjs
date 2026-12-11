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

test('ventana emergente solo al pulsar el botón, URL oficial y sin opener',async()=>{
 const page=await readFile(new URL('../src/pages/modulos/chatgpt-contabilidad/index.astro',import.meta.url),'utf8');
 assert.match(page,/id="cg-popup"/);
 assert.match(page,/addEventListener\('click',/);
 assert.match(page,/window\.open\('https:\/\/chatgpt\.com\/','_blank',/);
 assert.match(page,/popup=yes,noopener,noreferrer/);
});
