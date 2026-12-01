const origin=new URL(process.env.ARY_PUBLIC_ORIGIN).origin;
const url=origin+'/api/login';
const headers={'Content-Type':'application/json','Origin':origin};
try{
 const r=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'manual'});const j=await r.json().catch(()=>null);
 if(r.status!==200||j?.version!==3)throw new Error('La instancia del puerto no es la version 3 del login. Revisa el proceso en ejecucion y vuelve a compilar.');
 const good=await fetch(url,{method:'POST',headers,body:'{}',redirect:'manual',signal:AbortSignal.timeout(10000)});
 const data=await good.json().catch(()=>null);
 if(good.status!==400||data?.code!=='datos')throw new Error('El origen valido no llego al login: HTTP '+good.status+' '+(data?.error||''));
 const wrong=await fetch(url,{method:'POST',headers:{...headers,Origin:'https://invalid.example'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(10000)});
 if(wrong.status!==403)throw new Error('La proteccion de origen no rechazo la solicitud externa.');
 console.log('OK: version 3 activa, POST interno permitido, origen externo bloqueado. No se consulto ni modifico SQL.');
}catch(e){console.error('ERROR: '+e.message);process.exitCode=1;}
