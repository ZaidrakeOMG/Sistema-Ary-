import sql from 'mssql';
let connection;
export const monthCode=(y,m)=>(y%100)*100+m;
export function period(from,count){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(from||'')||![1,2,3,6,12].includes(count))throw Error('Periodo inválido');
 const [y,m]=from.split('-').map(Number),end=new Date(Date.UTC(y,m+count-2,1));if(end.getUTCFullYear()>2099)throw Error('Periodo fuera de rango');
 return {fromCode:monthCode(y,m),toCode:monthCode(end.getUTCFullYear(),end.getUTCMonth()+1)};
}
export const query=`SELECT c.NoCliente,c.NombreCompleto,v.NoVehiculo,v.NoTarjeta,v.Modelo,v.Placas,v.NumeroEconomico,v.FechaExpiracion,
 CASE WHEN v.TipoTarjeta='C' AND v.NoTarjeta>0 AND s.Confirmado=1 THEN 'INCLUIR' ELSE 'REVISAR' END Resultado,
 CASE WHEN v.TipoTarjeta IS NULL OR v.TipoTarjeta<>'C' THEN 'Tipo de tarjeta sin validar' WHEN v.NoTarjeta IS NULL OR v.NoTarjeta<=0 THEN 'Tarjeta sin confirmar' WHEN s.Confirmado=0 THEN 'Sin coincidencia de alta por estación' ELSE '' END Motivo
 FROM [Polaris].[dbo].[Vehiculos] v INNER JOIN [Polaris].[dbo].[Clientes] c ON c.NoCliente=v.NoCliente
 CROSS APPLY (SELECT CASE WHEN EXISTS(SELECT 1 FROM [Polaris].[dbo].[rClientes] rc INNER JOIN [Polaris].[dbo].[rVehiculos] rv ON rc.NoCliente=rv.NoCliente AND rc.NoEs=rv.NoEs WHERE rc.NoCliente=c.NoCliente AND rv.NoVehiculo=v.NoVehiculo AND rc.Baja=0 AND rv.Baja=0) THEN 1 ELSE 0 END Confirmado) s
 WHERE c.Autorizado=1 AND v.Autorizado=1 AND v.FechaExpiracion BETWEEN @desde AND @hasta AND v.FechaExpiracion%100 BETWEEN 1 AND 12 ORDER BY v.FechaExpiracion,c.NoCliente,v.NoVehiculo`;
const flag=(v,fallback)=>v==null||v===''?fallback:['true','1','yes','on'].includes(String(v).trim().toLowerCase());
export function polarisConfig(env=process.env){
 const {POLARIS_HOST:server,POLARIS_PORT='1433',POLARIS_USER:user,POLARIS_PASSWORD:password}=env;
 if(!server||!user||!password)throw Object.assign(new Error('Faltan variables de conexión Polaris en .env'),{code:'POLARIS_CONFIG'});
 const port=Number(POLARIS_PORT);if(!Number.isInteger(port)||port<1||port>65535)throw Object.assign(new Error('Puerto Polaris inválido'),{code:'POLARIS_CONFIG'});
 return {server,port,user,password,database:'Polaris',options:{encrypt:flag(env.POLARIS_ENCRYPT,flag(env.SQL_ENCRYPT,true)),trustServerCertificate:flag(env.POLARIS_TRUST_CERT,flag(env.SQL_TRUST_CERT,false))},connectionTimeout:8000,requestTimeout:20000,pool:{min:0,max:3,idleTimeoutMillis:30000}};
}
async function pool(){
 if(!connection){const config=polarisConfig();
 if(config.user.trim().toLowerCase()==='sa')console.warn('Flotillas: cuenta SQL administrativa configurada; el módulo ejecuta únicamente su SELECT fijo. Se recomienda una cuenta de lectura.');
 if(!config.options.encrypt||config.options.trustServerCertificate)console.warn('Flotillas: se aplican las opciones TLS locales de SQL; revisar con TI.');
 connection=new sql.ConnectionPool(config).connect().catch(e=>{connection=undefined;throw e});
 }return connection;
}
export async function report(from,count){const p=period(from,count),parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Monterrey',year:'numeric',month:'numeric'}).formatToParts(new Date()),v=k=>Number(parts.find(x=>x.type===k).value);const db=await pool(),r=await db.request().input('desde',sql.Int,p.fromCode).input('hasta',sql.Int,p.toCode).query(query);return {...p,currentCode:monthCode(v('year'),v('month')),rows:r.recordset};}
