import {readFile,writeFile,copyFile} from 'node:fs/promises';import {parseEnv} from 'node:util';import path from 'node:path';import sql from 'mssql';
import {services,integratedURL} from './services.mjs';
const dir=path.resolve('services','inventarios-combustible'),local=path.join(dir,'.env'),original=path.join(process.env.USERPROFILE||'C:\\Users\\admin','Desktop','inventarios-combustible - copia','.env');
const sync=process.argv.includes('--sincronizar');let pool;
try{
 const old=await readFile(original,'utf8').catch(()=>readFile(path.join(path.dirname(path.dirname(original)),'inventarios-combustible','.env'),'utf8').catch(()=>null));
 const current=await readFile(local,'utf8').catch(()=>null);
 const cfg=parseEnv(sync?old||'':current||'');
 if(sync&&!old)throw new Error('No se encontró el .env original. No se modificó nada.');
 if(!cfg.SQL_SERVER||!cfg.SQL_DATABASE||!cfg.SQL_USER||!cfg.SQL_PASSWORD)throw new Error('Falta configurar SQL en '+(sync?original:local));
 if(['ary_sistema','ary_portal','master','tempdb','model','msdb'].includes(cfg.SQL_DATABASE.toLowerCase()))throw new Error('El módulo apunta a una BD central o de sistema, no a Inventarios. Revisa el archivo original.');
 console.log('Base de inventarios: '+cfg.SQL_DATABASE+' en '+cfg.SQL_SERVER+':'+(cfg.SQL_PORT||1433));
 if(old&&current){const a=parseEnv(old),b=parseEnv(current);const changed=['SQL_SERVER','SQL_PORT','SQL_DATABASE','SQL_USER','SQL_PASSWORD','SQL_ENCRYPT','SQL_TRUST_CERT'].filter(k=>String(a[k]??'')!==String(b[k]??''));console.log(changed.length?'Diferencias respecto a la configuración original: '+changed.join(', '):'Configuración SQL coincide con el proyecto original.');}
 pool=await new sql.ConnectionPool({server:cfg.SQL_SERVER,port:Number(cfg.SQL_PORT||1433),database:cfg.SQL_DATABASE,user:cfg.SQL_USER,password:cfg.SQL_PASSWORD,options:{encrypt:String(cfg.SQL_ENCRYPT||'false').toLowerCase()==='true',trustServerCertificate:String(cfg.SQL_TRUST_CERT||'true').toLowerCase()==='true'},connectionTimeout:10000,requestTimeout:10000}).connect();
 const result=await pool.request().query("SELECT DB_NAME() AS base, (SELECT COUNT_BIG(*) FROM dbo.Estaciones WHERE activa=1) AS estaciones, (SELECT COUNT_BIG(*) FROM dbo.Productos WHERE activo=1) AS productos, (SELECT COUNT_BIG(*) FROM dbo.Inventarios) AS inventarios");
 console.table(result.recordset);
 if(sync){if(current)await copyFile(local,local+'.respaldo-'+Date.now());await writeFile(local,old,'utf8');console.log('Configuración original recuperada en la copia integrada. Reinicia con npm run start:all.');}
 else{const root=parseEnv(await readFile('.env','utf8'));const base=process.argv.includes('--original')?(root.ARY_INVENTARIOS_URL||'https://10.20.20.154:8090'):integratedURL(services.find(s=>s.id==='inventarios-combustible'));try{const r=await fetch(new URL('/api/inventarios?fecha='+new Date().toISOString().slice(0,10),base),{signal:AbortSignal.timeout(12000),redirect:'manual'});const data=await r.json().catch(()=>null);console.log('API Inventarios: HTTP '+r.status+'; '+(Array.isArray(data)?data.length+' filas devueltas':'respuesta no válida'));if(!r.ok||!Array.isArray(data))process.exitCode=1;}catch(e){console.error('API no disponible: '+(e.cause?.code||e.message)+'. Comprueba si el backend integrado está iniciado y si la URL es HTTP o HTTPS.');process.exitCode=1;}}
}catch(e){console.error('ERROR: '+e.message);process.exitCode=1;}finally{if(pool)await pool.close();}
