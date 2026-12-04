import {test} from 'node:test';import assert from 'node:assert/strict';import {mountSidebar} from '../src/lib/sidebar-motion.mjs';
function setup(initial='0',mobile=false){
 const events=()=>({handlers:{},addEventListener(k,f){this.handlers[k]=f},setAttribute(k,v){this[k]=v},focus(){doc.activeElement=this}});
 const btn=events(),scrim=events(),link=events(),side=Object.assign(events(),{contains(el){return el===link},querySelectorAll(){return [link]},querySelector(){return link}});
 const classes=new Set(),doc=Object.assign(events(),{activeElement:null,body:{classList:{toggle(k,v){v?classes.add(k):classes.delete(k)}}},getElementById(k){return {'menu-toggle':btn,'menu-scrim':scrim,'ary-sidebar':side}[k]}});
 const media=Object.assign(events(),{matches:mobile});let saved=initial;
 const win={matchMedia:()=>media,localStorage:{getItem:()=>saved,setItem(k,v){saved=v}}};mountSidebar(doc,win);return {btn,scrim,side,link,doc,media,classes,saved:()=>saved};
}
test('desktop se oculta y recuerda preferencia',()=>{const s=setup();assert.equal(s.btn['aria-expanded'],'true');s.btn.handlers.click();assert.equal(s.btn['aria-expanded'],'false');assert.equal(s.side.inert,true);assert.ok(s.classes.has('ary-desktop-collapsed'));assert.equal(s.saved(),'1');s.btn.handlers.click();assert.equal(s.side.inert,false);assert.equal(setup('1').side.inert,true);});
test('mobile usa overlay temporal sin modificar preferencia de desktop',()=>{const s=setup('1',true);assert.equal(s.scrim.hidden,true);s.btn.handlers.click();assert.equal(s.scrim.hidden,false);assert.equal(s.side.inert,false);s.doc.handlers.keydown({key:'Escape'});assert.equal(s.scrim.hidden,true);assert.equal(s.saved(),'1');s.media.matches=false;s.media.handlers.change();assert.equal(s.side.inert,true);});
