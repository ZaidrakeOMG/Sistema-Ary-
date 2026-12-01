import {mkdir,stat,statfs,rename,rm,truncate,readdir} from 'node:fs/promises';
import {createWriteStream,createReadStream} from 'node:fs';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import sql from 'mssql';
import {db} from './auth.mjs';
import {allowed} from './collab.mjs';
import {CHAT_MAX,CHAT_CHUNK,CHAT_PARALLEL,CHAT_TTL,fileName,fileSize,chunkSize,validKey} from './chat-policy.mjs';
const root=()=>{
 const dir=path.resolve(process.env.ARY_CHAT_DIR||path.join(process.cwd(),'data','chat-files'));
 const cwd=process.cwd();
 for(const part of ['public','dist','legacy','src','services','.git']){
  const rel=path.relative(path.join(cwd,part),dir);
  if(rel===''||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel)))throw Error('El almacenamiento debe estar fuera de carpetas publicas y de codigo');
 }
 if(dir===cwd)throw Error('Selecciona una carpeta privada para los archivos');
 return dir;
};
const files=new Map();let schema;
export async function ensureChatSchema(){
 if(!schema)schema=(async()=>{const p=await db();await p.request().batch("IF DB_NAME() <> N'ARY_SISTEMA' THROW 50001, 'La mensajeria requiere ARY_SISTEMA', 1; IF COL_LENGTH('dbo.mensajes','archivo_clave') IS NULL ALTER TABLE dbo.mensajes ADD archivo_clave char(36) NULL;");})().catch(e=>{schema=undefined;throw e;});
 return schema;
}
const location=(key,partial=false)=>{if(!validKey(key))throw Error('Archivo inválido');return path.join(root(),key+(partial?'.part':'.bin'));};
async function discard(s){files.delete(s.key);await rm(location(s.key,true),{force:true}).catch(()=>{});}
async function prune(){const now=Date.now();for(const s of files.values())if(!s.busy&&now-s.touched>CHAT_TTL)await discard(s);}
function owned(user,key){const s=files.get(key);if(!s||s.user!==user.id)throw Error('Carga no disponible. Selecciona el archivo nuevamente.');if(s.busy)throw Error('La carga está en proceso');s.touched=Date.now();return s;}
export async function startUpload(user,data){
 await ensureChatSchema();await prune();
 const other=await allowed(user,data.other),size=fileSize(data.size),name=fileName(data.name),text=String(data.text||'').trim();if(text.length>2000)throw Error('Mensaje demasiado largo');
 if(files.size>=CHAT_PARALLEL||[...files.values()].some(s=>s.user===user.id))throw Error('Hay cargas activas. Termina o cancela la anterior.');
 await mkdir(root(),{recursive:true});
 // Only remove stale partial files; never remove committed files automatically.
 for(const ent of await readdir(root(),{withFileTypes:true})){if(!ent.isFile()||!ent.name.endsWith('.part')||files.has(ent.name.slice(0,-5)))continue;const p=path.join(root(),ent.name);try{if(Date.now()-(await stat(p)).mtimeMs>24*CHAT_TTL)await rm(p,{force:true});}catch{}}
 const disk=await statfs(root());const reserved=[...files.values()].reduce((n,s)=>n+s.size-s.offset,0);
 if(Number(disk.bavail)*Number(disk.bsize)<size+reserved+128*1024*1024)throw Error('Espacio insuficiente en el servidor');
 if(files.size>=CHAT_PARALLEL||[...files.values()].some(s=>s.user===user.id))throw Error('Hay cargas activas. Termina o cancela la anterior.');
 const key=randomUUID();const s={key,user:user.id,other,size,name,text,offset:0,touched:Date.now(),busy:false};files.set(key,s);return {key,chunk:CHAT_CHUNK};
}
export async function uploadChunk(user,key,offset,request){
 const s=owned(user,key);if(!Number.isSafeInteger(offset)||offset!==s.offset||offset>=s.size)throw Error('Bloque fuera de orden');
 const expected=chunkSize(s.size,s.offset),header=request.headers.get('content-length');
 if(header!==null&&Number(header)!==expected)throw Error('Tamaño de bloque incorrecto');
 if(!request.body)throw Error('Bloque vacío');
 s.busy=true;let count=0;const target=location(key,true);
 try{
  const limiter=new Transform({transform(chunk,_enc,cb){count+=chunk.length;if(count>expected)return cb(Error('Bloque demasiado grande'));cb(null,chunk);}});
  await pipeline(Readable.fromWeb(request.body),limiter,createWriteStream(target,{flags:'a'}),{signal:AbortSignal.timeout(120000)});
  if(count!==expected)throw Error('Bloque incompleto');
  s.offset+=count;return {offset:s.offset};
 }catch(e){try{await truncate(target,s.offset);}catch{await discard(s);}throw e;}finally{s.busy=false;s.touched=Date.now();}
}
export async function finishUpload(user,key){
 const s=owned(user,key);if(s.offset!==s.size)throw Error('La carga todavía no está completa');s.busy=true;
 const partial=location(key,true),final=location(key);let moved=false;
 try{
  await allowed(user,s.other);if((await stat(partial)).size!==s.size)throw Error('Archivo incompleto');
  await rename(partial,final);moved=true;
  const p=await db();const r=await p.request().input('me',sql.Int,user.id).input('other',sql.Int,s.other).input('text',sql.NVarChar(2000),s.text).input('name',sql.NVarChar(180),s.name).input('size',sql.Int,s.size).input('key',sql.Char(36),key).query("INSERT dbo.mensajes(emisor,receptor,texto,archivo_nombre,archivo_bytes,archivo_clave) OUTPUT CONVERT(varchar(20),INSERTED.id) AS id VALUES(@me,@other,@text,@name,@size,@key)");
  return {ok:true,id:r.recordset[0].id};
 }finally{
  files.delete(key);
  if(!moved)await rm(partial,{force:true}).catch(()=>{});
  // If SQL outcome is uncertain, retain the final file for administrator recovery.
  // It is not publicly reachable without an authorized SQL message.
 }
}
export async function cancelUpload(user,key){const s=owned(user,key);await discard(s);return {ok:true};}
export async function storedDownload(user,value){
 if(!/^\d{1,19}$/.test(String(value))||BigInt(value)>9223372036854775807n)return null;
 await ensureChatSchema();const p=await db(),r=await p.request().input('id',sql.BigInt,String(value)).input('me',sql.Int,user.id).query('SELECT archivo_nombre,archivo_bytes,archivo_clave FROM dbo.mensajes WHERE id=@id AND (emisor=@me OR receptor=@me) AND archivo_nombre IS NOT NULL');
 const row=r.recordset[0];if(!row||!row.archivo_clave)return null;
 const file=location(row.archivo_clave.trim()),info=await stat(file);if(!info.isFile()||info.size!==row.archivo_bytes)throw Error('Archivo no disponible');
 return {name:row.archivo_nombre,size:info.size,body:Readable.toWeb(createReadStream(file))};
}
