/* Appearance only: no changes to accounts, permissions or operational data. */
(()=>{'use strict';
 const key='ary.appearance.v1',root=document.documentElement,media=matchMedia('(prefers-color-scheme: dark)');
 const valid=v=>['light','dark','system'].includes(v);
 const labels={light:'Claro',dark:'Oscuro',system:'Sistema'};
 // The html element also carries data-ary-theme-choice as state, not a control.
 const choiceSelector='button[data-ary-theme-choice]',toggleSelector='button[data-ary-theme-toggle]';
 let choice='light';try{const saved=localStorage.getItem(key);if(valid(saved))choice=saved}catch{}
 function apply(){
  const resolved=choice==='system'?(media.matches?'dark':'light'):choice;
  root.dataset.aryTheme=resolved;root.dataset.aryThemeChoice=choice;
  if(root.style)root.style.colorScheme=resolved;
  document.querySelectorAll(choiceSelector).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.aryThemeChoice===choice)));
  document.querySelectorAll(toggleSelector).forEach(b=>{
   b.setAttribute('aria-pressed',String(resolved==='dark'));
   b.title=resolved==='dark'?'Cambiar a tema claro':'Cambiar a tema oscuro';
   b.setAttribute('aria-label',b.title);
   b.setAttribute('data-ary-theme-active',resolved);
  });
  document.querySelectorAll('[data-ary-theme-status]').forEach(n=>{n.textContent='Tema activo: '+labels[choice]+(choice==='system'?' ('+labels[resolved]+')':'');});
 }
 function choose(v){if(!valid(v))return;choice=v;try{localStorage.setItem(key,v)}catch{}apply()}
 function clicked(e){
  const target=e.target;
  const element=target instanceof Element?target:target?.parentElement;
  if(!element)return;
  const c=element.closest(choiceSelector),toggle=element.closest(toggleSelector);
  if(!c&&!toggle)return;
  if(e.defaultPrevented)return;
  e.preventDefault?.();
  if(c)choose(c.dataset.aryThemeChoice);else choose(root.dataset.aryTheme==='dark'?'light':'dark');
 }
 apply();
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});else apply();
 // Capture before legacy forms or menus can stop click bubbling.
 document.addEventListener('click',clicked,true);
 if(typeof media.addEventListener==='function')media.addEventListener('change',()=>{if(choice==='system')apply()});
 else if(typeof media.addListener==='function')media.addListener(()=>{if(choice==='system')apply()});
 window.addEventListener('storage',e=>{if(e.key===key||e.key===null){choice=valid(e.newValue)?e.newValue:'light';apply()}});
})();
