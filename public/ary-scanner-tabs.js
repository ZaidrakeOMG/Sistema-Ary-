(()=>{'use strict';
const tablist=document.getElementById('scanner-tabs');if(!tablist)return;
const tabs=[...tablist.querySelectorAll('[data-scanner-tab]')];
const panels=tabs.map(t=>document.getElementById(t.dataset.scannerTab));
const consultations=document.getElementById('scanner-consultas');
if(!tabs.length||panels.some(p=>!p))return;
let active='';
function activate(id,updateUrl=false){
 const index=tabs.findIndex(t=>t.dataset.scannerTab===id);
 const i=index<0?0:index;
 const next=tabs[i].dataset.scannerTab;
 if(consultations)consultations.hidden=next==='scanner-captura';
 tabs.forEach((t,n)=>{const selected=n===i;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;panels[n].hidden=!selected;});
 if(updateUrl&&location.hash!=='#'+next)history.pushState(null,'','#'+next);
 if(active===next)return;
 active=next;window.dispatchEvent(new CustomEvent('ary-scanner-tab',{detail:{id:next}}));
}
function sync(){activate(location.hash.slice(1));}
for(const t of tabs)t.addEventListener('click',()=>activate(t.dataset.scannerTab,true));
tablist.addEventListener('keydown',e=>{
 const i=tabs.indexOf(document.activeElement);if(i<0)return;
 const keys={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1};
 if(!Object.hasOwn(keys,e.key))return;
 e.preventDefault();const next=tabs[keys[e.key]];next.focus();activate(next.dataset.scannerTab,true);
});
window.addEventListener('popstate',sync);window.addEventListener('hashchange',sync);
sync();
})();
