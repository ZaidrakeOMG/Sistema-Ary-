import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/ary-theme.js',import.meta.url),'utf8');
function setup(){
 const events={},windowEvents={},mediaEvents={},store=new Map();let capture=false;
 class Element{
  constructor(tag,parentElement=null,data={}){this.tag=tag;this.parentElement=parentElement;this.dataset=data;this.attributes={};this.style={};}
  setAttribute(k,v){this.attributes[k]=v;}
  matches(s){const m=/^(?:(button))?\[data-ary-theme-(choice|toggle|status)\]$/.exec(s);return !!m&&(!m[1]||this.tag===m[1])&&Object.hasOwn(this.dataset,'aryTheme'+m[2][0].toUpperCase()+m[2].slice(1));}
  closest(s){return this.matches(s)?this:this.parentElement?.closest(s)||null;}
 }
 const root=new Element('html'),body=new Element('body',root),form=new Element('form',body),submit=new Element('button',form),input=new Element('input',form),link=new Element('a',body),nested=new Element('span',submit),install=new Element('button',body),toggle=new Element('button',body,{aryThemeToggle:''}),toggleIcon=new Element('svg',toggle);
 const buttons=['light','dark','system'].map(x=>new Element('button',body,{aryThemeChoice:x}));
 const status=new Element('p',body,{aryThemeStatus:''});
 const elements=[root,body,form,submit,input,link,nested,install,toggle,toggleIcon,...buttons,status];
 const media={matches:false,addEventListener:(k,fn)=>mediaEvents[k]=fn};
 const document={documentElement:root,readyState:'loading',querySelectorAll:s=>elements.filter(x=>x.matches(s)),addEventListener:(k,fn,opts)=>{events[k]=fn;if(k==='click')capture=opts===true;}};
 const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 vm.runInNewContext(source,{document,window:{addEventListener:(k,fn)=>windowEvents[k]=fn},localStorage,matchMedia:()=>media,Element});
 function click(target){const event={target,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};events.click(event);return event.defaultPrevented;}
 return {root,body,form,submit,input,link,nested,install,toggle,toggleIcon,buttons,status,media,mediaEvents,windowEvents,store,click,capture};
}
test('theme persists, follows system, syncs tabs and rejects invalid values',()=>{
 const s=setup();assert.equal(s.capture,true);assert.equal(s.root.dataset.aryTheme,'light');assert.equal(s.click(s.buttons[1]),true);
 assert.equal(s.root.dataset.aryTheme,'dark');assert.equal(s.store.get('ary.appearance.v1'),'dark');assert.equal(s.buttons[1].attributes['aria-pressed'],'true');assert.equal(s.status.textContent,'Tema activo: Oscuro');assert.equal(s.toggle.attributes['data-ary-theme-active'],'dark');
 s.click(s.buttons[2]);assert.equal(s.root.dataset.aryTheme,'light');s.media.matches=true;s.mediaEvents.change();assert.equal(s.root.dataset.aryTheme,'dark');
 s.windowEvents.storage({key:'ary.appearance.v1',newValue:'bad'});assert.equal(s.root.dataset.aryTheme,'light');assert.equal(s.click(s.toggleIcon),true);assert.equal(s.root.dataset.aryTheme,'dark');
});
test('regression: the root theme state must never cancel login, links, inputs or other controls',()=>{
 const s=setup();assert.equal(s.root.dataset.aryThemeChoice,'light');assert.equal(s.root.attributes['aria-pressed'],undefined);
 for(const target of [s.root,s.body,s.form,s.submit,s.nested,s.input,s.link,s.install])assert.equal(s.click(target),false,'click unexpectedly cancelled: '+target.tag);
 assert.equal(s.root.dataset.aryTheme,'light');assert.equal(s.click(s.toggleIcon),true);assert.equal(s.root.dataset.aryTheme,'dark');
 for(const target of [s.submit,s.input,s.link,s.install])assert.equal(s.click(target),false);
});
