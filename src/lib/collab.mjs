import sql from 'mssql';
import bcrypt from 'bcryptjs';
import {db} from './auth.mjs';
import path from 'node:path';
export const FILE_MAX=25*1024*1024,PHOTO_MAX=2*1024*1024;

const id=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<1||n>2147483647)throw new Error('Usuario inválido');return n};
const pair=(a,b)=>[Math.min(a,b),Math.max(a,b)];
async function req(){return (await db()).request()}
async function contact(a,b){const [x,y]=pair(a,b);return (await (await req()).input('a',sql.Int,x).input('b',sql.Int,y).query('SELECT solicitante,aceptado FROM dbo.contactos WHERE a=@a AND b=@b')).recordset[0]}
export async function register(data){
 const name=String(data.nombre||'').trim(),email=String(data.correo||'').trim().toLowerCase(),pass=String(data.password||'');
 if(!name||name.length>150||email.length>100||!/^\S+@\S+\.\S+$/.test(email)||pass.length<12||Buffer.byteLength(pass)>72)throw new Error('Datos inválidos');
 const domain=String(process.env.ARY_EMAIL_DOMAIN||'').trim().toLowerCase();if(domain&&email.split('@').pop()!==domain)throw new Error('Correo fuera del dominio autorizado');
 const p=await db(),tx=new sql.Transaction(p),hash=await bcrypt.hash(pass,12);await tx.begin();
 try{const r=await new sql.Request(tx).input('n',sql.NVarChar(150),name).input('e',sql.NVarChar(100),email).input('h',sql.NVarChar(255),hash).query("INSERT dbo.usuarios(nombre_completo,correo,contrasena_hash,activo,apps_permitidas) OUTPUT INSERTED.id VALUES(@n,@e,@h,0,N'[]')");
 await new sql.Request(tx).input('id',sql.Int,r.recordset[0].id).query("INSERT dbo.usuario_roles(usuario_id,rol_id) SELECT @id,id FROM dbo.roles WHERE nombre=N'colaborador'");await tx.commit();}catch(e){await tx.rollback();throw e;}
}
export async function search(user,email){
 const r=await (await req()).input('e',sql.NVarChar(100),String(email||'').trim().toLowerCase().slice(0,100)).input('me',sql.Int,user.id).query('SELECT id,nombre_completo nombre,correo FROM dbo.usuarios WHERE correo=@e AND activo=1 AND id<>@me');
 if(!r.recordset[0])return null;const u=r.recordset[0];return {...u,contacto:await contact(user.id,u.id)||null};
}
export async function contacts(user){
 return (await (await req()).input('me',sql.Int,user.id).query("SELECT u.id,u.nombre_completo nombre,u.correo,c.aceptado,c.solicitante,CASE WHEN u.foto IS NULL THEN 0 ELSE 1 END foto,(SELECT COUNT(*) FROM dbo.mensajes m WHERE m.emisor=u.id AND m.receptor=@me AND m.leido=0) pendientes, lastmsg.texto ultimo_texto,lastmsg.archivo_nombre ultimo_archivo,lastmsg.creado ultima_fecha FROM dbo.contactos c JOIN dbo.usuarios u ON u.id=CASE WHEN c.a=@me THEN c.b ELSE c.a END OUTER APPLY (SELECT TOP 1 m.texto,m.archivo_nombre,m.creado FROM dbo.mensajes m WHERE (m.emisor=@me AND m.receptor=u.id) OR (m.emisor=u.id AND m.receptor=@me) ORDER BY m.id DESC) lastmsg WHERE (c.a=@me OR c.b=@me) AND u.activo=1 ORDER BY CASE WHEN lastmsg.creado IS NULL THEN 1 ELSE 0 END,lastmsg.creado DESC,u.nombre_completo")).recordset;
}
export async function notices(user){
 const rows=(await (await req()).input('me',sql.Int,user.id).query("SELECT u.id,u.nombre_completo nombre,COUNT(*) pendientes,CONVERT(varchar(20),MAX(m.id)) ultimo FROM dbo.mensajes m JOIN dbo.usuarios u ON u.id=m.emisor AND u.activo=1 JOIN dbo.contactos c ON c.a=CASE WHEN m.emisor<@me THEN m.emisor ELSE @me END AND c.b=CASE WHEN m.emisor<@me THEN @me ELSE m.emisor END AND c.aceptado=1 WHERE m.receptor=@me AND m.leido=0 GROUP BY u.id,u.nombre_completo")).recordset;
 return {me:user.id,total:rows.reduce((n,r)=>n+r.pendientes,0),rows};
}
export async function requestContact(user,other){
 other=id(other);if(other===user.id)throw new Error('No puedes agregarte');
 const [a,b]=pair(user.id,other);
 await (await req()).input('a',sql.Int,a).input('b',sql.Int,b).input('me',sql.Int,user.id).input('other',sql.Int,other).query('IF EXISTS(SELECT 1 FROM dbo.usuarios WHERE id=@other AND activo=1) AND NOT EXISTS(SELECT 1 FROM dbo.contactos WHERE a=@a AND b=@b) INSERT dbo.contactos(a,b,solicitante) VALUES(@a,@b,@me)');
}
export async function accept(user,other,accept){
 other=id(other);const [a,b]=pair(user.id,other);const r=await (await req()).input('a',sql.Int,a).input('b',sql.Int,b).input('other',sql.Int,other).query(accept?'UPDATE dbo.contactos SET aceptado=1 WHERE a=@a AND b=@b AND solicitante=@other AND aceptado=0':'DELETE dbo.contactos WHERE a=@a AND b=@b AND solicitante=@other AND aceptado=0');if(!r.rowsAffected[0])throw new Error('Solicitud no disponible');
}
export async function allowed(user,other){other=id(other);if(other===user.id||!(await contact(user.id,other))?.aceptado)throw new Error('Contacto no autorizado');const r=await (await req()).input('id',sql.Int,other).query('SELECT id FROM dbo.usuarios WHERE id=@id AND activo=1');if(!r.recordset.length)throw new Error('Contacto no disponible');return other}
export async function conversation(user,other,before,markRead=false){
 other=await allowed(user,other);const cursor=String(before||'').match(/^\d{1,18}$/)?.[0]||'9223372036854775807';
 const r=await (await req()).input('me',sql.Int,user.id).input('other',sql.Int,other).input('cursor',sql.BigInt,cursor).query("SELECT TOP 100 CONVERT(varchar(20),id) id,emisor,receptor,texto,archivo_nombre,archivo_bytes,creado,leido FROM dbo.mensajes WHERE ((emisor=@me AND receptor=@other) OR (emisor=@other AND receptor=@me)) AND id<@cursor ORDER BY id DESC");
 return r.recordset.reverse();
}
export async function markRead(user,other,through){
 other=await allowed(user,other);if(!/^\d{1,19}$/.test(String(through))||BigInt(through)>9223372036854775807n)throw Error('Mensaje inválido');
 await (await req()).input('me',sql.Int,user.id).input('other',sql.Int,other).input('through',sql.BigInt,String(through)).query('UPDATE dbo.mensajes SET leido=1 WHERE receptor=@me AND emisor=@other AND id<=@through AND leido=0');
}
export async function send(user,data){
 const other=await allowed(user,data.get('other'));const text=String(data.get('text')||'').trim();if(text.length>2000)throw new Error('Mensaje demasiado largo');
 const file=data.get('file');let bytes=null,name=null;
 if(file&&typeof file.arrayBuffer==='function'&&file.size){name=path.basename(file.name.replaceAll('\\','/')).replace(/[\x00-\x1f\x7f]/g,'').slice(0,180);if(!name||file.size>FILE_MAX)throw new Error('Tipo de archivo o tamaño no permitido');bytes=Buffer.from(await file.arrayBuffer())}
 if(!text&&!bytes)throw new Error('Escribe un mensaje o adjunta un archivo');
 await (await req()).input('me',sql.Int,user.id).input('other',sql.Int,other).input('text',sql.NVarChar(2000),text).input('name',sql.NVarChar(180),name).input('bytes',sql.VarBinary(sql.MAX),bytes).input('size',sql.Int,bytes?.length??null).query('INSERT dbo.mensajes(emisor,receptor,texto,archivo_nombre,archivo,archivo_bytes) VALUES(@me,@other,@text,@name,@bytes,@size)');
}
export async function download(user,value){
 if(!/^\d{1,18}$/.test(String(value)))return null;
 return (await (await req()).input('id',sql.BigInt,String(value)).input('me',sql.Int,user.id).query('SELECT archivo_nombre,archivo FROM dbo.mensajes WHERE id=@id AND (emisor=@me OR receptor=@me) AND archivo IS NOT NULL')).recordset[0]||null;
}
export async function profile(user,data){
 const name=String(data.get('nombre')||'').trim();if(!name||name.length>150)throw new Error('Nombre inválido');
 const file=data.get('foto');let bytes=null,type=null;
 if(file&&typeof file.arrayBuffer==='function'&&file.size){
  if(file.size>PHOTO_MAX)throw new Error('Foto máxima 2 MB');bytes=Buffer.from(await file.arrayBuffer());
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type='image/jpeg';else if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))type='image/png';else if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')type='image/webp';else throw new Error('Foto JPEG, PNG o WebP requerida');
 }
 await (await req()).input('id',sql.Int,user.id).input('n',sql.NVarChar(150),name).input('b',sql.VarBinary(sql.MAX),bytes).input('t',sql.VarChar(30),type).input('remove',sql.Bit,data.get('remove')==='1').query('UPDATE dbo.usuarios SET nombre_completo=@n,foto=CASE WHEN @remove=1 THEN NULL ELSE COALESCE(@b,foto) END,foto_tipo=CASE WHEN @remove=1 THEN NULL ELSE COALESCE(@t,foto_tipo) END WHERE id=@id');
}
export async function photo(user,other){other=id(other);if(other!==user.id)await allowed(user,other);return (await (await req()).input('id',sql.Int,other).query('SELECT foto,foto_tipo FROM dbo.usuarios WHERE id=@id AND activo=1')).recordset[0]}
