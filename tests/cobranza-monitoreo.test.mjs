import test from 'node:test';
import assert from 'node:assert/strict';
import {monitoring,recordBitacoraConsultation,canMonitor} from '../src/lib/cobranza.mjs';
const worker={id:7,activo:true,rol:'colaborador',apps:['Cobranza · Bitácoras']};
function mockDb({installed=true}={}){
 const queries=[];
 const pool={request(){const params={};return {input(key,_type,value){params[key]=value;return this;},async query(q){
  queries.push({q,params});
  const rows=q.includes('OBJECT_ID')?[{disponible:installed?1:0}]:
   q.includes('SELECT id,nombre_completo')?[{id:7,nombre_completo:'Colaboradora',activo:1,apps_permitidas:JSON.stringify(worker.apps)},{id:8,nombre_completo:'Sin asignación',activo:1,apps_permitidas:'[]'}]:
   q.includes('MAX(ultimo_login)')?[{usuario_id:7,ultimo_login:'2026-12-30T14:00:00Z',ultimo_acceso:'2026-12-30T15:00:00Z'}]:
   q.includes('MAX(ultima_consulta)')?[{usuario_id:7,ultima_consulta:'2026-12-30T15:01:00Z'}]:
   q.includes('MAX(creado_en)')&&q.includes('GROUP BY usuario_id,fecha_carga')?[{usuario_id:7,fecha:'2026-12-30',reportes:2,ultima_carga:'2026-12-30T15:02:00Z'}]:
   q.includes('MAX(creado_en)')?[{usuario_id:7,ultima_carga:'2026-12-30T15:02:00Z'}]:
   q.includes('SELECT usuario_id,CONVERT')&&q.includes('CobranzaActividadDiaria')?[{usuario_id:7,fecha:'2026-12-30',ultimo_acceso:'2026-12-30T15:00:00Z'}]:
   q.includes('SELECT usuario_id,CONVERT')&&q.includes('CobranzaConsultasDiarias')?[{usuario_id:7,fecha:'2026-12-30',consultas:3,ultima_consulta:'2026-12-30T15:01:00Z'}]:[];
  return {recordset:rows};
 }};}};
 return {queries,provider:async()=>pool};
}
test('Monitoreo conserva la última conexión global, carga diaria y consultas por colaborador',async()=>{
 const h=mockDb(),d=await monitoring('2026-12-01','2026-12-30',h.provider);
 assert.deepEqual(d.staff.map(x=>x.id),[7]);assert.equal(d.uploads[0].reportes,2);assert.equal(d.consultations[0].consultas,3);assert.equal(d.lastActivity[0].ultimo_login,'2026-12-30T14:00:00Z');assert.equal(d.lastConsultation[0].ultima_consulta,'2026-12-30T15:01:00Z');
 const ranges=h.queries.filter(x=>x.params.from);assert.equal(ranges.length,3);for(const item of ranges){assert.equal(item.params.from,'2026-12-01');assert.equal(item.params.to,'2026-12-30');assert.match(item.q,/OR fecha(?:_carga)?=@today/);}
});
test('falta de migración y fechas inválidas se rechazan antes de consultar actividad',async()=>{
 const h=mockDb({installed:false});await assert.rejects(()=>monitoring('2026-12-01','2026-12-30',h.provider),e=>e.status===503&&e.message.includes('cobranza_monitoreo.sql'));
 assert.equal(h.queries.length,1);await assert.rejects(()=>monitoring('2026-12-30','2026-12-01',h.provider),e=>e.status===400);assert.equal(h.queries.length,1);
});
test('solo colaboradores asignados a Bitácoras generan conteo de consultas; el conteo usa la clave usuario y fecha',async()=>{
 const h=mockDb();await recordBitacoraConsultation({id:1,activo:true,apps:[]},h.provider);assert.equal(h.queries.length,0);
 await recordBitacoraConsultation(worker,h.provider);assert.equal(h.queries.length,1);assert.equal(h.queries[0].params.id,7);assert.match(h.queries[0].q,/consultas=consultas\+1/);assert.match(h.queries[0].q,/WHERE usuario_id=@id AND fecha=@fecha/);
 assert.equal(canMonitor(worker),false);assert.equal(canMonitor({activo:true,apps:['Cobranza · Monitoreo']}),true);
});
