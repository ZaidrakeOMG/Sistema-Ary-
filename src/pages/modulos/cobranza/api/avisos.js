import {canReports,recordPresence,alertSummary,apiError} from '../../../../lib/cobranza.mjs';
export async function POST({locals,request}){
 if(!canReports(locals.user))return Response.json({error:'Acceso restringido'},{status:403});
 try{let visible=false;try{const b=await request.json();visible=b?.visible===true;}catch{}
  if(visible)await recordPresence(locals.user);
  return Response.json(await alertSummary(locals.user));
 }catch(e){return apiError(e);}
}
