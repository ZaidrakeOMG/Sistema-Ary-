import {createArchive} from '../../lib/archive-tools.mjs';
export async function POST({request,url}){
 const format=url.searchParams.get('formato');
 try{
  const r=await createArchive(request,format);
  return new Response(r.stream,{headers:{'Content-Type':format==='zip'?'application/zip':format==='rar'?'application/vnd.rar':'application/x-7z-compressed','Content-Disposition':'attachment; filename="ARY-archivos.'+format+'"','Content-Length':String(r.size),'X-ARY-Input-Bytes':String(r.total),'X-ARY-Goal':String(r.goal),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){console.error('Compresión de archivos:',e.code||e.name);return Response.json({error:/^(Selecciona|La selección|Máximo|Carga|Formato|Hay otro|Instala|Resultado|No se pudo guardar)/.test(e.message)?e.message:'No se pudo crear o verificar el archivo. Revisa el motor y el espacio disponible.'},{status:400});}
}
