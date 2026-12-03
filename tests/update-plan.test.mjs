import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tlsPlan} from '../scripts/update-plan.mjs';
test('conserva HTTPS corporativo y no genera otro certificado',()=>{
 assert.deepEqual(tlsPlan({ARY_PUBLIC_ORIGIN:'https://ary.example.test'},[]),{kind:'existing'});
 assert.throws(()=>tlsPlan({ARY_PUBLIC_ORIGIN:'https://ary.example.test',ARY_SECURE_COOKIE:'false'},[]));
});
test('usa IP y puerto actuales solo si son locales',()=>{
 const env={HOST:'0.0.0.0',PORT:'8788',ARY_PUBLIC_ORIGIN:'http://10.20.20.100:8788'};
 assert.deepEqual(tlsPlan(env,['10.20.20.100']),{kind:'generate',host:'10.20.20.100',bind:'10.20.20.100',port:8788});
 assert.equal(tlsPlan(env,[]).kind,'manual');
 assert.equal(tlsPlan({...env,PORT:'8789'},['10.20.20.100']).kind,'manual');
 assert.equal(tlsPlan({...env,HOST:'127.0.0.1'},['10.20.20.100']).kind,'manual');
});
