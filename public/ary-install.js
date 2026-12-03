(()=>{
 let pending=null;
 const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const panels=()=>document.querySelectorAll('.ary-install');
 function sync(){for(const panel of panels())panel.hidden=standalone();}
 function message(text){for(const p of document.querySelectorAll('[data-ary-install-help]')){p.textContent=text;p.hidden=!text;}}
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();pending=e;sync();});
 window.addEventListener('appinstalled',()=>{pending=null;message('Sistema ARY instalado. Abrelo desde el menu Inicio o el escritorio.');for(const panel of panels())panel.hidden=true;});
 document.addEventListener('click',async e=>{
  const button=e.target.closest?.('[data-ary-install]');if(!button)return;
  if(!window.isSecureContext){message('Abre el portal mediante HTTPS confiable para instalarlo.');return;}
  if(!pending){message('En Edge: menu de tres puntos > Aplicaciones > Instalar este sitio como aplicacion. En Chrome: menu de tres puntos > Transmitir, guardar y compartir > Instalar pagina como aplicacion.');return;}
  const prompt=pending;pending=null;button.disabled=true;
  try{await prompt.prompt();const choice=await prompt.userChoice;message(choice.outcome==='accepted'?'Abre Sistema ARY desde el menu Inicio.':'Puedes instalarlo mas tarde desde el menu del navegador.');}catch{message('Usa la opcion de instalar aplicacion del menu del navegador.');}finally{button.disabled=false;}
 });
 sync();
})();
