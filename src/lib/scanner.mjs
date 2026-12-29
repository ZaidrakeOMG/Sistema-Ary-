import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {PDFDocument} from 'pdf-lib';
import sql from 'mssql';
import sharp from 'sharp';
import {analyzePage,documentImage,documentLabel} from './scanner-ocr.mjs';
import {db} from './auth.mjs';
import {ensureScannerSchema} from './scanner-schema.mjs';
import {polarisConfig} from './flotillas.mjs';
import {scannerStations,scannerStationCatalog,stationKey,matchesStation,allowedScannerStations} from './scanner-stations.mjs';
const exec=promisify(execFile), toolEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|TEMP|TMP|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMFILES|PROGRAMDATA|TESSDATA_PREFIX|LANG|LC_ALL)$/i.test(k))), max=25*1024*1024, hash=b=>createHash('sha256').update(b).digest('hex');
export const types=['ARY Vales','Vales prepagados','Flotillas'];
// Keep the original database/storage key for existing documents and duplicate detection.
export const typeLabel=type=>type==='ARY Vales'?'Ary Vales Credito':type;
const clean=(v,n=150)=>String(v??'').trim().slice(0,n);
export const error=(status,message)=>Object.assign(Error(message),{status});
export function validDate(v){return /^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
export function archiveDate(value,fallback=scanDay()){const d=String(value??fallback).trim();if(!validDate(d)||d.slice(0,4)==='0000')throw error(400,'Selecciona una fecha de archivo válida.');return d;}
export function fields(q){const type=clean(q.type),kind=clean(q.kind),date=clean(q.date);if(!types.includes(type)||!['Ticket','Vale'].includes(kind))throw error(400,'Tipo de documento inválido.');if(date&&!validDate(date))throw error(400,'Fecha inválida.');return {type,kind,date,folio:clean(q.folio,100),client:clean(q.client),station:clean(q.station,100)};}
const within=(a,b)=>{const r=path.relative(a,b);return r===''||(!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r));};
function root(){const cwd=process.cwd(),r=path.resolve(process.env.ARY_SCANNER_DIR||path.join(cwd,'data','scanner'));if(within(r,cwd)||['public','dist','src','legacy','services','.git'].some(p=>within(path.join(cwd,p),r)))throw error(503,'Configura una carpeta privada para Scanner.');return r;}
export function segment(v){v=clean(v);return (v.normalize('NFKC').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/^\.+|[. ]+$/g,'').slice(0,36)||'Sin identificar')+'_'+hash(v).slice(0,10);}
export function clientFolderPath(type,number,name){
 if(!types.includes(type))throw error(400,'Tipo de carpeta inválido.');
 return ['documentos',segment(type),segment(number?String(number)+' '+name:name||'Sin identificar')].join('/');
}
export function imagePath(r){return [clientFolderPath(r.type,r.clientNo,r.client),segment(r.station||'Sin estación'),(r.scanDate||r.date)?.slice(0,4)||'Sin año',(r.scanDate||r.date)?.slice(0,7)||'Sin mes',r.scanDate||r.date||'Sin fecha',segment(r.folio||'Sin folio'),r.id+'.'+r.ext].join('/');}
function file(p){const a=root(),b=path.resolve(a,p);if(!within(a,b)||a===b)throw error(500,'Ruta inválida.');return b;}
async function put(p,bytes){const f=file(p);await fs.mkdir(path.dirname(f),{recursive:true});try{await fs.writeFile(f,bytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST'||hash(await fs.readFile(f))!==hash(bytes))throw e;}}
async function pool(){
 try{return await ensureScannerSchema(await db());}
 catch(e){
  console.error('Scanner SQL:',e.code||e.name,e.number||'',e.message);
  if(e.status)throw e;
  throw error(503,'No se pudo preparar ScannerDocumentos en ARY_SISTEMA. Revisa conexión y permisos CREATE TABLE/ALTER del usuario SQL. Los escaneos pendientes se conservan.');
 }
}
const columns="CONVERT(varchar(36),Id) AS [id],Tipo AS [type],Documento AS [kind],Folio AS [folio],Cliente AS [client],NoCliente AS [clientNo],CONVERT(varchar(36),GrupoId) AS [groupId],CONVERT(varchar(36),CapturaId) AS [captureId],Estacion AS [station],CONVERT(varchar(10),FechaVenta,23) AS [date],Estado AS [status],Importe AS [amount],RutaImagen AS [file],RutaOriginal AS [original],Huella AS [sha],NombreOriginal AS [name],Pagina AS [page],Extension AS [ext],TextoOCR AS [ocr],Aviso AS [warning],UsuarioId AS [userId],CONVERT(varchar(10),FechaArchivo,23) AS [archiveDate],CreadoUtc AS [createdAt],ModificadoUtc AS [updatedAt],ModificadoPor AS [updatedBy],Historial AS [history]";

export function scannerStageError(stage,e){
 if(e?.status)return e;
 const code=String(e?.code||'').toUpperCase(),number=Number(e?.number);
 const detail=(/^[A-Z0-9_]{1,30}$/.test(code)?code:'')+(Number.isSafeInteger(number)&&number>0?' SQL '+number:'');
 console.error('Scanner etapa:',stage,'codigo:',detail||e?.name||'Error','mensaje:',e?.message||'');
 return error(500,'No se pudo guardar en la etapa: '+stage+(detail?' ('+detail.trim()+')':'')+'. Consulta la consola del servidor.');
}
async function scannerStage(stage,fn){try{return await fn();}catch(e){throw scannerStageError(stage,e);}}
export async function diagnoseScanner(){
 const p=await pool();
 await p.request().query('SELECT TOP (0) '+columns+' FROM dbo.ScannerDocumentos');
 const perms=(await p.request().query("SELECT HAS_PERMS_BY_NAME(N'dbo.ScannerDocumentos',N'OBJECT',N'SELECT') AS [lectura], HAS_PERMS_BY_NAME(N'dbo.ScannerDocumentos',N'OBJECT',N'INSERT') AS [insercion]")).recordset[0];
 if(!perms?.lectura||!perms?.insercion)throw error(503,'La cuenta SQL requiere SELECT e INSERT en ScannerDocumentos.');
 const probe=file('temporales/diagnostico-'+randomUUID()+'.tmp');
 await fs.mkdir(path.dirname(probe),{recursive:true});
 try{await fs.writeFile(probe,'ARY Scanner',{flag:'wx'});if(await fs.readFile(probe,'utf8')!=='ARY Scanner')throw Error('No se pudo verificar el archivo');}
 finally{await fs.unlink(probe).catch(()=>{});}
 return {base:'ARY_SISTEMA',tabla:'dbo.ScannerDocumentos',consulta:'OK',lectura:'OK',insercion:'Permiso confirmado',almacenamiento:'Escritura y lectura OK'};
}

function hydrate(r){if(!r)return null;return {...r,date:r.date||'',scanDate:r.archiveDate||scanDay(new Date(r.createdAt)),history:JSON.parse(r.history||'[]')};}
const visible=({file,original,sha,...r})=>r;
export async function list(){const p=await pool(),r=await p.request().query('SELECT TOP (2000) '+columns+' FROM dbo.ScannerDocumentos ORDER BY CreadoUtc DESC,Id DESC');return r.recordset.map(hydrate).map(visible);}
const uuid=v=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);

export function groupIdentity(q){if(!uuid(q.groupId)||!uuid(q.captureId))throw error(400,'Grupo de escaneo inválido. Actualiza la página.');return {groupId:q.groupId.toLowerCase(),captureId:q.captureId.toLowerCase()};}
export function checkGroup(rows,input,client,user,ids,multiple=false){
 if(rows.some(r=>r.userId!==user.id||r.clientNo!==client.number||r.type!==input.type))throw error(409,'El grupo pertenece a otra captura. Inicia un grupo nuevo.');
 if(!multiple&&rows.some(r=>r.captureId===ids.captureId&&r.kind!==input.kind))throw error(409,'El tipo de documento de esta captura ya fue registrado.');
 const ticket=rows.find(r=>r.kind==='Ticket')||(multiple?rows[0]:null);
 if(ticket&&input.station&&stationKey(ticket.station)!==input.station)throw error(409,'El ticket del grupo pertenece a otra estación.');
 if(!multiple&&input.kind==='Vale'&&!ticket)throw error(409,'Guarda primero el ticket del grupo.');
 if(!multiple&&input.kind==='Ticket'&&ticket&&ticket.captureId!==ids.captureId)throw error(409,'Este grupo ya tiene un ticket. Inicia otro grupo.');
 return ticket||null;
}
export function groupedImagePath(r,anchor){
 if(anchor)return anchor.file.split('/').slice(0,-1).join('/')+'/'+r.id+'.'+r.ext;
 const parts=imagePath(r).split('/');parts[parts.length-2]='Grupo_'+r.groupId;return parts.join('/');
}

async function read(p,id){if(!uuid(id))throw error(404,'Documento no encontrado.');const q=await p.request().input('id',sql.UniqueIdentifier,id).query('SELECT '+columns+' FROM dbo.ScannerDocumentos WHERE Id=@id');const r=hydrate(q.recordset[0]);if(!r)throw error(404,'Documento no encontrado.');return r;}
function bind(req,r){return req.input('id',sql.UniqueIdentifier,r.id).input('type',sql.NVarChar(30),r.type).input('kind',sql.NVarChar(10),r.kind).input('folio',sql.NVarChar(100),r.folio).input('client',sql.NVarChar(150),r.client).input('station',sql.NVarChar(100),r.station).input('date',sql.Date,r.date?new Date(r.date+'T00:00:00Z'):null).input('status',sql.NVarChar(15),r.status).input('amount',sql.Decimal(18,2),r.amount).input('file',sql.NVarChar(600),r.file).input('warning',sql.NVarChar(400),r.warning);}
async function insert(p,r){await bind(p.request(),r).input('original',sql.NVarChar(600),r.original).input('sha',sql.Char(64),r.sha).input('name',sql.NVarChar(180),r.name).input('page',sql.Int,r.page).input('ext',sql.VarChar(3),r.ext).input('ocr',sql.NVarChar(sql.MAX),r.ocr).input('user',sql.Int,r.userId).input('clientNo',sql.Int,r.clientNo??null).input('group',sql.UniqueIdentifier,r.groupId).input('capture',sql.UniqueIdentifier,r.captureId).input('archiveDate',sql.Date,new Date(r.scanDate+'T00:00:00Z')).query('INSERT dbo.ScannerDocumentos(Id,Tipo,Documento,Folio,Cliente,NoCliente,GrupoId,CapturaId,Estacion,FechaVenta,Estado,Importe,RutaImagen,RutaOriginal,Huella,NombreOriginal,Pagina,Extension,TextoOCR,Aviso,UsuarioId,FechaArchivo) VALUES(@id,@type,@kind,@folio,@client,@clientNo,@group,@capture,@station,@date,@status,@amount,@file,@original,@sha,@name,@page,@ext,@ocr,@warning,@user,@archiveDate)');}

let polaris;

const clientSQL='SELECT TOP (2) NoCliente, NombreCompleto FROM [Polaris].[dbo].[Clientes] WHERE NoCliente=@cliente';
export function clientNumber(v){const s=String(v??'').trim();if(!/^\d{1,10}$/.test(s)||Number(s)<1||Number(s)>2147483647)throw error(400,'Escribe un número de cliente válido.');return Number(s);}
async function polarisPool(){if(!polaris)polaris=new sql.ConnectionPool(polarisConfig()).connect().catch(e=>{polaris=undefined;throw e;});return polaris;}
const catalogSQL="SELECT NoCliente, MAX(CONVERT(nvarchar(150),NombreCompleto)) AS NombreCompleto FROM [Polaris].[dbo].[Clientes] WHERE NoCliente>0 GROUP BY NoCliente ORDER BY NoCliente";
async function windowsClient(no,catalog=false){
 const c=polarisConfig(),exe=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 const script=String.raw`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$cs=New-Object System.Data.SqlClient.SqlConnectionStringBuilder
$cs['Data Source']="tcp:$env:POLARIS_HOST,$env:POLARIS_PORT"
$cs['Initial Catalog']='Polaris'
$cs['User ID']=$env:POLARIS_USER
$cs['Password']=$env:POLARIS_PASSWORD
$cs['Encrypt']=$true
$cs['TrustServerCertificate']=($env:POLARIS_TRUST_CERT -eq 'true')
$cs['Connect Timeout']=10
$conn=New-Object System.Data.SqlClient.SqlConnection
$conn.ConnectionString=$cs.ConnectionString
try {
 $conn.Open()
 $cmd=$conn.CreateCommand()
 $cmd.CommandTimeout=if($env:ARY_CLIENT_CATALOG -eq '1'){45}else{15}
 if($env:ARY_CLIENT_CATALOG -eq '1'){
  $cmd.CommandText='SELECT NoCliente, MAX(CONVERT(nvarchar(150),NombreCompleto)) AS NombreCompleto FROM [Polaris].[dbo].[Clientes] WHERE NoCliente>0 GROUP BY NoCliente ORDER BY NoCliente'
 }else{
  $cmd.CommandText='SELECT TOP (2) NoCliente, NombreCompleto FROM [Polaris].[dbo].[Clientes] WHERE NoCliente=@cliente'
  $null=$cmd.Parameters.Add('@cliente',[System.Data.SqlDbType]::Int)
  $cmd.Parameters['@cliente'].Value=[int]$env:ARY_CLIENT_NO
 }
 $reader=$cmd.ExecuteReader()
 try{
  $rows=New-Object 'System.Collections.Generic.List[object]'
  while($reader.Read()){ $rows.Add(@{NoCliente=[int]$reader['NoCliente'];NombreCompleto=[string]$reader['NombreCompleto']}) }
  ConvertTo-Json -InputObject ($rows.ToArray()) -Compress
 }finally{$reader.Dispose();$cmd.Dispose()}
}finally{$conn.Dispose()}
`;
 const env={...toolEnv(),POLARIS_HOST:c.server,POLARIS_PORT:String(c.port),POLARIS_USER:c.user,POLARIS_PASSWORD:c.password,POLARIS_TRUST_CERT:String(c.options.trustServerCertificate),ARY_CLIENT_NO:String(no),ARY_CLIENT_CATALOG:catalog?'1':'0'};
 const r=await exec(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env,windowsHide:true,timeout:catalog?60000:35000,maxBuffer:catalog?32*1024*1024:65536});
 return JSON.parse(r.stdout.replace(/^\uFEFF/,''));
}
export async function findClient(value){
 const no=clientNumber(value);let rows;
 try{rows=process.platform==='win32'?await windowsClient(no):(await (await polarisPool()).request().input('cliente',sql.Int,no).query(clientSQL)).recordset;}
 catch{throw error(503,'No se pudo consultar el cliente en Polaris. Revisa la conexión existente.');}
 if(!Array.isArray(rows)||rows.length!==1||!clean(rows[0].NombreCompleto))throw error(404,'No se encontró un cliente único con ese número.');
 return {number:no,name:clean(rows[0].NombreCompleto)};
}
export function scanDay(value=new Date()){const f=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Monterrey',year:'numeric',month:'2-digit',day:'2-digit'});const p=Object.fromEntries(f.formatToParts(value).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
export function detectStation(text){return clean(String(text).match(/\b(?:estaci[oó]n|no\.?\s*es)\s*[:#.-]?\s*(\d{3,10})\b/i)?.[1]||String(text).match(/\bARY\s*(VI|IV|III|II|V|I|[1-6])\b/i)?.[0]||'',100);}

async function lookup(folio,station){const query=process.env.ARY_SCANNER_POLARIS_QUERY;if(!query)return null;
 if(!/^\s*SELECT\b/i.test(query)||!query.includes('@folio')||!query.includes('@estacion')||/[;]/.test(query))throw Error('Consulta no configurada correctamente');
 if(!polaris)polaris=new sql.ConnectionPool(polarisConfig()).connect().catch(e=>{polaris=undefined;throw e;});
 const p=await polaris,q=await p.request().input('folio',sql.NVarChar(100),folio).input('estacion',sql.NVarChar(100),station).query(query);
 return q.recordset.length===1?q.recordset[0]:null;
}
async function validate(r,selectedStation=null){r.status='Pendiente';r.amount=null;let msg='';
 if(!r.folio||!r.station)msg='Falta folio o estación.';
 else if(!process.env.ARY_SCANNER_POLARIS_QUERY)msg='Falta configurar consulta de ventas Polaris.';
 else try{const a=await lookup(r.folio,selectedStation?.noEs!=null?String(selectedStation.noEs):r.station),date=a?.fecha instanceof Date?a.fecha.toISOString().slice(0,10):clean(a?.fecha).slice(0,10);
 if(a&&clean(a.folio,100)===r.folio&&(selectedStation?matchesStation(a.estacion,selectedStation):clean(a.estacion,100).toLowerCase()===r.station.toLowerCase())&&clean(a.cliente)&&validDate(date)&&(!r.clientNo||clean(a.cliente).toLocaleLowerCase('es-MX')===r.client.toLocaleLowerCase('es-MX'))){Object.assign(r,{client:clean(a.cliente),station:selectedStation?selectedStation.key:clean(a.estacion,100),date,status:'Validado',amount:a.importe==null?null:Number(a.importe)});}else msg='Sin coincidencia única en Polaris.';}catch{msg='No se pudo consultar Polaris.';}
 r.warning=clean((r.ocrWarning||'')+msg,400);
}
let busy=false;
async function exclusive(f){if(busy)throw error(429,'Hay otro escaneo en proceso. Reintenta.');busy=true;try{return await f();}finally{busy=false;}}
async function body(req){const length=req.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw error(413,'Máximo 25 MB por archivo.');if(!req.body)throw error(400,'Archivo vacío.');const reader=req.body.getReader();let size=0,parts=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw error(413,'Máximo 25 MB por archivo.');parts.push(Buffer.from(value));}return Buffer.concat(parts);}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}

export function parseScanCrop(raw){
 if(raw==null||raw==='')return null;
 let v;try{v=JSON.parse(raw);}catch{throw error(400,'Recorte inválido.');}
 if(!Array.isArray(v)||v.length!==4||v.some(n=>!Number.isSafeInteger(n)||n<0||n>100000)||v[2]<8||v[3]<8)throw error(400,'Recorte inválido.');
 return {left:v[0],top:v[1],width:v[2],height:v[3]};
}
export async function croppedScan(bytes,crop){
 if(!crop)return bytes;
 try{
  const img=sharp(bytes,{limitInputPixels:50_000_000,failOn:'error'}),meta=await img.metadata();
  const rotated=[5,6,7,8].includes(meta.orientation),width=rotated?meta.height:meta.width,height=rotated?meta.width:meta.height;
  if(crop.left+crop.width>width||crop.top+crop.height>height)throw error(400,'El recorte queda fuera de la imagen.');
  const out=await img.rotate().extract(crop).png().toBuffer();
  if(out.length>max)throw error(413,'El recorte supera 25 MiB.');
  return out;
 }catch(e){if(e.status)throw e;throw error(422,'No se pudo recortar la imagen. Revisa el comprobante.');}
}

function scanExt(b){return b.subarray(0,5).toString()==='%PDF-'?'pdf':b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':b[0]===255&&b[1]===216&&b[2]===255?'jpg':'';}
async function withScanPages(b,q,fn){
 const ext=scanExt(b);if(!ext)throw error(400,'Solo PDF, PNG o JPG.');
 const crop=parseScanCrop(q.crop);if(crop&&ext==='pdf')throw error(400,'El recorte se aplica a imágenes, no a PDF.');
 const batch=randomUUID(),work=file('temporales/'+batch),original='originales/'+batch+'.'+ext;
 await scannerStage('carpeta temporal',()=>fs.mkdir(work,{recursive:true}));const source=path.join(work,'original.'+ext);
 try{await scannerStage('escritura de captura temporal',()=>fs.writeFile(source,b));let pages=[source];
  if(ext==='pdf'){const doc=await PDFDocument.load(b).catch(()=>{throw error(400,'PDF inválido o protegido.');});const count=doc.getPageCount();if(count<1||count>50)throw error(400,'PDF de 1 a 50 páginas.');
   if(doc.getPages().some(pg=>{const {width,height}=pg.getSize();return width>1200||height>1200||width<1||height<1;}))throw error(400,'Tamaño de página PDF no admitido.');
   const gs=process.env.ARY_GHOSTSCRIPT_PATH;if(!gs||!path.isAbsolute(gs))throw error(503,'Configura Ghostscript en ARY_GHOSTSCRIPT_PATH.');
   try{await exec(gs,['-dSAFER','-dBATCH','-dNOPAUSE','-sDEVICE=pnggray','-r300','-sOutputFile='+path.join(work,'pagina-%03d.png'),source],{timeout:180000,maxBuffer:1024*1024,windowsHide:true,env:toolEnv()});}catch{throw error(422,'No se pudo convertir el PDF con Ghostscript.');}
   pages=(await fs.readdir(work)).filter(n=>/^pagina-\d+\.png$/.test(n)).sort().map(n=>path.join(work,n));if(pages.length!==count)throw error(422,'Conversión PDF incompleta.');
  }
  return await fn({pages,crop,work,ext,original});
 }finally{await fs.rm(work,{recursive:true,force:true}).catch(()=>{});}
}
function checkStation(q,user){
 const station=String(q.station??'').trim();
 if(!scannerStations.includes(station))throw error(400,'Selecciona una estación antes de guardar.');
 if(!allowedScannerStations(user).includes(station))throw error(403,'No tienes permiso para escanear en esta estación.');
 return station;
}
const OCR_TTL=30*60*1000,MAX_ANALYSIS=24,MAX_DOCUMENTS=100;
const previews=new Map();
const analysisKey=(b,q,user)=>hash(b)+':'+user.id+':'+q.station+':'+q.type+':'+q.kind+':'+(q.crop||'');
function prunePreviews(){const now=Date.now();for(const [id,p] of previews)if(now-p.created>OCR_TTL)previews.delete(id);while(previews.size>=MAX_ANALYSIS)previews.delete(previews.keys().next().value);}
export async function analyzeScan(req,q,user){return exclusive(async()=>{
 checkStation(q,user);const input=fields({type:q.type,kind:q.kind,station:q.station}),b=await body(req);
 const key=analysisKey(b,q,user);prunePreviews();
 const prior=[...previews.entries()].find(([,p])=>p.key===key);if(prior)return publicAnalysis(prior[0],prior[1]);
 const docs=await withScanPages(b,q,async({pages,crop,work})=>{
  const out=[];for(let i=0;i<pages.length;i++){
   const f=pages[i],raw=await fs.readFile(f);if(raw.length>max)throw error(413,'Imagen generada demasiado grande.');
   const bytes=await croppedScan(raw,crop),result=await analyzePage(bytes,work,i,input.type,input.kind);
   for(const doc of result)out.push({...doc,page:i+1,source:out.length});
   if(out.length>MAX_DOCUMENTS)throw error(413,'Se detectaron más de 100 comprobantes. Divide el escaneo.');
  }return out;
 });
 const id=randomUUID(),p={key,created:Date.now(),docs};previews.set(id,p);return publicAnalysis(id,p);
 });}
function publicAnalysis(id,p){return {analysisId:id,documents:p.docs.map(({source,page,folio,kind,warning,rect})=>({source,page,folio,kind,warning,rect}))};}
export function parseManifest(raw,docs){
 let values;try{values=JSON.parse(decodeURIComponent(raw||''));}catch{throw error(400,'Revisa los folios detectados antes de guardar.');}
 if(!Array.isArray(values)||!values.length||values.length>MAX_DOCUMENTS)throw error(400,'Selecciona de 1 a 100 comprobantes.');
 const seen=new Set(),out=[];
 for(const v of values){
  if(!Number.isInteger(v?.source)||!docs[v.source]||!['Ticket','Vale'].includes(v.kind)||typeof v.folio!=='string')throw error(400,'Comprobante inválido. Vuelve a analizar.');
  const folio=v.folio.trim();if(!folio||folio.length>100||/[\x00-\x1f]/.test(folio))throw error(400,'Completa los folios antes de guardar.');
  const key=v.kind+':'+folio.toUpperCase();if(seen.has(key))throw error(400,'Hay folios repetidos del mismo tipo. Revisa el escaneo.');seen.add(key);
  const source=docs[v.source],manual=folio!==source.folio||v.kind!==source.kind;out.push({...source,folio,kind:v.kind,warning:[source.warning,manual?'Folio o tipo confirmado manualmente.':''].filter(Boolean).join(' ')});
 }return out;
}
export async function upload(req,q,user){return exclusive(async()=>{
 const station=checkStation(q,user);
 const p=await pool(),ids=groupIdentity(q),client=await findClient(q.clientNo),input=fields({type:q.type,kind:q.kind,client:client.name,station});
 const selectedStation=(await scannerStationCatalog()).stations.find(s=>s.key===station);
 const groupRows=await scannerStage('consulta del grupo en SQL',async()=> (await p.request().input('group',sql.UniqueIdentifier,ids.groupId).query('SELECT '+columns+' FROM dbo.ScannerDocumentos WHERE GrupoId=@group ORDER BY Pagina,CreadoUtc')).recordset.map(hydrate));
 let anchor=checkGroup(groupRows,input,client,user,ids,true);
 const filingDate=archiveDate(q.archiveDate,anchor?.scanDate||scanDay());
 if(anchor&&anchor.scanDate!==filingDate)throw error(409,'La fecha del grupo debe coincidir con la del ticket.');
 const b=await body(req),preview=previews.get(req.headers.get('x-ary-analysis'));
 if(!preview||preview.key!==analysisKey(b,q,user)||Date.now()-preview.created>OCR_TTL)throw error(409,'Análisis vencido o modificado. Vuelve a analizar antes de guardar.');
 const docs=parseManifest(req.headers.get('x-ary-documents'),preview.docs);
 return withScanPages(b,q,async({pages,crop,ext,original})=>{
 const prepared=[],seen=new Set(),saved=[];let added=0,duplicates=0;
 const pageCounts=new Map(),regionCounts=new Map();for(const d of docs){pageCounts.set(d.page,(pageCounts.get(d.page)||0)+1);const region=d.page+'|'+JSON.stringify(d.rect);regionCounts.set(region,(regionCounts.get(region)||0)+1);}
 for(const [i,d] of docs.entries()){
  const f=pages[d.page-1];if(!f)throw error(400,'Página inválida. Vuelve a analizar.');
  const raw=await fs.readFile(f);if(raw.length>max)throw error(413,'Imagen generada demasiado grande.');
  const bytes=await documentImage(await croppedScan(raw,crop),d.rect);
  if(bytes.length>max)throw error(413,'El recorte supera 25 MiB.');
  // Preserve legacy duplicate protection for single documents. Multiple folios on the
  // same original page have independent stable fingerprints, even if they share the image.
  const pageSha=hash(raw),region=JSON.stringify(d.rect),shared=regionCounts.get(d.page+'|'+region)>1,sha=pageCounts.get(d.page)===1&&!d.rect?pageSha:hash(Buffer.from(pageSha+'|'+region+(shared?'|'+d.kind+'|'+d.folio.toUpperCase():'')));
  if(seen.has(sha))throw error(400,'Comprobante repetido en la selección.');seen.add(sha);
  const check=await scannerStage('verificación de duplicados en SQL',()=>p.request().input('type',sql.NVarChar(30),input.type).input('kind',sql.NVarChar(10),d.kind).input('sha',sql.Char(64),sha).query('SELECT TOP 1 CONVERT(varchar(36),GrupoId) AS [groupId],CONVERT(varchar(36),CapturaId) AS [captureId] FROM dbo.ScannerDocumentos WHERE Tipo=@type AND Documento=@kind AND Huella=@sha'));
  if(check.recordset.length){const prev=check.recordset[0];if(prev.groupId?.toLowerCase()===ids.groupId&&prev.captureId?.toLowerCase()===ids.captureId){duplicates++;saved.push({folio:d.folio,kind:d.kind,label:documentLabel(input.type,d.kind)});continue;}throw error(409,'Este comprobante ya está registrado en otra captura. No se puede asociar automáticamente.');}
  prepared.push({d,i,sha,bytes});
 }
 for(const {d,i,sha,bytes} of prepared){
  const r={...input,kind:d.kind,folio:d.folio,ocr:d.ocr||'',ocrWarning:d.warning?d.warning+' ':'',...ids,id:randomUUID(),sha,ext:ext==='pdf'||crop||d.rect?'png':ext,original,name:clean(q.name,180),page:i+1,userId:user.id,clientNo:client.number,scanDate:filingDate};r.station=station;
  const detected=detectStation(r.ocr);if(detected&&((stationKey(detected)&&stationKey(detected)!==station)||(selectedStation?.noEs!=null&&/^\d+$/.test(detected)&&Number(detected)!==selectedStation.noEs)))r.ocrWarning+='Estación OCR distinta a la seleccionada; revisar. ';
  await validate(r,selectedStation);r.file=groupedImagePath(r,anchor);
  if(!added)await scannerStage('guardar archivo original',()=>put(original,b));await scannerStage('guardar imagen del comprobante',()=>put(r.file,bytes));await scannerStage('insertar registro en SQL',()=>insert(p,r));if(!anchor)anchor=r;added++;saved.push({folio:r.folio,kind:r.kind,label:documentLabel(r.type,r.kind)});
 }
 return {added,duplicates,documents:saved};
 });
 });}
export async function edit(id,input,user){return exclusive(async()=>{const p=await pool(),old=await read(p,id),r={...old,...fields({...input,date:input.date??old.date})};if(old.clientNo){r.client=old.client;}if(old.groupId&&(r.type!==old.type||r.kind!==old.kind))throw error(400,'No se puede cambiar el tipo de un comprobante agrupado.');await validate(r);r.file=old.groupId?old.file:imagePath(r);const history=[...old.history,{at:new Date().toISOString(),by:user.id,type:old.type,kind:old.kind,folio:old.folio,client:old.client,station:old.station,date:old.date,status:old.status}];
 if(r.file!==old.file)await put(r.file,await fs.readFile(file(old.file)));
 await bind(p.request(),r).input('history',sql.NVarChar(sql.MAX),JSON.stringify(history)).input('user',sql.Int,user.id).query('UPDATE dbo.ScannerDocumentos SET Tipo=@type,Documento=@kind,Folio=@folio,Cliente=@client,Estacion=@station,FechaVenta=@date,Estado=@status,Importe=@amount,RutaImagen=@file,Aviso=@warning,Historial=@history,ModificadoPor=@user,ModificadoUtc=SYSUTCDATETIME() WHERE Id=@id');
 if(r.file!==old.file)await fs.unlink(file(old.file)).catch(()=>{});return visible(await read(p,id));});}
export async function download(id,original){const r=await read(await pool(),id);const bytes=await fs.readFile(file(original?r.original:r.file));return {bytes,type:original?'application/octet-stream':r.ext==='jpg'?'image/jpeg':'image/png',name:r.name||'documento'};}



async function documentPages(id){
 const p=await pool(),r=await read(p,id);
 if(!r.groupId)return [r];
 const result=await p.request().input('group',sql.UniqueIdentifier,r.groupId).query('SELECT TOP (1001) '+columns+" FROM dbo.ScannerDocumentos WHERE GrupoId=@group ORDER BY CASE WHEN Documento=N'Ticket' THEN 0 ELSE 1 END,CreadoUtc,Pagina,Id");
 if(result.recordset.length>1000)throw error(413,'El grupo supera las 1000 páginas permitidas.');
 return result.recordset.map(hydrate);
}
export async function groupPages(id){
 const rows=await documentPages(id);
 return {pages:rows.map(r=>({id:r.id,type:r.type,kind:r.kind,folio:r.folio,groupId:r.groupId,name:r.name,ext:r.ext,clientNo:r.clientNo,client:r.client,station:r.station,scanDate:r.scanDate}))};
}
export async function buildScannerPdf(images){
 const pdf=await PDFDocument.create();let bytesTotal=0;
 for await(const bytes of images){
  // Preserve pixel dimensions. High quality JPEG keeps large 600-dpi groups manageable.
  const jpeg=await sharp(bytes,{limitInputPixels:50_000_000}).rotate().flatten({background:'#ffffff'}).jpeg({quality:96,chromaSubsampling:'4:4:4'}).toBuffer();
  bytesTotal+=jpeg.length;if(bytesTotal>150*1024*1024)throw error(413,'El PDF supera el límite de exportación.');
  const img=await pdf.embedJpg(jpeg);
  const landscape=img.width>img.height,w=landscape?841.89:595.28,h=landscape?595.28:841.89;
  const scale=Math.min((w-24)/img.width,(h-24)/img.height),iw=img.width*scale,ih=img.height*scale;
  const page=pdf.addPage([w,h]);page.drawImage(img,{x:(w-iw)/2,y:(h-ih)/2,width:iw,height:ih});
 }
 if(!pdf.getPageCount())throw error(404,'No hay páginas para descargar.');
 return await pdf.save();
}
let pdfExports=0;
export async function downloadGroupPdf(id){
 if(pdfExports>=2)throw error(503,'Hay otras exportaciones en curso. Intenta de nuevo.');
 pdfExports++;
 try{
  const rows=await documentPages(id);
  async function* images(){for(const r of rows){const bytes=await fs.readFile(file(r.file));if(bytes.length>max)throw error(413,'Una página supera el tamaño permitido.');yield bytes;}}
  const bytes=await buildScannerPdf(images());
  return {bytes,type:'application/pdf',name:'ARY-'+(rows[0].groupId||rows[0].id)+'.pdf'};
 }finally{pdfExports--;}
}

// Consultas paginadas: no se exponen rutas del disco ni se cargan las imágenes en el listado.
const browseColumns="CONVERT(varchar(36),Id) AS [id],Tipo AS [type],Documento AS [kind],Folio AS [folio],Cliente AS [client],NoCliente AS [clientNo],CONVERT(varchar(36),GrupoId) AS [groupId],Estacion AS [station],CONVERT(varchar(10),FechaVenta,23) AS [date],Estado AS [status],Importe AS [amount],NombreOriginal AS [name],Pagina AS [page],UsuarioId AS [userId],CONVERT(varchar(10),FechaArchivo,23) AS [archiveDate],CreadoUtc AS [createdAt]";
function browseRow(r){return {...r,date:r.date||'',scanDate:r.archiveDate||scanDay(new Date(r.createdAt))};}
export function pageNumber(v){const s=String(v??'1');if(!/^\d{1,6}$/.test(s)||Number(s)<1||Number(s)>100000)throw error(400,'Página inválida.');return Number(s);}
export function logFilters(q){
 const type=clean(q.type,30),state=clean(q.state,15),from=clean(q.from,10),to=clean(q.to,10);
 if(type&&!types.includes(type)||state&&!['Pendiente','Validado'].includes(state))throw error(400,'Filtro inválido.');
 if(from&&!validDate(from)||to&&!validDate(to)||from&&to&&from>to)throw error(400,'Rango de fechas inválido.');
 return {type,state,from,to,search:clean(q.search,150),station:clean(q.station,100),page:pageNumber(q.page)};
}
// Only fixed, server-owned column expressions may enter ORDER BY.
const logSortColumns=Object.freeze({scanDate:'[sortDate]',createdAt:'[createdAt]',type:'[type]',kind:'[kind]',folio:'[folio]',clientNo:'[clientNo]',client:'[client]',station:'[station]',date:'[date]',amount:'[amount]',status:'[status]',userId:'[userId]'});
export function logSort(q={}){
 const key=String(q.sort||'scanDate'),direction=String(q.dir||'desc').toLowerCase();
 if(!Object.hasOwn(logSortColumns,key)||!['asc','desc'].includes(direction))throw error(400,'Orden de bitácora inválido.');
 return {key,direction,order:logSortColumns[key]+' '+direction.toUpperCase()+',[createdAt] DESC,[id] DESC',grouped:q.grouped!=='0'};
}

export async function queryLog(q){
 const f=logFilters(q),sort=logSort(q),p=await pool(),req=p.request(),where=[];
 if(f.type){req.input('type',sql.NVarChar(30),f.type);where.push('Tipo=@type');}
 if(f.state){req.input('state',sql.NVarChar(15),f.state);where.push('Estado=@state');}
 if(f.station){req.input('station',sql.NVarChar(100),f.station);where.push('CHARINDEX(@station,Estacion)>0');}
 if(f.search){req.input('search',sql.NVarChar(150),f.search);where.push('(CHARINDEX(@search,Cliente)>0 OR CHARINDEX(@search,Folio)>0 OR CHARINDEX(@search,CONVERT(nvarchar(12),NoCliente))>0)');}
 // Filter by the selected archive date; old documents retain their original local scan day.
 const dateExpr='COALESCE(FechaArchivo,CONVERT(date,DATEADD(hour,-6,CreadoUtc)))';
 if(f.from){req.input('from',sql.Date,new Date(f.from+'T00:00:00Z'));where.push(dateExpr+'>=@from');}
 if(f.to){req.input('to',sql.Date,new Date(f.to+'T00:00:00Z'));where.push(dateExpr+'<=@to');}
 req.input('offset',sql.Int,(f.page-1)*50);
 const clause=where.length?' WHERE '+where.join(' AND '):'';
 // Pagination is over complete captured groups, never over arbitrary slices of their members.
 // Legacy rows without GrupoId remain independent; matching customer names alone do not link tickets.
 const groupKey="CASE WHEN GrupoId IS NULL THEN 'D:'+CONVERT(varchar(36),Id) ELSE 'G:'+CONVERT(varchar(36),GrupoId) END";
 let statement;
 if(sort.grouped){
  const matched='WITH Matched AS (SELECT DISTINCT '+groupKey+' AS [groupKey] FROM dbo.ScannerDocumentos'+clause+')';
  const partition='PARTITION BY '+groupKey;
  statement=matched+' SELECT COUNT_BIG(*) AS [total] FROM Matched; '
   +matched+', Ranked AS (SELECT '+browseColumns+','+dateExpr+' AS [sortDate],'
   +'COUNT_BIG(*) OVER ('+partition+') AS [documentCount],'
   +"SUM(CASE WHEN Documento=N'Vale' THEN 1 ELSE 0 END) OVER ("+partition+") AS [valeCount],"
   +"ROW_NUMBER() OVER ("+partition+" ORDER BY CASE WHEN Documento=N'Ticket' THEN 0 ELSE 1 END,CreadoUtc,Pagina,Id) AS [groupRank] "
   +'FROM dbo.ScannerDocumentos WHERE '+groupKey+' IN (SELECT [groupKey] FROM Matched)) '
   +'SELECT * FROM Ranked WHERE [groupRank]=1 ORDER BY '+sort.order+' OFFSET @offset ROWS FETCH NEXT 50 ROWS ONLY;';
 }else{
  statement='SELECT COUNT_BIG(*) AS [total] FROM dbo.ScannerDocumentos'+clause+'; '
   +'SELECT '+browseColumns+','+dateExpr+' AS [sortDate] FROM dbo.ScannerDocumentos'+clause+' ORDER BY '+sort.order+' OFFSET @offset ROWS FETCH NEXT 50 ROWS ONLY;';
 }
 const result=await req.query(statement);
 const records=result.recordsets[1].map(r=>({...browseRow(r),documentCount:Number(r.documentCount||1),valeCount:Number(r.valeCount??(r.kind==='Vale'?1:0))}));
 const groups=sort.grouped?records.filter(r=>r.groupId&&r.documentCount>1):[];
 if(groups.length){
  const memberReq=p.request(),params=groups.map((r,i)=>{memberReq.input('g'+i,sql.UniqueIdentifier,r.groupId);return '@g'+i;});
  const members=await memberReq.query('SELECT CONVERT(varchar(36),GrupoId) groupId,Folio folio,Documento kind FROM dbo.ScannerDocumentos WHERE GrupoId IN ('+params.join(',')+') ORDER BY CreadoUtc,Pagina,Id');
  const mapped=new Map();for(const row of members.recordset){const k=row.groupId.toLowerCase();if(!mapped.has(k))mapped.set(k,[]);mapped.get(k).push({folio:row.folio,kind:row.kind});}
  for(const row of groups)row.folios=mapped.get(row.groupId.toLowerCase())||[];
 }
 return {total:Number(result.recordsets[0][0].total),page:f.page,pageSize:50,grouped:sort.grouped,records};
}

let clientCatalogCache=null,clientCatalogPending=null;
async function clientCatalog(){
 if(clientCatalogCache&&Date.now()-clientCatalogCache.at<60000)return clientCatalogCache.rows;
 if(!clientCatalogPending)clientCatalogPending=(async()=>{
  try{
   const rows=process.platform==='win32'?await windowsClient(0,true):(await (await polarisPool()).request().query(catalogSQL)).recordset;
   if(!Array.isArray(rows))throw Error('Catálogo inválido');
   clientCatalogCache={at:Date.now(),rows};return rows;
  }catch(e){console.error('Scanner catálogo Polaris:',e.code||e.name);throw error(503,'No se pudo leer el catálogo de clientes de Polaris. Revisa la conexión.');}
 })().finally(()=>{clientCatalogPending=null;});
 return clientCatalogPending;
}
export function filterScannerClients(catalog,raw,pageRaw=1){
 const query=clean(raw,150),page=pageNumber(pageRaw);
 const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX').replace(/\s+/g,' ').trim();
 const q=normalize(query),terms=q.split(' ').filter(Boolean);
 if(q.length<2)return {clients:[],total:0,page,more:false};
 const unique=new Map();
 for(const row of catalog){
  const number=Number(row.NoCliente),name=clean(row.NombreCompleto);
  if(!Number.isInteger(number)||number<1||number>2147483647||!name)continue;
  const label=normalize(number+' '+name);
  if(terms.every(term=>label.includes(term)))unique.set(number,{number,name});
 }
 const clients=[...unique.values()].sort((a,b)=>a.name.localeCompare(b.name,'es-MX',{sensitivity:'base'})||a.number-b.number);
 return {clients:clients.slice((page-1)*30,page*30),total:clients.length,page,more:clients.length>page*30};
}
export async function searchScannerClients(raw,page){
 if(clean(raw,150).length<2)return filterScannerClients([],raw,page);
 return filterScannerClients(await clientCatalog(),raw,page);
}

export function mergeClientFolders(catalog,stored){
 const entries=new Map(stored.map(r=>[r.key,{...r,count:Number(r.count)}]));
 for(const c of catalog){
  const no=Number(c.NoCliente);if(!Number.isInteger(no)||no<1||no>2147483647)continue;
  const key='I:'+no,old=entries.get(key),name=clean(c.NombreCompleto)||'Sin nombre';
  entries.set(key,{key,label:no+' · '+name,count:old?.count??0});
 }
 return [...entries.values()].sort((a,b)=>a.label.localeCompare(b.label,'es-MX',{numeric:true,sensitivity:'base'}));
}

let folderSyncPending=null,folderSyncKey='';
export function catalogDirectoryPaths(catalog){
 const paths=new Set(types.map(type=>'documentos/'+segment(type)));
 for(const c of catalog){
  const no=Number(c.NoCliente);
  if(!Number.isInteger(no)||no<1||no>2147483647)continue;
  for(const type of types)paths.add(clientFolderPath(type,no,clean(c.NombreCompleto)||'Sin nombre'));
 }
 return [...paths];
}
// Idempotent, private server-side directory creation. Never deletes or moves existing documents.
export async function syncClientDirectories(catalog){
 const paths=catalogDirectoryPaths(catalog),key=hash(root()+'\n'+paths.join('\n'));
 if(folderSyncKey===key)return;
 if(folderSyncPending){await folderSyncPending;if(folderSyncKey===key)return;return syncClientDirectories(catalog);}
 folderSyncPending=(async()=>{for(let i=0;i<paths.length;i+=24)await Promise.all(paths.slice(i,i+24).map(p=>fs.mkdir(file(p),{recursive:true})));folderSyncKey=key;})().finally(()=>{folderSyncPending=null;});
 await folderSyncPending;
}
export async function synchronizeScannerClients(){
 const catalog=await clientCatalog();
 await syncClientDirectories(catalog);
 return {clients:mergeClientFolders(catalog,[]).length,categories:types.length};
}
async function syncWarning(catalog){
 try{await syncClientDirectories(catalog);return '';}catch(e){console.error('Scanner directorios:',e.code||e.name);return 'El catálogo se puede consultar, pero no se pudieron crear todas las carpetas físicas. Revisa permisos y almacenamiento del servidor.';}
}

export function folderPage(items,page,search=''){
 const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-MX');
 const q=normalize(search),filtered=q?items.filter(r=>normalize(r.label).includes(q)):items;
 return {page,more:filtered.length>page*60,total:filtered.length,folders:filtered.slice((page-1)*60,page*60),files:[]};
}

export function folderPath(raw){
 let p;try{p=JSON.parse(raw||'[]');}catch{throw error(400,'Carpeta inválida.');}
 if(!Array.isArray(p)||p.length>5||p.some(x=>typeof x!=='string'||!x.length||x.length>200))throw error(400,'Carpeta inválida.');
 if(p.length&&!types.includes(p[0]))throw error(400,'Tipo de carpeta inválido.');
 return p;
}
// La estación y la fecha del ticket ancla mantienen unidos todos los vales del mismo grupo.
// La llave del cliente usa NoCliente, no el nombre, para tolerar cambios de razón social.
const folderCTE="WITH F AS (SELECT d.Id,d.Tipo,d.Documento,d.Folio,d.Cliente,d.NoCliente,d.GrupoId,d.Estacion,d.CreadoUtc,d.Pagina,d.NombreOriginal, d.Tipo AS k0, CASE WHEN d.NoCliente IS NULL THEN N'N:'+COALESCE(NULLIF(d.Cliente,N''),N'Sin identificar') ELSE N'I:'+CONVERT(nvarchar(12),d.NoCliente) END AS k1, CASE WHEN d.NoCliente IS NULL THEN COALESCE(NULLIF(d.Cliente,N''),N'Sin identificar') ELSE CONVERT(nvarchar(12),d.NoCliente)+N' · '+d.Cliente END AS l1, COALESCE(NULLIF(CASE WHEN t.Id IS NOT NULL THEN t.Estacion ELSE d.Estacion END,N''),N'Sin estación') AS k2, CONVERT(varchar(10),CASE WHEN t.Id IS NOT NULL THEN COALESCE(t.FechaArchivo,CONVERT(date,DATEADD(hour,-6,t.CreadoUtc))) ELSE COALESCE(d.FechaArchivo,CONVERT(date,DATEADD(hour,-6,d.CreadoUtc))) END,23) AS k3, CASE WHEN d.GrupoId IS NOT NULL THEN N'G:'+CONVERT(nvarchar(36),d.GrupoId) WHEN NULLIF(d.Folio,N'') IS NOT NULL THEN N'L:'+d.Folio ELSE N'D:'+CONVERT(nvarchar(36),d.Id) END AS k4, CASE WHEN d.GrupoId IS NOT NULL THEN N'Ticket '+COALESCE(NULLIF(t.Folio,N''),N'pendiente')+N' · '+LEFT(CONVERT(nvarchar(36),d.GrupoId),8) ELSE COALESCE(NULLIF(d.Folio,N''),N'Sin folio') END AS l4 FROM dbo.ScannerDocumentos d OUTER APPLY (SELECT TOP 1 a.Id,a.Estacion,a.CreadoUtc,a.Folio,a.FechaArchivo FROM dbo.ScannerDocumentos a WHERE d.GrupoId IS NOT NULL AND a.GrupoId=d.GrupoId AND a.Documento=N'Ticket' ORDER BY a.Pagina,a.CreadoUtc,a.Id) t)";
export async function browseFolders(raw,pageRaw,searchRaw){
 const parts=folderPath(raw),page=pageNumber(pageRaw),search=clean(searchRaw,150);
 if(!parts.length){
  const warnings=[];let counts=new Map(),catalog=[];
  try{const p=await pool(),r=await p.request().query('SELECT Tipo AS [key], COUNT_BIG(*) AS [count] FROM dbo.ScannerDocumentos GROUP BY Tipo');counts=new Map(r.recordset.map(x=>[x.key,Number(x.count)]));}
  catch(e){console.error('Scanner conteo categorías:',e.code||e.name,e.message);warnings.push('No se pudo consultar el conteo de documentos.');}
  const result=folderPage(types.map(type=>({key:type,label:typeLabel(type),count:warnings.length?null:counts.get(type)||0})),page,search);
  try{catalog=await clientCatalog();const warning=await syncWarning(catalog);if(warning)warnings.push(warning);result.clientTotal=mergeClientFolders(catalog,[]).length;}
  catch(e){warnings.push('Polaris no disponible; se pueden consultar los comprobantes guardados en SQL.');}
  result.warning=warnings.join(' ');return result;
 }
 if(parts.length===1){
  let catalog=[],stored=[],countAvailable=true;
  const warnings=[];
  try{
   const p=await pool(),r=await p.request().input('type',sql.NVarChar(30),parts[0]).query("SELECT CASE WHEN NoCliente IS NULL THEN N'N:'+COALESCE(NULLIF(Cliente,N''),N'Sin identificar') ELSE N'I:'+CONVERT(nvarchar(12),NoCliente) END AS [key],MAX(CASE WHEN NoCliente IS NULL THEN COALESCE(NULLIF(Cliente,N''),N'Sin identificar') ELSE CONVERT(nvarchar(12),NoCliente)+N' · '+Cliente END) AS [label],COUNT_BIG(*) AS [count] FROM dbo.ScannerDocumentos WHERE Tipo=@type GROUP BY CASE WHEN NoCliente IS NULL THEN N'N:'+COALESCE(NULLIF(Cliente,N''),N'Sin identificar') ELSE N'I:'+CONVERT(nvarchar(12),NoCliente) END");
   stored=r.recordset;
  }catch(e){console.error('Scanner conteo carpetas:',e.code||e.name,e.message);countAvailable=false;warnings.push('Conteo de documentos no disponible.');}
  try{catalog=await clientCatalog();const storageWarning=await syncWarning(catalog);if(storageWarning)warnings.push(storageWarning);}
  catch(e){if(!countAvailable)throw e;warnings.push('Polaris no disponible; se muestran los clientes con comprobantes guardados en SQL.');}
  const folders=mergeClientFolders(catalog,stored);
  if(!countAvailable)for(const f of folders)f.count=null;
  else folders.sort((a,b)=>Number(b.count>0)-Number(a.count>0)||a.label.localeCompare(b.label,'es-MX',{numeric:true,sensitivity:'base'}));
  return {...folderPage(folders,page,search),warning:warnings.join(' ')};
 }
 const p=await pool(),req=p.request();
 const where=parts.map((v,i)=>{req.input('k'+i,sql.NVarChar(200),v);return 'k'+i+'=@k'+i;});
 const clause=where.length?' WHERE '+where.join(' AND '):'';
 req.input('offset',sql.Int,(page-1)*60);
 const key='k'+parts.length,label=parts.length===4?'l4':key;
 let filter='';
 if(search){
  req.input('search',sql.NVarChar(150),search);
  filter=parts.length===5?' AND (CHARINDEX(@search,Documento)>0 OR CHARINDEX(@search,Folio)>0 OR CHARINDEX(@search,NombreOriginal)>0)':' AND CHARINDEX(@search,'+label+')>0';
 }
 let result;
 if(parts.length<5){
  result=await req.query(folderCTE+' SELECT '+key+' AS [key],MAX('+label+') AS [label],COUNT_BIG(*) AS [count] FROM F'+clause+filter+' GROUP BY '+key+' ORDER BY [label],[key] OFFSET @offset ROWS FETCH NEXT 61 ROWS ONLY');
 }else{
  result=await req.query(folderCTE+" SELECT CONVERT(varchar(36),Id) AS [id],Tipo AS [type],Documento AS [kind],Folio AS [folio],Pagina AS [page],NombreOriginal AS [name] FROM F"+clause+filter+" ORDER BY CASE WHEN Documento=N'Ticket' THEN 0 ELSE 1 END,CreadoUtc,Pagina,Id OFFSET @offset ROWS FETCH NEXT 61 ROWS ONLY");
 }
 return {page,more:result.recordset.length>60,folders:parts.length<5?result.recordset.slice(0,60):[],files:parts.length===5?result.recordset.slice(0,60):[]};
}
export async function logDetail(id){
 const p=await pool(),r=await read(p,id),req=p.request();let where;
 if(r.groupId){req.input('group',sql.UniqueIdentifier,r.groupId);where='GrupoId=@group';}
 else if(r.folio&&r.station&&r.client&&r.date){req.input('type',sql.NVarChar(30),r.type).input('folio',sql.NVarChar(100),r.folio).input('station',sql.NVarChar(100),r.station).input('client',sql.NVarChar(150),r.client).input('date',sql.Date,new Date(r.date+'T00:00:00Z'));where='GrupoId IS NULL AND Tipo=@type AND Folio=@folio AND Estacion=@station AND Cliente=@client AND FechaVenta=@date';}
 const related=where?(await req.query('SELECT TOP (1000) '+browseColumns+' FROM dbo.ScannerDocumentos WHERE '+where+' ORDER BY CreadoUtc,Pagina,Id')).recordset.filter(x=>x.id!==r.id).map(browseRow):[];
 return {record:visible(r),related};
}
