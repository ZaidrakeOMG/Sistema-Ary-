export const STATIONS=Object.freeze([
 {id:6953,name:'ARY SUPER SERVICIOS I'}, {id:4376,name:'ARY SUPER SERVICIOS II'},
 {id:4837,name:'ARY SUPER SERVICIOS III'}, {id:5522,name:'ARY SUPER SERVICIOS IV'},
 {id:9427,name:'ARY SUPER EXPRESS V'}, {id:11507,name:'ARY SUPER SERVICIOS VI'},
 {id:6086,name:'SERVICIO APACHE'}
]);
export const MAX_PDF_BYTES=12*1024*1024;
export const MAX_PAGES=250;
export function localDay(date=new Date()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function isoDate(raw){
 const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
 if(!m)throw new Error('Fecha inválida en el reporte');
 const iso=m[3]+'-'+m[2]+'-'+m[1],d=new Date(iso+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==iso)throw new Error('Fecha inválida en el reporte');
 return iso;
}
export function daysDue(asOf,due){return due==null?null:Math.round((Date.parse(asOf+'T00:00:00Z')-Date.parse(due+'T00:00:00Z'))/86400000);}
export function classify(days,threshold=15){return days==null?'sin_vencimiento':days>0?'vencido':days===0?'hoy':days>=-threshold?'proximo':'vigente';}
export function amountCents(raw){
 if(!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(raw))throw new Error('Saldo inválido en el reporte');
 const n=Number(raw.replace(/,/g,'').replace('.',''));
 if(!Number.isSafeInteger(n)||Math.abs(n)>99999999999999)throw new Error('Saldo fuera de rango');
 return n;
}
export function linesFromItems(items){
 const sorted=items.filter(i=>typeof i.str==='string'&&i.str.trim()&&i.transform).map(i=>({x:i.transform[4],y:i.transform[5],str:i.str.trim()})).sort((a,b)=>b.y-a.y||a.x-b.x);
 const groups=[];
 for(const item of sorted){let g=groups.at(-1);if(!g||g.y-item.y>2.5){g={y:item.y,items:[]};groups.push(g);}g.items.push(item);}
 return groups.map(g=>g.items.sort((a,b)=>a.x-b.x).map(i=>i.str).join(' ').replace(/\s+/g,' ').trim());
}
const TOTAL=/^(Total por Cliente|Total Estaci[oó]n de Servicio|Total Reporte)\s+Documentos:\s*([\d,]+)\s+(-?[\d,]+\.\d{2})$/i;
const DATE='(\\d{2}/\\d{2}/\\d{4})';
const FACTURA=new RegExp('^Factura\\s+(\\S+)\\s+(\\S+)\\s+'+DATE+'\\s+'+DATE+'(?:\\s+(-?[\\d,]+))?\\s+(-?[\\d,]+\\.\\d{2})$','i');
const OTHER=new RegExp('^(Notas?|Transacciones)\\s+'+DATE+'\\s+(-?[\\d,]+\\.\\d{2})$','i');
function assertTotal(rows,count,cents,context){if(rows.length!==count||rows.reduce((n,r)=>n+r.saldo_centavos,0)!==cents)throw new Error('El total del PDF no coincide con lo leído ('+context+'). No se guardó nada.');}
export function parseCobranzaPages(pages){
 let reportDate=null,station=null,client=null,allTotal=null,clientRows=[],stationRows=[],clientKey=null,hasHeader=false;
 const rows=[],seenStationTotals=new Set(),stationNames=new Map();
 for(const [pageIndex,lines] of pages.entries()){
  let pageHeader=false;
  for(const raw of lines){
   const line=raw.replace(/\s+/g,' ').trim();
   if(/^Reporte Detallado de Saldos de Cr[eé]dito$/i.test(line)){hasHeader=true;pageHeader=true;continue;}
   const date=/^Transacciones y Notas hasta la fecha contable de:\s*(\d{2}\/\d{2}\/\d{4})$/i.exec(line);
   if(date){const iso=isoDate(date[1]);if(reportDate&&reportDate!==iso)throw new Error('El PDF contiene fechas contables distintas');reportDate=iso;continue;}
   const st=/^Estaci[oó]n:\s*(\d+)\s+(.+)$/i.exec(line);
   if(st){const id=Number(st[1]);if(!STATIONS.some(s=>s.id===id))throw new Error('Estación no reconocida: '+id);
    if(station&&station.id!==id){if(stationRows.length||clientRows.length||!seenStationTotals.has(station.id))throw new Error('Falta total de estación');client=null;clientKey=null;}
    if(stationNames.has(id)&&stationNames.get(id)!==st[2])throw new Error('Nombre de estación inconsistente');
    stationNames.set(id,st[2]);station={id,name:st[2]};continue;}
   const cl=/^Cliente:\s*(\d+)\s+(.+)$/i.exec(line);
   if(cl){if(!station)throw new Error('Cliente sin estación');const key=station.id+':'+cl[1];
    if(clientKey&&clientKey!==key&&clientRows.length)throw new Error('Falta total de cliente');
    client={id:Number(cl[1]),name:cl[2]};clientKey=key;continue;}
   const total=TOTAL.exec(line);
   if(total){const count=Number(total[2].replace(/,/g,'')),cents=amountCents(total[3]);
    if(/^Total por Cliente/i.test(total[1])){assertTotal(clientRows,count,cents,'cliente');clientRows=[];client=null;clientKey=null;}
    else if(/^Total Estaci/i.test(total[1])){if(!station||seenStationTotals.has(station.id)||clientRows.length)throw new Error('Total de estación inesperado');assertTotal(stationRows,count,cents,'estación '+station.id);stationRows=[];seenStationTotals.add(station.id);}
    else{if(allTotal||stationRows.length||clientRows.length)throw new Error('Total general inesperado');assertTotal(rows,count,cents,'reporte');allTotal={count,cents};}
    continue;}
   if(/^Total (por Cliente|Estaci|Reporte)/i.test(line))throw new Error('Total sin formato reconocido, página '+(pageIndex+1));
   if(!/^(Factura\s|Notas?\s|Transacciones\s)/i.test(line))continue;
   if(!station||!client||!reportDate||allTotal||seenStationTotals.has(station.id))throw new Error('Documento sin contexto, página '+(pageIndex+1));
   const f=FACTURA.exec(line),o=OTHER.exec(line);
   if(!f&&!o)throw new Error('Documento sin formato reconocido, página '+(pageIndex+1));
   let row={estacion_id:station.id,estacion_nombre:station.name,cliente_id:client.id,cliente_nombre:client.name,pagina:pageIndex+1};
   if(f){const fecha=isoDate(f[3]),vence=isoDate(f[4]),dias=daysDue(reportDate,vence),printed=f[5]==null?0:Number(f[5].replace(/,/g,''));
    if(dias!==printed)throw new Error('Días de vencimiento inconsistentes, página '+(pageIndex+1));
    Object.assign(row,{tipo:'Factura',serie:f[1],folio:f[2],fecha_documento:fecha,fecha_vencimiento:vence,dias_reporte:printed,saldo_centavos:amountCents(f[6])});
   }else Object.assign(row,{tipo:/^nota/i.test(o[1])?'Notas':'Transacciones',serie:null,folio:null,fecha_documento:isoDate(o[2]),fecha_vencimiento:null,dias_reporte:null,saldo_centavos:amountCents(o[3])});
   rows.push(row);clientRows.push(row);stationRows.push(row);
  }
  if(!pageHeader)throw new Error('La página '+(pageIndex+1)+' no tiene el encabezado esperado de cobranza');
 }
 if(!hasHeader||!reportDate||!allTotal||stationRows.length||clientRows.length||seenStationTotals.size!==stationNames.size)throw new Error('Reporte incompleto o formato distinto al esperado');
 return {fecha_contable:reportDate,paginas:pages.length,total_documentos:allTotal.count,total_centavos:allTotal.cents,estaciones:[...stationNames].map(([id,name])=>({id,name})),rows};
}
export async function parseCobranzaPdf(buffer){
 if(!buffer?.length||buffer.length>MAX_PDF_BYTES||Buffer.from(buffer.subarray(0,5)).toString()!=='%PDF-')throw new Error('Selecciona un PDF válido de hasta 12 MB');
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const task=getDocument({data:new Uint8Array(buffer),isEvalSupported:false,stopAtErrors:true,verbosity:0});
 try{const doc=await task.promise;if(doc.numPages<1||doc.numPages>MAX_PAGES)throw new Error('El PDF supera 250 páginas');const pages=[];
 for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i),text=await page.getTextContent();pages.push(linesFromItems(text.items));page.cleanup();}
 return parseCobranzaPages(pages);
 }finally{await task.destroy();}
}
