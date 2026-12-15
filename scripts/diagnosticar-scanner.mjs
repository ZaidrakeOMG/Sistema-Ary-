import {diagnoseScanner} from '../src/lib/scanner.mjs';
import {db} from '../src/lib/auth.mjs';
let p;
try{p=await db();console.table(await diagnoseScanner());console.log('Diagnóstico Scanner terminado. No se insertaron comprobantes de prueba.');}
catch(e){console.error('Diagnóstico Scanner:',e.code||'',e.number||'',e.message);process.exitCode=1;}
finally{await p?.close();}
