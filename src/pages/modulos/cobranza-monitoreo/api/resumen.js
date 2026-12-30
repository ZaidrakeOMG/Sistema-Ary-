import {canMonitor,monitoring,apiError} from '../../../../lib/cobranza.mjs';
export async function GET({locals,url}){
 if(!canMonitor(locals.user))return Response.json({error:'Acceso restringido'},{status:403});
 try{return Response.json(await monitoring(url.searchParams.get('desde'),url.searchParams.get('hasta')),{headers:{'Cache-Control':'no-store'}});}catch(e){return apiError(e);}
}
