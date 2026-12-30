export const modules = [
 {id:'examen',permission:'examen',name:'Examen ARY',group:'Formación',icon:'EX',description:'Evaluaciones de conocimientos y resultados.'},
 {id:'capacitacion-nuevos',permission:'Capacitacion A Personal de nuevo ingreso',name:'Capacitación',group:'Formación',icon:'CA',description:'Seguimiento al personal de nuevo ingreso.',env:'ARY_CAPACITACION_URL',fallback:'http://127.0.0.1:4001'},
 {id:'revision-encargados',permission:'Revision a encargdo de estacion',name:'Revisión de encargados',group:'Operación',icon:'RE',description:'Revisión semanal, bitácoras y reportes.',env:'ARY_REVISION_URL',fallback:'http://127.0.0.1:4025'},
 {id:'evaluacion-promotores',permission:'Check List Promotores',name:'Evaluación de promotores',group:'Operación',icon:'EP',description:'Checklists, firmas, bitácoras y reportes.',env:'ARY_PROMOTORES_URL',fallback:'http://127.0.0.1:4086'},
 {id:'auditoria-estacion',permission:'Check List',name:'Auditoría de estaciones',group:'Control',icon:'AU',description:'Evidencias, pendientes, aprobaciones y reportes.',env:'ARY_AUDITORIA_URL',fallback:'https://10.20.20.154:3888'},
 {id:'inventarios-combustible',permission:'Inventarios Combustible',name:'Inventarios de combustible',group:'Control',icon:'IN',description:'Existencias, compras, pipas y costos.',env:'ARY_INVENTARIOS_URL',fallback:'https://10.20.20.154:8090'},
 {id:'flotillas-vencimientos',permission:'Tarjetas por vencer',name:'Tarjetas de flotillas por vencer',group:'Control',icon:'TV',description:'Reporte de vencimientos de Polaris, solo lectura.'},
 {id:'cobranza',permission:'Cobranza · Bitácoras',name:'Cartera de clientes',adminName:'Cartera de clientes · Bitácoras',group:'Control',icon:'CO',description:'Importar el corte diario de saldos y consultar vencimientos.'},
 {id:'cobranza-estadisticas',permission:'Cobranza · Estadísticas',name:'Cartera de clientes · Estadísticas',parent:'cobranza',group:'Control',icon:'CE',description:'Seguimiento de cargas diarias y accesos al portal.'},
 {id:'cobranza-monitoreo',permission:'Cobranza · Monitoreo',name:'Cartera de clientes · Monitoreo',parent:'cobranza',group:'Control',icon:'CM',description:'Bitácora de accesos, carga de PDF y consultas por colaborador.'},
 {id:'scanner-tickets',permission:'Scanner Tickets y Vales',name:'Scanner Tickets y Vales',adminName:'Scanner · Escanear y guardar',group:'Control',icon:'SC',description:'Captura continua de tickets y vales con Canon.'},
 {id:'scanner-carpetas',permission:'Carpetas Scanner',name:'Carpetas Scanner',adminName:'Scanner · Ver carpetas',parent:'scanner-tickets',group:'Control',icon:'SC',description:'Explorador de archivos y comprobantes; solo consulta.'},
 {id:'scanner-bitacora',permission:'Bitácora Scanner',name:'Bitácora Scanner',adminName:'Scanner · Ver bitácora',parent:'scanner-tickets',group:'Control',icon:'SC',description:'Consultar y corregir los comprobantes digitalizados.'},
 {id:'facturacion-monitor',permission:'Monitor de facturación',name:'Monitor de facturación',group:'Control',icon:'MO',description:'Solicitudes, cola, folios y actividad del bot.'},
 {id:'chatgpt-contabilidad',permission:'ChatGPT Contabilidad',name:'ChatGPT Contabilidad',group:'Colaboración',icon:'IA',description:'Acceso a ChatGPT oficial con tu propia cuenta.'},
 {id:'reuniones',permission:'Reuniones',name:'Reuniones',group:'Colaboración',icon:'VI',description:'Sala semanal de Google Meet y recordatorios.'}
];
export const moduleById = id => modules.find(m=>m.id===id);
export const isAdmin = u => { const owner=String(process.env.ARY_SUPERADMIN_EMAIL||'').trim().toLowerCase(); return Boolean(owner && u?.activo===true && String(u.correo||'').trim().toLowerCase()===owner && String(u.rol||'').trim().toLowerCase()==='superadmin'); };
export const canManageUsers=u=>isAdmin(u)||(u?.activo===true&&String(u.rol||'').trim().toLowerCase()==='admin');
export const canManageTarget=(u,t,a)=>{if(!canManageUsers(u)||!t)return false;const r=String(t.rol||'').trim().toLowerCase();return isAdmin(u)?r!=='superadmin'||Number(u.id)===Number(t.id):['permisos','password'].includes(a)&&['contador','cajero','supervisor','colaborador'].includes(r);};
export const canUse = (u,m) => Boolean(u && m && (isAdmin(u) || (Array.isArray(u.apps)&&u.apps.includes(m.permission))));
export const canOpenModule=(u,m)=>Boolean(m&&(canUse(u,m)||(modules.some(x=>x.parent===m.id&&canUse(u,x)))));
export const canAssignModule=(u,m)=>!['cobranza-estadisticas','cobranza-monitoreo'].includes(m.id)||isAdmin(u);
export const visibleModules=u=>modules.filter(m=>!m.parent&&canOpenModule(u,m));
export const EXAM_PATH='/modulos/examen/evaluacion/';
export const modulePath = id => id==='examen'?EXAM_PATH:id==='reuniones'?'/reuniones':'/modulos/'+id+'/';
