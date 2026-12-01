import {mkdir,appendFile,readFile} from 'node:fs/promises';
import path from 'node:path';
const file=path.join(process.cwd(),'logs','ary-events.jsonl');
export async function recordEvent(user,action,detail=''){
 try{await mkdir(path.dirname(file),{recursive:true});await appendFile(file,JSON.stringify({at:new Date().toISOString(),userId:user?.id||null,action,detail:String(detail).slice(0,120)})+'\n',{encoding:'utf8',mode:0o600});}catch(e){console.error('Bitácora:',e.message)}
}
export async function recentEvents(){try{return (await readFile(file,'utf8')).split('\n').filter(Boolean).slice(-100).reverse().flatMap(line=>{try{return [JSON.parse(line)]}catch{return []}})}catch(e){if(e.code==='ENOENT')return [];throw e}}
