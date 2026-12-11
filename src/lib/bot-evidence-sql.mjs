import sql from 'mssql';
const db='ARY_SISTEMA';
const max=8*1024*1024;
export function evidenceSqlConfig(env=process.env){
 if(!env.SQL_USER||!env.SQL_PASSWORD)throw Error('Configuración SQL del sistema no disponible');
 const bool=(value,fallback)=>value==null||value===''?fallback:['true','1','yes','on','y'].includes(String(value).trim().toLowerCase());
 return {server:'10.20.20.155',port:1433,database:db,user:env.SQL_USER,password:env.SQL_PASSWORD,options:{encrypt:bool(env.SQL_ENCRYPT,false),trustServerCertificate:bool(env.SQL_TRUST_CERT,true)},connectionTimeout:5000,requestTimeout:8000,pool:{min:0,max:1,idleTimeoutMillis:1000}};
}
export async function getSqlEvidence(id,env=process.env,Pool=sql.ConnectionPool){
 if(!/^[a-f0-9]{32}$/i.test(id))throw Error('Solicitud inválida');
 const pool=new Pool(evidenceSqlConfig(env));
 try{
  await pool.connect();
  const result=await pool.request().input('id',sql.VarChar(80),id.toLowerCase()).query("SELECT Estado, Png FROM dbo.BotFacturacionEvidencias WHERE SolicitudId=@id");
  const row=result.recordset[0];
  if(!row)return {status:'SIN_REGISTRO'};
  if(!row.Png)return {status:'SIN_CAPTURA'};
  const bytes=Buffer.from(row.Png);
  if(bytes.length<8||bytes.length>max||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('PNG inválido');
  return {status:'CAPTURADA',bytes};
 }finally{await pool.close().catch(()=>{});}
}

export async function getSqlSequence(id,env=process.env,Pool=sql.ConnectionPool){
 if(!/^[a-f0-9]{32}$/i.test(id))throw Error('Solicitud inválida');
 const pool=new Pool(evidenceSqlConfig(env));
 try{
  await pool.connect();
  const result=await pool.request().input('id',sql.VarChar(80),id.toLowerCase()).query("IF OBJECT_ID(N'dbo.BotFacturacionSecuencias',N'U') IS NOT NULL SELECT Gif,Cuadros,Etapa FROM dbo.BotFacturacionSecuencias WHERE SolicitudId=@id AND FechaUtc>=DATEADD(day,-30,SYSUTCDATETIME()); ELSE SELECT CAST(NULL AS varbinary(max)) AS Gif WHERE 1=0;");
  const row=result.recordset?.[0];
  if(!row?.Gif)return {status:'SIN_SECUENCIA'};
  const bytes=Buffer.from(row.Gif);
  if(bytes.length<6||bytes.length>max||!['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString('ascii'))||!Number.isInteger(row.Cuadros)||row.Cuadros<1||row.Cuadros>20)throw Error('GIF inválido');
  return {status:'CAPTURADA',bytes,frames:row.Cuadros};
 }finally{await pool.close().catch(()=>{});}
}
