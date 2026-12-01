// Fail closed: never trust Host or X-Forwarded-Host to authorize writes.
export function validOrigin(origin,configured){
 if(!origin||!configured)return false;
 try{const url=new URL(configured);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&origin===url.origin;}catch{return false;}
}
