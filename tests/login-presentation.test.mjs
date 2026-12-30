import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('login uses neutral corporate label without inline HTTP banner; admin warning remains',()=>{const login=read('src/pages/login.astro');assert.ok(login.includes('ACCESO CORPORATIVO'));assert.ok(!login.includes('ACCESO SEGURO'));assert.ok(!login.includes('Modo interno HTTP:'));assert.ok(login.includes('action="/api/login"'));assert.ok(read('scripts/start-all.mjs').includes('HTTP interno SIN CIFRADO'));assert.ok(read('scripts/mantenimiento/INICIAR_INTERNO_ARY.bat').includes('sin cifrado'));});

test('login is a native POST even with JavaScript unavailable or autofill validation issues',()=>{
 const page=read('src/pages/login.astro');
 assert.match(page,/<form id="ary-login" method="post" action="\/api\/login" enctype="application\/x-www-form-urlencoded" novalidate>/);
 assert.match(page,/<button[^>]*id="ary-login-submit" type="submit" form="ary-login"/);
 assert.match(page,/<input name="email" type="email"/);assert.match(page,/<input name="password" type="password"/);
 assert.ok(!page.includes('preventDefault'));assert.ok(page.includes('role="alert"'));assert.ok(page.includes('src="/ary-login.js?v=0.2.77"'));assert.ok(page.includes('ary-login-status'));assert.ok(page.includes('name="proof"'));assert.ok(read('public/ary-login.js').includes('JSON.stringify({email,password,proof})'));assert.ok(page.includes('await session(Astro.cookies)'));
 const api=read('src/pages/api/login.js');assert.ok(api.includes('request.formData()'));assert.ok(api.includes("redirect('/login?check=1',303)"));assert.ok(api.includes('authenticated:Boolean(await session(cookies))'));assert.ok(api.includes("redirect('/login?error='+code,303)"));assert.ok(api.includes('sameOrigin(request)'));
 assert.ok(read('src/middleware.js').includes('!sameOrigin(ctx.request)'));
});
