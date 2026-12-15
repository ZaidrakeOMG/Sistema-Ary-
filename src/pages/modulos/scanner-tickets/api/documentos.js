import {canUse,moduleById} from '../../../../lib/modules.mjs';
import {findClient,upload,searchScannerClients} from '../../../../lib/scanner.mjs';
import {scannerStationCatalog} from '../../../../lib/scanner-stations.mjs';
const allowed=u=>canUse(u,moduleById('scanner-tickets'));
const fail=e=>{if(!e.status)console.error('Scanner:',e.code||e.name,e.number||'',e.message);return Response.json({error:e.status?e.message:'No se pudo guardar. Revisa SQL y almacenamiento.'},{status:e.status||500});};
export async function GET({locals,url}){if(!allowed(locals.user))return Response.json({error:'Sin permiso'},{status:403});try{if(url.searchParams.has('buscarCliente'))return Response.json(await searchScannerClients(url.searchParams.get('buscarCliente'),url.searchParams.get('page')),{headers:{'Cache-Control':'no-store'}});if(url.searchParams.has('estaciones'))return Response.json(await scannerStationCatalog(),{headers:{'Cache-Control':'no-store'}});return Response.json(await findClient(url.searchParams.get('cliente')));}catch(e){return fail(e);}}
export async function POST({locals,url,request}){if(!allowed(locals.user))return Response.json({error:'Sin permiso'},{status:403});try{return Response.json(await upload(request,Object.fromEntries(url.searchParams),locals.user),{status:201});}catch(e){return fail(e);}}
