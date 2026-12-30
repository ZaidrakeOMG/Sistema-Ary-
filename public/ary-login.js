(()=>{
 'use strict';
 const form=document.getElementById('ary-login');
 const button=document.getElementById('ary-login-submit');
 const status=document.getElementById('ary-login-status');
 if(!form||!button||!status||typeof fetch!=='function'||typeof AbortController!=='function')return;
 let busy=false;
 const idle=button.textContent;
 function show(message,state='error'){status.textContent=message;status.dataset.state=state;status.hidden=false;}
 async function submit(){
  if(busy)return;
  const fields=new FormData(form);
  const email=String(fields.get('email')||'').trim();
  const password=String(fields.get('password')||'');
  const proof=String(fields.get('proof')||'');
  if(!email||!password){show('Escribe tu correo y contraseña.');return;}
  busy=true;button.disabled=true;button.textContent='Verificando acceso…';
  show('Verificando tus credenciales…','pending');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  let leaving=false;
  try{
   const options={credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'application/json'}};
   const r=await fetch(form.action,{...options,method:'POST',headers:{...options.headers,'Content-Type':'application/json'},body:JSON.stringify({email,password,proof})});
   const j=await r.json().catch(()=>null);
   if(!r.ok||j?.ok!==true){
    const messages={400:'Revisa el correo y la contraseña.',401:'Correo o contraseña incorrectos, o cuenta inactiva.',403:'El servidor rechazó el origen de acceso. Usa la dirección HTTPS configurada.',429:'Demasiados intentos. Intenta más tarde.',503:'No se pudo consultar la autenticación en el servidor.'};
    show((typeof j?.error==='string'&&j.error)||messages[r.status]||('Respuesta inesperada del servidor (HTTP '+r.status+').'));return;
   }
   show('Credenciales correctas. Comprobando sesión…','pending');
   const s=await fetch('/api/login?session=1',options);
   const check=await s.json().catch(()=>null);
   if(!s.ok||check?.authenticated!==true){show('Las credenciales son correctas, pero el servidor no pudo recuperar la sesión. Comprueba las cookies y el servicio de autenticación (ARY-SESSION).');return;}
   show('Sesión iniciada. Abriendo Sistema ARY…','success');
   window.location.assign('/');leaving=true;
  }catch(e){show(controller.signal.aborted?'El servidor tardó demasiado en responder (20 s). Intenta nuevamente.':'No se pudo comunicar con el servidor. Comprueba la conexión HTTPS.');}
  finally{clearTimeout(timer);if(!leaving){busy=false;button.disabled=false;button.textContent=idle;}}
 }
 // Native POST remains available when this script is missing or unsupported.
 form.addEventListener('submit',e=>{e.preventDefault();void submit();});
})();
