-- Ejecutar en ARY_SISTEMA (o la base configurada como ARY_AUTH_DATABASE), previo respaldo.
-- Solo agrega el seguimiento de consultas exitosas de Bitácoras; no altera datos anteriores.
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 IF OBJECT_ID(N'dbo.CobranzaActividadDiaria', N'U') IS NULL
  THROW 50001, 'Ejecute primero sql/cobranza.sql en la base del Sistema ARY.', 1;
 IF OBJECT_ID(N'dbo.CobranzaConsultasDiarias',N'U') IS NULL
 BEGIN
  CREATE TABLE dbo.CobranzaConsultasDiarias(
   usuario_id int NOT NULL REFERENCES dbo.usuarios(id),
   fecha date NOT NULL,
   consultas int NOT NULL CHECK(consultas>0),
   primera_consulta datetime2(0) NOT NULL,
   ultima_consulta datetime2(0) NOT NULL,
   CONSTRAINT PK_CobranzaConsultasDiarias PRIMARY KEY(usuario_id,fecha)
  );
  CREATE INDEX IX_CobranzaConsultasDiarias_Fecha ON dbo.CobranzaConsultasDiarias(fecha,usuario_id);
 END;
 COMMIT TRANSACTION;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
 THROW;
END CATCH;
GO
