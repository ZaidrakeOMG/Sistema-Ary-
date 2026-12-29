import {canReports,downloadReport,apiError} from '../../../../lib/cobranza.mjs';
export async function GET({locals,url}){
 if(!canReports(locals.user))return Response.json({error:'Acceso restringido'},{status:403});
 try{const row=await downloadReport(Number(url.searchParams.get('id')));return new Response(new Uint8Array(row.pdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(row.archivo_nombre),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}catch(e){return apiError(e);}
}
