IF DB_ID(N'ARY_SISTEMA') IS NULL EXEC(N'CREATE DATABASE [ARY_SISTEMA]');
GO
USE [ARY_SISTEMA];
GO
IF OBJECT_ID('dbo.roles','U') IS NULL
 CREATE TABLE dbo.roles(id int IDENTITY PRIMARY KEY,nombre nvarchar(50) NOT NULL UNIQUE);
IF OBJECT_ID('dbo.usuarios','U') IS NULL
 CREATE TABLE dbo.usuarios(id int IDENTITY PRIMARY KEY,nombre_completo nvarchar(150) NOT NULL,correo nvarchar(100) NOT NULL UNIQUE,contrasena_hash nvarchar(255) NOT NULL,activo bit NOT NULL DEFAULT 0,apps_permitidas nvarchar(max) NOT NULL DEFAULT N'[]',foto varbinary(max) NULL,foto_tipo varchar(30) NULL,creado datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
IF OBJECT_ID('dbo.usuario_roles','U') IS NULL
 CREATE TABLE dbo.usuario_roles(id int IDENTITY PRIMARY KEY,usuario_id int NOT NULL REFERENCES dbo.usuarios(id),rol_id int NOT NULL REFERENCES dbo.roles(id),CONSTRAINT UQ_ary_usuario_rol UNIQUE(usuario_id,rol_id));
IF OBJECT_ID('dbo.contactos','U') IS NULL
 CREATE TABLE dbo.contactos(a int NOT NULL REFERENCES dbo.usuarios(id),b int NOT NULL REFERENCES dbo.usuarios(id),solicitante int NOT NULL REFERENCES dbo.usuarios(id),aceptado bit NOT NULL DEFAULT 0,creado datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),PRIMARY KEY(a,b),CHECK(a<b),CHECK(solicitante=a OR solicitante=b));
IF OBJECT_ID('dbo.mensajes','U') IS NULL
 CREATE TABLE dbo.mensajes(id bigint IDENTITY PRIMARY KEY,emisor int NOT NULL REFERENCES dbo.usuarios(id),receptor int NOT NULL REFERENCES dbo.usuarios(id),texto nvarchar(2000) NOT NULL DEFAULT N'',archivo_nombre nvarchar(180) NULL,archivo varbinary(max) NULL,archivo_bytes int NULL,creado datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),leido bit NOT NULL DEFAULT 0,CHECK(emisor<>receptor));
IF COL_LENGTH('dbo.mensajes','archivo_clave') IS NULL ALTER TABLE dbo.mensajes ADD archivo_clave char(36) NULL;
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE name='IX_mensajes_conversacion' AND object_id=OBJECT_ID('dbo.mensajes')) CREATE INDEX IX_mensajes_conversacion ON dbo.mensajes(emisor,receptor,id DESC);
IF OBJECT_ID('dbo.eventos','U') IS NULL CREATE TABLE dbo.eventos(id bigint IDENTITY PRIMARY KEY,usuario_id int NULL REFERENCES dbo.usuarios(id),accion nvarchar(100) NOT NULL,detalle nvarchar(120) NOT NULL,creado datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
INSERT dbo.roles(nombre) SELECT v.nombre FROM (VALUES(N'superadmin'),(N'admin'),(N'contador'),(N'cajero'),(N'supervisor'),(N'colaborador')) v(nombre) WHERE NOT EXISTS(SELECT 1 FROM dbo.roles r WHERE r.nombre=v.nombre);
GO
