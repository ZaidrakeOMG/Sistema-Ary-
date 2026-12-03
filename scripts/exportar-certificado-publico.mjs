import {loadLocalTls} from './local-tls.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {X509Certificate} from 'node:crypto';
import path from 'node:path';
try{
 const tls=await loadLocalTls();
 if(!tls?.localTrust)throw Error('No existe un certificado local activo. Consulta a TI si usas un certificado corporativo.');
 const cert=new X509Certificate(await readFile(tls.certPath));
 const dest=path.resolve(process.argv[2]||'ARY-certificado-publico.cer');
 if(path.extname(dest).toLowerCase()!=='.cer')throw Error('Indica un archivo de salida .cer.');
 // Export only DER public certificate, never the private key.
 await writeFile(dest,cert.raw,{flag:'wx'});
 console.log('Origen: '+tls.origin);
 console.log('Vigente hasta: '+tls.expires);
 console.log('SHA256: '+cert.fingerprint256);
 console.log('Certificado PUBLICO exportado: '+dest);
 console.log('TI: verifica la huella por un canal confiable antes de instalarlo en los equipos autorizados. No compartir la llave privada.');
}catch(e){console.error('ERROR: '+(e.code==='EEXIST'?'El archivo ya existe. Usa otra ruta o verifica el archivo existente.':e.message));process.exitCode=1;}
