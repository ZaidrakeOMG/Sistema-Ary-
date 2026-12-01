import {PDFDocument} from 'pdf-lib';
import {mkdtemp,writeFile,readFile,rm,mkdir,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export const TARGET=2000000,INPUT_MAX=25*1024*1024;
export const officeFormats=new Set(['.docx','.xlsx','.pptx','.odt','.ods','.odp','.rtf','.txt','.csv','.doc','.xls','.ppt']);
let busy=false;
const pdfHeader=b=>b.subarray(0,1024).includes(Buffer.from('%PDF-'));
export function supported(name){const ext=path.extname(name).toLowerCase();return ['.pdf','.png','.jpg','.jpeg'].includes(ext)||officeFormats.has(ext)}
export function selectBetter(best,candidate){return candidate.length<best.length?candidate:best}
async function checkedPDF(bytes){if(!pdfHeader(bytes))throw new Error('No es un PDF válido.');const doc=await PDFDocument.load(bytes);if(doc.getPageCount()<1)throw new Error('PDF sin páginas.');return doc}
async function run(exe,args,timeout=90000){if(!exe||!path.isAbsolute(exe))throw new Error('Motor PDF no configurado.');await exec(exe,args,{shell:false,windowsHide:true,timeout,maxBuffer:1024*1024,killSignal:'SIGKILL'});}
async function readOutput(file){const s=await stat(file);if(s.size>100*1024*1024)throw new Error('Resultado demasiado grande.');return readFile(file)}
async function imagePDF(bytes,ext){const doc=await PDFDocument.create(),image=ext==='.png'?await doc.embedPng(bytes):await doc.embedJpg(bytes);const landscape=image.width>image.height;const page=doc.addPage(landscape?[842,595]:[595,842]);const scale=Math.min((page.getWidth()-40)/image.width,(page.getHeight()-40)/image.height);const w=image.width*scale,h=image.height*scale;page.drawImage(image,{x:(page.getWidth()-w)/2,y:(page.getHeight()-h)/2,width:w,height:h});return Buffer.from(await doc.save());}
async function officePDF(bytes,ext,dir){
 const exe=process.env.ARY_SOFFICE_PATH;const input=path.join(dir,'entrada'+ext),profile=path.join(dir,'perfil');
 await mkdir(path.join(profile,'user'),{recursive:true});
 await writeFile(path.join(profile,'user','registrymodifications.xcu'),'<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item></oor:items>');
 await writeFile(input,bytes);
 await run(exe,['-env:UserInstallation='+pathToFileURL(profile).href,'--headless','--nologo','--nodefault','--norestore','--convert-to','pdf','--outdir',dir,input]);
 return readOutput(path.join(dir,'entrada.pdf'));
}
async function compress(bytes,dir){
 if(bytes.length<=TARGET)return bytes;
 const gs=process.env.ARY_GHOSTSCRIPT_PATH;if(!gs)throw new Error('Configura Ghostscript para comprimir archivos mayores a 2 MB.');
 const pages=(await checkedPDF(bytes)).getPageCount();
 const input=path.join(dir,'original.pdf');await writeFile(input,bytes);let best=bytes;const deadline=Date.now()+100000;
 for(const dpi of [150,120,96,72,55,40]){
  if(Date.now()>=deadline)break;const output=path.join(dir,'opt-'+dpi+'.pdf');
  try{await run(gs,['-dSAFER','-dBATCH','-dNOPAUSE','-q','-sDEVICE=pdfwrite','-dCompatibilityLevel=1.4','-dDetectDuplicateImages=true','-dCompressFonts=true','-dDownsampleColorImages=true','-dDownsampleGrayImages=true','-dDownsampleMonoImages=true','-dColorImageDownsampleType=/Bicubic','-dGrayImageDownsampleType=/Bicubic','-dColorImageResolution='+dpi,'-dGrayImageResolution='+dpi,'-dMonoImageResolution='+Math.max(72,dpi),'-dAutoFilterColorImages=false','-dColorImageFilter=/DCTEncode','-dAutoFilterGrayImages=false','-dGrayImageFilter=/DCTEncode','-sOutputFile='+output,'-f',input],Math.min(25000,Math.max(1000,deadline-Date.now())));const candidate=await readOutput(output);if((await checkedPDF(candidate)).getPageCount()!==pages)continue;best=selectBetter(best,candidate);if(best.length<=TARGET)break;}catch(e){console.error('Optimización '+dpi+':',e.message.slice(0,120));}
 }
 return best;
}
export async function processPDF(file,mode){
 if(busy)throw new Error('Hay otro documento en proceso. Intenta de nuevo.');
 if(!file||typeof file.arrayBuffer!=='function'||!file.size||file.size>INPUT_MAX)throw new Error('Archivo requerido (máximo 25 MiB).');
 const ext=path.extname(file.name).toLowerCase();if(!supported(file.name)||!['convertir','comprimir','ambos'].includes(mode))throw new Error('Formato u operación no soportados.');
 if(mode==='comprimir'&&ext!=='.pdf')throw new Error('Para comprimir selecciona un PDF.');
 busy=true;let dir;
 try{dir=await mkdtemp(path.join(tmpdir(),'ary-pdf-'));const input=Buffer.from(await file.arrayBuffer());let result=ext==='.pdf'?input:['.png','.jpg','.jpeg'].includes(ext)?await imagePDF(input,ext):await officePDF(input,ext,dir);await checkedPDF(result);if(mode!=='convertir')result=await compress(result,dir);await checkedPDF(result);return {bytes:result,inputBytes:input.length,goal:mode==='convertir'?null:result.length<=TARGET};}
 finally{busy=false;if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
