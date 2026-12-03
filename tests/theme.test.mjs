import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/ary-theme.js',import.meta.url),'utf8');
test('theme persists, follows system, syncs tabs and rejects invalid values',()=>{
 const events={},windowEvents={},mediaEvents={},store=new Map();let capture=false;const status={textContent:''};
 class Element{constructor(data){this.dataset=data;this.attributes={}}setAttribute(k,v){this.attributes[k]=v}closest(s){return s==='[data-ary-theme-choice]'&&this.dataset.aryThemeChoice?this:s==='[data-ary-theme-toggle]'&&this.toggle?this:null}}
 const toggle=new Element({});toggle.toggle=true;
 const buttons=['light','dark','system'].map(x=>new Element({aryThemeChoice:x}));
 const root={dataset:{}},media={matches:false,addEventListener:(k,fn)=>mediaEvents[k]=fn};
 const document={documentElement:root,readyState:'loading',querySelectorAll:s=>s.includes('choice')?buttons:s.includes('status')?[status]:[toggle],addEventListener:(k,fn,opts)=>{events[k]=fn;if(k==='click')capture=opts===true;}};
 const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 vm.runInNewContext(source,{document,window:{addEventListener:(k,fn)=>windowEvents[k]=fn},localStorage,matchMedia:()=>media,Element});
 assert.equal(capture,true);assert.equal(root.dataset.aryTheme,'light');events.click({target:buttons[1]});
 assert.equal(root.dataset.aryTheme,'dark');assert.equal(store.get('ary.appearance.v1'),'dark');assert.equal(buttons[1].attributes['aria-pressed'],'true');assert.equal(status.textContent,'Tema activo: Oscuro');assert.equal(toggle.attributes['data-ary-theme-active'],'dark');
 events.click({target:buttons[2]});assert.equal(root.dataset.aryTheme,'light');media.matches=true;mediaEvents.change();assert.equal(root.dataset.aryTheme,'dark');
 windowEvents.storage({key:'ary.appearance.v1',newValue:'bad'});assert.equal(root.dataset.aryTheme,'light');
 events.click({target:toggle});assert.equal(root.dataset.aryTheme,'dark');
});
