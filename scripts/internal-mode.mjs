import {networkInterfaces} from 'node:os';
import {isIP} from 'node:net';
import {INTERNAL_ORIGIN,privateHost} from '../src/lib/internal-access.mjs';
export function internalMode(args,interfaces=networkInterfaces()){
 const flags=args.filter(x=>x==='--interno'||x.startsWith('--interno='));
 if(!flags.length)return null;
 if(flags.length!==1||!flags[0].startsWith('--interno='))throw Error('Usa --interno=IP_LOCAL');
 const bind=flags[0].slice('--interno='.length);
 if(isIP(bind)!==4||!privateHost(bind))throw Error('Modo interno requiere una IPv4 privada concreta.');
 if(!Object.values(interfaces).flat().some(i=>i&&i.address===bind&&i.netmask==='255.255.255.0'&&!i.internal))throw Error('La IP debe pertenecer a este servidor con mascara /24. No se modifico la red.');
 return {bind,origin:INTERNAL_ORIGIN,port:80};
}
export function applyInternalMode(env,mode){
 if(!mode)return {...env,ARY_INTERNAL_HTTP:'false'};
 const out={...env,HOST:mode.bind,PORT:'80',ARY_PUBLIC_ORIGIN:mode.origin,ARY_SECURE_COOKIE:'false',ARY_INTERNAL_HTTP:'true',ARY_INTERNAL_BIND:mode.bind};
 delete out.SERVER_CERT_PATH;delete out.SERVER_KEY_PATH;
 return out;
}
