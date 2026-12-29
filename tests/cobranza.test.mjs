import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCobranzaPages,parseCobranzaPdf,daysDue,classify,localDay,linesFromItems} from '../src/lib/cobranza-parser.mjs';
import {moduleById,canUse} from '../src/lib/modules.mjs';
const header=['Reporte Detallado de Saldos de Credito','Transacciones y Notas hasta la fecha contable de:29/12/2026','Estación: 4376 Estación demo','Cliente: 6 CLIENTE DEMO'];
const sample=[...header,'Factura BB 100 15/09/2026 23/09/2026 97 460.37','Factura BB 101 19/12/2026 09/01/2027 -11 100.00','Factura BB 102 21/12/2026 29/12/2026 80.00','Notas 29/12/2026 90.00','Transacciones 29/12/2026 3,686.51','Total por Cliente Documentos: 5 4,416.88','Total Estación de Servicio Documentos: 5 4,416.88','Total Reporte Documentos: 5 4,416.88'];
test('interpreta los días positivos, negativos, cero y sin vencimiento',()=>{
 const p=parseCobranzaPages([sample]);assert.equal(p.total_documentos,5);assert.equal(p.total_centavos,441688);assert.deepEqual(p.rows.map(r=>r.dias_reporte),[97,-11,0,null,null]);assert.deepEqual(p.rows.map(r=>classify(r.dias_reporte)),['vencido','proximo','hoy','sin_vencimiento','sin_vencimiento']);assert.equal(classify(-16),'vigente');assert.equal(daysDue('2027-01-10','2027-01-09'),1);
});
test('rechaza archivos incompletos, saldos o días que no cuadran',()=>{
 assert.throws(()=>parseCobranzaPages([sample.slice(0,-1)]),/incompleto/);assert.throws(()=>parseCobranzaPages([sample.map(x=>x.replace('4,416.88','4,416.89'))]),/no coincide/);assert.throws(()=>parseCobranzaPages([sample.map(x=>x.replace('97 460.37','-97 460.37'))]),/inconsistentes/);assert.throws(()=>parseCobranzaPages([sample.map(x=>x.replace('Factura BB 100','Factura BB'))]),/formato/);
});
test('reconstruye líneas ordenadas por coordenadas, no por orden interno del PDF',()=>{
 const i=(str,x,y)=>({str,transform:[1,0,0,1,x,y]});
 assert.deepEqual(linesFromItems([i('13948',181,673),i('Factura',101,674.5),i('BB',151,673.4),i('Cliente:',20,690)]),['Cliente:','Factura BB 13948']);
});
test('fecha local MX no usa el día UTC',()=>assert.equal(localDay(new Date('2026-12-30T03:00:00Z')),'2026-12-29'));
test('permisos independientes',()=>{
 const worker={activo:true,rol:'colaborador',apps:['Cobranza · Bitácoras']},supervisor={activo:true,rol:'colaborador',apps:['Cobranza · Estadísticas']};
 assert.equal(canUse(worker,moduleById('cobranza')),true);assert.equal(canUse(worker,moduleById('cobranza-estadisticas')),false);
 assert.equal(canUse(supervisor,moduleById('cobranza')),false);assert.equal(canUse(supervisor,moduleById('cobranza-estadisticas')),true);
});
test('API de estadísticas valida permiso propio y administración limita su asignación',()=>{
 const stats=readFileSync(new URL('../src/pages/modulos/cobranza-estadisticas/api/resumen.js',import.meta.url),'utf8'),admin=readFileSync(new URL('../src/pages/api/admin.js',import.meta.url),'utf8');
 assert.match(stats,/if\(!canStats\(locals\.user\)\)/);assert.match(admin,/m\.id!=='cobranza-estadisticas'\|\|isAdmin\(locals\.user\)/);
});
test('PDF real opcional, privado y no incluido en GitHub',{skip:!process.env.COBRANZA_TEST_PDF},async()=>{
 const p=await parseCobranzaPdf(readFileSync(process.env.COBRANZA_TEST_PDF));assert.equal(p.total_documentos,Number(process.env.COBRANZA_TEST_ROWS));assert.equal(p.total_centavos,Number(process.env.COBRANZA_TEST_CENTS));assert.equal(p.estaciones.length,Number(process.env.COBRANZA_TEST_STATIONS));
});
