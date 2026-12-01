import path from 'node:path';
export const services=[
 {id:'revision-encargados',folder:'revision encargados de estacion',file:'server.js',sourceEnv:'.env',originalPort:4025,port:14025,variable:'ARY_REVISION_URL'},
 {id:'capacitacion-nuevos',folder:'Capacitacion  nuevos',file:'server.js',sourceEnv:'.env',originalPort:4001,port:14001,variable:'ARY_CAPACITACION_URL'},
 {id:'evaluacion-promotores',folder:'evaluacion promoteres',file:'server/index.js',sourceEnv:'.env',originalPort:4086,port:14086,variable:'ARY_PROMOTORES_URL'},
 {id:'auditoria-estacion',folder:'auditoria-estacion',file:'server.js',sourceEnv:'backend/.env',originalPort:3888,port:13888,variable:'ARY_AUDITORIA_URL'},
 {id:'inventarios-combustible',folder:'inventarios-combustible - copia',file:'server.js',sourceEnv:'.env',originalPort:8090,port:18090,variable:'ARY_INVENTARIOS_URL'}
];
export const root=process.cwd();
export const directory=s=>path.join(root,'services',s.id);

export function integratedURL(s){return 'http://127.0.0.1:'+s.port;}
