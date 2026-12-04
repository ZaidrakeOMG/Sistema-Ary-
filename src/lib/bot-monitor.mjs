// Fixed read-only endpoints; no generic proxy, no client-supplied upstream URL.
export function monitorRequest(kind,params,env=process.env){
 const base=new URL(env.ARY_BOT_MONITOR_URL||'http://10.20.20.182:8787/');
 if(base.username||base.password||base.search||base.hash||base.pathname!=='/'||!['http:','https:'].includes(base.protocol))throw Error('Configuración del monitor inválida');
 if(base.protocol==='http:'&&env.ARY_BOT_MONITOR_ALLOW_HTTP!=='true')throw Error('HTTP interno requiere autorización explícita en .env');
 const user=env.ARY_BOT_MONITOR_USER||'Ary',pass=env.ARY_BOT_MONITOR_PASSWORD;
 if(!pass||user.includes(':'))throw Error('Configura las credenciales del monitor en .env');
 const allowed={estado:['periodo'],folios:['buscar','offset','grupo'],logs:[]};
 if(!Object.hasOwn(allowed,kind))throw Error('Ruta no permitida');
 const url=new URL('/api/'+kind,base);
 for(const [key,value] of params){if(!allowed[kind].includes(key)||url.searchParams.has(key))throw Error('Parámetro inválido');if(key==='periodo'&&!['7','30','all'].includes(value)||key==='buscar'&&value.length>80||key==='offset'&&!/^\d{1,8}$/.test(value)||key==='grupo'&&!['todos','si','no','pendiente','revision'].includes(value))throw Error('Filtro inválido');url.searchParams.set(key,value);}
 return {url,headers:{Authorization:'Basic '+Buffer.from(user+':'+pass,'utf8').toString('base64'),Accept:'application/json'}};
}
export async function getMonitor(kind,params){
 const {url,headers}=monitorRequest(kind,params);
 const res=await fetch(url,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
 if(!res.ok)throw Error(res.status===401?'Credenciales del monitor rechazadas':res.status===403?'Red no autorizada por el monitor':'Monitor no disponible (HTTP '+res.status+')');
 if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Respuesta del monitor inválida');
 const data=await res.json();
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Respuesta del monitor inválida');
 return data;
}
