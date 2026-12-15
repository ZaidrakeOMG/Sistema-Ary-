IF DB_NAME() <> N'ARY_SISTEMA' THROW 50001, 'Ejecutar exclusivamente en ARY_SISTEMA', 1;
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 DECLARE @scannerLock int;
 EXEC @scannerLock=sys.sp_getapplock @Resource=N'ARY_SISTEMA.ScannerDocumentos.Schema', @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=5000;
 IF @scannerLock<0 THROW 50002, 'No se obtuvo el bloqueo de migracion Scanner', 1;
IF OBJECT_ID(N'dbo.ScannerDocumentos',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.ScannerDocumentos(
  Id uniqueidentifier NOT NULL PRIMARY KEY,
  Tipo nvarchar(30) NOT NULL CHECK(Tipo IN (N'ARY Vales',N'Vales prepagados',N'Flotillas')),
  Documento nvarchar(10) NOT NULL CHECK(Documento IN (N'Ticket',N'Vale')),
  Folio nvarchar(100) NOT NULL, Cliente nvarchar(150) NOT NULL, Estacion nvarchar(100) NOT NULL,
  FechaVenta date NULL, Estado nvarchar(15) NOT NULL CHECK(Estado IN (N'Pendiente',N'Validado')),
  Importe decimal(18,2) NULL, RutaImagen nvarchar(600) NOT NULL, RutaOriginal nvarchar(600) NOT NULL,
  Huella char(64) NOT NULL, NombreOriginal nvarchar(180) NOT NULL, Pagina int NOT NULL,
  Extension varchar(3) NOT NULL CHECK(Extension IN ('png','jpg')),
  TextoOCR nvarchar(max) NOT NULL, Aviso nvarchar(400) NOT NULL,
  UsuarioId int NOT NULL, CreadoUtc datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
  ModificadoUtc datetime2 NULL, ModificadoPor int NULL,
  Historial nvarchar(max) NOT NULL DEFAULT N'[]'
 );
 CREATE UNIQUE INDEX UX_Scanner_Huella ON dbo.ScannerDocumentos(Tipo,Documento,Huella);
 CREATE INDEX IX_Scanner_Folio ON dbo.ScannerDocumentos(Tipo,Estacion,Folio,FechaVenta);
 CREATE INDEX IX_Scanner_Fecha ON dbo.ScannerDocumentos(FechaVenta DESC,CreadoUtc DESC);
END;

IF COL_LENGTH('dbo.ScannerDocumentos','FechaArchivo') IS NULL
 ALTER TABLE dbo.ScannerDocumentos ADD FechaArchivo date NULL;

IF COL_LENGTH('dbo.ScannerDocumentos','NoCliente') IS NULL
 ALTER TABLE dbo.ScannerDocumentos ADD NoCliente int NULL;

IF COL_LENGTH('dbo.ScannerDocumentos','GrupoId') IS NULL
 ALTER TABLE dbo.ScannerDocumentos ADD GrupoId uniqueidentifier NULL;
IF COL_LENGTH('dbo.ScannerDocumentos','CapturaId') IS NULL
 ALTER TABLE dbo.ScannerDocumentos ADD CapturaId uniqueidentifier NULL;
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.ScannerDocumentos') AND name=N'IX_Scanner_Grupo')
 EXEC(N'CREATE INDEX IX_Scanner_Grupo ON dbo.ScannerDocumentos(GrupoId, CapturaId)');
 COMMIT TRANSACTION;
END TRY
BEGIN CATCH
 IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
 THROW;
END CATCH;
