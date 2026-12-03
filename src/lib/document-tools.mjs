import {PDFDocument,degrees} from 'pdf-lib';
export const TOOL_MAX=32_000_000;
export const EXCEL_MAX=10_000_000;
export function pageIndices(value,count){
 const result=[],seen=new Set();
 for(const token of String(value||'').split(',')){
  const m=/^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(token);
  if(!m)throw Error('Indica páginas como 1,3-5.');
  const a=Number(m[1]),b=Number(m[2]||m[1]);
  if(a<1||b<a||b>count)throw Error('El rango de páginas no es válido.');
  for(let n=a;n<=b;n++){if(!seen.has(n)){seen.add(n);result.push(n-1);}}
 }
 if(!result.length)throw Error('Selecciona al menos una página.');
 return result;
}
export async function editPDF(mode,files,options={}){
 if(!files.length||files.length>10||files.some(f=>!f.name.toLowerCase().endsWith('.pdf')))throw Error('Selecciona archivos PDF (máximo 10).');
 if(files.reduce((n,f)=>n+f.size,0)>TOOL_MAX)throw Error('Los PDF superan 32 MB en conjunto.');
 if(mode==='unir'&&files.length<2)throw Error('Selecciona al menos dos PDF.');
 if(mode!=='unir'&&files.length!==1)throw Error('Selecciona un único PDF.');
 const output=await PDFDocument.create();let count=0;
 for(const file of files){
  const source=await PDFDocument.load(await file.arrayBuffer());
  const n=source.getPageCount();if(!n||n>2000||count+n>2000)throw Error('Límite de 2000 páginas.');
  let indices=source.getPageIndices();
  if(mode==='extraer')indices=pageIndices(options.pages,n);
  if(mode==='eliminar'){const drop=new Set(pageIndices(options.pages,n));indices=indices.filter(i=>!drop.has(i));if(!indices.length)throw Error('Debes conservar al menos una página.');}
  if(mode==='rotar'&&![90,180,270].includes(Number(options.angle)))throw Error('Rotación inválida.');
  for(const page of await output.copyPages(source,indices)){if(mode==='rotar')page.setRotation(degrees((page.getRotation().angle+Number(options.angle))%360));output.addPage(page);}
  count+=n;
 }
 return Buffer.from(await output.save());
}
// Inspect the central directory before allowing a compressed XLSX into memory.
export function checkWorkbookZip(bytes){
 if(bytes.length>EXCEL_MAX||bytes.length<22)throw Error('Excel inválido o mayor a 10 MB.');
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(bytes.readUInt32LE(i)===0x06054b50&&i+22+bytes.readUInt16LE(i+20)===bytes.length){end=i;break;}}
 if(end<0||bytes.readUInt16LE(end+4)||bytes.readUInt16LE(end+6))throw Error('XLSX inválido.');
 const entries=bytes.readUInt16LE(end+10),size=bytes.readUInt32LE(end+12),start=bytes.readUInt32LE(end+16);
 if(entries>3000||start+size>end||!entries)throw Error('Excel demasiado complejo.');
 let at=start,total=0;
 for(let i=0;i<entries;i++){
  if(at+46>start+size||bytes.readUInt32LE(at)!==0x02014b50)throw Error('XLSX inválido.');
  const n=bytes.readUInt16LE(at+28),extra=bytes.readUInt16LE(at+30),comment=bytes.readUInt16LE(at+32);
  if(at+46+n+extra+comment>start+size)throw Error('XLSX inválido.');
  const name=bytes.toString('utf8',at+46,at+46+n);
  total+=bytes.readUInt32LE(at+24);
  if(total>80_000_000||/vbaProject|externalLinks|embeddings/i.test(name))throw Error('Excel demasiado complejo o con contenido externo.');
  at+=46+n+extra+comment;
 }
}
export async function organizeExcel(file,{trim=false,header=true}={}){
 if(!file.name.toLowerCase().endsWith('.xlsx')||file.size>EXCEL_MAX)throw Error('Selecciona un Excel .xlsx de hasta 10 MB.');
 const bytes=Buffer.from(await file.arrayBuffer());checkWorkbookZip(bytes);
 const {default:ExcelJS}=await import('exceljs');const book=new ExcelJS.Workbook();await book.xlsx.load(bytes);
 let cells=0;
 for(const sheet of book.worksheets){
  if(sheet.rowCount>50000||sheet.columnCount>256||sheet.rowCount*sheet.columnCount>500000)throw Error('Hoja demasiado grande para organizar.');
  const widths=new Map();let first;
  sheet.eachRow(row=>{if(!first)first=row;row.eachCell((cell,col)=>{
   if(++cells>500000)throw Error('Libro demasiado grande para organizar.');
   if(trim&&typeof cell.value==='string'&&!cell.isMerged)cell.value=cell.value.trim();
   const len=String(cell.text||'').split('\n').reduce((m,s)=>Math.max(m,s.length),0);
   widths.set(col,Math.max(widths.get(col)||0,Math.min(45,len+3)));
  });});
  for(const [col,width] of widths){const column=sheet.getColumn(col);if(!column.hidden)column.width=Math.max(12,width);}
  if(header&&first){first.height=Math.max(first.height||0,24);first.eachCell(cell=>{if(!cell.isMerged){cell.font={...cell.font,bold:true,color:{argb:'FFFFFFFF'}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF8E125A'}};cell.alignment={...cell.alignment,vertical:'middle',wrapText:true};}});}
 }
 return Buffer.from(await book.xlsx.writeBuffer());
}
