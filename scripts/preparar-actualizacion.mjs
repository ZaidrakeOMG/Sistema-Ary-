import {access,mkdir,writeFile} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {normalizeMeeting,loadMeeting} from '../src/lib/meetings.mjs';
import {loadLocalTls} from './local-tls.mjs';
import {tlsPlan} from './update-plan.mjs';
const dir=path.resolve('.ary-local');
const exists=async p=>{try{await access(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}};
const run=(cmd,args)=>{const r=spawnSync(cmd,args,{stdio:'inherit',windowsHide:true});if(r.error||r.status!==0)throw Error('No se completo '+cmd+'. Revisa el mensaje anterior.')};
try{
 const tls=await loadLocalTls();
 if(tls)console.log('HTTPS existente conservado: '+tls.origin);
 else{
  const ips=['127.0.0.1',...Object.values(networkInterfaces()).flat().filter(x=>x?.family==='IPv4').map(x=>x.address)];
  const plan=tlsPlan(process.env,ips);
  if(plan.kind==='existing')console.log('HTTPS corporativo/proxy existente conservado.');
  else {
   const args=['-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/configurar-https.ps1'];
   if(plan.kind==='generate')args.push('-Nombre',plan.host,'-Enlace',plan.bind,'-Puerto',String(plan.port),'-Automatico');
   else console.log(plan.reason+' El asistente solicitara los datos una sola vez.');
   run('powershell.exe',args);
   if(!await loadLocalTls())throw Error('No se activo HTTPS.');
  }
 }
 await mkdir(dir,{recursive:true,mode:0o700});
  if(process.platform==='win32')run('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';$p=Join-Path (Get-Location) '.ary-local';$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;& icacls.exe $p '/inheritance:r' '/grant:r' ('*'+$sid+':(OI)(CI)F') '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null;if($LASTEXITCODE -ne 0){exit 1}"]);
 if(await exists(path.join(dir,'meeting.json'))){
  if(!await loadMeeting())throw Error('La sala existente no es valida. Usa scripts/mantenimiento/CONFIGURAR_REUNION_ARY.bat para corregirla.');
  console.log('Sala Meet existente conservada.');
 }else if(process.env.ARY_MEETING_BOOTSTRAP){
  const raw=JSON.parse(Buffer.from(process.env.ARY_MEETING_BOOTSTRAP,'base64').toString('utf8'));
  const data=normalizeMeeting(raw);
  if(!data||Object.keys(raw).some(k=>raw[k]!==data[k]))throw Error('La configuracion privada de la reunion no es valida.');
  await mkdir(dir,{recursive:true,mode:0o700});
  // Windows mode bits are not ACLs. Restrict this directory even with existing corporate TLS.

  await writeFile(path.join(dir,'meeting.json'),JSON.stringify(data,null,2),{mode:0o600,flag:'wx'});
  console.log('Sala privada configurada.');
 }else{
  console.log('Configura la sala una sola vez (no se publica en Git).');
  run(process.execPath,['scripts/configurar-reunion.mjs']);
 }
 console.log('Configuracion terminada. Se conservan .env y bases de datos.');
}catch(e){console.error(e.message);process.exitCode=1}
