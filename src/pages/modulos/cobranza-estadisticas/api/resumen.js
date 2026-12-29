import {canStats,statistics,apiError} from '../../../../lib/cobranza.mjs';
export async function GET({locals,url}){
 if(!canStats(locals.user))return Response.json({error:'Acceso restringido'},{status:403});
 try{return Response.json(await statistics(url.searchParams.get('desde'),url.searchParams.get('hasta')));}catch(e){return apiError(e);}
}
