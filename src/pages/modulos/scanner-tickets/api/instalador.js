import {canUse,moduleById} from '../../../../lib/modules.mjs';
import installer from '../../../../assets/COMUNICAR_ESCANER_ARY.bat?raw';
export function GET({locals}){
 if(!canUse(locals.user,moduleById('scanner-tickets')))return Response.json({error:'Sin permiso para escanear.'},{status:403});
 return new Response(installer.replace(/\r?\n/g,'\r\n'),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="INSTALAR_CANON_ARY_0270.bat"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
