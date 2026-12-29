import sharp from 'sharp';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
const exec=promisify(execFile);
const toolEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|TEMP|TMP|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMFILES|PROGRAMDATA|TESSDATA_PREFIX|LANG|LC_ALL)$/i.test(k)));
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
const label='(?:F[O0]L[I1L]?[O0]|FOLIO|FOL[ÍI]O)';
const qualifier='(?:\\s+(?:DE\\s+)?(?:VENTA|TICKET|VALE|COMPROBANTE|TRANSACCION|DOCUMENTO))?';
const token='(?:[A-Z]{1,6}[- ]?)?\\d{2,20}';
const folioRE=new RegExp('\\b'+label+qualifier+'\\s*(?:N[Oº°]\\.?|NUM(?:ERO)?\\.?)?\\s*[:#.-]?\\s*('+token+')(?![A-Z0-9/])','gi');
const ticketRE=new RegExp('\\b(?:NO\\.?\\s*(?:DE\\s+)?TICKET|TICKET\\s*(?:NO\\.?|NUM(?:ERO)?\\.?|#|:))\\s*[:#.-]?\\s*('+token+')(?![A-Z0-9/])','gi');
export function readFolios(text){
 // Never treat an isolated number, customer number, date or amount as a folio.
 const s=normalize(text).replace(/\r/g,'');
 const out=[];
 for(const pattern of [folioRE,ticketRE]){pattern.lastIndex=0;for(const m of s.matchAll(pattern)){const value=m[1].replace(/\s+/g,'').trim();if(value&&!out.includes(value))out.push(value);}}
 return out;
}
export function parseTsv(tsv){
 const words=[];
 for(const line of String(tsv).split(/\r?\n/).slice(1)){
  const c=line.split('\t');if(c.length<12||c[0]!=='5')continue;
  const [x,y,w,h,conf]=c.slice(6,11).map(Number),text=c.slice(11).join('\t').trim();
  if(!text||![x,y,w,h,conf].every(Number.isFinite)||w<=0||h<=0||conf<12)continue;
  words.push({x,y,w,h,text,confidence:conf,line:c.slice(1,5).join(':')});
 }return words;
}
export function textLines(words){
 const rows=[];
 for(const w of [...words].sort((a,b)=>a.y+a.h/2-b.y-b.h/2||a.x-b.x)){
  const cy=w.y+w.h/2;
  let row=rows.find(r=>Math.abs(r.cy-cy)<=Math.max(r.height,w.h)*.65);
  if(!row){row={cy,height:w.h,words:[]};rows.push(row);}
  row.words.push(w);row.height=Math.max(row.height,w.h);
 }
 // Split widely-separated columns, even if the OCR returned them on the same baseline.
 return rows.sort((a,b)=>a.cy-b.cy).flatMap(row=>{
  const chunks=[];for(const w of row.words.sort((a,b)=>a.x-b.x)){
   const chunk=chunks.at(-1),prev=chunk?.at(-1);
   if(!prev||w.x-prev.x-prev.w>Math.max(w.h,prev.h)*5)chunks.push([w]);else chunk.push(w);
  }
  return chunks.map(ws=>({words:ws,text:ws.map(w=>w.text).join(' '),x:ws[0].x,y:Math.min(...ws.map(w=>w.y)),w:Math.max(...ws.map(w=>w.x+w.w))-ws[0].x,h:Math.max(...ws.map(w=>w.y+w.h))-Math.min(...ws.map(w=>w.y))}));
 });
}
function anchorsFor(words){
 const lines=textLines(words),anchors=[];
 for(const line of lines){
  const s=normalize(line.text);
  // If a label is split over two OCR blocks, join its nearest aligned next line.
  let found=readFolios(s);
  if(!found.length&&new RegExp('\\b'+label+qualifier+'\\s*[:#.-]?\\s*$','i').test(s)){
   const next=lines.filter(l=>l.y>line.y&&l.y-line.y<line.h*3&&Math.abs(l.x-line.x)<line.h*5).sort((a,b)=>a.y-b.y)[0];
   if(next)found=readFolios(s+' '+next.text);
  }
  for(const f of found){if(!anchors.some(a=>a.folio===f&&Math.abs(a.x-line.x)<line.h*4&&Math.abs(a.y-line.y)<line.h*4))anchors.push({folio:f,x:line.x+line.w/2,y:line.y+line.h/2});}
 }
 return anchors;
}
function inRect(w,r){const x=w.x+w.w/2,y=w.y+w.h/2;return x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h;}
function distinct(anchors){return [...new Set(anchors.map(a=>a.folio))];}
function splitRegion(rect,words,anchors,depth=0){
 const folios=distinct(anchors);
 if(folios.length<2||depth>=7)return [{rect,words,anchors}];
 const heights=words.map(w=>w.h).sort((a,b)=>a-b),median=heights[Math.floor(heights.length/2)]||15;
 const candidates=[];
 for(const axis of ['x','y']){
  const extent=axis==='x'?'w':'h',intervals=words.map(w=>[w[axis],w[axis]+w[extent]]).sort((a,b)=>a[0]-b[0]);let end=intervals[0]?.[1];
  if(end==null)continue;
  for(const [start,finish] of intervals.slice(1)){
   if(start>end){const gap=start-end,cut=(start+end)/2;const left=anchors.filter(a=>a[axis]<cut),right=anchors.filter(a=>a[axis]>=cut);
    if(gap>=median*(axis==='x'?2.8:2.5)&&left.length&&right.length&&distinct(left).some(n=>!distinct(right).includes(n))&&distinct(right).some(n=>!distinct(left).includes(n))){
     const aWords=words.filter(w=>w[axis]+w[extent]/2<cut),bWords=words.filter(w=>w[axis]+w[extent]/2>=cut);
     if(aWords.length>=3&&bWords.length>=3)candidates.push({axis,cut,score:gap/median,left,right,aWords,bWords});
    }
   }end=Math.max(end,finish);
  }
 }
 if(!candidates.length)return [{rect,words,anchors}];
 const c=candidates.sort((a,b)=>b.score-a.score)[0],cut=Math.round(c.cut);
 const a={...rect},b={...rect};if(c.axis==='x'){a.w=cut-rect.x;b.x=cut;b.w=rect.x+rect.w-cut;}else{a.h=cut-rect.y;b.y=cut;b.h=rect.y+rect.h-cut;}
 return [...splitRegion(a,c.aWords,c.left,depth+1),...splitRegion(b,c.bWords,c.right,depth+1)];
}
export function documentKind(type,text,fallback='Ticket'){
 if(type==='Flotillas'||type==='Vales prepagados')return 'Ticket';
 const head=normalize(text).split(/\r?\n/).filter(Boolean).slice(0,12);
 if(head.some(s=>/^\s*(?:TICKET|COMPROBANTE DE VENTA|RECIBO DE VENTA)\b/.test(s)))return 'Ticket';
 if(head.some(s=>/^\s*VALE\s*(?:PREPAGADO|DE COMBUSTIBLE|DE CREDITO|DE GASOLINA|N[Oº°.]|FOLIO|$)/.test(s)))return 'Vale';
 return type==='Vales prepagados'?'Ticket':fallback;
}
export function documentLabel(type,kind){
 if(kind==='Ticket')return type==='Flotillas'?'Ticket flotilla':type==='Vales prepagados'?'Ticket vale prepagado':'Ticket';
 return type==='Vales prepagados'?'Vale prepagado':'Vale';
}
export async function runTsv(file,psm=11){
 const command=process.env.ARY_TESSERACT_PATH||'tesseract',languages=[process.env.ARY_SCANNER_OCR_LANG||'spa+eng','eng'];
 let last;
 for(const lang of new Set(languages)){try{const r=await exec(command,[file,'stdout','-l',lang,'--psm',String(psm),'tsv'],{timeout:45000,maxBuffer:4*1024*1024,windowsHide:true,env:toolEnv()});return parseTsv(r.stdout);}catch(e){last=e;}}
 throw last||Error('OCR no disponible');
}
export function planDocuments(words,width,height,type,fallback){
 const regions=splitRegion({x:0,y:0,w:width,h:height},words,anchorsFor(words));
 const documents=[];
 for(const region of regions.sort((a,b)=>a.rect.y-b.rect.y||a.rect.x-b.rect.x)){
  const text=textLines(region.words).map(l=>l.text).join('\n'),folios=distinct(region.anchors);
  // An unsplittable sheet is retained in full for manual review. Each proposed folio is editable.
  for(const folio of folios.length?folios:['']){
   documents.push({folio,kind:documentKind(type,text,fallback),rect:region.rect,ocr:text.slice(0,12000),
    warning:folios.length>1?'Varios folios en una región sin separación clara; revisa cada comprobante.':!folio?'Folio no identificado. Captúralo mirando el original.':''});
  }
 }
 return documents;
}
export async function analyzePage(bytes,work,index,type,fallback){
 const img=sharp(bytes,{limitInputPixels:50_000_000,failOn:'error'}).rotate();
 const normalized=await img.clone().grayscale().normalize().sharpen().resize({width:4200,height:4200,fit:'inside',withoutEnlargement:true}).png().toBuffer({resolveWithObject:true});
 const file=path.join(work,'ocr-page-'+index+'.png');await fs.writeFile(file,normalized.data);
 const width=normalized.info.width,height=normalized.info.height;
 let words;
 try{words=await runTsv(file,11);if(!words.length)words=await runTsv(file,6);}
 catch{return [{folio:'',kind:documentKind(type,'',fallback),rect:null,ocr:'',warning:'OCR no disponible. Captura el folio manualmente.'}];}
 let docs=planDocuments(words,width,height,type,fallback);
 // When the first pass doesn't find a labelled folio, try block mode on the full image.
 if(docs.length===1&&!docs[0].folio){try{const other=await runTsv(file,6),p=planDocuments(other,width,height,type,fallback);if(p.some(d=>d.folio))docs=p;}catch{}}
 return docs.map(d=>({...d,rect:d.rect.x===0&&d.rect.y===0&&d.rect.w===width&&d.rect.h===height?null:[d.rect.x/width,d.rect.y/height,d.rect.w/width,d.rect.h/height]}));
}
export async function documentImage(bytes,rect){
 if(!rect)return bytes;
 const img=sharp(bytes,{limitInputPixels:50_000_000,failOn:'error'}),m=await img.metadata(),rot=[5,6,7,8].includes(m.orientation),w=rot?m.height:m.width,h=rot?m.width:m.height;
 const left=Math.max(0,Math.floor(rect[0]*w)),top=Math.max(0,Math.floor(rect[1]*h)),right=Math.min(w,Math.ceil((rect[0]+rect[2])*w)),bottom=Math.min(h,Math.ceil((rect[1]+rect[3])*h));
 if(right-left<8||bottom-top<8)throw Error('Recorte OCR demasiado pequeño');
 return img.rotate().extract({left,top,width:right-left,height:bottom-top}).png().toBuffer();
}
