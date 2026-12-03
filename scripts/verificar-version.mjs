import {readFile} from 'node:fs/promises';
import {EXAM_PATH} from '../src/lib/modules.mjs';
import {loadLocalTls} from './local-tls.mjs';
import https from 'node:https';
import http from 'node:http';
import {internalMode} from './internal-mode.mjs';
try{
 const expected=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
 const internal=internalMode(process.argv.slice(2));
 const tls=internal?null:await loadLocalTls();const base=new URL(internal?.origin||tls?.origin||process.env.ARY_PUBLIC_ORIGIN);
 const endpoint=new URL('/api/login',base);const localCA=tls?.localTrust?await readFile(tls.certPath):undefined;
 const r=internal?await new Promise((resolve,reject)=>{const req=http.get({hostname:internal.bind,port:internal.port,path:'/api/login',headers:{Host:base.host,'Cache-Control':'no-store'},signal:AbortSignal.timeout(10000)},res=>{let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>resolve({ok:res.statusCode===200,json:async()=>JSON.parse(text)}));});req.on('error',reject);}):tls?.localTrust?await new Promise((resolve,reject)=>{const req=https.get(endpoint,{ca:localCA,signal:AbortSignal.timeout(10000),headers:{'Cache-Control':'no-store'}},res=>{let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>resolve({ok:res.statusCode===200,json:async()=>JSON.parse(text)}));});req.on('error',reject);}):await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(10000),redirect:'manual'});
 const data=await r.json();
 console.log('Version local: '+expected);
 console.log('Version del servidor: '+(data.release||'anterior / sin identificador'));
 if(!r.ok||data.release!==expected||data.examen!==EXAM_PATH)throw Error('El servidor no ejecuta la compilacion actual. Deten el proceso anterior, compila y arranca desde esta carpeta.');
 console.log('OK: version del servidor coincide. Ruta nativa anunciada: '+new URL(EXAM_PATH,base).href);
 console.log('Inicia sesion y abre la ruta para confirmar la interfaz Academia ARY.');
}catch(e){console.error('ERROR: '+e.message);process.exitCode=1;}
