import {test} from 'node:test';import assert from 'node:assert/strict';import {supported,selectBetter,TARGET,INPUT_MAX} from '../src/lib/pdf-tools.mjs';
test('target uses decimal MB',()=>assert.equal(TARGET,5000000));
test('supported formats and executable exclusions',()=>{for(const ext of ['pdf','docx','xlsx','pptx','jpg','png'])assert.ok(supported('file.'+ext));for(const ext of ['exe','bat','rar','zip','docm'])assert.ok(!supported('file.'+ext))});
test('does not replace with a larger result',()=>assert.equal(selectBetter(Buffer.alloc(4),Buffer.alloc(8)).length,4));

import {inputLimit,compressionArgs} from '../src/lib/pdf-limits.mjs';
test('admite 500 MB por defecto y migra el limite anterior de 200 MB',()=>{assert.equal(inputLimit(),500000000);assert.equal(inputLimit('100'),100000000);assert.equal(inputLimit('200'),500000000);assert.equal(inputLimit('500'),500000000);assert.equal(inputLimit('25'),500000000);assert.ok(INPUT_MAX>=100000000);});
test('compresion de imagenes permite recomprimir JPEG y ajustar resolucion',()=>{const args=compressionArgs('original.pdf','opt.pdf',150);assert.ok(args.includes('-dPassThroughJPEGImages=false'));assert.ok(args.includes('-dColorImageResolution=150'));assert.ok(args.includes('-dSAFER'));});
