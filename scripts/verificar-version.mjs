import {readFile} from 'node:fs/promises';
import {EXAM_PATH} from '../src/lib/modules.mjs';
try{
 const expected=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
 const base=new URL(process.env.ARY_PUBLIC_ORIGIN);
 const r=await fetch(new URL('/api/login',base),{cache:'no-store',signal:AbortSignal.timeout(10000),redirect:'manual'});
 const data=await r.json();
 console.log('Version local: '+expected);
 console.log('Version del servidor: '+(data.release||'anterior / sin identificador'));
 if(!r.ok||data.release!==expected||data.examen!==EXAM_PATH)throw Error('El servidor no ejecuta la compilacion actual. Deten el proceso anterior, compila y arranca desde esta carpeta.');
 console.log('OK: version del servidor coincide. Ruta nativa anunciada: '+new URL(EXAM_PATH,base).href);
 console.log('Inicia sesion y abre la ruta para confirmar la interfaz Academia ARY.');
}catch(e){console.error('ERROR: '+e.message);process.exitCode=1;}
