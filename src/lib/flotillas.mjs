import sql from 'mssql';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const execFileAsync=promisify(execFile);
let connection;
export const monthCode=(y,m)=>(y%100)*100+m;
export function period(from,count,includeEarlier=false){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(from||'')||![1,2,3,6,12].includes(count))throw Error('Periodo inválido');
 const [y,m]=from.split('-').map(Number),end=new Date(Date.UTC(y,m+count-2,1));if(end.getUTCFullYear()>2099)throw Error('Periodo fuera de rango');
 return {fromCode:includeEarlier?1:monthCode(y,m),toCode:monthCode(end.getUTCFullYear(),end.getUTCMonth()+1)};
}
export const query=`SELECT c.NoCliente,c.NombreCompleto,v.NoVehiculo,v.NoTarjeta,v.Modelo,v.Placas,v.NumeroEconomico,
 CASE WHEN c.Autorizado=1 THEN 'ACTIVO' ELSE 'INACTIVO' END AS EstadoCliente,
 CASE WHEN v.Autorizado=1 THEN 'ACTIVO' ELSE 'INACTIVO' END AS EstadoVehiculo,
 v.FechaExpiracion, v.FechaExpiracion AS CodigoExpiracion,
 CASE v.FechaExpiracion%100
 WHEN 1 THEN 'Enero' WHEN 2 THEN 'Febrero' WHEN 3 THEN 'Marzo' WHEN 4 THEN 'Abril'
 WHEN 5 THEN 'Mayo' WHEN 6 THEN 'Junio' WHEN 7 THEN 'Julio' WHEN 8 THEN 'Agosto'
 WHEN 9 THEN 'Septiembre' WHEN 10 THEN 'Octubre' WHEN 11 THEN 'Noviembre' WHEN 12 THEN 'Diciembre'
 END + ' de ' + CAST(2000+v.FechaExpiracion/100 AS VARCHAR(4)) AS Vencimiento,
 CASE WHEN v.FechaExpiracion<(YEAR(GETDATE())%100)*100+MONTH(GETDATE()) THEN 'VENCIDA'
 WHEN v.FechaExpiracion=(YEAR(GETDATE())%100)*100+MONTH(GETDATE()) THEN 'VENCE ESTE MES'
 ELSE 'VIGENTE' END AS EstadoTarjeta
 FROM [Polaris].[dbo].[Vehiculos] v INNER JOIN [Polaris].[dbo].[Clientes] c ON v.NoCliente=c.NoCliente
 WHERE c.Autorizado=1 AND v.Autorizado=1 AND v.TipoTarjeta='C' AND v.NoTarjeta>0
 AND EXISTS(SELECT 1 FROM [Polaris].[dbo].[rClientes] rc INNER JOIN [Polaris].[dbo].[rVehiculos] rv
 ON rc.NoCliente=rv.NoCliente AND rc.NoEs=rv.NoEs
 WHERE rc.NoCliente=c.NoCliente AND rv.NoVehiculo=v.NoVehiculo AND rc.Baja=0 AND rv.Baja=0)
 AND v.FechaExpiracion BETWEEN @desde AND @hasta AND v.FechaExpiracion%100 BETWEEN 1 AND 12
 ORDER BY v.FechaExpiracion ASC,c.NoCliente ASC,v.NoVehiculo ASC`;
export const allPeriod=()=>({fromCode:1,toCode:9912});
const flag=(v,fallback)=>v==null||v===''?fallback:['true','1','yes','on'].includes(String(v).trim().toLowerCase());
export function polarisConfig(env=process.env){
 const {POLARIS_HOST:server,POLARIS_PORT='1433',POLARIS_USER:user,POLARIS_PASSWORD:password}=env;
 if(!server||!user||!password)throw Object.assign(new Error('Faltan variables de conexión Polaris en .env'),{code:'POLARIS_CONFIG'});
 const port=Number(POLARIS_PORT);if(!Number.isInteger(port)||port<1||port>65535)throw Object.assign(new Error('Puerto Polaris inválido'),{code:'POLARIS_CONFIG'});
 return {server,port,user,password,database:'Polaris',options:{encrypt:flag(env.POLARIS_ENCRYPT,flag(env.SQL_ENCRYPT,true)),trustServerCertificate:flag(env.POLARIS_TRUST_CERT,flag(env.SQL_TRUST_CERT,false))},connectionTimeout:10000,requestTimeout:45000,pool:{min:0,max:3,idleTimeoutMillis:30000}};
}
async function pool(){
 if(!connection){const config=polarisConfig();
 if(config.user.trim().toLowerCase()==='sa')console.warn('Flotillas: cuenta SQL administrativa configurada; el módulo ejecuta únicamente su SELECT fijo. Se recomienda una cuenta de lectura.');
 if(!config.options.encrypt||config.options.trustServerCertificate)console.warn('Flotillas: se aplican las opciones TLS locales de SQL; revisar con TI.');
 connection=new sql.ConnectionPool(config).connect().catch(e=>{connection=undefined;throw e});
 }return connection;
}
// Windows PowerShell 5.1 + System.Data.SqlClient: uses Windows TLS, not Node OpenSSL.
 // No shell, no SQL or credentials received from HTTP. Only validated month bounds.
