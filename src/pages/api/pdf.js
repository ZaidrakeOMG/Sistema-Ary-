import {processPDF,INPUT_MAX} from '../../lib/pdf-tools.mjs';
export async function POST({request}){
 try{const len=Number(request.headers.get('content-length'));if(!Number.isFinite(len)||len<1||len>INPUT_MAX+65536)return Response.json({error:'Archivo demasiado grande o longitud inválida.'},{status:413});
 const f=await request.formData(),result=await processPDF(f.get('archivo'),String(f.get('modo')));return new Response(new Uint8Array(result.bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="ARY-documento.pdf"','X-ARY-Input-Bytes':String(result.inputBytes),'X-ARY-Output-Bytes':String(result.bytes.length),'X-ARY-Goal':String(result.goal),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){console.error('PDF:',e.message.slice(0,150));const msg=/^(Hay otro|Archivo requerido|Formato|Para comprimir|Configura Ghostscript|Motor PDF|No es un PDF|PDF sin páginas|Resultado demasiado)/.test(e.message)?e.message:'No fue posible procesar el documento. Revisa el formato, si tiene contraseña y la configuración de los motores.';return Response.json({error:msg},{status:400})}
}
