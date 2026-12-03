import {PDFDocument} from 'pdf-lib';
import {mkdtemp,writeFile,readFile,rm,mkdir,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createWriteStream} from 'node:fs';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {TARGET,INPUT_MAX,OUTPUT_MAX,compressionArgs} from './pdf-limits.mjs';
export {TARGET,INPUT_MAX};
const exec=promisify(execFile);
export const officeFormats=new Set(['.docx','.xlsx','.pptx','.odt','.ods','.odp','.rtf','.txt','.csv','.doc','.xls','.ppt']);
let busy=false;
const pdfHeader=b=>b.subarray(0,1024).includes(Buffer.from('%PDF-'));
export function supported(name){const ext=path.extname(name).toLowerCase();return ['.pdf','.png','.jpg','.jpeg'].includes(ext)||officeFormats.has(ext)}
export function selectBetter(best,candidate){return candidate.length<best.length?candidate:best}
async function checkedPDF(bytes){if(!pdfHeader(bytes))throw new Error('No es un PDF válido.');const doc=await PDFDocument.load(bytes);if(doc.getPageCount()<1)throw new Error('PDF sin páginas.');return doc}
async function run(exe,args,timeout=300000){if(!exe||!path.isAbsolute(exe))throw new Error('Motor PDF no configurado.');await exec(exe,args,{shell:false,windowsHide:true,timeout,maxBuffer:1024*1024,killSignal:'SIGKILL'});}
async function readOutput(file){const s=await stat(file);if(s.size>OUTPUT_MAX)throw new Error('Resultado demasiado grande.');return readFile(file)}
async function imagePDF(bytes,ext){const doc=await PDFDocument.create(),image=ext==='.png'?await doc.embedPng(bytes):await doc.embedJpg(bytes);const landscape=image.width>image.height;const page=doc.addPage(landscape?[842,595]:[595,842]);const scale=Math.min((page.getWidth()-40)/image.width,(page.getHeight()-40)/image.height);const w=image.width*scale,h=image.height*scale;page.drawImage(image,{x:(page.getWidth()-w)/2,y:(page.getHeight()-h)/2,width:w,height:h});return Buffer.from(await doc.save());}
async function officePDF(input,dir){
 const exe=process.env.ARY_SOFFICE_PATH;const profile=path.join(dir,'perfil');
 await mkdir(path.join(profile,'user'),{recursive:true});
 await writeFile(path.join(profile,'user','registrymodifications.xcu'),'<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item></oor:items>');
 await run(exe,['-env:UserInstallation='+pathToFileURL(profile).href,'--headless','--nologo','--nodefault','--norestore','--convert-to','pdf','--outdir',dir,input]);
 return readOutput(path.join(dir,'entrada.pdf'));
}
async function compress(bytes,dir,pages){
 if(bytes.length<=TARGET)return {bytes,dpi:null};
 const gs=process.env.ARY_GHOSTSCRIPT_PATH;if(!gs)throw new Error('Configura Ghostscript para comprimir archivos mayores a 5 MB.');
 if(!path.isAbsolute(gs)||!(await stat(gs).catch(()=>null))?.isFile())throw new Error('Configura Ghostscript con la ruta real del ejecutable.');
 const input=path.join(dir,'original.pdf');await writeFile(input,bytes);let best=bytes,bestDpi=null,completed=0;const deadline=Date.now()+1200000;
 for(const dpi of [150,120,96,72,55,40,30,24]){
  if(Date.now()>=deadline)break;const output=path.join(dir,'opt-'+dpi+'.pdf');
  try{
   await run(gs,compressionArgs(input,output,dpi),Math.min(180000,Math.max(1000,deadline-Date.now())));
   const info=await stat(output);if(info.size>OUTPUT_MAX)continue;
   if(info.size>=best.length){completed++;continue;}
   const candidate=await readOutput(output);if((await checkedPDF(candidate)).getPageCount()!==pages)continue;
   completed++;best=candidate;bestDpi=dpi;if(best.length<=TARGET)break;
  }catch(e){console.error('Optimización '+dpi+':',e.code||'error');}
  finally{await rm(output,{force:true}).catch(()=>{});}
 }
 if(!completed)throw new Error('Motor PDF: Ghostscript no pudo procesar el archivo. Revisa la instalación y el documento.');
 return {bytes:best,dpi:bestDpi};
}
function validate(name,mode){
 const ext=path.extname(String(name||'')).toLowerCase();
 if(!supported(name||'')||!['convertir','comprimir','ambos'].includes(mode))throw new Error('Formato u operación no soportados.');
 if(mode==='comprimir'&&ext!=='.pdf')throw new Error('Para comprimir selecciona un PDF.');
 return ext;
}
async function processInput(name,mode,stage){
 const ext=validate(name,mode);
 if(busy)throw new Error('Hay otro documento en proceso. Intenta de nuevo.');
 busy=true;let dir;
 try{
  dir=await mkdtemp(path.join(tmpdir(),'ary-pdf-'));const input=path.join(dir,'entrada'+ext);
  const inputBytes=await stage(input);
  if(!inputBytes||inputBytes>INPUT_MAX)throw new Error('Archivo requerido (máximo '+INPUT_MAX/1e6+' MB).');
  let result=ext==='.pdf'?await readFile(input):['.png','.jpg','.jpeg'].includes(ext)?await imagePDF(await readFile(input),ext):await officePDF(input,dir);
  if(result.length>OUTPUT_MAX)throw new Error('Resultado demasiado grande.');
  const pages=(await checkedPDF(result)).getPageCount();let dpi=null;
  if(mode!=='convertir'){const optimized=await compress(result,dir,pages);result=optimized.bytes;dpi=optimized.dpi;}
  return {bytes:result,inputBytes,goal:mode==='convertir'?null:result.length<=TARGET,dpi,pages};
 }finally{busy=false;if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
export async function processPDF(file,mode){
 if(!file||typeof file.stream!=='function'||!file.size||file.size>INPUT_MAX)throw new Error('Archivo requerido (máximo '+INPUT_MAX/1e6+' MB).');
 return processInput(file.name,mode,input=>saveStream(file.stream(),input));
}
async function saveStream(body,input){
 if(!body)throw new Error('Archivo requerido.');
 let count=0;
 const limiter=new Transform({transform(chunk,_encoding,callback){count+=chunk.length;if(count>INPUT_MAX){callback(new Error('Archivo requerido (máximo '+INPUT_MAX/1e6+' MB).'));return;}callback(null,chunk);}});
 await pipeline(Readable.fromWeb(body),limiter,createWriteStream(input,{flags:'wx'}),{signal:AbortSignal.timeout(600000)});
 return count;
}
export async function processUpload(request,name,mode){
 const len=request.headers.get('content-length');
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>INPUT_MAX||Number(len)<1))throw new Error('Archivo requerido (máximo '+INPUT_MAX/1e6+' MB).');
 return processInput(name,mode,input=>saveStream(request.body,input));
}
