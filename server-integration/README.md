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