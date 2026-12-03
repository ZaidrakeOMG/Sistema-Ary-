import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMeeting,weeklyMeeting,loadMeeting} from '../src/lib/meetings.mjs';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
test('martes en Torreon y cambio de anio',()=>{
 assert.equal(weeklyMeeting(new Date('2026-12-08T05:59:00Z')).today,false);
 assert.equal(weeklyMeeting(new Date('2026-12-08T06:00:00Z')).today,true);
 assert.equal(weeklyMeeting(new Date('2026-12-30T18:00:00Z')).date,'2027-01-05');
});
test('solo URLs Meet y telefonos de la misma sala',()=>{
 assert.equal(normalizeMeeting({url:'https://evil.example/abc-defg-hij'}),null);
 const m=normalizeMeeting({url:'https://meet.google.com/abc-defg-hij',phone:'+52 55 0000 0000',pin:'123#',more:'https://tel.meet/abc-defg-hij?hs=5',time:'09:00'});
 assert.equal(m.pin,'123#');assert.equal(m.time,'09:00');assert.ok(m.more);
 assert.equal(normalizeMeeting({...m,more:'https://tel.meet/xyz-abcd-efg'}).more,'');
});
test('configuracion local sin SQL',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'ary-meeting-'));
 try{assert.equal(await loadMeeting(root),null);await mkdir(path.join(root,'.ary-local'));await writeFile(path.join(root,'.ary-local','meeting.json'),JSON.stringify({url:'https://meet.google.com/abc-defg-hij'}));assert.ok(await loadMeeting(root));}finally{await rm(root,{recursive:true,force:true})}
});
