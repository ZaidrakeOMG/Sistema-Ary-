import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {renderModuleBar} from '../src/lib/legacy.mjs';import {modules} from '../src/lib/modules.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('navegación compartida conserva permiso y agrega Inicio y vistas previas',()=>{const user={activo:true,rol:'colaborador',apps:['Tarjetas por vencer']};const html=renderModuleBar(modules.find(m=>m.id==='flotillas-vencimientos'),user);assert.ok(html.includes('ary-home-shortcut'));assert.ok(html.includes('data-ary-preview="flotillas-vencimientos"'));assert.ok(!html.includes('data-ary-preview="facturacion-monitor"'));for(const p of ['src/pages/index.astro','src/layouts/Shell.astro'])assert.ok(read(p).includes('data-ary-preview={m.id}'));});

test('navegación sin pantalla de carga y encabezado limpio',()=>{
 const js=read('public/ary-navigation.js'),css=read('public/ary-navigation.css');new Function(js);
 assert.doesNotMatch(js,/SPLASH_|ary-route-loading|ary-splash|sessionStorage|setTimeout\(.*location\.assign/);
 assert.doesNotMatch(css,/ary-route-loading|ary-splash/);
 for(const p of ['src/layouts/Shell.astro','src/lib/legacy.mjs','src/pages/modulos/evaluacion-promotores/index.astro']){
  const s=read(p);assert.ok(s.includes('ary-navigation.js?v=0.2.45'));assert.ok(s.includes('ary-navigation.css?v=0.2.45'));assert.doesNotMatch(s,/ary-splash\.webp/);
 }
 const shell=read('src/layouts/Shell.astro');assert.ok(shell.includes('<small>TUS HERRAMIENTAS</small>'));assert.doesNotMatch(shell,/SISTEMA INTEGRAL|GRUPO ARY \/ PLATAFORMA INTERNA/);
});
test('clic de escritorio y casita no son interceptados ni retrasados',()=>{
 const handlers={},timers=[];
 const doc={readyState:'complete',querySelectorAll:()=>[],addEventListener:(name,fn)=>{handlers[name]=fn;}};
 const win={addEventListener(){}};
 const loc={href:'https://sistemaary:28080/',origin:'https://sistemaary:28080',assign(){throw Error('Navegación artificial');}};
 new Function('window','document','location','matchMedia','setTimeout','clearTimeout',read('public/ary-navigation.js'))(win,doc,loc,()=>({matches:false}),(fn,ms)=>{timers.push(ms);return 1;},()=>{});
 const a={href:loc.origin+'/modulos/facturacion-monitor/',hasAttribute:()=>false};
 for(const module of [true,false]){
  let prevented=false;
  handlers.click({button:0,detail:1,target:{closest:()=>module?a:null},preventDefault(){prevented=true;},stopPropagation(){throw Error('Interceptado');}});
  assert.equal(prevented,false);
 }
 assert.equal(timers.length,0);
});
