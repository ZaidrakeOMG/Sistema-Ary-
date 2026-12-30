import sql from 'mssql';
import bcrypt from 'bcryptjs';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import {validOrigin,configuredForRequest} from './origin.mjs';
import { isAdmin, canManageUsers, canManageTarget } from './modules.mjs';
let connection;
let roleTable;
const bool=(v,d=false)=>v==null||v===''?d:['true','1','yes','on','y'].includes(String(v).trim().toLowerCase());
const env = key => process.env[key];
export async function db(){
 if(!connection){
  const config={server:env('SQL_SERVER'),port:Number(env('SQL_PORT')||1433),database:env('ARY_AUTH_DATABASE')||'ARY_SISTEMA',user:env('SQL_USER'),password:env('SQL_PASSWORD'),options:{encrypt:bool(env('SQL_ENCRYPT')),trustServerCertificate:bool(env('SQL_TRUST_CERT'))},connectionTimeout:8000,requestTimeout:8000,pool:{min:0,max:10,idleTimeoutMillis:30000}};
  if(!config.server||!config.user||!config.password)throw new Error('Configuración SQL incompleta');
  connection=new sql.ConnectionPool(config).connect().catch(e=>{connection=undefined;throw e;});
 }
 return connection;
}
async function rolesTable(){
 if(roleTable)return roleTable;
 const p=await db();
 const r=await p.request().query("SELECT OBJECT_ID('dbo.usuario_roles','U') plural, OBJECT_ID('dbo.usuario_rol','U') singular");
 const v=r.recordset[0];if(!v.plural&&!v.singular)throw new Error('Tabla de roles no encontrada');
 roleTable=v.plural?'dbo.usuario_roles':'dbo.usuario_rol';return roleTable;
}
function apps(raw){try{const a=JSON.parse(raw||'[]');return Array.isArray(a)?a.map(String):[]}catch{return []}}
function clean(r){return {id:r.id,nombre:r.nombre_completo,correo:r.correo,rol:r.rol,activo:!!r.activo,foto:!!r.tiene_foto,apps:apps(r.apps_permitidas)}}
async function readUser(field,value){
 const p=await db(),t=await rolesTable();
 const req=p.request().input('v',field==='id'?sql.Int:sql.NVarChar(255),value);
 const r=await req.query('SELECT TOP 1 u.id,u.nombre_completo,u.correo,u.activo,u.contrasena_hash,u.apps_permitidas,CASE WHEN u.foto IS NULL THEN 0 ELSE 1 END tiene_foto,(SELECT TOP 1 r.nombre FROM '+t+' ur JOIN dbo.roles r ON r.id=ur.rol_id WHERE ur.usuario_id=u.id ORDER BY ur.id DESC) rol FROM dbo.usuarios u WHERE u.'+field+'=@v');
 return r.recordset[0];
}
export async function login(email,password){
 const row=await readUser('correo',email);
 if(!row||!row.activo)return null;
 const hash=String(row.contrasena_hash||'');
 const hashed=/^\$2[aby]\$/.test(hash);
 if(!(hashed?await bcrypt.compare(password,hash):hash.length>0&&password===hash))return null;
 if(!hashed){const p=await db();await p.request().input('id',sql.Int,row.id).input('hash',sql.NVarChar(255),await bcrypt.hash(password,12)).query('UPDATE dbo.usuarios SET contrasena_hash=@hash WHERE id=@id');}
 return clean(row);
}
function secret(){const s=env('ARY_SESSION_SECRET')||'';if(s.length<32)throw new Error('ARY_SESSION_SECRET debe tener al menos 32 caracteres');return s;}
function sign(s){return createHmac('sha256',secret()).update(s).digest('base64url')}
export const cookie='ary_session_v3';
export function token(user){const payload=Buffer.from(JSON.stringify({id:user.id,exp:Date.now()+8*3600000,nonce:randomBytes(16).toString('hex')})).toString('base64url');return payload+'.'+sign(payload)}
export async function session(cookies){
 const raw=cookies.get(cookie)?.value;if(!raw)return null;
 try{const [body,sig,extra]=raw.split('.');if(!body||!sig||extra)return null;const a=Buffer.from(sig),b=Buffer.from(sign(body));if(a.length!==b.length||!timingSafeEqual(a,b))return null;const v=JSON.parse(Buffer.from(body,'base64url').toString());if(!Number.isInteger(v.id)||v.exp<Date.now())return null;const r=await readUser('id',v.id);return r?.activo?clean(r):null;}catch(e){console.error('Sesión no disponible:',e.message);return null;}
}
export function setSession(cookies,user){cookies.set(cookie,token(user),{path:'/',httpOnly:true,sameSite:'strict',secure:env('ARY_SECURE_COOKIE')!=='false',maxAge:28800})}
export function clearSession(cookies){cookies.delete(cookie,{path:'/'})}
export function sameOrigin(request){return validOrigin(request.headers.get('origin'),configuredForRequest(request));}
export async function listUsers(actor){if(!canManageUsers(actor))throw new Error('Sin autorización');const p=await db(),t=await rolesTable();const r=await p.request().query('SELECT u.id,u.nombre_completo,u.correo,u.activo,u.apps_permitidas,(SELECT TOP 1 r.nombre FROM '+t+' ur JOIN dbo.roles r ON r.id=ur.rol_id WHERE ur.usuario_id=u.id ORDER BY ur.id DESC) rol FROM dbo.usuarios u ORDER BY u.nombre_completo');return r.recordset.map(clean).filter(u=>isAdmin(actor)||canManageTarget(actor,u,'permisos'))}
export async function updateUser(actor,body,allowed){
 if(!canManageUsers(actor))throw new Error('Sin autorización');
 const id=Number(body.id),p=await db();
 if(!Number.isInteger(id)||id<1)throw new Error('Usuario inválido');
 const target=await readUser('id',id);if(!target)throw new Error('Usuario no encontrado');
 if(!canManageTarget(actor,target,body.action))throw new Error('Cuenta protegida');
 if(body.action==='permisos'){
  const current=apps(target.apps_permitidas).filter(a=>!allowed.includes(a));
  const selected=(Array.isArray(body.apps)?body.apps:[]).filter(a=>allowed.includes(a));
  await p.request().input('id',sql.Int,id).input('apps',sql.NVarChar(sql.MAX),JSON.stringify([...new Set([...current,...selected])])).query('UPDATE dbo.usuarios SET apps_permitidas=@apps WHERE id=@id');
 }else if(body.action==='activo'){
  if(id===actor.id)throw new Error('No puedes desactivar tu propia cuenta');
  await p.request().input('id',sql.Int,id).input('activo',sql.Bit,body.activo===true).query('UPDATE dbo.usuarios SET activo=@activo WHERE id=@id');
 }else if(body.action==='rol'){
  if(id===actor.id||String(target.rol||'').toLowerCase()==='superadmin')throw new Error('Cuenta protegida');
  const rol=String(body.rol||'');if(!['admin','contador','cajero','supervisor','colaborador'].includes(rol))throw new Error('Rol inválido');
  const t=await rolesTable(),tx=new sql.Transaction(p);await tx.begin();try{const r=await new sql.Request(tx).input('rol',sql.NVarChar(50),rol).query('SELECT id FROM dbo.roles WHERE nombre=@rol');if(!r.recordset.length)throw new Error('Rol no disponible');await new sql.Request(tx).input('uid',sql.Int,id).query('DELETE FROM '+t+' WHERE usuario_id=@uid');await new sql.Request(tx).input('uid',sql.Int,id).input('rid',sql.Int,r.recordset[0].id).query('INSERT INTO '+t+'(usuario_id,rol_id) VALUES(@uid,@rid)');await tx.commit();}catch(e){await tx.rollback();throw e;}
 }else if(body.action==='password'){
  const pass=String(body.password||'');if(pass.length<12||Buffer.byteLength(pass)>72)throw new Error('Usa entre 12 y 72 caracteres');
  await p.request().input('id',sql.Int,id).input('hash',sql.NVarChar(255),await bcrypt.hash(pass,12)).query('UPDATE dbo.usuarios SET contrasena_hash=@hash WHERE id=@id');
 }else if(body.action==='eliminar'){
 if(!isAdmin(actor)||id===actor.id||String(target.rol||'').toLowerCase()==='superadmin')throw new Error('Cuenta protegida');
 const t=await rolesTable(),tx=new sql.Transaction(p);await tx.begin();
 try{await new sql.Request(tx).input('uid',sql.Int,id).query('DELETE FROM '+t+' WHERE usuario_id=@uid');
 await new sql.Request(tx).input('uid',sql.Int,id).query('DELETE FROM dbo.usuarios WHERE id=@uid');
 await tx.commit();}catch(e){await tx.rollback();throw new Error('No se puede eliminar una cuenta con historial relacionado; desactívala');}
 }else throw new Error('Acción inválida');
}

