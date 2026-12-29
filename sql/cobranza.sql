-- Ejecutar en la base de autenticación del Sistema ARY (ARY_AUTH_DATABASE,
-- normalmente ARY_SISTEMA). Respalda la base antes de ejecutar.
-- Migración idempotente: no modifica las tablas existentes ni borra datos.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.usuarios',N'U') IS NULL
    THROW 50001, 'Ejecute esta migracion en la base del Sistema ARY.', 1;
IF OBJECT_ID(N'dbo.CobranzaReportes',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.CobranzaReportes(
  id int IDENTITY(1,1) NOT NULL PRIMARY KEY,
  usuario_id int NOT NULL REFERENCES dbo.usuarios(id),
  fecha_contable date NOT NULL,
  fecha_carga date NOT NULL,
  creado_en datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
  archivo_nombre nvarchar(180) NOT NULL,
  hash_contenido char(64) NOT NULL UNIQUE,
  paginas int NOT NULL CHECK(paginas BETWEEN 1 AND 250),
  total_documentos int NOT NULL CHECK(total_documentos>=0),
  total_saldo decimal(18,2) NOT NULL,
  pdf varbinary(max) NOT NULL
 );
 CREATE INDEX IX_CobranzaReportes_Corte ON dbo.CobranzaReportes(fecha_contable DESC,id DESC);
 CREATE INDEX IX_CobranzaReportes_Cargas ON dbo.CobranzaReportes(fecha_carga,usuario_id);
END;
IF OBJECT_ID(N'dbo.CobranzaDetalle',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.CobranzaDetalle(
  id bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
  reporte_id int NOT NULL REFERENCES dbo.CobranzaReportes(id),
  estacion_id int NOT NULL,
  estacion_nombre nvarchar(200) NOT NULL,
  cliente_id int NOT NULL,
  cliente_nombre nvarchar(250) NOT NULL,
  tipo nvarchar(20) NOT NULL CHECK(tipo IN(N'Factura',N'Notas',N'Transacciones')),
  serie nvarchar(30) NULL,
  folio nvarchar(60) NULL,
  fecha_documento date NOT NULL,
  fecha_vencimiento date NULL,
  dias_reporte int NULL,
  saldo decimal(18,2) NOT NULL,
  pagina int NOT NULL CHECK(pagina>0),
  CONSTRAINT CK_CobranzaDetalle_Vence CHECK(
    (tipo=N'Factura' AND fecha_vencimiento IS NOT NULL AND dias_reporte IS NOT NULL)
    OR (tipo<>N'Factura' AND fecha_vencimiento IS NULL AND dias_reporte IS NULL)
  )
 );
 CREATE INDEX IX_CobranzaDetalle_Reporte ON dbo.CobranzaDetalle(reporte_id,estacion_id,fecha_vencimiento);
END;
IF OBJECT_ID(N'dbo.CobranzaActividadDiaria',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.CobranzaActividadDiaria(
  usuario_id int NOT NULL REFERENCES dbo.usuarios(id),
  fecha date NOT NULL,
  primer_acceso datetime2(0) NOT NULL,
  ultimo_acceso datetime2(0) NOT NULL,
  primer_login datetime2(0) NULL,
  ultimo_login datetime2(0) NULL,
  CONSTRAINT PK_CobranzaActividadDiaria PRIMARY KEY(usuario_id,fecha)
 );
 CREATE INDEX IX_CobranzaActividadDiaria_Fecha ON dbo.CobranzaActividadDiaria(fecha,usuario_id);
END;
COMMIT TRANSACTION;
