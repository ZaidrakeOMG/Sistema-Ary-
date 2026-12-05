/* Appearance only: two ARY themes; no account or operational changes. */
(()=>{'use strict';
 const key='ary.appearance.v1',root=document.documentElement,media=matchMedia('(prefers-color-scheme: dark)');
 const valid=v=>v==='magenta'||v==='dark';
 const migrate=v=>valid(v)?v:v==='system'&&media.matches?'dark':'magenta';
 const labels={magenta:'Magenta ARY',dark:'Oscuro'};
 const choiceSelector='button[data-ary-theme-choice]',toggleSelector='button[data-ary-theme-toggle]';
 let choice='magenta';try{choice=migrate(localStorage.getItem(key));localStorage.setItem(key,choice)}catch{}
 function apply(){
  root.dataset.aryTheme=choice;root.dataset.aryThemeChoice=choice;
  if(root.style)root.style.colorScheme=choice==='dark'?'dark':'light';
  document.querySelectorAll(choiceSelector).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.aryThemeChoice===choice)));
  document.querySelectorAll(toggleSelector).forEach(b=>{
   b.setAttribute('aria-pressed',String(choice==='dark'));
   b.title=choice==='dark'?'Cambiar a Magenta ARY':'Cambiar a tema oscuro';
   b.setAttribute('aria-label',b.title);b.setAttribute('data-ary-theme-active',choice);
  });
  document.querySelectorAll('[data-ary-theme-status]').forEach(n=>{n.textContent='Tema activo: '+labels[choice];});
 }
 function choose(v){if(!valid(v))return;choice=v;try{localStorage.setItem(key,v)}catch{}apply()}
 function clicked(e){
  const target=e.target,element=target instanceof Element?target:target?.parentElement;
  if(!element)return;
  const c=element.closest(choiceSelector),toggle=element.closest(toggleSelector);
  if(!c&&!toggle||e.defaultPrevented)return;
  e.preventDefault?.();if(c)choose(c.dataset.aryThemeChoice);else choose(choice==='dark'?'magenta':'dark');
 }
 apply();
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});
 document.addEventListener('click',clicked,true);
 window.addEventListener('storage',e=>{if(e.key===key||e.key===null){choice=migrate(e.newValue);apply()}});
})();
