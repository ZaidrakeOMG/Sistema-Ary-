import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {moduleById,canUse,canOpenModule,visibleModules} from '../src/lib/modules.mjs';
import {fields,imagePath,validDate,clientNumber,scanDay,detectStation,groupIdentity,checkGroup,groupedImagePath,folderPath,logFilters,pageNumber,mergeClientFolders,folderPage,catalogDirectoryPaths,clientFolderPath,parseScanCrop,croppedScan} from '../src/lib/scanner.mjs';
test('scanner permission and classification',()=>{
 const m=moduleById('scanner-tickets');assert.ok(m);assert.equal(canUse({activo:true,apps:[]},m),false);assert.equal(canUse({activo:true,apps:[m.permission]},m),true);
 assert.equal(validDate('2026-02-30'),false);assert.throws(()=>fields({type:'unknown',kind:'Ticket'}));
 const f=fields({type:'Flotillas',kind:'Ticket',date:'2026-12-15',client:'../../cliente',station:'ARY III',folio:'123'});
 const p=imagePath({...f,id:'00000000-0000-0000-0000-000000000000',ext:'png'});assert.ok(p.startsWith('documentos/'));assert.ok(!p.split('/').includes('..'));assert.ok(p.includes('/2026/2026-12/2026-12-15/'));
});
test('scanner migration only targets ARY_SISTEMA',()=>{const s=readFileSync(new URL('../sql/scanner-tickets.sql',import.meta.url),'utf8');assert.match(s,/DB_NAME\(\) <> N'ARY_SISTEMA'/);assert.match(s,/CREATE TABLE dbo.ScannerDocumentos/);assert.doesNotMatch(s,/DROP TABLE|DELETE FROM|TRUNCATE TABLE/i);assert.match(s,/ALTER TABLE dbo\.ScannerDocumentos ADD NoCliente int NULL/);});

test('captura y bitácora requieren permisos distintos',()=>{const a=moduleById('scanner-tickets'),b=moduleById('scanner-bitacora');assert.equal(canUse({activo:true,apps:[a.permission]},b),false);assert.equal(canUse({activo:true,apps:[b.permission]},a),false);});
test('numero de cliente, fecha y estación OCR',()=>{assert.equal(clientNumber('00401'),401);assert.throws(()=>clientNumber('1 OR 1=1'));assert.equal(scanDay(new Date('2026-12-15T04:30:00Z')),'2026-12-14');assert.equal(detectStation('Estación: 11507'),'11507');assert.equal(detectStation('ARY III'),'ARY III');assert.equal(detectStation('sin estación'),'');});

test('un ticket y varios vales conservan el grupo aunque tengan otros folios',()=>{
 const ids={groupId:'12345678-1234-1234-1234-123456789abc',captureId:'12345678-1234-1234-1234-123456789abd'};
 const user={id:7},client={number:401},input={kind:'Ticket',type:'ARY Vales'};
 assert.deepEqual(groupIdentity(ids),ids);
 assert.equal(checkGroup([],input,client,user,ids),null);
 assert.throws(()=>checkGroup([],{...input,kind:'Vale'},client,user,ids));
 const ticket={...ids,userId:7,clientNo:401,type:input.type,kind:'Ticket',file:'documentos/cliente/Grupo_abc/ticket.png'};
 assert.equal(checkGroup([ticket],{...input,kind:'Vale'},client,user,{...ids,captureId:'12345678-1234-1234-1234-123456789abe'}),ticket);
 assert.throws(()=>checkGroup([ticket],input,client,{id:8},ids));
 assert.throws(()=>checkGroup([ticket],input,client,user,{...ids,captureId:'12345678-1234-1234-1234-123456789abe'}));
 assert.equal(groupedImagePath({id:'vale',ext:'png'},ticket),'documentos/cliente/Grupo_abc/vale.png');
});

