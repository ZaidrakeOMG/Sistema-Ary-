import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/ary-theme.js',import.meta.url),'utf8');
function setup(saved,systemDark=false){
 const events={},windowEvents={},mediaEvents={},store=new Map(saved===undefined?[]:[['ary.appearance.v1',saved]]);let capture=false;
 class Element{
  constructor(tag,parentElement=null,data={}){this.tag=tag;this.parentElement=parentElement;this.dataset=data;this.attributes={};this.style={};}
  setAttribute(k,v){this.attributes[k]=v;}
  matches(s){const m=/^(?:(button))?\[data-ary-theme-(choice|toggle|status)\]$/.exec(s);return !!m&&(!m[1]||this.tag===m[1])&&Object.hasOwn(this.dataset,'aryTheme'+m[2][0].toUpperCase()+m[2].slice(1));}
  closest(s){return this.matches(s)?this:this.parentElement?.closest(s)||null;}
 }
 const root=new Element('html'),body=new Element('body',root),form=new Element('form',body),submit=new Element('button',form),input=new Element('input',form),link=new Element('a',body),nested=new Element('span',submit),install=new Element('button',body),toggle=new Element('button',body,{aryThemeToggle:''}),toggleIcon=new Element('svg',toggle);
 const buttons=['magenta','dark'].map(x=>new Element('button',body,{aryThemeChoice:x}));
 const status=new Element('p',body,{aryThemeStatus:''});
 const elements=[root,body,form,submit,input,link,nested,install,toggle,toggleIcon,...buttons,status];
 const media={matches:systemDark,addEventListener:(k,fn)=>mediaEvents[k]=fn};
 const document={documentElement:root,readyState:'loading',querySelectorAll:s=>elements.filter(x=>x.matches(s)),addEventListener:(k,fn,opts)=>{events[k]=fn;if(k==='click')capture=opts===true;}};
 const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 vm.runInNewContext(source,{document,window:{addEventListener:(k,fn)=>windowEvents[k]=fn},localStorage,matchMedia:()=>media,Element});
 function click(target){const event={target,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};events.click(event);return event.defaultPrevented;}
 return {root,body,form,submit,input,link,nested,install,toggle,toggleIcon,buttons,status,media,mediaEvents,windowEvents,store,click,capture};
}

test('only two themes, persists and syncs tabs',()=>{
 const s=setup();assert.equal(s.capture,true);assert.equal(s.root.dataset.aryTheme,'magenta');assert.equal(s.root.style.colorScheme,'light');assert.equal(s.click(s.buttons[1]),true);
 assert.equal(s.root.dataset.aryTheme,'dark');assert.equal(s.store.get('ary.appearance.v1'),'dark');assert.equal(s.buttons[1].attributes['aria-pressed'],'true');assert.equal(s.status.textContent,'Tema activo: Oscuro');assert.equal(s.toggle.attributes['data-ary-theme-active'],'dark');
 s.click(s.buttons[0]);assert.equal(s.root.dataset.aryTheme,'magenta');assert.equal(s.status.textContent,'Tema activo: Magenta ARY');
 s.windowEvents.storage({key:'ary.appearance.v1',newValue:'dark'});assert.equal(s.root.dataset.aryTheme,'dark');assert.equal(s.click(s.toggleIcon),true);assert.equal(s.root.dataset.aryTheme,'magenta');
});
test('previous preferences migrate and are saved',()=>{for(const [v,d,expected] of [['light',false,'magenta'],['system',true,'dark'],['system',false,'magenta'],['dark',false,'dark'],['bad',false,'magenta']]){const s=setup(v,d);assert.equal(s.root.dataset.aryTheme,expected);assert.equal(s.store.get('ary.appearance.v1'),expected);}});
test('theme state never intercepts login, links, inputs or other controls',()=>{const s=setup();assert.equal(s.root.dataset.aryThemeChoice,'magenta');assert.equal(s.root.attributes['aria-pressed'],undefined);for(const target of [s.root,s.body,s.form,s.submit,s.nested,s.input,s.link,s.install])assert.equal(s.click(target),false);assert.equal(s.click(s.toggleIcon),true);assert.equal(s.root.dataset.aryTheme,'dark');for(const target of [s.submit,s.input,s.link,s.install])assert.equal(s.click(target),false);});
test('key text palette pairs meet 4.5:1 contrast',()=>{
 const css=readFileSync(new URL('../public/ary-workspace.css',import.meta.url),'utf8');
 const luminance=h=>{const a=h.match(/[a-f0-9]{2}/gi).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2];};
 const pairs=[['#261b24','#fffFFF'],['#62525f','#f8f3f6'],['#941052','#f8e5ef'],['#ffffff','#a81767'],['#fff0f7','#8b1057'],['#f4f4f5','#202024'],['#c0c0c8','#202024'],['#ff9bce','#3a2532'],['#d8d8de','#19191c']];
 for(const [a,b] of pairs){const l=[luminance(a),luminance(b)].sort((x,y)=>y-x);assert.ok((l[0]+.05)/(l[1]+.05)>=4.5,a+' / '+b);}
 assert.ok(css.includes('--ary-brand-side:#19191c'));
});
