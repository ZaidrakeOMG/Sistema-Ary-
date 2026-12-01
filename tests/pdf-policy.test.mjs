import {test} from 'node:test';import assert from 'node:assert/strict';import {supported,selectBetter,TARGET,INPUT_MAX} from '../src/lib/pdf-tools.mjs';
test('target uses decimal MB',()=>assert.equal(TARGET,2000000));
test('supported formats and executable exclusions',()=>{for(const ext of ['pdf','docx','xlsx','pptx','jpg','png'])assert.ok(supported('file.'+ext));for(const ext of ['exe','bat','rar','zip','docm'])assert.ok(!supported('file.'+ext))});
test('does not replace with a larger result',()=>assert.equal(selectBetter(Buffer.alloc(4),Buffer.alloc(8)).length,4));

import {inputLimit,compressionArgs} from '../src/lib/pdf-limits.mjs';
test('admite 100 MB y 200 MB por defecto, ajustable hasta 500 MB',()=>{assert.equal(inputLimit(),200000000);assert.equal(inputLimit('100'),100000000);assert.equal(inputLimit('500'),500000000);assert.equal(inputLimit('25'),200000000);assert.ok(INPUT_MAX>=100000000);});
test('compresion de imagenes permite recomprimir JPEG y ajustar resolucion',()=>{const args=compressionArgs('original.pdf','opt.pdf',150);assert.ok(args.includes('-dPassThroughJPEGImages=false'));assert.ok(args.includes('-dColorImageResolution=150'));assert.ok(args.includes('-dSAFER'));});
