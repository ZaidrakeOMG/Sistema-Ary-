import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {mkdir,writeFile,rename,rm} from 'node:fs/promises';
import path from 'node:path';
import {normalizeMeeting} from '../src/lib/meetings.mjs';
const prompt=createInterface({input:stdin,output:stdout});
let temp;
try{
 const raw={url:(await prompt.question('URL Google Meet: ')).trim(),phone:(await prompt.question('Telefono (opcional): ')).trim(),pin:(await prompt.question('PIN (opcional): ')).trim(),more:(await prompt.question('URL de mas numeros (opcional): ')).trim(),time:(await prompt.question('Hora del martes HH:mm (opcional): ')).trim()};
 const data=normalizeMeeting(raw);
 if(!data||Object.keys(raw).some(k=>raw[k]!==data[k]))throw Error('Datos no validos. No se modifico la sala.');
 const dir=path.resolve('.ary-local');await mkdir(dir,{recursive:true,mode:0o700});
 temp=path.join(dir,'meeting-'+process.pid+'.tmp');await writeFile(temp,JSON.stringify(data,null,2),{mode:0o600,flag:'wx'});
 await rename(temp,path.join(dir,'meeting.json'));temp=null;
 console.log('Sala guardada localmente. Abre Reuniones en Sistema ARY.');
}catch(e){console.error(e.message);process.exitCode=1}finally{prompt.close();if(temp)await rm(temp,{force:true})}
