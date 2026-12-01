import {processUpload,processPDF,INPUT_MAX} from '../../lib/pdf-tools.mjs';
let receiving=false;
export async function POST({request,url}){
 if(receiving)return Response.json({error:'Hay otro documento en proceso. Intenta de nuevo.'},{status:429});
 receiving=true;
 try{
  let result;
  if((request.headers.get('content-type')||'').toLowerCase().startsWith('multipart/form-data')){
   // Compatibilidad con la pantalla anterior: la nueva usa carga directa por stream.
   const len=Number(request.headers.get('content-length'));
   if(!Number.isFinite(len)||len<1||len>INPUT_MAX+65536)return Response.json({error:'Archivo demasiado grande o longitud inválida.'},{status:413});
   const f=await request.formData();result=await processPDF(f.get('archivo'),String(f.get('modo')));
  }else{
   result=await processUpload(request,url.searchParams.get('nombre')||'',url.searchParams.get('modo')||'');
  }
  return new Response(result.bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="ARY-documento.pdf"','X-ARY-Input-Bytes':String(result.inputBytes),'X-ARY-Output-Bytes':String(result.bytes.length),'X-ARY-Goal':String(result.goal),'X-ARY-Pages':String(result.pages),'X-ARY-DPI':result.dpi===null?'':String(result.dpi),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){
  console.error('PDF:',e.code||e.name||'error');
  const msg=/^(Hay otro|Archivo requerido|Formato|Para comprimir|Configura Ghostscript|Motor PDF|No es un PDF|PDF sin páginas|Resultado demasiado)/.test(e.message)?e.message:'No fue posible procesar el documento. Revisa el formato, si tiene contraseña y la configuración de los motores.';
  return Response.json({error:msg},{status:e.message.startsWith('Archivo requerido (máximo')?413:400});
 }finally{receiving=false;}
}
