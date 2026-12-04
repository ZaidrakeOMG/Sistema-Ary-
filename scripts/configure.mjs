import {readFile,writeFile,copyFile,access} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import {services,directory,root,integratedURL} from './services.mjs';
const desktop=process.argv[2]||path.join(process.env.USERPROFILE||'C:\\Users\\admin','Desktop');
const exists=async p=>{try{await access(p);return true}catch{return false}};
const rootEnv=path.join(root,'.env');
if(!await exists(rootEnv)){
 const portalFile=path.join(desktop,'backend','.env');
 if(!await exists(portalFile)){console.error('No se encuentra el .env local del Portal ARY. Crea .env usando scripts/mantenimiento/.env.example.');process.exitCode=1;}
 else{
  const parsed=parseEnv(await readFile(portalFile,'utf8'));
  const keys=['SQL_SERVER','SQL_PORT','SQL_DATABASE','SQL_USER','SQL_PASSWORD','SQL_ENCRYPT','SQL_TRUST_CERT'];
  const settings=keys.map(k=>{const v=parsed[k];if(v===undefined)return '';if(/[\r\n]/.test(v))throw new Error('Variable SQL de varias líneas; configuración manual requerida.');if(!v.includes('"'))return k+'="'+v+'"';if(!v.includes("'"))return k+"='"+v+"'";throw new Error('Variable SQL con comillas mixtas; configuración manual requerida.');}).filter(Boolean);
  const out=['HOST=127.0.0.1','PORT=8788',...settings,'ARY_SESSION_SECRET='+randomBytes(48).toString('hex'),'ARY_SECURE_COOKIE=false','ARY_AUTH_DATABASE=ARY_SISTEMA','ARY_ALLOW_REGISTER=false','ARY_EMAIL_DOMAIN=','ARY_SOFFICE_PATH=','ARY_GHOSTSCRIPT_PATH=','ARY_PUBLIC_ORIGIN=http://127.0.0.1:8788',...services.map(s=>s.variable+'='+integratedURL(s))].join('\n')+'\n';
  await writeFile(rootEnv,out,{flag:'wx'});console.log('Configuración del portal creada localmente.');
 }
}else console.log('Se conserva .env del nuevo portal existente.');
for(const s of services){
 let source=path.join(desktop,s.folder,s.sourceEnv);const dest=path.join(directory(s),'.env');
 if(s.id==='inventarios-combustible'&&!await exists(source))source=path.join(desktop,'inventarios-combustible','.env');
 if(await exists(dest)){console.log(s.id+': configuración local existente conservada');continue;}
 if(!await exists(source)){console.log(s.id+': no se encontró su .env original; copia manualmente la configuración');process.exitCode=1;continue;}
 if(s.id==='auditoria-estacion'){
  const raw=await readFile(source,'utf8'),env=parseEnv(raw);
  const oldBase=path.join(desktop,s.folder,'backend');
  const uploads=env.UPLOADS_DIR?path.resolve(oldBase,env.UPLOADS_DIR):path.join(oldBase,'uploads');
  if(/[\r\n"]/.test(uploads))throw new Error('Ruta de evidencias requiere configuración manual');
  await writeFile(dest,raw.replace(/^\s*UPLOADS_DIR\s*=.*$/gm,'')+'\nUPLOADS_DIR="'+uploads+'"\n',{flag:'wx'});
 }else await copyFile(source,dest);
 console.log(s.id+': configuración copiada localmente');
}
console.log('No se modificaron las carpetas originales. Las configuraciones permanecen en esta PC.');
