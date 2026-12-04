# Integración del módulo de flotillas
El repositorio contiene el frontend Vite; el backend del portal (puerto 4000) no está incluido. No copiar credenciales ni resultados reales de Polaris a GitHub.
 
## Instalación pendiente en el servidor
- Copiar los archivos de este directorio al backend real. El adaptador CommonJS es un ejemplo para Express y mssql; adaptar a las versiones instaladas.
- Montar mountFlotillas con app, sql, pool y los middleware reales authenticate y authorizeApp. Ambos deben validar en servidor el token, usuario activo y permiso Tarjetas por vencer (o administrador). Nunca usar valores de rol proporcionados por el navegador. Si no se pueden validar permisos, denegar acceso.
- El pool debe usar una cuenta de consulta ya autorizada, con permisos SELECT únicamente en Clientes, Vehiculos, rClientes, rVehiculos, no la cuenta sa. Conservar auditoría y política de red/TLS; secretos únicamente en servidor. No ejecutar DDL ni DML sobre Polaris.
- La ruta GET /api/flotillas/vencimientos?desde=2026-12&meses=3 devuelve {fromCode,toCode,currentCode,rows}. No introducir SQL suministrado por el cliente; los dos límites se pasan como parámetros enteros. Configurar timeout y acceso de red según política del servidor.
- Autorizar la aplicación Tarjetas por vencer en el sistema de permisos existente, no en Polaris. Revisar si el backend requiere registrar aplicaciones permitidas.
- Probar accesos sin sesión, sin permiso, con permiso y con caída de SQL; probar vista e impresión en navegador. La opción Guardar PDF utiliza el diálogo de impresión del navegador.
 
## Criterio provisional
Autorizado=1 para cliente y vehículo. Tipo C, tarjeta positiva y al menos una misma estación con Baja=0 en ambas tablas se incluyen; el resto de candidatos autorizados se muestra aparte para revisión, no se declara baja automáticamente. Confirmar el significado de TipoTarjeta y NoEs y contrastar ejemplos con Cobranza antes de liberar el reporte. Si una baja operativa no se refleja en la base, el reporte no puede inferirla. La fecha es mes/año, sin día inventado.
 
No se ha probado contra el servidor de producción. Este repositorio no contiene el backend ni credenciales ni datos reales.

## Admin y Super Admin
- El frontend distingue los roles admin y superadmin; los roles ordinarios aceptados provisionalmente son usuario y user. Verificar los valores reales del backend.
- El Admin puede listar y consultar usuarios ordinarios, asignar aplicaciones y cambiar contraseñas ordinarias; no puede activar, desactivar, eliminar, crear usuarios ni cambiar roles. No puede modificar usuarios administrativos. Super Admin puede gestionar ambos niveles, sujeto a protección de la propia cuenta y del último Super Admin activo.
- Integrar ary-roles.cjs en el backend después de autenticar y antes de cada handler. Usar loadActor desde la identidad autenticada verificada y consultar el rol y estado actuales en el almacén de ARY. loadTarget debe consultar el usuario solicitado. Los handlers deben operar exclusivamente sobre req.aryTarget y proteger de forma atómica al último Super Admin.
- Mapeo: GET /api/usuarios = list; GET /api/admin/usuario/:correo = read; POST /api/apps-permitidas = grant; PUT /api/admin/cambiar-password = password; PUT /api/admin/activar/:correo = activate; PUT /api/admin/desactivar/:correo = deactivate; DELETE /api/admin/eliminar/:correo = delete. Las rutas de alta y cambio de rol, si existen, requieren create/role. Aplicar validación y autorización también a cualquier otra ruta equivalente. El middleware de permisos del módulo debe permitir Super Admin y usuarios con permiso explícito; no dar acceso automático al Admin.
- Designar un Super Admin existente de forma autorizada en el almacén de usuarios de ARY antes de activar estos cambios. No convertir automáticamente todas las cuentas admin. No cambiar cuentas de Polaris.
- polaris-pool.cjs requiere POLARIS_HOST, POLARIS_PORT, POLARIS_DATABASE, POLARIS_USER y POLARIS_PASSWORD en el entorno local del backend. Rechaza sa y exige TLS con certificado verificable. SQL Server 2008 R2 puede requerir configuración de compatibilidad aprobada por TI; no desactivar TLS para eludir errores. No se han probado la red, las credenciales ni el controlador.
- El backend y la asignación de roles siguen pendientes: estos archivos son adaptadores de referencia, no una modificación del servidor en producción.
