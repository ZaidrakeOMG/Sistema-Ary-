import {readFile} from 'node:fs/promises';
import path from 'node:path';
export function normalizeMeeting(data){
 if(!data||typeof data.url!=='string'||!/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(data.url))return null;
 const code=data.url.split('/').pop();
 const phone=typeof data.phone==='string'&&/^\+?[0-9 ()-]{5,40}$/.test(data.phone)?data.phone:'';
 const pin=phone&&typeof data.pin==='string'&&/^[0-9 #]{1,32}$/.test(data.pin)?data.pin:'';
 const more=typeof data.more==='string'&&(data.more==='https://tel.meet/'+code||new RegExp('^https://tel\\.meet/'+code+'\\?hs=\\d+$').test(data.more))?data.more:'';
 const time=typeof data.time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(data.time)?data.time:'';
 return {url:data.url,phone,pin,more,time};
}
export async function loadMeeting(root=process.cwd()){
 try{const raw=await readFile(path.join(root,'.ary-local','meeting.json'),'utf8');return raw.length<=4096?normalizeMeeting(JSON.parse(raw.replace(/^\uFEFF/,''))):null}catch{return null}
}
export function weeklyMeeting(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Monterrey',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const n=k=>Number(parts.find(p=>p.type===k).value);
 const local=new Date(Date.UTC(n('year'),n('month')-1,n('day')));
 const today=local.getUTCDay()===2;
 local.setUTCDate(local.getUTCDate()+(2-local.getUTCDay()+7)%7);
 return {today,date:local.toISOString().slice(0,10),label:new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(local)};
}
