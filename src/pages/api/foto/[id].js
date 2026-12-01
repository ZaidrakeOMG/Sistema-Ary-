import {photo} from '../../../lib/collab.mjs';
export async function GET({params,locals}){try{const r=await photo(locals.user,params.id);if(!r?.foto)return new Response(null,{status:404});return new Response(new Uint8Array(r.foto),{headers:{'Content-Type':r.foto_tipo,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}catch{return new Response(null,{status:404})}}