export function windowsScript(){
 return `$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$conn = $null
$cmd = $null
$reader = $null
$phase = "CONNECT"
try {
 $cs = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
 $cs["Data Source"] = "tcp:$env:POLARIS_HOST,$env:POLARIS_PORT"
 $cs["Initial Catalog"] = "Polaris"
 $cs["User ID"] = $env:POLARIS_USER
 $cs["Password"] = $env:POLARIS_PASSWORD
 $cs["Encrypt"] = $true
 $cs["TrustServerCertificate"] = ($env:POLARIS_TRUST_CERT -eq "true")
 $cs["Connect Timeout"] = 10
 $cs["Application Name"] = "Sistema ARY Flotillas"
 $conn = New-Object System.Data.SqlClient.SqlConnection
 $conn.ConnectionString = $cs.ConnectionString
 $conn.Open()
 $phase = "QUERY"
 $cmd = $conn.CreateCommand()
 $cmd.CommandTimeout = 45
 $cmd.CommandText = @'
${query}
'@
 $null = $cmd.Parameters.Add("@desde", [System.Data.SqlDbType]::Int)
 $null = $cmd.Parameters.Add("@hasta", [System.Data.SqlDbType]::Int)
 $cmd.Parameters["@desde"].Value = [int]$env:ARY_FLOTILLAS_DESDE
 $cmd.Parameters["@hasta"].Value = [int]$env:ARY_FLOTILLAS_HASTA
 $reader = $cmd.ExecuteReader()
 $rows = New-Object 'System.Collections.Generic.List[object]'
 while ($reader.Read()) {
  $row = [ordered]@{}
  for ($i=0; $i -lt $reader.FieldCount; $i++) {
   if ($reader.IsDBNull($i)) { $row[$reader.GetName($i)] = $null }
   else { $row[$reader.GetName($i)] = $reader.GetValue($i) }
  }
  $rows.Add($row)
 }
 ConvertTo-Json -InputObject ($rows.ToArray()) -Depth 4 -Compress
} catch {
 $ex = $_.Exception
 while ($ex.InnerException -and -not ($ex -is [System.Data.SqlClient.SqlException])) { $ex = $ex.InnerException }
 $code = "ESOCKET"
 if ($ex -is [System.Data.SqlClient.SqlException]) {
  if ($ex.Number -eq 18456) { $code = "ELOGIN" }
  elseif ($ex.Number -eq -2) { $code = if ($phase -eq "CONNECT") { "ECONNECTTIMEOUT" } else { "EQUERYTIMEOUT" } }
  elseif ($conn -and $conn.State -eq [System.Data.ConnectionState]::Open) { $code = "EREQUEST" }
 }
 [Console]::Error.WriteLine($code + ':' + $phase)
 exit 1
} finally {
 if ($reader) { $reader.Dispose() }
 if ($cmd) { $cmd.Dispose() }
 if ($conn) { $conn.Dispose() }
}`;
}
async function windowsRows(p){
 const config=polarisConfig();
 const root=process.env.SystemRoot||process.env.SYSTEMROOT||'C:\\Windows';
 const exe=path.win32.join(root,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(SYSTEMROOT|WINDIR|PATH|PATHEXT|TEMP|TMP|USERPROFILE|COMSPEC|PROGRAMFILES|PROGRAMDATA|SYSTEMDRIVE|LOCALAPPDATA|APPDATA)$/i.test(k)));
 const env={...inherited,POLARIS_HOST:config.server,POLARIS_PORT:String(config.port),POLARIS_USER:config.user,POLARIS_PASSWORD:config.password,POLARIS_TRUST_CERT:String(config.options.trustServerCertificate),ARY_FLOTILLAS_DESDE:String(p.fromCode),ARY_FLOTILLAS_HASTA:String(p.toCode)};
 if(config.user.trim().toLowerCase()==='sa')console.warn('Flotillas: cuenta administrativa; solo se ejecuta el SELECT fijo.');
 if(config.options.trustServerCertificate)console.warn('Flotillas: TLS cifrado, certificado no verificado según configuración local. Revisar con TI.');
 const command=Buffer.from(windowsScript(),'utf16le').toString('base64');
 let result;
 try{result=await execFileAsync(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',command],{env,windowsHide:true,timeout:65000,maxBuffer:16*1024*1024,encoding:'utf8'});}
 catch(e){const code=e.killed?'EWORKERTIMEOUT':String(e.stderr||'').trim().match(/^(ELOGIN|ECONNECTTIMEOUT|EQUERYTIMEOUT|ESOCKET|EREQUEST):(?:CONNECT|QUERY)$/m)?.[1]||(e.code==='ENOENT'?'POLARIS_DRIVER':'ESOCKET');throw Object.assign(new Error('Error del controlador Windows'),{code});}
 try{const rows=JSON.parse(result.stdout.replace(/^\uFEFF/,''));if(!Array.isArray(rows))throw Error('invalid');return rows;}
 catch{throw Object.assign(new Error('Respuesta inválida del controlador Windows'),{code:'EREQUEST'});}
}
export async function report(from,count,includeEarlier=false,all=false){
 const p=all?allPeriod():period(from,count,includeEarlier),parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Monterrey',year:'numeric',month:'numeric'}).formatToParts(new Date()),v=k=>Number(parts.find(x=>x.type===k).value);
 let rows;
 if(process.platform==='win32')rows=await windowsRows(p);
 else {const db=await pool(),r=await db.request().input('desde',sql.Int,p.fromCode).input('hasta',sql.Int,p.toCode).query(query);rows=r.recordset;}
 return {...p,all,includeEarlier,currentCode:monthCode(v('year'),v('month')),rows};
}