test('Scanner tiene una entrada de navegación y tres permisos independientes',()=>{
 const main=moduleById('scanner-tickets'),folder=moduleById('scanner-carpetas'),log=moduleById('scanner-bitacora');
 for(const m of [main,folder,log]){const u={activo:true,apps:[m.permission]};assert.equal(canOpenModule(u,main),true);assert.deepEqual(visibleModules(u).map(x=>x.id),['scanner-tickets']);for(const n of [main,folder,log])assert.equal(canUse(u,n),n===m);}
 assert.equal(canOpenModule({activo:true,apps:[]},main),false);
});
test('filtros y navegación de carpetas validados',()=>{
 assert.deepEqual(folderPath('["ARY Vales","I:401","ARY III"]'),['ARY Vales','I:401','ARY III']);
 assert.throws(()=>folderPath('["otra"]'));assert.throws(()=>folderPath('{"a":1}'));assert.throws(()=>pageNumber('0'));
 assert.equal(logFilters({search:'401',page:'2'}).page,2);
 assert.throws(()=>logFilters({from:'2026-12-16',to:'2026-12-15'}));
});
test('endpoints de consulta aplican permisos por separado',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const f=read('src/pages/modulos/scanner-tickets/api/carpetas.js'),b=read('src/pages/modulos/scanner-tickets/api/bitacora.js'),c=read('src/pages/modulos/scanner-tickets/api/documentos.js');
 assert.match(f,/moduleById\('scanner-carpetas'\)/);assert.doesNotMatch(f,/function POST/);
 assert.match(b,/moduleById\('scanner-bitacora'\)/);assert.match(c,/moduleById\('scanner-tickets'\)/);
});

test('instalador Canon integrado exige permiso de captura',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const endpoint=read('src/pages/modulos/scanner-tickets/api/instalador.js');assert.match(endpoint,/moduleById\('scanner-tickets'\)/);assert.match(endpoint,/Content-Disposition/);const bat=read('src/assets/COMUNICAR_ESCANER_ARY.bat');assert.match(bat,/https:\/\/sistemaary:28080/);assert.match(bat,/CommonStartup/);assert.match(bat,/127\.0\.0\.1/);const page=read('src/pages/modulos/scanner-tickets/index.astro');assert.match(page,/api\/instalador/);});

test('el instalador permite iniciar el agente sin descargar otra vez',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const bat=read('src/assets/COMUNICAR_ESCANER_ARY.bat');assert.match(bat,/Register-CanonProtocol/);assert.match(bat,/Has-CanonProtocol/);assert.match(bat,/Confirm-Local/);assert.match(read('src/pages/modulos/scanner-tickets/index.astro'),/arys-canon:\/\/connect/);});

test('Canon corrige origen HTTPS y repara instalaciones antiguas',()=>{const bat=readFileSync(new URL('../src/assets/COMUNICAR_ESCANER_ARY.bat',import.meta.url),'utf8');assert.match(bat,/\$origin='https:\/\/sistemaary:28080'/);assert.match(bat,/Current-Install/);assert.match(bat,/Stop-InstalledWorker/);assert.match(bat,/Start-InteractiveAgent/);assert.match(bat,/CommonStartup/);assert.match(bat,/CreateShortcut/);});

test('carpetas muestran clientes Polaris vacíos y preservan los históricos',()=>{
 const folders=mergeClientFolders([{NoCliente:401,NombreCompleto:'Cliente A'},{NoCliente:354,NombreCompleto:'Cliente B'}],[{key:'I:401',label:'Nombre antiguo',count:3},{key:'N:Histórico',label:'Histórico',count:1}]);
 assert.deepEqual(folders.find(f=>f.key==='I:354'),{key:'I:354',label:'354 · Cliente B',count:0});
 assert.equal(folders.find(f=>f.key==='I:401').count,3);
 assert.ok(folders.some(f=>f.key==='N:Histórico'));
 assert.equal(folderPage(folders,1,'historico').total,1);
 assert.equal(folderPage(folders,1,'354').folders[0].key,'I:354');
 assert.equal(folderPage(Array.from({length:61},(_,i)=>({label:String(i)})),1).more,true);
});

test('scanner separa sus tres apartados sin desmontar capturas pendientes',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const page=read('src/pages/modulos/scanner-tickets/index.astro'),consultas=read('src/components/ScannerConsultas.astro'),tabs=read('public/ary-scanner-tabs.js');
 assert.match(page,/role="tablist"/);assert.match(page,/data-scanner-tab/);
 assert.match(page,/hidden=\{initial!=='scanner-captura'\}/);
 assert.match(consultas,/hidden=\{initial!=='scanner-carpetas'\}/);
 assert.match(consultas,/hidden=\{initial!=='scanner-bitacora'\}/);
 assert.match(tabs,/panels\[n\]\.hidden=!selected/);
 assert.match(tabs,/ary-scanner-tab/);assert.doesNotMatch(tabs,/location\.reload|innerHTML|replaceChildren/);
 assert.match(read('public/ary-scan-capture.js'),/ary-scanner-tab/);
 assert.match(read('public/ary-scanner-consultas.js'),/ary-scanner-tab/);
});

