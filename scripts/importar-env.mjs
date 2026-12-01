import {readFile,writeFile,copyFile,access} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import path from 'node:path';
import {services,directory} from './services.mjs';
const [id,file]=process.argv.slice(2),s=services.find(x=>x.id===id);
try{
 if(!s||!file)throw Error('Uso: npm run importar-env -- modulo "ruta completa del .env original"');
 const src=path.resolve(file),dest=path.join(directory(s),'.env');
 if(src===dest)throw Error('El archivo origen debe ser distinto al destino.');
 const raw=await readFile(src,'utf8'),cfg=parseEnv(raw);
 for(const key of ['SQL_SERVER','SQL_DATABASE','SQL_USER','SQL_PASSWORD'])if(!cfg[key])throw Error('Falta '+key);
 const counts=new Map();for(const line of raw.split(/\r?\n/)){const match=line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);if(match){const key=match[1];counts.set(key,(counts.get(key)||0)+1);}}
 const dup=[...counts].filter(([key,n])=>n>1).map(([key])=>key);if(dup.length)throw Error('Variables duplicadas: '+dup.join(', ')+'. Corrige el archivo antes de importar.');
 if(id==='inventarios-combustible'&&cfg.SQL_DATABASE.trim().toLowerCase()!=='inventarioscombustible')throw Error('La base de Inventarios debe ser InventariosCombustible.');
 let output=raw;
 if(id==='auditoria-estacion'){
  const base=path.dirname(src),uploads=path.resolve(base,cfg.UPLOADS_DIR||'uploads');await access(uploads);
  if(/[\r\n"]/.test(uploads))throw Error('Ruta de evidencias inválida.');
  output=raw.replace(/^\s*(?:export\s+)?UPLOADS_DIR\s*=.*$/gm,'').trimEnd()+'\nUPLOADS_DIR="'+uploads+'"\n';
 }
 try{await access(dest);await copyFile(dest,dest+'.respaldo-'+Date.now());}catch(e){if(e.code!=='ENOENT')throw e;}
 await writeFile(dest,output,'utf8');console.log('OK: '+id+' / BD: '+cfg.SQL_DATABASE+' / configuracion local importada. Reinicia Sistema ARY. No se imprimieron credenciales.');
}catch(e){console.error('ERROR: '+e.message);process.exitCode=1;}
