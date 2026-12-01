import {register} from '../../lib/collab.mjs';
const limits=new Map();
export async function POST({request,redirect,clientAddress}){
 if(process.env.ARY_ALLOW_REGISTER!=='true')return redirect('/registro?error=deshabilitado',303);
 const now=Date.now();for(const [k,v] of limits)if(v.until<now)limits.delete(k);
 const key=clientAddress||'local',r=limits.get(key)||{count:0,until:now+900000};if(++r.count>10)return redirect('/registro?error=limite',303);limits.set(key,r);
 try{if(Number(request.headers.get('content-length'))>8192)throw new Error('Tamaño');await register(Object.fromEntries(await request.formData()));return redirect('/registro?ok=1',303)}catch{return redirect('/registro?error=datos',303)}
}
