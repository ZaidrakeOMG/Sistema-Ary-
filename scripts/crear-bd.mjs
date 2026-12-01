import sql from 'mssql';
import bcrypt from 'bcryptjs';
import {readFile} from 'node:fs/promises';
const env=process.env;
const config={server:env.SQL_SERVER||'10.20.20.155',port:Number(env.SQL_PORT||1433),user:env.SQL_USER,password:env.SQL_PASSWORD,options:{encrypt:env.SQL_ENCRYPT==='true',trustServerCertificate:env.SQL_TRUST_CERT==='true'}};
if(!config.user||!config.password)throw new Error('Completa las credenciales SQL de .env local.');
const schema=await readFile(new URL('../sql/ary-sistema.sql',import.meta.url),'utf8');
let master,target,source;
try{
 master=await new sql.ConnectionPool({...config,database:'master'}).connect();
 await master.request().batch(schema.split(/^GO\s*$/mi)[0]);
 target=await new sql.ConnectionPool({...config,database:'ARY_SISTEMA'}).connect();
 const body=schema.split(/^GO[ \t]*\r?$/gmi).slice(2).join('\n').trim();if(!body.includes('dbo.usuarios'))throw new Error('Esquema incompleto');
 await target.request().batch(body);
 console.log('Base ARY_SISTEMA y tablas verificadas.');
 if(process.argv.includes('--importar')){
  source=await new sql.ConnectionPool({...config,database:'ary_portal'}).connect();
  const t=(await source.request().query("SELECT OBJECT_ID('dbo.usuario_roles','U') p,OBJECT_ID('dbo.usuario_rol','U') s")).recordset[0];
  const table=t.p?'dbo.usuario_roles':t.s?'dbo.usuario_rol':null;if(!table)throw new Error('No se encontró tabla de roles original.');
  const rows=(await source.request().query('SELECT u.nombre_completo,u.correo,u.contrasena_hash,u.activo,u.apps_permitidas,(SELECT TOP 1 r.nombre FROM '+table+' ur JOIN dbo.roles r ON r.id=ur.rol_id WHERE ur.usuario_id=u.id ORDER BY ur.id DESC) rol FROM dbo.usuarios u')).recordset;
  let count=0;
  for(const u of rows){
   const email=String(u.correo||'').trim().toLowerCase();if(!email||email.length>100)continue;
   const hash=String(u.contrasena_hash||'');if(!hash)continue;
   const safeHash=/^\$2[aby]\$/.test(hash)?hash:await bcrypt.hash(hash,12);
   const normalizedRole=String(u.rol||'').trim().toLowerCase();const role=['admin','contador','cajero','supervisor','colaborador'].includes(normalizedRole)?normalizedRole:'colaborador';
   const tx=new sql.Transaction(target);await tx.begin();
   try{const r=await new sql.Request(tx).input('email',sql.NVarChar(100),email).input('nombre',sql.NVarChar(150),String(u.nombre_completo||email).slice(0,150)).input('hash',sql.NVarChar(255),safeHash).input('activo',sql.Bit,!!u.activo).input('apps',sql.NVarChar(sql.MAX),String(u.apps_permitidas||'[]')).query("IF NOT EXISTS(SELECT 1 FROM dbo.usuarios WITH (UPDLOCK,HOLDLOCK) WHERE correo=@email) INSERT dbo.usuarios(nombre_completo,correo,contrasena_hash,activo,apps_permitidas) OUTPUT INSERTED.id VALUES(@nombre,@email,@hash,@activo,@apps)");
   if(r.recordset?.length){await new sql.Request(tx).input('id',sql.Int,r.recordset[0].id).input('role',sql.NVarChar(50),role).query('INSERT dbo.usuario_roles(usuario_id,rol_id) SELECT @id,id FROM dbo.roles WHERE nombre=@role');count++;}
   await tx.commit();}catch(e){await tx.rollback();throw e;}
  }
  console.log('Cuentas importadas sin modificar el portal original: '+count);
 }
 const admins=(await target.request().query("SELECT COUNT(*) n FROM dbo.usuarios u JOIN dbo.usuario_roles ur ON ur.usuario_id=u.id JOIN dbo.roles r ON r.id=ur.rol_id WHERE u.activo=1 AND r.nombre='admin'")).recordset[0].n;
 if(!admins)console.log('AVISO: no existe administrador activo. Ejecuta con --importar para recuperar el administrador del portal anterior; si no existe, solicita alta inicial al DBA.');
}finally{for(const p of [source,target,master])if(p)await p.close();}
