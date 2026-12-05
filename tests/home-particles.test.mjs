import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {makeParticles,advanceParticles,waveY} from '../src/lib/home-motion.mjs';
const page=readFileSync(new URL('../src/pages/index.astro',import.meta.url),'utf8');
const login=readFileSync(new URL('../src/pages/login.astro',import.meta.url),'utf8');
const component=readFileSync(new URL('../src/components/HomeWaves.astro',import.meta.url),'utf8');
test('inicio sin estadísticas y animación reutilizada en login',()=>{assert.doesNotMatch(page,/class="stats"|Aplicaciones autorizadas|Áreas de trabajo|Tipo de acceso/);assert.ok(page.includes('modules.filter(m=>canUse(user,m))'));assert.ok(page.includes('href:modulePath(m.id)')&&page.includes('href={m.href}'));assert.ok(page.includes('<HomeWaves/>'));assert.ok(login.includes('<HomeWaves mode="particles"/>'));assert.ok(component.includes('pointer-events:none'));assert.ok(component.includes('aria-hidden="true"'));});
test('las ondas cambian con tiempo y cursor',()=>{const y=waveY(300,800,260,5,0,null);assert.notEqual(waveY(300,800,260,5,1,null),y);assert.notEqual(waveY(300,800,260,5,0,{x:300,y:230}),y);});
test('partículas se desplazan y se alejan del cursor',()=>{const a={x:200,y:100,vx:20,vy:0,dx:0,dy:0,phase:0,r:2},b={...a};for(let i=0;i<30;i++){advanceParticles([a],800,300,1/60,null);advanceParticles([b],800,300,1/60,{x:160,y:100});}assert.ok(a.x>200);assert.ok(b.x>a.x);assert.ok(makeParticles(800,300).length>=20);});

test('animación automática sin control de pausa visible',()=>{assert.doesNotMatch(component,/<button|ary-motion-toggle/);const lib=readFileSync(new URL('../src/lib/home-motion.mjs',import.meta.url),'utf8');assert.ok(lib.includes('resize();start();'));assert.ok(lib.includes('requestAnimationFrame(tick)'));assert.ok(lib.includes('prefers-reduced-motion'));});

test('una partícula seleccionada se mantiene fija mientras se arrastra',()=>{const b={x:120,y:100,vx:20,vy:0,dx:0,dy:0,phase:0,r:3};advanceParticles([b],800,300,.05,{x:100,y:100},b);assert.equal(b.x,120);advanceParticles([b],800,300,.05,{x:100,y:100});assert.ok(b.x>120);});
