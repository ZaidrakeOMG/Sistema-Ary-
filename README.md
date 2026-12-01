# Sistema ARY · Astro
Primera integración funcional en código de los ocho repositorios/rutas originales (seis módulos operativos más frontend y backend del portal).
No se modifica ningún servicio ni base original. No incluye datos reales, .env, fotos de auditorías ni claves privadas nuevas.

## Arquitectura
Astro SSR + React para promotores, navegación corporativa, sesión HttpOnly de ocho horas, permisos consultados en cada solicitud, administración de permisos/estado/contraseña en SQL Server existente. Conserva las interfaces HTML/JS y las APIs de cada aplicación detrás de rutas /modulos/<id>/; no usa iframes. Es una migración incremental, no una reescritura total de todas las pantallas. El examen es local; los otros cinco módulos consumen servicios existentes por proxy de servidor, con sus bases de datos independientes.

## Instalación de prueba
1. Descarga esta rama en una carpeta NUEVA (no reemplaces las originales).
2. Node 22.12+ o Node 24. Ejecuta npm install y npm test.
3. Copia .env.example a .env. Rellena SQL_SERVER, SQL_USER, SQL_PASSWORD con los valores locales del Portal ARY (base ary_portal), crea ARY_SESSION_SECRET aleatorio. No subir el .env.
4. Para prueba SOLO en localhost: ARY_SECURE_COOKIE=false, ARY_PUBLIC_ORIGIN=http://127.0.0.1:8788, HOST=127.0.0.1. En producción usa HTTPS, cookie segura y el origen público exacto. Configura las URLs de los servicios originales; para HTTPS privado, configura CA confiable NODE_EXTRA_CA_CERTS antes de arrancar.
5. Mantén iniciados los backends originales de revisión (4025), capacitación (4001), promotores (4086), auditoría (3888) e inventarios (8090 según portal original). No hace falta iniciar Vite original, examen original ni backend de autenticación antiguo para esta rama.
6. npm run build y npm start. Abre http://127.0.0.1:8788 para prueba local. No se debe publicar esta versión sin pruebas de integración, HTTPS y firewall que bloquee accesos directos a las APIs originales.

## Pruebas pendientes en tu servidor
- Confirmar tabla usuario_roles o usuario_rol (el código original usa ambos nombres; se prioriza plural si existe).
- Entrar con usuarios existentes y comprobar roles, permisos y bloqueo directo de URLs.
- Probar capturas, firmas, cargas, descarga Excel/PDF, correos y reportes de cada módulo con datos de prueba.
- Verificar navegación y enlaces generados en correos (configurar PUBLIC_APP_URL original cuando se migren).
- Verificar que API de inventarios usa el puerto correcto y que certificados internos son confiables.
- La administración incluye permisos, activar/desactivar y restablecer contraseña; alta, borrado, registro y bitácora global quedan pendientes.
- Mantenimientos aparece en portal original pero no se recibió su código.
- La interfaz legacy conserva sus estilos y lógica; falta rediseñar cada pantalla individualmente y validar flujos. No se ha probado contra la BD privada ni arrancado el sistema aquí.
- Rotar credenciales y claves ya expuestas en las ramas públicas originales; hacer privado el repositorio y sanear historial si contiene datos reales.
