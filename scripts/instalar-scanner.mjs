import {db} from '../src/lib/auth.mjs';
import {ensureScannerSchema} from '../src/lib/scanner-schema.mjs';
let p;
try{p=await db();await ensureScannerSchema(p);console.log('OK: dbo.ScannerDocumentos lista en ARY_SISTEMA. No se modifico Polaris.');}
catch(e){console.error('No se pudo preparar ScannerDocumentos:',e.code||'',e.number||'',e.message);process.exitCode=1;}
finally{await p?.close();}
