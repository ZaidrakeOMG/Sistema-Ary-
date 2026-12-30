# Cartera de clientes — Sistema ARY
1. Realiza un respaldo de la base configurada como ARY_AUTH_DATABASE (por defecto ARY_SISTEMA).
2. Ejecuta sql/cobranza.sql manualmente en esa base. El script es idempotente y no modifica tablas de otros módulos.
3. Actualiza el repositorio, ejecuta npm install y npm run build, y reinicia el portal ARY con el procedimiento habitual. No es necesario un servicio adicional para importar PDF.
4. En Usuarios y permisos, asigna **Cartera de clientes · Bitácoras** a la colaboradora. Solo el Super Admin puede asignar o revocar **Cartera de clientes · Estadísticas** y **Cartera de clientes · Monitoreo**, de manera independiente. Ninguno de ellos otorga acceso a los PDFs.
5. Abran el portal usando su dirección HTTPS de confianza y activen las notificaciones con el botón Activar avisos. El portal muestra los avisos en pantalla y, si hay permiso y el portal está abierto en segundo plano, intenta generar avisos del navegador. No es Web Push: si se cierra el navegador/portal no se entregan avisos nuevos. Las políticas de Windows o el navegador pueden impedir avisos de escritorio.
6. El umbral de próximos vencimientos es 15 días; puede cambiarse con COBRANZA_DIAS_AVISO=15 en el entorno (1 a 90 días) y reinicio.

## Importación
- Selecciona el PDF completo de Polaris “Reporte Detallado de Saldos de Crédito”. La importación reconoce las siete estaciones por su número y verifica totales por cliente, estación y reporte.
- Cada corte es un historial independiente; un PDF regenerado con los mismos documentos no crea una carga duplicada. Si hay diferencias válidas en el corte, se conserva como una nueva revisión.
- Las consultas usan el último corte por fecha contable y luego por ID. No se acumulan los saldos de cortes distintos. El historial muestra días al corte; el último muestra días calculados a la fecha actual, sin modificar los días originales del PDF.
- Las notas y transacciones sin fecha de vencimiento se conservan, pero no se etiquetan como vencidas. Si una estación no aparece, se indica sin documentos en ese corte.
- Si un archivo no cuadra, el formato cambia o los días impresos no corresponden a las fechas, se rechaza entero; no se guarda parcialmente.
- Los reportes se almacenan de manera privada en SQL Server, con su PDF original. No subir PDFs de producción a GitHub.
- La presencia se registra en el inicio de sesión exitoso y mientras una página de ARY esté visible. El último acceso es solo una señal del portal; no acredita actividad efectiva de trabajo. Se registran usuarios asignados a Bitácoras.

## Monitoreo (v0.2.78)
- Ejecutar también `sql/cobranza_monitoreo.sql` en la misma base. Crea únicamente `dbo.CobranzaConsultasDiarias` y conserva las cargas y accesos anteriores.
- Dentro de Cartera de clientes aparecen Bitácoras, Estadísticas y Monitoreo de acuerdo con los permisos. Estadísticas muestra totales agregados; Monitoreo contiene actividad individual y requiere su propio permiso.
- La Bitácora diaria de Monitoreo permite filtrar por colaborador (por ejemplo, Cristina) y fecha: último inicio de sesión, actividad de ARY, cantidad de PDFs guardados por día, consultas de Bitácoras y su fecha/hora. Muestra el resumen de hoy aun si el rango consultado es anterior.
- Una consulta se registra cuando se carga correctamente la vista de reportes o se selecciona un corte. No se crean consultas anteriores a la instalación; sin registro no significa que no trabajó. La actividad no mide tiempo efectivo, teclado ni pantalla. Informar al personal del seguimiento operativo y restringir los permisos.
- Si falta la nueva tabla, Bitácoras sigue funcionando y Monitoreo indica qué migración falta.

## Pruebas y operación
- npm test
- Verificar con una cuenta autorizada que se pueda importar y descargar; con una cuenta sin permiso de estadísticas comprobar que se devuelve HTTP 403.
- Revisar un corte importado con la fuente original y activar los avisos en la computadora de cobranza.
- El servidor necesita acceso a SQL Server y capacidad de almacenar los PDF; respalda la base y define una política de retención de acuerdo con la operación.
