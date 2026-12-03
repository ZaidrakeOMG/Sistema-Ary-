import path from 'node:path';
import {stat,mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createWriteStream,createReadStream} from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import Busboy from 'busboy';
const exec=promisify(execFile);
export const archiveFormats=[
 {id:'zip',name:'Comprimir ZIP',desc:'Crea un ZIP compatible, con compresión máxima.'},
 {id:'rar',name:'Comprimir RAR',desc:'Crea un RAR sólido con máxima compresión.'},
 {id:'7z',name:'Comprimir 7Z Ultra',desc:'Alternativa LZMA2 para conseguir archivos más pequeños.'}
];
export const ARCHIVE_MAX=500_000_000;
export const ARCHIVE_TARGET=5_000_000;
const programFiles=process.env.ProgramFiles||'C:\\Program Files';
export async function archiveEngine(format){
 if(!archiveFormats.some(f=>f.id===format))return null;
 const variable=format==='rar'?'ARY_RAR_PATH':'ARY_7ZIP_PATH';
 const exe=process.env[variable]|| (process.platform==='win32'?path.join(programFiles,format==='rar'?'WinRAR':'7-Zip',format==='rar'?'rar.exe':'7z.exe'):'');
 return exe&&path.isAbsolute(exe)&&(await stat(exe).catch(()=>null))?.isFile()?exe:null;
}
export function safeArchiveName(value){
 let s=String(value||'').split(/[\\/]/).pop().normalize('NFC').replace(/[\x00-\x1f\x7f<>:"/\\|?*@]/g,'_').replace(/^[. -]+|[. ]+$/g,'');
 if(!s)s='archivo';
 if(/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(s))s='archivo_'+s;
 return Array.from(s).slice(0,100).join('');
}
export function archiveArgs(format,output,names){
 const files=names.map(n=>'./'+n);
 if(format==='rar')return ['a','-cfg-','-m5','-s','-ep','-y','-idq',output,...files];
 if(format==='zip')return ['a','-tzip','-mm=Deflate','-mx=9','-mmt=2','-y',output,...files];
 if(format==='7z')return ['a','-t7z','-m0=LZMA2','-mx=9','-md=32m','-mmt=2','-ms=on','-y',output,...files];
 throw Error('Formato de archivo no soportado.');
}
function uniqueName(name,used){
 const base=safeArchiveName(name);let next=base,n=1;
 while(used.has(next.toLowerCase()))next=(++n)+'_'+base;
 used.add(next.toLowerCase());return next;
}
async function stageFiles(request,dir){
 const max=ARCHIVE_MAX+2_000_000;
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw Error('La selección supera 500 MB.');
 if(!request.body)throw Error('Selecciona archivos.');
 const headers=Object.fromEntries(request.headers);
 let parser;try{parser=Busboy({headers,defParamCharset:'utf8',limits:{files:50,fileSize:ARCHIVE_MAX+1,fields:0,parts:51,headerPairs:100}})}catch{throw Error('Carga inválida.');}
 const source=Readable.fromWeb(request.body),names=[],used=new Set(),writes=[];
 let total=0,raw=0,failure=null;
 function fail(message){if(!failure)failure=Error(message);source.destroy(failure);parser.destroy(failure);}
 source.on('data',chunk=>{raw+=chunk.length;if(raw>max)fail('La selección supera 500 MB.');});
 parser.on('filesLimit',()=>fail('Máximo 50 archivos.'));
 parser.on('fieldsLimit',()=>fail('Carga inválida.'));
 parser.on('partsLimit',()=>fail('Máximo 50 archivos.'));
 parser.on('file',(field,file,info)=>{
  if(field!=='archivo'){file.resume();fail('Carga inválida.');return;}
  const name=uniqueName(info.filename,used);
  // Do not unpack user-provided archives: path traversal and zip bombs are avoided.
  if(/\.(rar|zip|7z)$/i.test(name)){file.resume();fail('Selecciona los archivos originales, no un ZIP, RAR o 7Z ya comprimido.');return;}
  names.push(name);
  file.on('limit',()=>fail('La selección supera 500 MB.'));
  file.on('data',chunk=>{total+=chunk.length;if(total>ARCHIVE_MAX)fail('La selección supera 500 MB.');});
  const task=pipeline(file,createWriteStream(path.join(dir,name),{flags:'wx'})).catch(()=>{fail('No se pudo guardar la carga.');});
  writes.push(task);
 });
 try{await pipeline(source,parser,{signal:AbortSignal.timeout(600000)});}catch{if(!failure)failure=Error('Carga interrumpida o inválida.');}
 await Promise.all(writes);
 if(failure)throw failure;
 if(!names.length||!total)throw Error('Selecciona archivos con contenido.');
 return {names,total};
}
function restrictedEnv(){
 return Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMDATA|SYSTEMDRIVE|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|OS|LANG|LC_ALL|TZ)$/i.test(key)));
}
let busy=false;
export async function createArchive(request,format){
 if(!archiveFormats.some(t=>t.id===format))throw Error('Formato de archivo no soportado.');
 if(busy)throw Error('Hay otro archivo en proceso.');
 busy=true;let root;
 try{
  const engine=await archiveEngine(format);
  if(!engine)throw Error(format==='rar'?'Instala y configura WinRAR (rar.exe).':'Instala y configura 7-Zip (7z.exe).');
  root=await mkdtemp(path.join(tmpdir(),'ary-archive-'));
  const dir=path.join(root,'input');await mkdir(dir);
  const {names,total}=await stageFiles(request,dir);
  const output=path.join(root,'resultado.'+format);
  const options={cwd:dir,env:restrictedEnv(),shell:false,windowsHide:true,timeout:900000,maxBuffer:2_000_000};
  await exec(engine,archiveArgs(format,output,names),options);
  // Verify CRCs and readability before returning the newly generated archive.
  await exec(engine,format==='rar'?['t','-cfg-','-idq',output]:['t','-y',output],options);
  const size=(await stat(output)).size;
  if(!size||size>ARCHIVE_MAX+2_000_000)throw Error('Resultado demasiado grande.');
  const stream=createReadStream(output);
  const cleanup=root;root=undefined;
  stream.once('close',()=>{void rm(cleanup,{recursive:true,force:true}).catch(()=>{});});
  return {stream:Readable.toWeb(stream),size,total,goal:size<=ARCHIVE_TARGET};
 }finally{busy=false;if(root)await rm(root,{recursive:true,force:true}).catch(()=>{});}
}
