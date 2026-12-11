import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {moduleById,modulePath,canUse} from '../src/lib/modules.mjs';
import {popupGeometry} from '../src/lib/chatgpt-popup.mjs';
test('conserva permisos de ARY',()=>{
 const m=moduleById('chatgpt-contabilidad');
 assert.equal(m.permission,'ChatGPT Contabilidad');
 assert.equal(modulePath(m.id),'/modulos/chatgpt-contabilidad/');
 assert.equal(canUse(null,m),false);
 assert.equal(canUse({apps:[]},m),false);
 assert.equal(canUse({apps:[m.permission]},m),true);
});
test('solicita ventana oficial aislada sin API ni iframe',async()=>{
 const page=await readFile(new URL('../src/pages/modulos/chatgpt-contabilidad/index.astro',import.meta.url),'utf8');
 assert.match(page,/href="https:\/\/chatgpt\.com\/" target="_blank" rel="noopener noreferrer"/);
 assert.match(page,/window\.open\('https:\/\/chatgpt\.com\/','_blank',features\)/);
 assert.match(page,/'popup=yes','noopener','noreferrer'/);
 assert.doesNotMatch(page,/<iframe\b|OPENAI_API_KEY|api\/chat/);
});
test('posiciona sobre el área de trabajo, no sobre el menú',()=>{
 const g=popupGeometry({x:0,y:0,outerWidth:1440,outerHeight:900,innerWidth:1424,innerHeight:800,rect:{left:270,top:120,right:1400,bottom:780}});
 assert.deepEqual(g,{left:278,top:212,width:1118,height:580});
});
