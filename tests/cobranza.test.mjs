import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCobranzaPages,parseCobranzaPdf,daysDue,classify,localDay,linesFromItems} from '../src/lib/cobranza-parser.mjs';
import {moduleById,canUse,canOpenModule,visibleModules,canAssignModule} from '../src/lib/modules.mjs';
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
test('Bitácoras, Estadísticas y Monitoreo tienen permisos independientes y comparten la entrada a Cartera',()=>{
 const ids=['cobranza','cobranza-estadisticas','cobranza-monitoreo'];
 for(const id of ids){
  const u={activo:true,rol:'colaborador',apps:[moduleById(id).permission]};
  assert.equal(canOpenModule(u,moduleById('cobranza')),true);
  assert.deepEqual(visibleModules(u).map(x=>x.id),['cobranza']);
  for(const other of ids)assert.equal(canUse(u,moduleById(other)),other===id);
 }
 assert.equal(canOpenModule({activo:true,apps:[]},moduleById('cobranza')),false);
});
test('solo Super Admin puede delegar estadísticas y monitoreo, no un administrador ordinario',()=>{
 const admin={activo:true,rol:'admin',apps:[]};
 assert.equal(canAssignModule(admin,moduleById('cobranza')),true);
 assert.equal(canAssignModule(admin,moduleById('cobranza-estadisticas')),false);
 assert.equal(canAssignModule(admin,moduleById('cobranza-monitoreo')),false);
 const prev=process.env.ARY_SUPERADMIN_EMAIL;
 try{process.env.ARY_SUPERADMIN_EMAIL='owner@example.test';const owner={activo:true,rol:'superadmin',correo:'owner@example.test'};assert.equal(canAssignModule(owner,moduleById('cobranza-monitoreo')),true);assert.equal(canUse(owner,moduleById('cobranza-monitoreo')),true);}
 finally{if(prev===undefined)delete process.env.ARY_SUPERADMIN_EMAIL;else process.env.ARY_SUPERADMIN_EMAIL=prev;}
});
test('API protege las estadísticas y el monitoreo independientemente; estadísticas no exponen actividad individual',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/pages/modulos/cobranza-estadisticas/api/resumen.js'),/if\(!canStats\(locals\.user\)\)/);
 assert.match(read('src/pages/modulos/cobranza-monitoreo/api/resumen.js'),/if\(!canMonitor\(locals\.user\)\)/);
 assert.match(read('src/pages/api/admin.js'),/canAssignModule\(locals\.user,m\)/);
 const lib=read('src/lib/cobranza.mjs'),aggregate=lib.slice(lib.indexOf('export async function statistics'),lib.indexOf('export async function monitoring'));
 assert.doesNotMatch(aggregate,/usuario_id|CobranzaActividadDiaria|CobranzaConsultasDiarias/);
 assert.match(read('src/pages/modulos/cobranza/api/reportes.js'),/await recordBitacoraConsultation\(locals\.user\)/);
 assert.match(read('sql/cobranza_monitoreo.sql'),/PRIMARY KEY\(usuario_id,fecha\)/);
});
test('PDF real opcional, privado y no incluido en GitHub',{skip:!process.env.COBRANZA_TEST_PDF},async()=>{
 const p=await parseCobranzaPdf(readFileSync(process.env.COBRANZA_TEST_PDF));assert.equal(p.total_documentos,Number(process.env.COBRANZA_TEST_ROWS));assert.equal(p.total_centavos,Number(process.env.COBRANZA_TEST_CENTS));assert.equal(p.estaciones.length,Number(process.env.COBRANZA_TEST_STATIONS));
});
