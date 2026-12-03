import {editPDF,organizeExcel,excelCSV,TOOL_MAX,EXCEL_MAX} from '../../lib/document-tools.mjs';
let busy=false;
async function readForm(request){
 const type=request.headers.get('content-type')||'';
 if(!type.toLowerCase().startsWith('multipart/form-data;'))throw Error('Formato de carga inválido.');
 const max=TOOL_MAX+65536;const length=Number(request.headers.get('content-length')||0);
 if(length>max||!request.body)throw Error('Carga demasiado grande.');
 const reader=request.body.getReader(),chunks=[];let total=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw Error('Carga demasiado grande.');}chunks.push(value);}}
 finally{reader.releaseLock();}
 return new Response(Buffer.concat(chunks),{headers:{'Content-Type':type}}).formData();
}
export async function POST({request,url}){
 if(busy)return Response.json({error:'Hay otra herramienta en proceso. Intenta nuevamente.'},{status:429});busy=true;
 try{
  const mode=url.searchParams.get('modo');
  if(!['unir','extraer','eliminar','rotar','excel','ordenar','numerar','marca','csv'].includes(mode))throw Error('Operación no soportada.');
  const form=await readForm(request);
  const files=form.getAll('archivo').filter(f=>typeof f!=='string'&&f.size);
  if(['excel','csv'].includes(mode)&&(files.length!==1||files[0].size>EXCEL_MAX))throw Error('Selecciona un Excel de hasta 10 MB.');
  const bytes=mode==='excel'?await organizeExcel(files[0],{trim:form.get('trim')==='on',header:form.get('header')==='on'}):mode==='csv'?await excelCSV(files[0],form.get('sheet')):await editPDF(mode,files,{pages:form.get('pages'),angle:form.get('angle'),watermark:form.get('watermark')});
  if(bytes.length>64_000_000)throw Error('Resultado demasiado grande.');
  return new Response(bytes,{headers:{'Content-Type':mode==='excel'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':mode==='csv'?'text/csv; charset=utf-8':'application/pdf','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){console.error('ARY herramientas:',e.code||e.name);const msg=/^(Selecciona|El rango|Indica páginas|Debes|Rotación|Los PDF|Límite|Excel |XLSX|Hoja|Libro|Carga|Formato de carga|Operación|Resultado)/.test(e.message)?e.message:'No se pudo procesar el archivo. Comprueba que sea válido, compatible y no esté protegido.';
 return Response.json({error:msg},{status:400});}finally{busy=false;}
}
