import {readFile} from 'node:fs/promises';
import {db} from '../src/lib/auth.mjs';
let p;
try{p=await db();await p.request().batch(await readFile(new URL('../sql/scanner-tickets.sql',import.meta.url),'utf8'));console.log('OK: tabla dbo.ScannerDocumentos y columnas NoCliente, GrupoId, CapturaId en ARY_SISTEMA. No se modifico Polaris.');}
catch(e){console.error('No se pudo instalar la tabla:',e.code||e.message);process.exitCode=1;}
finally{await p?.close();}
