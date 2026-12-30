import {readFile,access,mkdir} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {parseEnv} from 'node:util';
import net from 'node:net';
import path from 'node:path';
import {services,directory,root,integratedURL} from './services.mjs';
import {checkDatabase,originalConfigCheck} from './check-databases.mjs';
import {loadLocalTls,applyLocalTls} from './local-tls.mjs';
import {internalMode,applyInternalMode} from './internal-mode.mjs';
import {allowedOrigins} from '../src/lib/origin.mjs';
import {db as scannerDatabase} from '../src/lib/auth.mjs';
import {ensureScannerSchema} from '../src/lib/scanner-schema.mjs';
const children=[];let closing=false;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const listening=(port)=>new Promise(resolve=>{const c=net.connect({port,host:'127.0.0.1'});let done=false;const finish=v=>{if(done)return;done=true;c.destroy();resolve(v)};c.setTimeout(750);c.once('connect',()=>finish(true));c.once('error',()=>finish(false));c.once('timeout',()=>finish(false))});
const free=(port,host='0.0.0.0')=>new Promise(resolve=>{const server=net.createServer();server.once('error',()=>resolve(false));server.listen(port,host,()=>server.close(()=>resolve(true)))});
function stop(code=0){if(closing)return;closing=true;for(const c of children)if(c.exitCode===null)c.kill();process.exitCode=code;}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
await mkdir(path.join(root,'logs'),{recursive:true});
const configs=[];
try{
 await access(path.join(root,'dist/server/entry.mjs'));
 const internal=internalMode(process.argv.slice(2));
 if(internal){const adjusted=applyInternalMode(process.env,internal);delete process.env.SERVER_CERT_PATH;delete process.env.SERVER_KEY_PATH;Object.assign(process.env,adjusted);console.warn('ATENCION: modo HTTP interno SIN CIFRADO. TLS guardado sin cambios. Solo clientes directos de la subred /24, nombre sistemaary o IP del servidor.');}
 else process.env.ARY_INTERNAL_HTTP='false';
 const tls=internal?null:await loadLocalTls(root);
 if(tls){Object.assign(process.env,applyLocalTls(process.env,tls));console.log('HTTPS local habilitado; certificado vigente hasta '+tls.expires);}
 if(Boolean(process.env.SERVER_CERT_PATH)!==Boolean(process.env.SERVER_KEY_PATH))throw new Error('TLS requiere certificado y llave. No se iniciará sin ambos.');
 if(process.env.SERVER_CERT_PATH&&(!process.env.ARY_PUBLIC_ORIGIN?.startsWith('https://')||process.env.ARY_SECURE_COOKIE==='false'))throw new Error('TLS requiere origen HTTPS y cookie segura.');
 if((process.env.ARY_SESSION_SECRET||'').length<32)throw new Error('Configura ARY_SESSION_SECRET antes de arrancar.');
 for(const k of ['SQL_SERVER','SQL_USER','SQL_PASSWORD','SQL_DATABASE'])if(!process.env[k])throw new Error('Falta '+k+' en .env del portal.');
 for(const s of services){
  const dir=directory(s);const config=parseEnv(await readFile(path.join(dir,'.env'),'utf8'));
  for(const k of ['SQL_SERVER','SQL_USER','SQL_PASSWORD','SQL_DATABASE'])if(!config[k])throw new Error(s.id+': falta '+k+' en su .env local');
  if(!await free(s.port))throw new Error('Puerto interno '+s.port+' ocupado. Detén la instancia integrada anterior. Los puertos originales no se utilizan.');
  if(s.id==='inventarios-combustible'&&config.SQL_DATABASE.trim().toLowerCase()!=='inventarioscombustible')throw new Error('Inventarios debe utilizar InventariosCombustible. Importa su .env original.');
  if(s.id==='auditoria-estacion'){if(!config.UPLOADS_DIR||!path.isAbsolute(config.UPLOADS_DIR))throw new Error('Auditoría requiere UPLOADS_DIR absoluto');await access(config.UPLOADS_DIR);}
  configs.push({s,dir,config});
 }
 if(!await free(Number(process.env.PORT||8788),internal?.bind||'0.0.0.0'))throw new Error('Puerto del portal '+(process.env.PORT||8788)+' no disponible. '+(internal?'Elige otro puerto alto con scripts/mantenimiento/INICIAR_INTERNO_ARY.bat IP_LOCAL PUERTO.':'Revisa el servicio que lo utiliza.'));
 console.log('Verificando las seis conexiones SQL y sus tablas (solo lectura)...');
 const results=await Promise.all([checkDatabase('portal',process.env).then(r=>({apartado:'portal',...r})),...configs.map(async ({s,config})=>({apartado:s.id,...await checkDatabase(s.id,config)}))]);
 console.table(results);
 // Prepare only the scanner schema in ARY_SISTEMA, without changing other databases.
 let scannerPool;
 try{scannerPool=await scannerDatabase();await ensureScannerSchema(scannerPool);console.log('Scanner SQL: dbo.ScannerDocumentos lista en ARY_SISTEMA.');}
 catch(e){console.warn('Scanner SQL: no se pudo preparar la tabla; se reintentará al utilizar el módulo. '+(e.code||e.message));}
 finally{if(scannerPool)await scannerPool.close().catch(()=>{});}
 for(const {s,config} of configs){const match=await originalConfigCheck(s,config);if(match.estado!=='OK')console.warn(s.id+': '+match.detalle);}
 if(results.some(r=>r.estado==='ERROR'))console.warn('Hay conexiones o esquemas pendientes. El portal se iniciará para diagnóstico; revisa las filas ERROR.');
 for(const {s,dir,config} of configs){
  if(closing)break;
  const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMDATA|SYSTEMDRIVE|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|OS|LANG|LC_ALL|TZ|NODE_EXTRA_CA_CERTS)$/i.test(k)));
  const env={...inherited,...config,PORT:String(s.port),HOST:'127.0.0.1',SSL_ENABLED:'0',HTTP_PORT:'0',NODE_ENV:'production',PUBLIC_APP_URL:(process.env.ARY_PUBLIC_ORIGIN||'http://127.0.0.1:8788')+'/modulos/'+s.id};
  const c=spawn(process.execPath,[s.file],{cwd:dir,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  children.push(c);const log=createWriteStream(path.join(root,'logs',s.id+'.log'),{flags:'a'});c.stdout.pipe(log,{end:false});c.stderr.pipe(log,{end:false});c.on('exit',()=>log.end());c.on('error',()=>stop(1));
  console.log('Iniciando '+s.id+' en '+s.port);
  let ready=false;for(let i=0;i<50&&!closing;i++){if(c.exitCode!==null)break;if(await listening(s.port)){ready=true;break}await wait(400);}
  if(!ready)throw new Error(s.id+' no inició. Revisa logs/'+s.id+'.log');
  c.on('exit',code=>{if(!closing){console.error(s.id+' se detuvo ('+code+')');stop(1);}});
 }
 if(!closing){
  const env={...process.env};for(const s of services)env[s.variable]=integratedURL(s);
  const portal=spawn(process.execPath,['./dist/server/entry.mjs'],{cwd:root,env,windowsHide:true,stdio:'inherit'});children.push(portal);portal.on('error',()=>stop(1));portal.on('exit',code=>stop(code||0));
  console.log('Sistema ARY: '+(env.ARY_PUBLIC_ORIGIN||'http://127.0.0.1:8788'));
  if(allowedOrigins().length>1)console.log('Direcciones autorizadas: '+allowedOrigins().join(' | '));
  if(tls)console.log('Acceso cifrado local; los clientes deben confiar en el certificado emitido.');
  if(internal)console.log('DNS interno opcional para usar el nombre: sistemaary -> '+internal.bind+'. No se configuro DNS ni firewall.');
 }
}catch(e){console.error(e.message);stop(1)}
