import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('exam metrics and all question states use theme text and surface colors',()=>{
 const page=read('src/pages/modulos/examen/evaluacion.astro');
 assert.match(page,/#ary-exam :is\([^)]*\.exam-metrics span[^)]*\)\{color:var\(--exam-muted\)\}/);
 assert.ok(page.includes('#ary-exam .exam-metrics span{font-size:13px'));
 for(const s of ['.exam-step.answered:not(.current)','.exam-choice:has(input:checked)','.exam-review-answer','.exam-step:disabled{opacity:1'])assert.ok(page.includes(s));
 assert.ok(page.includes('var(--ary-muted)'));assert.ok(page.includes('var(--ary-surface)'));
});
test('exam text contrast on both actual theme surfaces',()=>{
 const css=read('public/ary-workspace.css');
 const colors=[...css.matchAll(/:root(?:\[data-ary-theme=dark\])?\{([^{}]+)\}/g)].map(x=>Object.fromEntries([...x[1].matchAll(/(--ary-[\w-]+):(#(?:[0-9a-f]{6}|[0-9a-f]{3}))(?=;|$)/gi)].map(m=>[m[1],m[2]]))).filter(x=>x['--ary-muted']&&x['--ary-surface']);
 const lum=h=>{let s=h.slice(1);if(s.length===3)s=s.split('').map(x=>x+x).join('');const c=s.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
 assert.ok(colors.length>=2);
 for(const c of colors.slice(-2)){for(const k of ['--ary-ink','--ary-muted']){const v=[lum(c[k]),lum(c['--ary-surface'])].sort((a,b)=>b-a);assert.ok((v[0]+.05)/(v[1]+.05)>=4.5,k);}}
});
