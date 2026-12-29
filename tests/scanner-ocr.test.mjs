import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import sharp from 'sharp';
import {readFolios,planDocuments,documentKind,documentLabel,analyzePage,documentImage} from '../src/lib/scanner-ocr.mjs';
import {checkGroup,parseManifest} from '../src/lib/scanner.mjs';
test('identifica únicamente folios etiquetados y preserva ceros iniciales',()=>{
 assert.deepEqual(readFolios('Folio de venta: 000412\nNo. cliente 456\nTotal 12.45'),['000412']);
 assert.deepEqual(readFolios('TICKET NO: AB-10249'),['AB-10249']);
 assert.deepEqual(readFolios('F0LIO: 8102\nFecha 20/12/2026'),['8102']);
 assert.deepEqual(readFolios('Cliente: 123456\nFolio: 20/12/2026'),[]);
});
const mockWords=(x,y,n,heading='TICKET')=>[{x,y,w:95,h:18,text:heading},{x,y:y+35,w:45,h:18,text:'FOLIO:'},{x:x+56,y:y+35,w:75,h:18,text:String(n)},{x,y:y+75,w:100,h:18,text:'ESTACION'},{x,y:y+110,w:80,h:18,text:'TOTAL'}];
test('cuatro tickets en una hoja se convierten en cuatro documentos con folios y recortes',()=>{
 const words=[...mockWords(30,30,10111),...mockWords(500,30,20222),...mockWords(30,600,30333),...mockWords(500,600,40444)];
 const docs=planDocuments(words,900,1000,'Flotillas','Ticket');
 assert.deepEqual(docs.map(d=>d.folio),['10111','20222','30333','40444']);assert.ok(docs.every(d=>d.kind==='Ticket'));assert.equal(new Set(docs.map(d=>JSON.stringify(d.rect))).size,4);
});
test('una hoja mixta de crédito conserva un ticket y tres vales',()=>{
 const words=[...mockWords(30,30,10111,'TICKET'),...mockWords(500,30,20222,'VALE'),...mockWords(30,600,30333,'VALE'),...mockWords(500,600,40444,'VALE')];
 const docs=planDocuments(words,900,1000,'ARY Vales','Ticket');assert.deepEqual(docs.map(d=>d.kind),['Ticket','Vale','Vale','Vale']);
});
test('clasificación y nombre diferencian tickets de flotilla y tickets de vale prepagado',()=>{
 assert.equal(documentKind('Flotillas','VALE', 'Vale'),'Ticket');
 assert.equal(documentKind('Vales prepagados','TICKET\nVALE PREPAGADO','Vale'),'Ticket');assert.equal(documentKind('Vales prepagados','VALE PREPAGADO','Vale'),'Ticket');
 assert.equal(documentKind('ARY Vales','VALE DE COMBUSTIBLE','Ticket'),'Vale');
 assert.equal(documentLabel('Flotillas','Ticket'),'Ticket flotilla');assert.equal(documentLabel('Vales prepagados','Ticket'),'Ticket vale prepagado');
});
test('manifiesto permite corregir y agregar folios sin aceptar fuentes inválidas o repetidas',()=>{
 const docs=[{source:0,page:1,folio:'12345',kind:'Ticket',ocr:'FOLIO: 12345',rect:null}];
 const encode=x=>encodeURIComponent(JSON.stringify(x));
 assert.deepEqual(parseManifest(encode([{source:0,folio:'00123',kind:'Ticket'},{source:0,folio:'00456',kind:'Vale'}]),docs).map(d=>d.folio),['00123','00456']);
 assert.throws(()=>parseManifest(encode([{source:2,folio:'10',kind:'Ticket'}]),docs));assert.throws(()=>parseManifest(encode([{source:0,folio:'',kind:'Ticket'}]),docs));
 assert.throws(()=>parseManifest(encode([{source:0,folio:'1A',kind:'Ticket'},{source:0,folio:'1a',kind:'Ticket'}]),docs));
});
test('varios tickets y vales pueden pertenecer al mismo grupo sin cambiar cliente o estación',()=>{
 const user={id:7},client={number:401},input={kind:'Ticket',type:'Flotillas',station:'ARY I'},ids={groupId:'a',captureId:'b'},r={userId:7,clientNo:401,type:'Flotillas',kind:'Ticket',captureId:'a',station:'ARY I'};
 assert.equal(checkGroup([r],input,client,user,ids,true),r);
 assert.throws(()=>checkGroup([r],{...input,station:'ARY II'},client,user,ids,true));
 assert.throws(()=>checkGroup([r],input,{number:2},user,ids,true));
});
test('bitácora oculta columnas solicitadas y muestra todos los folios del grupo',()=>{
 const page=readFileSync(new URL('../src/components/ScannerConsultas.astro',import.meta.url),'utf8'),ui=readFileSync(new URL('../public/ary-scanner-consultas.js',import.meta.url),'utf8');
 for(const key of ['date','amount','status','userId'])assert.ok(!page.includes("key:'"+key+"'"));
 assert.match(ui,/r\.folios/);assert.match(ui,/kindLabel\(r\.type,'Ticket',other\)/);
});
test('OCR real opcional de imagen sintética de cuatro tickets',{skip:spawnSync(process.env.ARY_TESSERACT_PATH||'tesseract',['--version']).status!==0},async()=>{
 const work=await mkdtemp(path.join(tmpdir(),'ary-ocr-test-'));
 try{
  const slots=[[90,80,12345],[650,80,23456],[90,900,34567],[650,900,45678]];
  const svg='<svg width="1300" height="1800" xmlns="http://www.w3.org/2000/svg"><rect width="1300" height="1800" fill="white"/>'+slots.map(([x,y,n])=>'<g transform="translate('+x+' '+y+')"><text font-family="sans-serif" font-size="30" y="32">ARY GASOLINERAS</text><text y="82" font-size="26">TICKET FLOTILLA</text><text y="132" font-size="32">FOLIO: '+n+'</text><text y="182" font-size="24">ESTACION 4376</text><text y="240" font-size="24">TOTAL 100.00</text><text y="300" font-size="24">GRACIAS POR SU COMPRA</text></g>').join('')+'</svg>';
  const bytes=await sharp(Buffer.from(svg)).png().toBuffer(),results=await analyzePage(bytes,work,0,'Flotillas','Ticket');
  assert.deepEqual(results.map(x=>x.folio),['12345','23456','34567','45678']);
  for(const doc of results){assert.ok(doc.rect);const meta=await sharp(await documentImage(bytes,doc.rect)).metadata();assert.ok(meta.width<1300&&meta.height<1800);}
 }finally{await rm(work,{recursive:true,force:true});}
});
