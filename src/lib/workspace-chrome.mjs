// Presentation-only search and account dropdown; routes and authorization remain server-rendered.
export const normalizeSearch=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function mountWorkspaceChrome(doc=document){
 const search=doc.querySelector('[data-global-search]'),input=search?.querySelector('input'),results=search?.querySelector('.ary-search-results'),account=doc.querySelector('[data-account-menu]');
 if(!input||!results)return;
 const links=[...results.querySelectorAll('[data-search-result]')],empty=results.querySelector('[data-search-none]');
 function open(show){results.hidden=!show;input.setAttribute('aria-expanded',String(show));}
 function filter(){const q=normalizeSearch(input.value);let count=0;for(const a of links){a.hidden=!normalizeSearch(a.dataset.searchResult).includes(q);if(!a.hidden)count++;}empty.hidden=count!==0;open(true);}
 input.addEventListener('focus',filter);input.addEventListener('input',filter);
 search.addEventListener('keydown',e=>{const visible=links.filter(a=>!a.hidden);if(e.key==='ArrowDown'){e.preventDefault();const i=visible.indexOf(doc.activeElement);visible[(i+1)%visible.length]?.focus();}else if(e.key==='ArrowUp'){e.preventDefault();const i=visible.indexOf(doc.activeElement);if(i<=0)input.focus();else visible[i-1]?.focus();}else if(e.key==='Enter'&&doc.activeElement===input&&visible.length===1){e.preventDefault();visible[0].click();}else if(e.key==='Escape'){e.preventDefault();open(false);input.focus();}});
 doc.addEventListener('click',e=>{if(!search.contains(e.target))open(false);if(account&&!account.contains(e.target))account.open=false;});
 search.addEventListener('focusout',e=>{if(!search.contains(e.relatedTarget))open(false);});
 account?.addEventListener('keydown',e=>{if(e.key==='Escape'){account.open=false;account.querySelector('summary')?.focus();}});
}
