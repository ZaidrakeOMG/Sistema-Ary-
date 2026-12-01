import {readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import sql from 'mssql';
const email=String(process.argv[2]||'').trim().toLowerCase();
if(!/^\S+@\S+\.\S+$/.test(email)||email.length>100||/[\r\n"'#=]/.test(email)){console.error('Uso: npm run configurar-superadmin -- correo@empresa.com');process.exit(1)}
let pool;
try{
 const raw=await readFile('.env','utf8'),env=parseEnv(raw);
 if(!env.SQL_SERVER||!env.SQL_USER||!env.SQL_PASSWORD)throw new Error('Faltan las credenciales SQL en .env.');
 if((env.ARY_AUTH_DATABASE||'ARY_SISTEMA').toUpperCase()!=='ARY_SISTEMA')throw new Error('La base central debe ser ARY_SISTEMA.');
 pool=await new sql.ConnectionPool({server:env.SQL_SERVER,port:Number(env.SQL_PORT||1433),database:'ARY_SISTEMA',user:env.SQL_USER,password:env.SQL_PASSWORD,options:{encrypt:env.SQL_ENCRYPT==='true',trustServerCertificate:env.SQL_TRUST_CERT==='true'}}).connect();
 const rows=(await pool.request().input('correo',sql.NVarChar(100),email).query("SELECT u.id,u.correo,u.activo,(SELECT TOP 1 r.nombre FROM dbo.usuario_roles ur JOIN dbo.roles r ON r.id=ur.rol_id WHERE ur.usuario_id=u.id ORDER BY ur.id DESC) rol FROM dbo.usuarios u WHERE LOWER(LTRIM(RTRIM(u.correo)))=@correo")).recordset;
 if(rows.length!==1||!rows[0].activo||String(rows[0].rol||'').trim().toLowerCase()!=='superadmin')throw new Error('El correo indicado no corresponde a una unica cuenta activa con rol superadmin. No se cambio nada.');
 const eol=raw.includes('\r\n')?'\r\n':'\n';
 const updated=raw.split(/\r?\n/).filter(line=>!/^\s*(?:export\s+)?ARY_SUPERADMIN_EMAIL\s*=/.test(line)).join(eol).trimEnd()+eol+'ARY_SUPERADMIN_EMAIL='+email+eol;
 await writeFile('.env',updated,'utf8');
 console.log('OK: cuenta superadmin verificada en ARY_SISTEMA. Titular configurado localmente. Reinicia el portal.');
 if(process.env.ARY_SUPERADMIN_EMAIL&&process.env.ARY_SUPERADMIN_EMAIL.trim().toLowerCase()!==email)console.log('AVISO: existe otro valor en el entorno del proceso. En CMD establece SET ARY_SUPERADMIN_EMAIL= con el correo correcto antes de arrancar.');
}catch(e){console.error('ERROR: '+e.message);process.exitCode=1;}finally{if(pool)await pool.close();}
