import sql from 'mssql';
import {createHash} from 'node:crypto';
import {db} from './auth.mjs';
import {canUse,moduleById} from './modules.mjs';
import {classify,daysDue,localDay,STATIONS,MAX_PDF_BYTES,parseCobranzaPdf} from './cobranza-parser.mjs';
export const COBRANZA_PERMISSION='Cobranza · Bitácoras';
export const STATS_PERMISSION='Cobranza · Estadísticas';
export const MONITOR_PERMISSION='Cobranza · Monitoreo';
export const canReports=user=>user?.activo===true&&canUse(user,moduleById('cobranza'));
export const canStats=user=>user?.activo===true&&canUse(user,moduleById('cobranza-estadisticas'));
export const canMonitor=user=>user?.activo===true&&canUse(user,moduleById('cobranza-monitoreo'));
const assigned=u=>u?.activo&&Array.isArray(u.apps)&&u.apps.includes(COBRANZA_PERMISSION);
export const threshold=()=>{const n=Number(process.env.COBRANZA_DIAS_AVISO??15);return Number.isInteger(n)&&n>=1&&n<=90?n:15;};
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const validDate=v=>DATE.test(v||'')&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function error(message,status=400){return Object.assign(new Error(message),{status});}
const rowsOf=async(req,q)=>(await req.query(q)).recordset;
const metadata='r.id,r.usuario_id,u.nombre_completo usuario,CONVERT(varchar(10),r.fecha_contable,23) fecha_contable,CONVERT(varchar(10),r.fecha_carga,23) fecha_carga,r.creado_en,r.archivo_nombre,r.paginas,r.total_documentos,r.total_saldo';
const reportsSql=' FROM dbo.CobranzaReportes r JOIN dbo.usuarios u ON u.id=r.usuario_id';
export function safeName(name){const clean=String(name||'reporte.pdf').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim().replace(/\.pdf$/i,'').slice(0,175);return (clean||'reporte')+'.pdf';}
export function fingerprint(report){
 const documents=report.rows.map(({pagina,...row})=>JSON.stringify(row)).sort();
 return createHash('sha256').update(JSON.stringify([report.fecha_contable,documents])).digest('hex');
}
export async function readLimitedPdf(request){
 const contentType=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(contentType!=='application/pdf')throw error('Envía un archivo PDF.',415);
 if(Number(request.headers.get('content-length')||0)>MAX_PDF_BYTES)throw error('El PDF supera 12 MB.',413);
 if(!request.body)throw error('Selecciona un PDF.');
 const reader=request.body.getReader(),parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_PDF_BYTES){await reader.cancel();throw error('El PDF supera 12 MB.',413);}parts.push(Buffer.from(value));}}
 finally{reader.releaseLock();}
 return Buffer.concat(parts,size);
}
export async function importReport(user,bytes,name){
 let parsed;try{parsed=await parseCobranzaPdf(bytes);}catch(e){throw error(e.message||'No se pudo leer el PDF.',422);}
 const today=localDay();if(parsed.fecha_contable>today)throw error('La fecha contable no puede estar en el futuro.',422);
 const hash=fingerprint(parsed),pool=await db(),tx=new sql.Transaction(pool);await tx.begin();
 try{
  const dup=await rowsOf(new sql.Request(tx).input('hash',sql.Char(64),hash),'SELECT id FROM dbo.CobranzaReportes WITH(UPDLOCK,HOLDLOCK) WHERE hash_contenido=@hash');
  if(dup.length)throw error('Este mismo corte ya fue cargado; no se duplicó.',409);
  const report=await rowsOf(new sql.Request(tx).input('uid',sql.Int,user.id).input('fecha',sql.Date,parsed.fecha_contable).input('carga',sql.Date,today).input('nombre',sql.NVarChar(180),safeName(name)).input('hash',sql.Char(64),hash).input('paginas',sql.Int,parsed.paginas).input('documentos',sql.Int,parsed.total_documentos).input('saldo',sql.Decimal(18,2),parsed.total_centavos/100).input('pdf',sql.VarBinary(sql.MAX),bytes),
    'INSERT dbo.CobranzaReportes(usuario_id,fecha_contable,fecha_carga,archivo_nombre,hash_contenido,paginas,total_documentos,total_saldo,pdf) OUTPUT INSERTED.id VALUES(@uid,@fecha,@carga,@nombre,@hash,@paginas,@documentos,@saldo,@pdf)');
  const table=new sql.Table('dbo.CobranzaDetalle');
  table.create=false;
  for(const [key,type,nullable] of [['reporte_id',sql.Int,false],['estacion_id',sql.Int,false],['estacion_nombre',sql.NVarChar(200),false],['cliente_id',sql.Int,false],['cliente_nombre',sql.NVarChar(250),false],['tipo',sql.NVarChar(20),false],['serie',sql.NVarChar(30),true],['folio',sql.NVarChar(60),true],['fecha_documento',sql.Date,false],['fecha_vencimiento',sql.Date,true],['dias_reporte',sql.Int,true],['saldo',sql.Decimal(18,2),false],['pagina',sql.Int,false]])table.columns.add(key,type,{nullable});
  for(const x of parsed.rows)table.rows.add(report[0].id,x.estacion_id,x.estacion_nombre,x.cliente_id,x.cliente_nombre,x.tipo,x.serie,x.folio,new Date(x.fecha_documento+'T00:00:00Z'),x.fecha_vencimiento?new Date(x.fecha_vencimiento+'T00:00:00Z'):null,x.dias_reporte,x.saldo_centavos/100,x.pagina);
  if(parsed.rows.length)await new sql.Request(tx).bulk(table);
  await tx.commit();return {id:report[0].id,fecha_contable:parsed.fecha_contable,total_documentos:parsed.total_documentos,total_saldo:parsed.total_centavos/100,estaciones:parsed.estaciones.length};
 }catch(e){try{await tx.rollback();}catch{}if([2601,2627].includes(e.number))throw error('Este corte ya fue cargado; no se duplicó.',409);throw e;}
}
export async function history(){
 const pool=await db();return rowsOf(pool.request(),'SELECT TOP 180 '+metadata+reportsSql+' ORDER BY r.fecha_contable DESC,r.id DESC');
}
const selectDetail='SELECT id,estacion_id,estacion_nombre,cliente_id,cliente_nombre,tipo,serie,folio,CONVERT(varchar(10),fecha_documento,23) fecha_documento,CONVERT(varchar(10),fecha_vencimiento,23) fecha_vencimiento,dias_reporte,saldo,pagina FROM dbo.CobranzaDetalle WHERE reporte_id=@id ORDER BY estacion_id,fecha_vencimiento,cliente_id,id';
export async function reportDetails(id=null){
 const pool=await db(),req=pool.request();
 if(id!==null){if(!Number.isSafeInteger(id)||id<=0||id>2147483647)throw error('Reporte inválido.');req.input('id',sql.Int,id);}
 const report=(await rowsOf(req,'SELECT TOP 1 '+metadata+reportsSql+(id!==null?' WHERE r.id=@id':'')+' ORDER BY r.fecha_contable DESC,r.id DESC'))[0]||null;
 const asOf=id===null?localDay():report?.fecha_contable||localDay(),days=threshold();
 const rows=report?await rowsOf(pool.request().input('id',sql.Int,report.id),selectDetail):[];
 return {report,asOf,threshold:days,stations:STATIONS,rows:rows.map(row=>{const d=daysDue(asOf,row.fecha_vencimiento);return {...row,dias:d,estado:classify(d,days)};})};
}
export async function downloadReport(id){
 if(!Number.isInteger(id)||id<=0||id>2147483647)throw error('Reporte inválido.');
 const pool=await db();const row=(await rowsOf(pool.request().input('id',sql.Int,id),'SELECT archivo_nombre,pdf FROM dbo.CobranzaReportes WHERE id=@id'))[0];if(!row)throw error('Reporte no encontrado.',404);return row;
}
// Se registra presencia del portal, no actividad de teclado ni productividad.
export async function recordPresence(user,login=false){
 if(!assigned(user))return;
 const pool=await db();
 await pool.request().input('id',sql.Int,user.id).input('fecha',sql.Date,localDay()).input('login',sql.Bit,Boolean(login)).query(`
 SET XACT_ABORT ON; BEGIN TRANSACTION;
 DECLARE @ahora datetime2(0)=SYSUTCDATETIME();
 UPDATE dbo.CobranzaActividadDiaria WITH(UPDLOCK,HOLDLOCK)
   SET ultimo_acceso=@ahora,
       primer_login=CASE WHEN @login=1 THEN COALESCE(primer_login,@ahora) ELSE primer_login END,
       ultimo_login=CASE WHEN @login=1 THEN @ahora ELSE ultimo_login END
   WHERE usuario_id=@id AND fecha=@fecha;
 IF @@ROWCOUNT=0 INSERT dbo.CobranzaActividadDiaria(usuario_id,fecha,primer_acceso,ultimo_acceso,primer_login,ultimo_login)
   VALUES(@id,@fecha,@ahora,@ahora,CASE WHEN @login=1 THEN @ahora END,CASE WHEN @login=1 THEN @ahora END);
 COMMIT TRANSACTION;`);
}
// Registra una consulta de Bitácoras servida correctamente, no pulsaciones ni tiempo trabajado.
export async function recordBitacoraConsultation(user,poolProvider=db){
 if(!assigned(user))return;
 const pool=await poolProvider();
 await pool.request().input('id',sql.Int,user.id).input('fecha',sql.Date,localDay()).query(`
 SET XACT_ABORT ON; BEGIN TRANSACTION;
 DECLARE @ahora datetime2(0)=SYSUTCDATETIME();
 UPDATE dbo.CobranzaConsultasDiarias WITH(UPDLOCK,HOLDLOCK)
 SET consultas=consultas+1,ultima_consulta=@ahora WHERE usuario_id=@id AND fecha=@fecha;
 IF @@ROWCOUNT=0 INSERT dbo.CobranzaConsultasDiarias(usuario_id,fecha,consultas,primera_consulta,ultima_consulta)
 VALUES(@id,@fecha,1,@ahora,@ahora);
 COMMIT TRANSACTION;`);
}
export async function alertSummary(user){
 const pool=await db(),today=localDay(),days=threshold();
 const latest=(await rowsOf(pool.request(),'SELECT TOP 1 id,CONVERT(varchar(10),fecha_contable,23) fecha_contable FROM dbo.CobranzaReportes ORDER BY fecha_contable DESC,id DESC'))[0];
 const query=`SELECT COUNT(CASE WHEN fecha_vencimiento<@today THEN 1 END) vencidos,COUNT(CASE WHEN fecha_vencimiento=@today THEN 1 END) hoy,COUNT(CASE WHEN fecha_vencimiento>@today AND fecha_vencimiento<=DATEADD(day,@days,@today) THEN 1 END) proximos,COALESCE(SUM(CASE WHEN fecha_vencimiento<@today THEN saldo ELSE 0 END),0) saldo_vencido FROM dbo.CobranzaDetalle WHERE reporte_id=@id AND saldo>0`;
 const counts=latest?(await rowsOf(pool.request().input('today',sql.Date,today).input('days',sql.Int,days).input('id',sql.Int,latest.id),query))[0]:{vencidos:0,hoy:0,proximos:0,saldo_vencido:0};
 const loaded=(await rowsOf(pool.request().input('today',sql.Date,today).input('uid',sql.Int,user.id),'SELECT COUNT(*) n FROM dbo.CobranzaReportes WHERE fecha_contable=@today AND fecha_carga=@today AND usuario_id=@uid'))[0].n;
 return {today,threshold:days,latest:latest||null,loaded:Number(loaded)>0,tracked:assigned(user),...counts};
}
// Statistics is intentionally aggregate-only. Individual activity belongs to Monitoreo.
export async function statistics(from,to){
 if(!validDate(from)||!validDate(to)||from>to||daysDue(to,from)>92)throw error('Elige un rango de hasta 93 días válido.');
 const pool=await db(),uploads=await rowsOf(pool.request().input('from',sql.Date,from).input('to',sql.Date,to),'SELECT CONVERT(varchar(10),fecha_carga,23) fecha,COUNT(*) reportes,COUNT(CASE WHEN fecha_carga=fecha_contable THEN 1 END) reportes_del_dia,SUM(total_documentos) documentos FROM dbo.CobranzaReportes WHERE fecha_carga BETWEEN @from AND @to GROUP BY fecha_carga ORDER BY fecha_carga');
 return {from,to,today:localDay(),uploads};
}
export async function monitoring(from,to,poolProvider=db){
 if(!validDate(from)||!validDate(to)||from>to||daysDue(to,from)>92)throw error('Elige un rango de hasta 93 días válido.');
 const pool=await poolProvider(),today=localDay(),params=()=>pool.request().input('from',sql.Date,from).input('to',sql.Date,to).input('today',sql.Date,today);
 const installed=await rowsOf(pool.request(),"SELECT CASE WHEN OBJECT_ID(N'dbo.CobranzaConsultasDiarias',N'U') IS NULL THEN 0 ELSE 1 END disponible");
 if(!installed[0]?.disponible)throw error('Ejecuta sql/cobranza_monitoreo.sql en la base del Sistema ARY para habilitar Monitoreo.',503);
 const [users,activity,uploads,consultations,lastActivity,lastConsultation,lastUpload]=await Promise.all([
  rowsOf(pool.request(),'SELECT id,nombre_completo,activo,apps_permitidas FROM dbo.usuarios ORDER BY nombre_completo'),
  rowsOf(params(),'SELECT usuario_id,CONVERT(varchar(10),fecha,23) fecha,primer_acceso,ultimo_acceso,primer_login,ultimo_login FROM dbo.CobranzaActividadDiaria WHERE fecha BETWEEN @from AND @to OR fecha=@today'),
  rowsOf(params(),'SELECT usuario_id,CONVERT(varchar(10),fecha_carga,23) fecha,COUNT(*) reportes,MAX(creado_en) ultima_carga FROM dbo.CobranzaReportes WHERE fecha_carga BETWEEN @from AND @to OR fecha_carga=@today GROUP BY usuario_id,fecha_carga'),
  rowsOf(params(),'SELECT usuario_id,CONVERT(varchar(10),fecha,23) fecha,consultas,primera_consulta,ultima_consulta FROM dbo.CobranzaConsultasDiarias WHERE fecha BETWEEN @from AND @to OR fecha=@today'),
  rowsOf(pool.request(),'SELECT usuario_id,MAX(ultimo_login) ultimo_login,MAX(ultimo_acceso) ultimo_acceso FROM dbo.CobranzaActividadDiaria GROUP BY usuario_id'),
  rowsOf(pool.request(),'SELECT usuario_id,MAX(ultima_consulta) ultima_consulta FROM dbo.CobranzaConsultasDiarias GROUP BY usuario_id'),
  rowsOf(pool.request(),'SELECT usuario_id,MAX(creado_en) ultima_carga FROM dbo.CobranzaReportes GROUP BY usuario_id')
 ]);
 const ids=new Set([...lastActivity,...lastConsultation,...lastUpload].map(x=>x.usuario_id));
 const staff=users.filter(u=>{let apps=[];try{apps=JSON.parse(u.apps_permitidas||'[]');}catch{}return ids.has(u.id)||(u.activo&&Array.isArray(apps)&&apps.includes(COBRANZA_PERMISSION));}).map(u=>({id:u.id,nombre:u.nombre_completo,activo:Boolean(u.activo)}));
 // Last login/access are all-time; today's counters are returned even when searching another date.
 return {from,to,today,staff,activity,uploads,consultations,lastActivity,lastConsultation,lastUpload};
}
export function apiError(e){if(e.status)return Response.json({error:e.message},{status:e.status});console.error('Cobranza:',e.message);return Response.json({error:'Cobranza no disponible. Revisa que esté instalada la migración sql/cobranza.sql.'},{status:503});}
