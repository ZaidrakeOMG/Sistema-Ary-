import {canReports,history,reportDetails,recordBitacoraConsultation,readLimitedPdf,importReport,apiError} from '../../../../lib/cobranza.mjs';
export async function GET({locals,url}){
 if(!canReports(locals.user))return Response.json({error:'Acceso restringido'},{status:403});
 try{const raw=url.searchParams.get('id');if(raw!==null&&!/^\d+$/.test(raw))return Response.json({error:'Reporte inválido'},{status:400});
  const data=await reportDetails(raw===null?null:Number(raw));if(raw!==null&&!data.report)return Response.json({error:'Reporte no encontrado'},{status:404});
  const cortes=await history();
  try{await recordBitacoraConsultation(locals.user);}catch(e){console.warn('Cobranza: consulta sin registro de monitoreo; verifica sql/cobranza_monitoreo.sql.');}
  return Response.json({...data,history:cortes});
 }catch(e){return apiError(e);}
}
export async function POST({locals,request}){
 if(!canReports(locals.user))return Response.json({error:'Acceso restringido'},{status:403});
 try{const bytes=await readLimitedPdf(request);let name='reporte.pdf';try{name=decodeURIComponent(request.headers.get('x-ary-filename')||name);}catch{}
  return Response.json({ok:true,...await importReport(locals.user,bytes,name)},{status:201});
 }catch(e){return apiError(e);}
}
