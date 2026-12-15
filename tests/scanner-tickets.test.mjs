import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {moduleById,canUse} from '../src/lib/modules.mjs';
import {fields,imagePath,validDate,clientNumber,scanDay,detectStation} from '../src/lib/scanner.mjs';
test('scanner permission and classification',()=>{
 const m=moduleById('scanner-tickets');assert.ok(m);assert.equal(canUse({activo:true,apps:[]},m),false);assert.equal(canUse({activo:true,apps:[m.permission]},m),true);
 assert.equal(validDate('2026-02-30'),false);assert.throws(()=>fields({type:'unknown',kind:'Ticket'}));
 const f=fields({type:'Flotillas',kind:'Ticket',date:'2026-12-15',client:'../../cliente',station:'ARY III',folio:'123'});
 const p=imagePath({...f,id:'00000000-0000-0000-0000-000000000000',ext:'png'});assert.ok(p.startsWith('documentos/'));assert.ok(!p.split('/').includes('..'));assert.ok(p.includes('/2026/2026-12/2026-12-15/'));
});
test('scanner migration only targets ARY_SISTEMA',()=>{const s=readFileSync(new URL('../sql/scanner-tickets.sql',import.meta.url),'utf8');assert.match(s,/DB_NAME\(\) <> N'ARY_SISTEMA'/);assert.match(s,/CREATE TABLE dbo.ScannerDocumentos/);assert.doesNotMatch(s,/DROP TABLE|DELETE FROM|TRUNCATE TABLE/i);assert.match(s,/ALTER TABLE dbo\.ScannerDocumentos ADD NoCliente int NULL/);});

test('captura y bitácora requieren permisos distintos',()=>{const a=moduleById('scanner-tickets'),b=moduleById('scanner-bitacora');assert.equal(canUse({activo:true,apps:[a.permission]},b),false);assert.equal(canUse({activo:true,apps:[b.permission]},a),false);});
test('numero de cliente, fecha y estación OCR',()=>{assert.equal(clientNumber('00401'),401);assert.throws(()=>clientNumber('1 OR 1=1'));assert.equal(scanDay(new Date('2026-12-15T04:30:00Z')),'2026-12-14');assert.equal(detectStation('Estación: 11507'),'11507');assert.equal(detectStation('ARY III'),'ARY III');assert.equal(detectStation('sin estación'),'');});
