import {test} from 'node:test';import assert from 'node:assert/strict';import {supported,selectBetter,TARGET,INPUT_MAX} from '../src/lib/pdf-tools.mjs';
test('target uses decimal MB',()=>assert.equal(TARGET,2000000));
test('supported formats and executable exclusions',()=>{for(const ext of ['pdf','docx','xlsx','pptx','jpg','png'])assert.ok(supported('file.'+ext));for(const ext of ['exe','bat','rar','zip','docm'])assert.ok(!supported('file.'+ext))});
test('does not replace with a larger result',()=>assert.equal(selectBetter(Buffer.alloc(4),Buffer.alloc(8)).length,4));
