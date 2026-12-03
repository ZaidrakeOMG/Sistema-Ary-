import {networkInterfaces} from 'node:os';
import {isIP} from 'node:net';
import {internalOrigin,privateHost,validInternalPort,DEFAULT_INTERNAL_PORT} from '../src/lib/internal-access.mjs';
export function internalMode(args,interfaces=networkInterfaces()){
 const flags=args.filter(x=>x==='--interno'||x.startsWith('--interno='));
 const ports=args.filter(x=>x==='--puerto-interno'||x.startsWith('--puerto-interno='));
 if(!flags.length){if(ports.length)throw Error('El puerto interno requiere --interno=IP_LOCAL');return null;}
 if(ports.length>1||ports.some(x=>!/^--puerto-interno=\d+$/.test(x)))throw Error('Usa --puerto-interno=PUERTO');
 const port=ports.length?Number(ports[0].split('=')[1]):DEFAULT_INTERNAL_PORT;
 if(!validInternalPort(port))throw Error('Puerto interno invalido: usa un entero entre 20000 y 49151.');
 if(flags.length!==1||!flags[0].startsWith('--interno='))throw Error('Usa --interno=IP_LOCAL');
 const bind=flags[0].slice('--interno='.length);
 if(isIP(bind)!==4||!privateHost(bind))throw Error('Modo interno requiere una IPv4 privada concreta.');
 if(!Object.values(interfaces).flat().some(i=>i&&i.address===bind&&i.netmask==='255.255.255.0'&&!i.internal))throw Error('La IP debe pertenecer a este servidor con mascara /24. No se modifico la red.');
 return {bind,origin:internalOrigin(port),port};
}
export function applyInternalMode(env,mode){
 if(!mode)return {...env,ARY_INTERNAL_HTTP:'false'};
 const out={...env,HOST:mode.bind,PORT:String(mode.port),ARY_PUBLIC_ORIGIN:mode.origin,ARY_SECURE_COOKIE:'false',ARY_INTERNAL_HTTP:'true',ARY_INTERNAL_BIND:mode.bind};
 delete out.SERVER_CERT_PATH;delete out.SERVER_KEY_PATH;
 return out;
}
