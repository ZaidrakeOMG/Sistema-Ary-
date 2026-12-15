// SQL de instalación compartido por el arranque, las solicitudes y el comando de mantenimiento.
export const scannerMigrationSQL="IF DB_NAME() <> N'ARY_SISTEMA' THROW 50001, 'Ejecutar exclusivamente en ARY_SISTEMA', 1;\nSET XACT_ABORT ON;\nBEGIN TRY\n BEGIN TRANSACTION;\n DECLARE @scannerLock int;\n EXEC @scannerLock=sys.sp_getapplock @Resource=N'ARY_SISTEMA.ScannerDocumentos.Schema', @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=5000;\n IF @scannerLock<0 THROW 50002, 'No se obtuvo el bloqueo de migracion Scanner', 1;\nIF OBJECT_ID(N'dbo.ScannerDocumentos',N'U') IS NULL\nBEGIN\n CREATE TABLE dbo.ScannerDocumentos(\n  Id uniqueidentifier NOT NULL PRIMARY KEY,\n  Tipo nvarchar(30) NOT NULL CHECK(Tipo IN (N'ARY Vales',N'Vales prepagados',N'Flotillas')),\n  Documento nvarchar(10) NOT NULL CHECK(Documento IN (N'Ticket',N'Vale')),\n  Folio nvarchar(100) NOT NULL, Cliente nvarchar(150) NOT NULL, Estacion nvarchar(100) NOT NULL,\n  FechaVenta date NULL, Estado nvarchar(15) NOT NULL CHECK(Estado IN (N'Pendiente',N'Validado')),\n  Importe decimal(18,2) NULL, RutaImagen nvarchar(600) NOT NULL, RutaOriginal nvarchar(600) NOT NULL,\n  Huella char(64) NOT NULL, NombreOriginal nvarchar(180) NOT NULL, Pagina int NOT NULL,\n  Extension varchar(3) NOT NULL CHECK(Extension IN ('png','jpg')),\n  TextoOCR nvarchar(max) NOT NULL, Aviso nvarchar(400) NOT NULL,\n  UsuarioId int NOT NULL, CreadoUtc datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),\n  ModificadoUtc datetime2 NULL, ModificadoPor int NULL,\n  Historial nvarchar(max) NOT NULL DEFAULT N'[]'\n );\n CREATE UNIQUE INDEX UX_Scanner_Huella ON dbo.ScannerDocumentos(Tipo,Documento,Huella);\n CREATE INDEX IX_Scanner_Folio ON dbo.ScannerDocumentos(Tipo,Estacion,Folio,FechaVenta);\n CREATE INDEX IX_Scanner_Fecha ON dbo.ScannerDocumentos(FechaVenta DESC,CreadoUtc DESC);\nEND;\n\nIF COL_LENGTH('dbo.ScannerDocumentos','FechaArchivo') IS NULL\n ALTER TABLE dbo.ScannerDocumentos ADD FechaArchivo date NULL;\n\nIF COL_LENGTH('dbo.ScannerDocumentos','NoCliente') IS NULL\n ALTER TABLE dbo.ScannerDocumentos ADD NoCliente int NULL;\n\nIF COL_LENGTH('dbo.ScannerDocumentos','GrupoId') IS NULL\n ALTER TABLE dbo.ScannerDocumentos ADD GrupoId uniqueidentifier NULL;\nIF COL_LENGTH('dbo.ScannerDocumentos','CapturaId') IS NULL\n ALTER TABLE dbo.ScannerDocumentos ADD CapturaId uniqueidentifier NULL;\nIF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.ScannerDocumentos') AND name=N'IX_Scanner_Grupo')\n EXEC(N'CREATE INDEX IX_Scanner_Grupo ON dbo.ScannerDocumentos(GrupoId, CapturaId)');\n COMMIT TRANSACTION;\nEND TRY\nBEGIN CATCH\n IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;\n THROW;\nEND CATCH;\n";
const prepared=new WeakMap();
const required=['Id','Tipo','Documento','Folio','Cliente','Estacion','FechaVenta','Estado','Importe','RutaImagen','RutaOriginal','Huella','NombreOriginal','Pagina','Extension','TextoOCR','Aviso','UsuarioId','CreadoUtc','ModificadoUtc','ModificadoPor','Historial','NoCliente','GrupoId','CapturaId','FechaArchivo'];
export async function inspectScannerSchema(pool){
 const result=await pool.request().query("SELECT DB_NAME() AS base; SELECT name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.ScannerDocumentos',N'U');");
 const base=result.recordsets[0][0]?.base;
 if(String(base).toUpperCase()!=='ARY_SISTEMA')throw Object.assign(Error('Scanner requiere ARY_SISTEMA; la conexión apunta a otra base.'),{status:503});
 const names=new Set(result.recordsets[1].map(r=>r.name.toLowerCase()));
 return required.filter(n=>!names.has(n.toLowerCase()));
}
export function ensureScannerSchema(pool){
 if(prepared.has(pool))return prepared.get(pool);
 const job=(async()=>{
  let missing=await inspectScannerSchema(pool);
  if(missing.length){await pool.request().batch(scannerMigrationSQL);missing=await inspectScannerSchema(pool);}
  if(missing.length)throw Object.assign(Error('Esquema ScannerDocumentos incompleto: '+missing.join(', ')),{status:503});
  return pool;
 })().catch(e=>{prepared.delete(pool);throw e;});
 prepared.set(pool,job);return job;
}
