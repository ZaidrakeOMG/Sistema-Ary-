import sql from 'mssql';
import {readFile,access} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {services,directory,integratedURL} from './services.mjs';
import {checkDatabase,originalConfigCheck} from './check-databases.mjs';
const results=[];const line=(apartado,estado,detalle)=>results.push({apartado,estado,detalle});
const routes={
 'revision-encargados':['/api/estaciones','/api/checklist-definiciones','/api/colaboradores?q=ARY'],
 'capacitacion-nuevos':['/api/estaciones','/api/colaboradores','/api/auditorias'],
 'evaluacion-promotores':['/api/estaciones','/api/checklist-definiciones'],
 'auditoria-estacion':['/api/stations','/api/checklists','/api/reportes/catalogos','/api/checks'],
 'inventarios-combustible':['/api/estaciones','/api/productos','/api/inventarios?fecha='+new Date().toISOString().slice(0,10),'/api/costos/compras?fecha='+new Date().toISOString().slice(0,10),'/api/pipas/promedios?fecha='+new Date().toISOString().slice(0,10)]
};
async function checkService(s){
 try{const cfg=parseEnv(await readFile(directory(s)+'/.env','utf8'));if(!cfg.SQL_DATABASE||!cfg.SQL_SERVER)throw new Error('Falta SQL_DATABASE o SQL_SERVER');line(s.id,'CONFIG','BD: '+cfg.SQL_DATABASE+' / '+cfg.SQL_SERVER);const db=await checkDatabase(s.id,cfg);line(s.id+' SQL',db.estado,db.detalle);const compare=await originalConfigCheck(s,cfg);line(s.id+' original',compare.estado,compare.detalle);}
 catch(e){line(s.id,'AVISO','Configuracion integrada: '+e.message);}
 const base=process.argv.includes('--original')?(process.env[s.variable]||'http://127.0.0.1:'+s.originalPort):integratedURL(s);line(s.id,'URL',base);
 for(const route of routes[s.id]){
  try{const r=await fetch(new URL(route,base),{signal:AbortSignal.timeout(15000),redirect:'manual'});const data=await r.json().catch(()=>null);if(!r.ok||!data||typeof data!=='object'||data.ok===false)throw new Error('HTTP '+r.status+(data?.error||data?.message?' / API reporta error':''));
  line(s.id,'OK',route.split('?')[0]+(Array.isArray(data)?' / '+data.length+' filas':' / JSON correcto'));}
  catch(e){line(s.id,'ERROR',route.split('?')[0]+': '+(e.cause?.code||e.message));}
 }
}
async function central(){
 let pool;
 try{
 const e=process.env;pool=await new sql.ConnectionPool({server:e.SQL_SERVER,port:Number(e.SQL_PORT||1433),database:e.ARY_AUTH_DATABASE||'ARY_SISTEMA',user:e.SQL_USER,password:e.SQL_PASSWORD,options:{encrypt:e.SQL_ENCRYPT==='true',trustServerCertificate:e.SQL_TRUST_CERT==='true'},connectionTimeout:10000,requestTimeout:10000}).connect();
 const r=await pool.request().query("SELECT DB_NAME() AS base, (SELECT COUNT(*) FROM dbo.usuarios) usuarios, (SELECT COUNT(*) FROM dbo.contactos) contactos, (SELECT COUNT_BIG(*) FROM dbo.mensajes) mensajes, COL_LENGTH('dbo.usuarios','foto') foto, COL_LENGTH('dbo.usuarios','foto_tipo') foto_tipo, OBJECT_ID('dbo.eventos','U') eventos");
 const x=r.recordset[0];line('Usuarios y login','OK',x.base+' / '+x.usuarios+' usuarios');line('Perfil',x.foto!=null&&x.foto_tipo!=null?'OK':'ERROR','Columnas de foto de perfil');line('Contactos y mensajes','OK',x.contactos+' contactos / '+x.mensajes+' mensajes');line('Bitacora',x.eventos?'OK':'ERROR','Tabla de eventos');
 const a=await pool.request().input('email',sql.NVarChar(100),String(e.ARY_SUPERADMIN_EMAIL||'').trim().toLowerCase()).query("SELECT COUNT(*) n FROM dbo.usuarios u JOIN dbo.usuario_roles ur ON ur.usuario_id=u.id JOIN dbo.roles r ON r.id=ur.rol_id WHERE LOWER(LTRIM(RTRIM(u.correo)))=@email AND u.activo=1 AND r.nombre='superadmin'");
 line('Superadmin',a.recordset[0].n===1?'OK':'ERROR','Validacion del titular configurado');
 }catch(e){line('Base central','ERROR',e.message);}finally{if(pool)await pool.close();}
}
async function portal(){try{const r=await fetch(new URL('/api/login',process.env.ARY_PUBLIC_ORIGIN),{signal:AbortSignal.timeout(10000)});const j=await r.json();line('Astro',r.ok&&j.version===3?'OK':'ERROR','Version login: '+j.version+' (esperada 3)');}catch(e){line('Astro','ERROR',e.cause?.code||e.message)}}
await Promise.all([central(),portal(),...services.map(checkService)]);
for(const [n,k] of [['LibreOffice','ARY_SOFFICE_PATH'],['Ghostscript','ARY_GHOSTSCRIPT_PATH']]){try{if(!process.env[k])throw Error('Ruta no configurada');await access(process.env[k]);line(n,'CONFIG','Ejecutable encontrado (conversion pendiente de prueba)');}catch(e){line(n,'AVISO','Configura el ejecutable local');}}
try{await access('legacy/examen/index.html');line('Examen','OK','Archivo original disponible (prueba visual pendiente)');}catch{line('Examen','ERROR','No se encontro index.html');}
console.table(results);if(results.some(r=>r.estado==='ERROR'))process.exitCode=1;
