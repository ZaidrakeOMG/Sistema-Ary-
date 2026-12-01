import {test} from 'node:test';import assert from 'node:assert/strict';import {validOrigin} from '../src/lib/origin.mjs';
const expected='http://10.20.20.154:8788';
test('allows the exact configured origin',()=>{assert.ok(validOrigin(expected,expected));assert.ok(validOrigin(expected,expected+'/'));});
test('rejects absent or foreign origin and incorrect ports or schemes',()=>{for(const o of [null,'null','http://127.0.0.1:8788','http://10.20.20.154:9999','https://10.20.20.154:8788','http://10.20.20.154.evil.test:8788'])assert.equal(validOrigin(o,expected),false);});
test('missing or malformed configuration fails closed',()=>{for(const cfg of [undefined,'','invalid','file:///tmp/','http://user@10.20.20.154:8788',expected+'/login'])assert.equal(validOrigin(expected,cfg),false);});
