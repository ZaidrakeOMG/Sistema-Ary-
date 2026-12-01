import path from 'node:path';
export const services=[
 {id:'revision-encargados',folder:'revision encargados de estacion',file:'server.js',sourceEnv:'.env',port:4025,variable:'ARY_REVISION_URL'},
 {id:'capacitacion-nuevos',folder:'Capacitacion  nuevos',file:'server.js',sourceEnv:'.env',port:4001,variable:'ARY_CAPACITACION_URL'},
 {id:'evaluacion-promotores',folder:'evaluacion promoteres',file:'server/index.js',sourceEnv:'.env',port:4086,variable:'ARY_PROMOTORES_URL'},
 {id:'auditoria-estacion',folder:'auditoria-estacion',file:'server.js',sourceEnv:'backend/.env',port:3888,variable:'ARY_AUDITORIA_URL'},
 {id:'inventarios-combustible',folder:'inventarios-combustible - copia',file:'server.js',sourceEnv:'.env',port:8090,variable:'ARY_INVENTARIOS_URL'}
];
export const root=process.cwd();
export const directory=s=>path.join(root,'services',s.id);
