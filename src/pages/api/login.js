import { login,setSession } from '../../lib/auth.mjs';
const attempts=new Map();
export async function POST({request,cookies,redirect}){
 const f=await request.formData();const email=String(f.get('email')||'').trim().toLowerCase();const pass=String(f.get('password')||'');
 const now=Date.now();for(const [key,v] of attempts)if(v.until<now)attempts.delete(key);
 const key=email;const prev=attempts.get(key)||{count:0,until:now+600000};
 if(prev.count>=8)return redirect('/login?error=limite',303);
 prev.count++;attempts.set(key,prev);
 try{if(!email||email.length>255||!pass||pass.length>256)return redirect('/login?error=datos',303);const u=await login(email,pass);if(!u)return redirect('/login?error=datos',303);attempts.delete(key);setSession(cookies,u);return redirect('/',303);}catch(e){console.error('Login:',e.message);return redirect('/login?error=servicio',303);}
}
