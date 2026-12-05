import {test} from 'node:test';import assert from 'node:assert/strict';import {mountSidebarGroups} from '../src/lib/sidebar-motion.mjs';
function setup(saved,route='/modulos/facturacion-monitor/'){
 const make=()=>({dataset:{},handlers:{},addEventListener(k,f){this.handlers[k]=f},setAttribute(k,v){this[k]=v},focus(){},contains(){return false}});
 const groups=['formacion','control'].map(id=>{const g=make(),b=make(),p=make();g.dataset.navGroup=id;g.querySelector=s=>s==='.ary-group-toggle'?b:p;return {g,b,p};});
 const active={closest:()=>groups[1].g,getBoundingClientRect:()=>({top:30,bottom:70})};
 const scroll=Object.assign(make(),{scrollTop:0,querySelectorAll:()=>groups.map(x=>x.g),querySelector:()=>active,getBoundingClientRect:()=>({top:0,bottom:200})});
 const side={dataset:{menuOwner:'7'},querySelector:()=>scroll};const doc={getElementById:()=>side,activeElement:null};let state=saved;
 const win=Object.assign(make(),{location:{pathname:route},localStorage:{getItem:()=>JSON.stringify(state),setItem(k,v){assert.equal(k,'ary.sidebar.groups.v2:7');state=JSON.parse(v);}},clearTimeout(){},setTimeout(fn){fn();return 1;}});
 mountSidebarGroups(doc,win);return {groups,scroll,win,state:()=>state};
}
test('recupera secciones y desplazamiento y permite cerrar/abrir',()=>{const s=setup({closed:['formacion'],scroll:52,route:'/modulos/facturacion-monitor/'});assert.equal(s.groups[0].p.inert,true);assert.equal(s.scroll.scrollTop,52);assert.equal(s.groups[1].g.dataset.current,'true');s.groups[0].b.handlers.click();assert.equal(s.groups[0].p.inert,false);assert.deepEqual(s.state().closed,[]);s.scroll.scrollTop=87;s.win.handlers.pagehide();assert.equal(s.state().scroll,87);});
test('abre automáticamente el grupo de la nueva ruta',()=>{const s=setup({closed:['control','formacion'],scroll:0,route:'/'});assert.equal(s.groups[1].p.inert,false);assert.equal(s.groups[0].p.inert,true);});
