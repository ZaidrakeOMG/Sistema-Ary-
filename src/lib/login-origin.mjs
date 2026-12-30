// Alternative proof for browsers that omit Origin or serialize it as "null".
// Only the login route uses this proof; all other writes retain validOrigin.
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {validOrigin,configuredForRequest} from './origin.mjs';

const tokenPattern=/^([a-f0-9]{64})\.(\d{10,13})\.([a-f0-9]{64})$/;
const tokenCookie=secure=>secure?'__Host-ary_login_proof':'ary_login_proof';
const ttl=900;
const sign=(nonce,expires,secret,configured)=>createHmac('sha256',secret).update('ary-login-proof:'+configured+':'+nonce+':'+expires).digest('hex');
function currentToken(token,secret,configured,now=Date.now()){
 if(typeof secret!=='string'||secret.length<32||typeof configured!=='string'||!configured||typeof token!=='string')return false;
 const m=tokenPattern.exec(token);
 if(!m||Number(m[2])<=now||Number(m[2])>now+ttl*1000)return false;
 return timingSafeEqual(Buffer.from(m[3],'hex'),Buffer.from(sign(m[1],m[2],secret,configured),'hex'));
}

export function loginProof(cookies,secure=process.env.ARY_SECURE_COOKIE!=='false',secret=process.env.ARY_SESSION_SECRET,configured=process.env.ARY_PUBLIC_ORIGIN){
 if(typeof secret!=='string'||secret.length<32||typeof configured!=='string'||!configured)return '';
 const name=tokenCookie(secure),previous=cookies.get(name)?.value;
 if(currentToken(previous,secret,configured))return previous;
 const nonce=randomBytes(32).toString('hex'),expires=String(Date.now()+ttl*1000);
 const token=nonce+'.'+expires+'.'+sign(nonce,expires,secret,configured);
 cookies.set(name,token,{path:'/',httpOnly:true,sameSite:'strict',secure,maxAge:ttl});
 return token;
}

export function loginFallbackCandidate(request,configured=process.env.ARY_PUBLIC_ORIGIN){
 const supplied=request.headers.get('origin');
 // A foreign, explicit Origin is never overridden, even with a correct token.
 if(supplied!==null&&supplied!=='null')return false;
 try{
  configured=configuredForRequest(request,configured);
  const target=new URL(request.url),expected=new URL(configured);
  if(!validOrigin(expected.origin,configured)||target.protocol!==expected.protocol)return false;
  // Astro may replace an unrecognized host in Request.url with localhost.
  // In that case require the exact configured authority on the original Host
  // header; the signed cookie/form proof is still independently mandatory.
  if(target.origin!==expected.origin&&target.origin!==expected.protocol+'//localhost')return false;
  if(request.headers.get('host')?.toLowerCase()!==expected.host.toLowerCase())return false;
  const site=request.headers.get('sec-fetch-site');
  if(site&&site!=='same-origin')return false;
  const referer=request.headers.get('referer');
  if(referer&&!validOrigin(new URL(referer).origin,configured))return false;
  return true;
 }catch{return false;}
}

export function validLoginProof(request,cookies,received,configured=process.env.ARY_PUBLIC_ORIGIN,secure=process.env.ARY_SECURE_COOKIE!=='false',secret=process.env.ARY_SESSION_SECRET){
 if(!loginFallbackCandidate(request,configured))return false;
 configured=configuredForRequest(request,configured);
 const stored=cookies.get(tokenCookie(secure))?.value;
 return currentToken(stored,secret,configured)&&currentToken(received,secret,configured)&&stored.length===received.length&&timingSafeEqual(Buffer.from(stored),Buffer.from(received));
}
