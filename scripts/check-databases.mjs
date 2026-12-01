import sql from 'mssql';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import path from 'node:path';
import {services,directory} from './services.mjs';
export const tables={
  "revision-encargados": [
    "ary.Estaciones",
    "ary.Usuarios",
    "ary.DETALLE SEMANAL",
    "ary.OBSERVACIONES_APARTADO"
  ],
  "capacitacion-nuevos": [
    "dbo.estaciones",
    "dbo.colaboradores",
    "dbo.auditorias",
    "dbo.protocolo_servicio_cliente",
    "dbo.presentacion_personal",
    "dbo.politicas_garrafones",
    "dbo.limpieza_area_modulo",
    "dbo.formas_pago",
    "dbo.herramienta_trabajo",
    "dbo.protocolo_credito",
    "dbo.valores_relevantes"
  ],
  "evaluacion-promotores": [
    "dbo.Estaciones",
    "dbo.ChecklistDefiniciones",
    "dbo.Checklists",
    "dbo.ChecklistItems"
  ],
  "auditoria-estacion": [
    "dbo.stations",
    "dbo.employees",
    "dbo.checklists",
    "dbo.checks",
    "dbo.items",
    "dbo.categories",
    "dbo.answers",
    "dbo.pendientes"
  ],
  "inventarios-combustible": [
    "dbo.Estaciones",
    "dbo.Productos",
    "dbo.Inventarios"
  ],
  "portal": [
    "dbo.usuarios",
    "dbo.roles",
    "dbo.usuario_roles",
    "dbo.contactos",
    "dbo.mensajes",
    "dbo.eventos"
  ]
};
const bool=(v,d)=>v==null||v===''?d:['true','1','yes','on','y'].includes(String(v).trim().toLowerCase());
export async function checkDatabase(id,cfg){
 let pool;
 try{
  const database=id==='portal'?(cfg.ARY_AUTH_DATABASE||'ARY_SISTEMA'):cfg.SQL_DATABASE;
  for(const k of ['SQL_SERVER','SQL_USER','SQL_PASSWORD'])if(!cfg[k])throw Error('Falta '+k);
  if(!database)throw Error('Falta nombre de base');
  pool=await new sql.ConnectionPool({server:cfg.SQL_SERVER,port:Number(cfg.SQL_PORT||1433),database,user:cfg.SQL_USER,password:cfg.SQL_PASSWORD,options:{encrypt:bool(cfg.SQL_ENCRYPT,false),trustServerCertificate:bool(cfg.SQL_TRUST_CERT,id!=='portal')},connectionTimeout:8000,requestTimeout:8000,pool:{min:0,max:1,idleTimeoutMillis:1000}}).connect();
  const identity=(await pool.request().query('SELECT DB_NAME() AS base')).recordset[0].base;
  const missing=[],empty=[];
  for(const name of tables[id]||[]){
   const exists=(await pool.request().input('n',sql.NVarChar(200),name).query("SELECT OBJECT_ID(@n,'U') AS object_id")).recordset[0].object_id;
   if(!exists){missing.push(name);continue;}
   const safe=name.split('.').map(s=>'['+s.replaceAll(']',']]')+']').join('.');
   const rows=await pool.request().query('SELECT TOP (1) 1 AS presente FROM '+safe);
   if(!rows.recordset.length)empty.push(name);
  }
  let detalle='BD real: '+identity+(empty.length?' | Tablas sin filas: '+empty.join(', '):'');
  if(id==='inventarios-combustible'){
   if(!missing.includes('dbo.Inventarios')){const last=(await pool.request().query("SELECT CONVERT(varchar(10),MAX(fecha),23) AS fecha FROM dbo.Inventarios")).recordset[0].fecha;detalle+=' | Ultima captura: '+(last||'sin registros');}
   const proc=(await pool.request().query("SELECT OBJECT_ID('dbo.sp_CalcularCostosComprasDia','P') AS p")).recordset[0].p;if(!proc)missing.push('dbo.sp_CalcularCostosComprasDia');
  }
  if(String(identity).toLowerCase()!==String(database).toLowerCase())return {estado:'ERROR',detalle:detalle+' | No coincide con '+database};
  return {estado:missing.length?'ERROR':'OK',detalle:detalle+(missing.length?' | Faltan objetos: '+missing.join(', '):' | Esquema requerido localizado')};
 }catch(e){return {estado:'ERROR',detalle:'SQL '+(e.code||'')+': '+e.message};}finally{if(pool)await pool.close().catch(()=>{});}
}
export async function originalConfigCheck(s,cfg){
 const desktop=path.join(process.env.USERPROFILE||'C:\\Users\\admin','Desktop');
 const candidates=[path.join(desktop,s.folder,s.sourceEnv)];if(s.id==='inventarios-combustible')candidates.push(path.join(desktop,'inventarios-combustible','.env'));
 for(const file of candidates){let raw;try{raw=await readFile(file,'utf8');}catch{continue;}
  const original=parseEnv(raw),keys=['SQL_SERVER','SQL_PORT','SQL_DATABASE','SQL_USER','SQL_PASSWORD','SQL_ENCRYPT','SQL_TRUST_CERT'];const changes=keys.filter(k=>String(original[k]??'')!==String(cfg[k]??''));
  return {estado:changes.length?'AVISO':'OK',detalle:changes.length?'Diferencias con .env original: '+changes.join(', '):'Configuración SQL coincide con el proyecto original'};
 }
 return {estado:'AVISO',detalle:'No se encontró el .env original para comparar; se usa configuración integrada'};
}
export async function inspectAll(){return Promise.all([checkDatabase('portal',process.env).then(r=>({apartado:'portal',...r})),...services.map(async s=>{try{const cfg=parseEnv(await readFile(path.join(directory(s),'.env'),'utf8'));return {apartado:s.id,...await checkDatabase(s.id,cfg)};}catch(e){return {apartado:s.id,estado:'ERROR',detalle:e.message};}})]);}
