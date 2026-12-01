export const CHAT_MAX=1_000_000_000;
export const CHAT_CHUNK=8*1024*1024;
export const CHAT_PARALLEL=4;
export const CHAT_TTL=60*60*1000;
export function fileName(value){const name=String(value||'').replaceAll('\\','/').split('/').pop().replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,180);if(!name||name==='.'||name==='..')throw Error('Nombre de archivo inválido');return name;}
export function fileSize(value){const n=Number(value);if(!Number.isSafeInteger(n)||n<1||n>CHAT_MAX)throw Error('El archivo debe pesar hasta 1 GB');return n;}
export function chunkSize(size,offset){return Math.min(CHAT_CHUNK,size-offset);}
export function validKey(key){return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(key));}
export const compareIds=(a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0;
