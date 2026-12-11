import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceSqlConfig,getSqlEvidence,getSqlSequence} from '../src/lib/bot-evidence-sql.mjs';
const env={SQL_USER:'test',SQL_PASSWORD:'test-only'};
const id='a'.repeat(32);
function fake(row){
 return class {
  constructor(config){assert.equal(config.database,'ARY_SISTEMA');assert.equal(config.server,'10.20.20.155');}
  async connect(){}
  request(){return {input(name,type,value){assert.equal(name,'id');assert.equal(value,id);return this;},async query(q){assert.match(q,/SolicitudId=@id/);return {recordset:row?[row]:[]};}}}
  async close(){}
 };
}
test('consulta fija y parametrizada, usa credenciales existentes',async()=>{
 assert.equal(evidenceSqlConfig(env).database,'ARY_SISTEMA');
 const png=Buffer.from([137,80,78,71,13,10,26,10,0]);
 assert.deepEqual(await getSqlEvidence(id,env,fake({Estado:'CAPTURADA',Png:png})),{status:'CAPTURADA',bytes:png});
 assert.deepEqual(await getSqlEvidence(id,env,fake({Estado:'SIN_CAPTURA',Png:null})),{status:'SIN_CAPTURA'});
 assert.deepEqual(await getSqlEvidence(id,env,fake(null)),{status:'SIN_REGISTRO'});
 await assert.rejects(getSqlEvidence('invalid',env,fake(null)));
 await assert.rejects(getSqlEvidence(id,env,fake({Png:Buffer.from('wrong')})));
});

test('secuencia privada por ID y validación de formato',async()=>{
 const gif=Buffer.from('GIF89a-fixture');
 assert.deepEqual(await getSqlSequence(id,env,fake({Gif:gif,Cuadros:3})),{status:'CAPTURADA',bytes:gif,frames:3});
 assert.deepEqual(await getSqlSequence(id,env,fake(null)),{status:'SIN_SECUENCIA'});
 await assert.rejects(getSqlSequence(id,env,fake({Gif:Buffer.from('wrong'),Cuadros:3})));
 await assert.rejects(getSqlSequence(id,env,fake({Gif:gif,Cuadros:21})));
 await assert.rejects(getSqlSequence('invalid',env,fake(null)));
});