export async function createUser(actor,body,allowed){
 if(!isAdmin(actor))throw new Error('Sin autorización');
 const nombre=String(body.nombre||'').trim(),correo=String(body.correo||'').trim().toLowerCase(),password=String(body.password||''),rol=String(body.rol||'').trim();
 if(!nombre||nombre.length>150||!/^\S+@\S+\.\S+$/.test(correo)||correo.length>100||password.length<12||Buffer.byteLength(password)>72||!['admin','contador','cajero','supervisor','colaborador'].includes(rol))throw new Error('Datos inválidos');
 const p=await db(),t=await rolesTable(),hash=await bcrypt.hash(password,12);
 const selected=(Array.isArray(body.apps)?body.apps:[]).filter(a=>allowed.includes(a));
 const tx=new sql.Transaction(p);await tx.begin();
 try{
  const role=await new sql.Request(tx).input('rol',sql.NVarChar(50),rol).query('SELECT TOP 1 id FROM dbo.roles WHERE nombre=@rol');
  if(!role.recordset.length)throw new Error('Rol no disponible');
  const ins=await new sql.Request(tx).input('nombre',sql.NVarChar(150),nombre).input('correo',sql.NVarChar(100),correo).input('hash',sql.NVarChar(255),hash).input('apps',sql.NVarChar(sql.MAX),JSON.stringify([...new Set(selected)])).query('INSERT INTO dbo.usuarios(nombre_completo,correo,contrasena_hash,activo,apps_permitidas) OUTPUT INSERTED.id VALUES(@nombre,@correo,@hash,1,@apps)');
  await new sql.Request(tx).input('uid',sql.Int,ins.recordset[0].id).input('rid',sql.Int,role.recordset[0].id).query('INSERT INTO '+t+'(usuario_id,rol_id) VALUES(@uid,@rid)');
  await tx.commit();return ins.recordset[0].id;
 }catch(e){await tx.rollback();throw e;}
}
