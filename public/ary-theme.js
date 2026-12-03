/* Appearance preference only. No account, data, or permissions are changed. */
(()=>{'use strict';
 const key='ary.appearance.v1', root=document.documentElement, media=matchMedia('(prefers-color-scheme: dark)');
 const valid=v=>['light','dark','system'].includes(v);
 let choice='light';try{const saved=localStorage.getItem(key);if(valid(saved))choice=saved}catch{}
 function apply(){const resolved=choice==='system'?(media.matches?'dark':'light'):choice;root.dataset.aryTheme=resolved;root.dataset.aryThemeChoice=choice;
  document.querySelectorAll('[data-ary-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.aryThemeChoice===choice)));
  document.querySelectorAll('[data-ary-theme-toggle]').forEach(b=>{b.setAttribute('aria-pressed',String(resolved==='dark'));b.title=resolved==='dark'?'Cambiar a tema claro':'Cambiar a tema oscuro';b.setAttribute('aria-label',b.title)});
 }
 function choose(v){if(!valid(v))return;choice=v;try{localStorage.setItem(key,v)}catch{}apply()}
 apply();
 document.addEventListener('DOMContentLoaded',apply,{once:true});
 document.addEventListener('click',e=>{const target=e.target;if(!(target instanceof Element))return;const c=target.closest('[data-ary-theme-choice]');if(c){choose(c.dataset.aryThemeChoice);return}if(target.closest('[data-ary-theme-toggle]'))choose(root.dataset.aryTheme==='dark'?'light':'dark')});
 media.addEventListener('change',()=>{if(choice==='system')apply()});
 window.addEventListener('storage',e=>{if(e.key===key){choice=valid(e.newValue)?e.newValue:'light';apply()}});
})();