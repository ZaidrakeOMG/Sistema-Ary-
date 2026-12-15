import {canUse,moduleById} from '../../../../lib/modules.mjs';
import {browseFolders,download,groupPages,downloadGroupPdf} from '../../../../lib/scanner.mjs';
export async function GET({locals,url}){
 if(!canUse(locals.user,moduleById('scanner-carpetas')))return Response.json({error:'Sin permiso para carpetas.'},{status:403});
 try{const id=url.searchParams.get('id');if(id){const format=url.searchParams.get('format');if(format==='paginas')return Response.json(await groupPages(id),{headers:{'Cache-Control':'no-store'}});if(format==='pdf'){const r=await downloadGroupPdf(id);return new Response(r.bytes,{headers:{'Content-Type':r.type,'Content-Disposition':'attachment; filename="'+r.name+'"','Cache-Control':'no-store'}});}const original=url.searchParams.get('format')==='original',r=await download(id,original);return new Response(r.bytes,{headers:{'Content-Type':r.type,...(original?{'Content-Disposition':'attachment'}:{}),'Cache-Control':'no-store'}});}
 return Response.json(await browseFolders(url.searchParams.get('path'),url.searchParams.get('page'),url.searchParams.get('search')));
 }catch(e){if(!e.status)console.error('Scanner carpetas:',e.code||e.name);return Response.json({error:e.status?e.message:'No se pudieron consultar las carpetas.'},{status:e.status||500});}
}