test('se preparan directorios físicos de cada cliente en las tres categorías',()=>{
 const c=[{NoCliente:401,NombreCompleto:'Cliente A'},{NoCliente:354,NombreCompleto:'Cliente B'}];
 const dirs=catalogDirectoryPaths(c);
 assert.equal(dirs.length,9);
 for(const type of ['Flotillas','ARY Vales','Vales prepagados']){
  const folder=clientFolderPath(type,401,'Cliente A');
  assert.ok(dirs.includes(folder));assert.match(folder,/401 Cliente A/);
  assert.ok(imagePath({type,clientNo:401,client:'Cliente A',id:'abc',ext:'png'}).startsWith(folder+'/'));
 }
 assert.ok(catalogDirectoryPaths([{NoCliente:5,NombreCompleto:'../../x'}]).every(p=>!p.split('/').includes('..')));
});

test('recorte válido conserva resolución y rechaza coordenadas fuera de la imagen',async()=>{
 const sharp=(await import('sharp')).default;
 const original=await sharp({create:{width:200,height:300,channels:3,background:'white'}}).png().toBuffer();
 assert.deepEqual(parseScanCrop('[20,30,80,140]'),{left:20,top:30,width:80,height:140});
 const out=await croppedScan(original,parseScanCrop('[20,30,80,140]'));
 const meta=await sharp(out).metadata();assert.equal(meta.width,80);assert.equal(meta.height,140);
 assert.equal((await sharp(original).metadata()).height,300);
 assert.throws(()=>parseScanCrop('[0,0,-5,100]'));
 await assert.rejects(croppedScan(original,parseScanCrop('[190,0,80,100]')));
});
test('recorte de captura se envía como coordenadas con el archivo original',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const ui=read('public/ary-scan-capture.js'),lib=read('src/lib/scanner.mjs');
 assert.match(ui,/q\.set\('crop',JSON\.stringify\(x\.crop\)\)/);
 assert.match(ui,/body:x\.blob/);
 assert.match(lib,/put\(original,b\)/);
 assert.match(lib,/raw=await fs\.readFile\(f\)/);assert.match(lib,/croppedScan\(raw,crop\)/);
});

test('preparación de Scanner se ejecuta automáticamente, valida base y reintenta si falla',async()=>{
 const {ensureScannerSchema,scannerMigrationSQL}=await import('../src/lib/scanner-schema.mjs');
 const columns=['Id','Tipo','Documento','Folio','Cliente','Estacion','FechaVenta','Estado','Importe','RutaImagen','RutaOriginal','Huella','NombreOriginal','Pagina','Extension','TextoOCR','Aviso','UsuarioId','CreadoUtc','ModificadoUtc','ModificadoPor','Historial','NoCliente','GrupoId','CapturaId','FechaArchivo'];
 let migrated=false,batches=0;
 const fake={request:()=>({query:async()=>({recordsets:[[{base:'ARY_SISTEMA'}],(migrated?columns:[]).map(name=>({name}))]}),batch:async sql=>{assert.equal(sql,scannerMigrationSQL);batches++;migrated=true;}})};
 await Promise.all([ensureScannerSchema(fake),ensureScannerSchema(fake)]);
 assert.equal(batches,1);await ensureScannerSchema(fake);assert.equal(batches,1);
 const wrong={request:()=>({query:async()=>({recordsets:[[{base:'Polaris'}],[]]}),batch:async()=>assert.fail('No debe escribir en Polaris')})};
 await assert.rejects(ensureScannerSchema(wrong),/otra base/);
 let attempts=0;
 const retry={request:()=>({query:async()=>({recordsets:[[{base:'ARY_SISTEMA'}],[]]}),batch:async()=>{attempts++;throw Error('permiso');}})};
 await assert.rejects(ensureScannerSchema(retry));await assert.rejects(ensureScannerSchema(retry));assert.equal(attempts,2);
 assert.equal(scannerMigrationSQL,readFileSync(new URL('../sql/scanner-tickets.sql',import.meta.url),'utf8'));
 assert.match(readFileSync(new URL('../scripts/start-all.mjs',import.meta.url),'utf8'),/await ensureScannerSchema\(scannerPool\)/);
});

