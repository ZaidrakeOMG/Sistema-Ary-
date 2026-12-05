import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {renderModuleBar} from '../src/lib/legacy.mjs';import {modules} from '../src/lib/modules.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('navegación compartida conserva permiso y agrega Inicio y vistas previas',()=>{const user={activo:true,rol:'colaborador',apps:['Tarjetas por vencer']};const html=renderModuleBar(modules.find(m=>m.id==='flotillas-vencimientos'),user);assert.ok(html.includes('ary-home-shortcut'));assert.ok(html.includes('data-ary-preview="flotillas-vencimientos"'));assert.ok(!html.includes('data-ary-preview="facturacion-monitor"'));for(const p of ['src/pages/index.astro','src/layouts/Shell.astro'])assert.ok(read(p).includes('data-ary-preview={m.id}'));});
test('splash local y navegación sin interceptar formularios',()=>{const js=read('public/ary-navigation.js');new Function(js);for(const k of ['pointerenter','pointerdown','showModal','location.assign','pageshow','prefers-reduced-motion' ,'DOMContentLoaded','ary.navigation.v2'])assert.ok(js.includes(k));assert.doesNotMatch(js,/fetch\(|\/api\//);assert.ok(read('public/ary-navigation.css').includes('/ary-splash.webp'));const image=readFileSync(new URL('../public/ary-splash.webp',import.meta.url));assert.equal(image.toString('ascii',8,12),'WEBP');});

test('el cargador se prepara en el head para rutas nativas y anteriores',()=>{for(const p of ['src/layouts/Shell.astro','src/lib/legacy.mjs','src/pages/modulos/evaluacion-promotores/index.astro']){const s=read(p);assert.match(s,/ary-navigation\.js\?v=0\.2\.44"/);assert.doesNotMatch(s,/ary-navigation\.js\?v=0\.2\.44" defer/);assert.ok(s.includes('rel="preload" as="image" href="/ary-splash.webp"'));}assert.ok(read('public/ary-navigation.css').includes('html.ary-route-loading::before'));});

test('pantalla corporativa visible al menos 1.8 segundos, incluso con movimiento reducido',()=>{
 const js=read('public/ary-navigation.js');
 for(const reduced of [false,true])for(const elapsed of [100,800,3000]){
  const timers=[],classes=new Set(),now=100000;
  const root={dataset:{},classList:{add:k=>classes.add(k),remove:(...keys)=>keys.forEach(k=>classes.delete(k))}};
  const document={documentElement:root,readyState:'complete',querySelectorAll:()=>[],addEventListener(){}};
  const storage={getItem:()=>JSON.stringify({path:'/modulos/facturacion-monitor',at:now-elapsed,title:'Facturación'}),removeItem(){}};
  const win={addEventListener(){}};
  new Function('window','document','sessionStorage','location','matchMedia','setTimeout','clearTimeout','Date',js)(win,document,storage,{pathname:'/modulos/facturacion-monitor/'},()=>({matches:reduced}), (fn,ms)=>{timers.push({fn,ms});return timers.length;},()=>{}, {now:()=>now});
  assert.ok(classes.has('ary-route-loading'));
  const arrival=timers.at(-1);
  assert.equal(arrival.ms,Math.max(1250,1800-elapsed));
  assert.ok(arrival.ms+elapsed>=1800);
  arrival.fn();assert.ok(!classes.has('ary-route-loading'));
 }
});
