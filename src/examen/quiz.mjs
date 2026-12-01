export function cleanDraft(raw,questions){
 if(!raw||typeof raw.name!=='string'||!raw.name.trim())return null;
 const answers={};for(const q of questions){if(q.options.includes(raw.answers?.[q.id]))answers[q.id]=raw.answers[q.id];}
 const first=questions.findIndex(q=>!Object.hasOwn(answers,q.id));
 const max=first<0?questions.length-1:first;
 const index=Math.max(0,Math.min(max,Number.isInteger(raw.index)?raw.index:0));
 return {name:raw.name.trim().slice(0,150),index,answers,finished:raw.finished===true&&first<0,completedAt:typeof raw.completedAt==='string'&&Number.isFinite(Date.parse(raw.completedAt))?raw.completedAt:null};
}
export function grade(questions,answers){
 const rows=questions.map(q=>({...q,selected:answers[q.id]||'No respondida',correct:answers[q.id]===q.answer}));
 const score=rows.filter(q=>q.correct).length;return {rows,score,total:rows.length,percentage:rows.length?Math.round(score/rows.length*100):0};
}
export function plainQuestion(s){return s.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();}
export function resultText(name,report,date){
 const lines=['Resultados del Examen - ARY','=====================================','','Nombre: '+name,'Fecha: '+date.toLocaleString('es-MX'),'Calificación: '+report.score+' de '+report.total+' ('+report.percentage+'%)','','====================================='];
 const incorrect=report.rows.filter(q=>!q.correct);
 if(incorrect.length){lines.push('PREGUNTAS INCORRECTAS','=====================================','');for(const q of incorrect)lines.push('Pregunta '+q.id+': '+plainQuestion(q.question),'   -> Tu respuesta: "'+q.selected+'"','   -> Respuesta correcta: "'+q.answer+'"','-------------------------------------','');}else lines.push('¡FELICIDADES! TODAS LAS RESPUESTAS FUERON CORRECTAS.','=====================================');
 return lines.join('\r\n');
}
