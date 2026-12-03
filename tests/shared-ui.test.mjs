import {test} from 'node:test';
import assert from 'node:assert/strict';
import {modules} from '../src/lib/modules.mjs';
import {iconSvg,iconForModule} from '../src/lib/icons.mjs';
import {renderModuleBar,renderLegacy} from '../src/lib/legacy.mjs';
test('six modules have distinct local SVG icons',()=>{
 assert.equal(new Set(modules.map(m=>iconForModule(m.id))).size,modules.length);
 for(const m of modules)assert.match(iconSvg(iconForModule(m.id)),/^<svg[^>]+aria-hidden="true"/);
 assert.doesNotMatch(iconSvg('<script>alert(1)</script>'),/<script>/);
});
test('all module bars retain allowed links and hide unassigned modules',()=>{
 for(const m of modules){
  const user={id:1,activo:true,rol:'usuario',apps:[m.permission]};
  const bar=renderModuleBar(m,user);
  assert.match(bar,/aria-current="page"/);
  assert.ok(bar.includes('href="/perfil"'));
  assert.ok(bar.includes('action="/api/logout"'));
  assert.ok(!bar.includes('href="/admin"'));
  for(const other of modules.filter(x=>x.id!==m.id))assert.ok(!bar.includes('href="/modulos/'+other.id+'/'));
  const html=renderLegacy('<html><head></head><body><main>ORIGINAL</main></body></html>',m,user);
  assert.ok(html.includes('<main>ORIGINAL</main>'));assert.equal((html.match(/id="ary-module-bar"/g)||[]).length,1);
 }
});
