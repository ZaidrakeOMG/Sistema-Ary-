import {synchronizeScannerClients} from '../src/lib/scanner.mjs';
try{const r=await synchronizeScannerClients();console.log('Clientes de Polaris: '+r.clients+'; categorías: '+r.categories+'; carpetas de clientes sincronizadas: '+(r.clients*r.categories));process.exit(0);}catch(e){console.error('No se pudo sincronizar:',e.status?e.message:e.code||e.name);process.exit(1);}
