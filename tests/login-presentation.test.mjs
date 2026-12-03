import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('login uses neutral corporate label without inline HTTP banner; admin warning remains',()=>{const login=read('src/pages/login.astro');assert.ok(login.includes('ACCESO CORPORATIVO'));assert.ok(!login.includes('ACCESO SEGURO'));assert.ok(!login.includes('Modo interno HTTP:'));assert.ok(login.includes('action="/api/login"'));assert.ok(read('scripts/start-all.mjs').includes('HTTP interno SIN CIFRADO'));assert.ok(read('INICIAR_INTERNO_ARY.bat').includes('sin cifrado'));});
