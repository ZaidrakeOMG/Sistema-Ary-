export function normalizeText(text,mode){
 const value=String(text);
 if(mode==='upper')return value.toLocaleUpperCase('es-MX');
 if(mode==='lower')return value.toLocaleLowerCase('es-MX');
 if(mode==='clean')return value.split(/\r?\n/).map(line=>line.trim().replace(/[ \t]+/g,' ')).join('\n').replace(/\n{3,}/g,'\n\n').trim();
 if(mode==='lines')return [...new Set(value.split(/\r?\n/))].join('\n');
 throw Error('Operación de texto no válida.');
}
export function fitDimensions(width,height,maxWidth,maxHeight){
 if(![width,height,maxWidth,maxHeight].every(n=>Number.isFinite(n)&&n>0))throw Error('Dimensiones inválidas.');
 const factor=Math.min(1,maxWidth/width,maxHeight/height);
 return [Math.max(1,Math.round(width*factor)),Math.max(1,Math.round(height*factor))];
}
export function createPassword(length,random=globalThis.crypto){
 if(!Number.isInteger(length)||length<12||length>64)throw Error('Usa entre 12 y 64 caracteres.');
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*+-_';
 const cutoff=256-256%alphabet.length;
 let output='';while(output.length<length){const buf=random.getRandomValues(new Uint8Array(64));for(const byte of buf){if(byte<cutoff)output+=alphabet[byte%alphabet.length];if(output.length===length)break;}}
 return output;
}
