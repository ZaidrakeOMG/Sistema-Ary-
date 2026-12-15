import http from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile),script=fileURLToPath(new URL('./scanner-wia.ps1',import.meta.url));
if(process.platform!=='win32')throw Error('El agente Canon requiere Windows.');
let origin;
try{const u=new URL(process.env.ARY_SCANNER_ORIGIN||'');if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error();origin=u.origin;}catch{throw Error('Indica el origen exacto de Sistema ARY, incluido puerto si aplica.');}
const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMFILES|PROGRAMDATA)$/i.test(k)));
let busy=false;
const json=(r,status,data)=>{r.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});r.end(JSON.stringify(data));};
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.headers.host!=='127.0.0.1:8791'||req.headers.origin!==origin)return json(res,403,{error:'Origen no autorizado.'});
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
 const p=req.url;if(!['/status','/scan'].includes(p))return json(res,404,{error:'Ruta no disponible.'});
 if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','X-ARY-Scanner');res.setHeader('Access-Control-Allow-Private-Network','true');res.writeHead(204);return res.end();}
 if(req.headers['x-ary-scanner']!=='1'||!(p==='/status'&&req.method==='GET'||p==='/scan'&&req.method==='POST'))return json(res,403,{error:'Solicitud inválida.'});
 if(busy)return json(res,409,{error:'El Canon está ocupado.'});busy=true;let dir;
 try{const args=['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',script,'-Mode',p==='/status'?'status':'scan'];let target;
 if(p==='/scan'){dir=await fs.mkdtemp(path.join(os.tmpdir(),'ary-canon-'));target=path.join(dir,'scan.png');args.push('-OutputPath',target);}
 const r=await run(powershell,args,{env,windowsHide:true,timeout:120000,maxBuffer:65536});
 if(p==='/status')return json(res,200,JSON.parse(r.stdout.replace(/^\uFEFF/,'')));
 const bytes=await fs.readFile(target);if(bytes.length>25*1024*1024||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Imagen inválida');
 res.writeHead(200,{'Content-Type':'image/png','Content-Length':bytes.length});res.end(bytes);
 }catch(e){console.error('Canon:',String(e.stderr||e.message).slice(0,700));json(res,503,{error:'No se pudo acceder al Canon por WIA. Revisa USB, servicio WIA y cierra IJ Scan Utility. Consulta la consola del agente.'});}
 finally{busy=false;if(dir)await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
});
server.listen(8791,'127.0.0.1',()=>console.log('Agente Canon ARY activo. Origen autorizado: '+origin+' (solo esta PC).'));