test('las columnas del scanner delimitan alias reservados y distinguen etapas de guardado',()=>{
 const source=readFileSync(new URL('../src/lib/scanner.mjs',import.meta.url),'utf8');
 assert.match(source,/RutaImagen AS \[file\]/);
 assert.doesNotMatch(source,/RutaImagen file[,"]/);
 assert.match(source,/scannerStage\('consulta del grupo en SQL'/);
 assert.match(source,/scannerStage\('insertar registro en SQL'/);
 assert.match(source,/scannerStage\('guardar imagen del comprobante'/);
});

test('estaciones de Scanner tienen claves romanas, APCHE y NoES confirmado de Polaris',async()=>{
 const {scannerStations,stationKey,mergeScannerStations,matchesStation}=await import('../src/lib/scanner-stations.mjs');
 assert.deepEqual(scannerStations,['ARY I','ARY II','ARY III','ARY IV','ARY V','ARY VI','APCHE']);
 assert.equal(stationKey('ARY SUPER SERVICIOS I 6953'),'ARY I');
 assert.equal(stationKey('ARY_6'),'ARY VI');
 assert.equal(stationKey('GASOLINERA APACHE'),'APCHE');
 const rows=mergeScannerStations([{no_es:6953,nombre_estacion:'ARY SUPER SERVICIOS I 6953'}]);
 assert.equal(rows.length,7);assert.equal(rows[0].noEs,6953);assert.equal(rows[1].noEs,null);
 assert.equal(matchesStation('6953',rows[0]),true);assert.equal(matchesStation('ARY II',rows[0]),false);
 assert.equal(mergeScannerStations([{no_es:1,nombre_estacion:'ARY I'},{no_es:2,nombre_estacion:'ARY I'}])[0].noEs,null);
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('public/ary-scan-capture.js'),/station:\$\('station'\)\.value/);
 assert.match(read('src/lib/scanner.mjs'),/r\.station=station;/);
 assert.match(read('services/inventarios-combustible/server.js'),/SELECT NoES AS no_es, Estacion AS nombre_estacion FROM dbo\.Estaciones/);
});

test('buscador de clientes Polaris filtra por nombre, número, acentos y palabras en cualquier orden',async()=>{
 const {filterScannerClients}=await import('../src/lib/scanner.mjs');
 const catalog=[{NoCliente:401,NombreCompleto:'Servicios Especializados Peñoles'},{NoCliente:354,NombreCompleto:'Carlos Pereyra'},{NoCliente:0,NombreCompleto:'Inválido'}];
 assert.deepEqual(filterScannerClients(catalog,'penoles servicios').clients,[{number:401,name:'Servicios Especializados Peñoles'}]);
 assert.equal(filterScannerClients(catalog,'354').clients[0].number,354);
 assert.equal(filterScannerClients(catalog,'a').total,0);
 assert.equal(filterScannerClients(catalog,'no existe').total,0);
 const many=Array.from({length:35},(_,i)=>({NoCliente:i+1,NombreCompleto:'Cliente '+String(i+1).padStart(2,'0')}));
 assert.equal(filterScannerClients(many,'cliente').clients.length,30);assert.equal(filterScannerClients(many,'cliente').more,true);
 assert.equal(filterScannerClients(many,'cliente',2).clients.length,5);
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/pages/modulos/scanner-tickets/api/documentos.js'),/searchScannerClients/);
 assert.match(read('public/ary-scan-capture.js'),/navigator\.clipboard\.writeText/);
 assert.match(read('public/ary-scan-capture.js'),/clientDialog\.showModal/);
});

test('administración agrupa los tres subpermisos Scanner sin cambiar sus claves',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const admin=read('src/pages/admin.astro'),component=read('src/components/AdminScannerPermissions.astro');
 assert.equal((admin.match(/<AdminScannerPermissions /g)||[]).length,2);
 assert.match(admin,/group===group&&!m\.parent/);
 assert.match(component,/checked=\{selected\.includes\(s\.permission\)\}/);
 assert.match(component,/name="apps"/);
 const ids=['scanner-tickets','scanner-carpetas','scanner-bitacora'];
 const permissions=['Scanner Tickets y Vales','Carpetas Scanner','Bitácora Scanner'];
 assert.deepEqual(ids.map(id=>moduleById(id).permission),permissions);
 for(let mask=0;mask<8;mask++){
  const user={activo:true,apps:permissions.filter((_,i)=>mask&(1<<i))};
  assert.equal(canOpenModule(user,moduleById(ids[0])),mask!==0);
  for(const [i,id] of ids.entries())assert.equal(canUse(user,moduleById(id)),Boolean(mask&(1<<i)));
 }
});

test('permisos de estación limitan captura y preservan acceso histórico hasta configurar',async()=>{
 const {scannerStations,scannerStationMarker,scannerStationPermission,assignedScannerStations,allowedScannerStations}=await import('../src/lib/scanner-stations.mjs');
 assert.deepEqual(assignedScannerStations([]),scannerStations);
 assert.deepEqual(assignedScannerStations([scannerStationMarker]),[]);
 assert.deepEqual(allowedScannerStations({activo:true,apps:[scannerStationMarker,scannerStationPermission('ARY IV')]}),['ARY IV']);
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/lib/scanner.mjs'),/allowedScannerStations\(user\)\.includes\(station\)/);
 assert.match(read('src/pages/admin.astro'),/data-station-marker/);
 assert.match(read('src/pages/api/admin.js'),/scannerStationPermissions/);
 assert.doesNotMatch(read('src/pages/modulos/scanner-tickets/index.astro'),/id="scan-kind"/);
 assert.match(read('public/ary-scanner-consultas.js'),/setInterval\(refreshSharedFolders,20000\)/);
 assert.match(read('src/assets/COMUNICAR_ESCANER_ARY.bat'),/6147 600/);
});

test('nombre comercial de crédito conserva la llave histórica y fecha elegida se valida',async()=>{
 const {typeLabel,archiveDate}=await import('../src/lib/scanner.mjs');
 assert.equal(typeLabel('ARY Vales'),'Ary Vales Credito');
 assert.equal(typeLabel('Flotillas'),'Flotillas');
 assert.equal(archiveDate(undefined,'2026-12-15'),'2026-12-15');
 assert.equal(archiveDate('2026-12-10','2026-12-15'),'2026-12-10');
 assert.throws(()=>archiveDate('2026-02-30'));
 assert.throws(()=>archiveDate(''));
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('sql/scanner-tickets.sql'),/ADD FechaArchivo date NULL/);
 assert.match(read('src/lib/scanner.mjs'),/scanDate:filingDate/);
 assert.match(read('src/lib/scanner.mjs'),/anchor\.scanDate!==filingDate/);
 assert.match(read('public/ary-scan-capture.js'),/q\.set\('archiveDate',\$\('date'\)\.value\)/);
 assert.match(read('src/pages/modulos/scanner-tickets/index.astro'),/value="ARY Vales">Ary Vales Credito/);
});

test('bitácora ordena columnas con lista blanca y pagina grupos completos',async()=>{
 const {logSort}=await import('../src/lib/scanner.mjs');
 assert.equal(logSort({}).grouped,true);
 assert.equal(logSort({sort:'clientNo',dir:'asc',grouped:'0'}).order,'[clientNo] ASC,[createdAt] DESC,[id] DESC');
 assert.equal(logSort({grouped:'0'}).grouped,false);
 assert.throws(()=>logSort({sort:'constructor'}));assert.throws(()=>logSort({sort:'Id; DROP TABLE dbo.ScannerDocumentos'}));assert.throws(()=>logSort({dir:'desc;'}));
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const source=read('src/lib/scanner.mjs');
 assert.match(source,/SELECT DISTINCT '\+groupKey/);
 assert.match(source,/WHERE \[groupRank\]=1 ORDER BY/);
 assert.match(source,/WHEN GrupoId IS NULL THEN 'D:'/);
 assert.match(read('src/components/ScannerConsultas.astro'),/data-log-sort=\{c\.key\}/);
 assert.match(read('src/lib/scanner.mjs'),/WHERE GrupoId=@group/);
});

test('visor y PDF multipágina conservan grupo y orden ticket primero',async()=>{
 const {buildScannerPdf}=await import('../src/lib/scanner.mjs');
 const {PDFDocument}=await import('pdf-lib');
 const {default:sharp}=await import('sharp');
 const png=await sharp({create:{width:20,height:30,channels:3,background:'white'}}).png().toBuffer();
 const pdf=await PDFDocument.load(await buildScannerPdf([png,png,png]));
 assert.equal(pdf.getPageCount(),3);
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const mode of ['carpetas','bitacora'])assert.match(read('src/pages/modulos/scanner-tickets/api/'+mode+'.js'),/downloadGroupPdf\(id\)/);
 assert.match(read('public/ary-scanner-consultas.js'),/Página '\+\(docPage\+1\)\+' de '/);
 assert.match(read('src/components/ScannerConsultas.astro'),/PDF · Todas las páginas/);
});
