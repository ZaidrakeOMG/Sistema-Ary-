# Sistema ARY · Astro
Primera versión de integración de las ocho ramas originales: portal y backend de autenticación, más seis módulos operativos. Se incluye el código de los cinco servicios de negocio en services/ y las interfaces originales en legacy/ o src/promotores/. No se modifica ninguna rama original ni se crean bases nuevas.

## Instalación independiente (Windows)
1. Descarga esta rama sistema-astro en una carpeta NUEVA.
2. Ejecuta INSTALAR.bat (Node 22.12+ o 24). Instala dependencias, ejecuta pruebas unitarias y compila Astro.
3. Ejecuta CONFIGURAR.bat. Copia localmente los .env de los proyectos originales del Escritorio, con las rutas conocidas, y genera un secreto de sesión. Si falta algún archivo, configura manualmente. No imprime contraseñas ni las envía a GitHub.
4. Revisa los .env locales. Auditoría requiere UPLOADS_DIR apuntando a las evidencias originales; conserva un respaldo de SQL y de las evidencias. La nueva instalación utiliza los mismos datos reales, así que prueba primero con copias de las bases de datos si están en producción.
5. Para probar la instalación integrada, detén manualmente los cinco backends originales para liberar sus puertos. No ejecutar originales y copias al mismo tiempo: pueden duplicar procesos y notificaciones.
6. Ejecuta INICIAR_TODO.bat. Arranca las copias de los backends en loopback (4025,4001,4086,3888,8090) y Astro en 8788. Si algún puerto está ocupado, aborta sin matar procesos ajenos. Logs en logs/.
7. Abre http://127.0.0.1:8788. El modo inicial es local; configura HTTPS, origen exacto y ARY_SECURE_COOKIE=true antes de exponer la aplicación por LAN o Internet.

## Alternativa: mantener los servicios originales
No es necesario detenerlos para probar la interfaz nueva. Configura .env del portal con sus URLs reales (por ejemplo HTTPS en auditoría e inventarios); para certificados privados instala una CA confiable o establece NODE_EXTRA_CA_CERTS antes de arrancar. Ejecuta INICIAR.bat. No ejecuta las copias. El navegador usa rutas internas del portal, no iframes.

## Arquitectura
Astro SSR, React para promotores, navegación y sesión HttpOnly de ocho horas. Los permisos existentes se consultan en SQL Server (ary_portal) en cada solicitud. Administración de altas, permisos, estado, contraseña y bitácora local de cambios administrativos. Los cinco servicios conservan su lógica y conexiones independientes; el examen es local. Migración incremental: las interfaces HTML/JS conservan su lógica y estilos y comparten navegación ARY.

## Pendientes de validar
- El código original usa las tablas usuario_rol y usuario_roles; esta versión detecta el nombre y prioriza plural si existen ambas. Validar con usuarios existentes.
- Probar login, roles y permisos, capturas, firmas, cargas, descargas Excel/PDF, correos, reportes y datos con bases de prueba.
- Validar endpoints y certificados, especialmente inventarios; actualizar enlaces de notificaciones cuando se haga el cambio definitivo.
- La administración incluye alta de cuentas por administrador, permisos, activar/desactivar, contraseña y bitácora de cambios administrativos. Borrado definitivo, registro público y bitácora global de actividad quedan pendientes.
- Mantenimientos aparece en el portal anterior pero no se recibió su código.
- Falta rediseñar las pantallas legacy individualmente. No se ejecutó npm install/build ni se probó contra la BD privada desde ChatGPT.
- No publicar esta versión sin pruebas, HTTPS y firewall para impedir acceso directo a APIs. Rotar credenciales/claves previamente expuestas y hacer privado el repositorio. No se copiaron datos de auditoría, firmas, bases SQLite ni .env al nuevo árbol.

## ARY Connect y nueva base central (v0.2)
- Configura el .env local como antes; después ejecuta CREAR_BD.bat. El usuario SQL debe tener permisos para crear ARY_SISTEMA y leer ary_portal. El script crea la base central y copia cuentas existentes (no modifica ary_portal). Si se vuelve a ejecutar, no sobrescribe cuentas nuevas. También puedes ejecutar sql/ary-sistema.sql desde SSMS para crear solo el esquema. Valida un administrador activo antes de cambiar el acceso. Para producción utiliza una cuenta SQL de aplicación con privilegios limitados a ARY_SISTEMA.
- El nuevo portal usa ARY_AUTH_DATABASE=ARY_SISTEMA; los cinco módulos mantienen sus variables SQL independientes.
- Activa ARY_ALLOW_REGISTER=true para autorregistro interno. Opcionalmente define ARY_EMAIL_DOMAIN (sin @). Las cuentas requieren activación por administrador; no se comprueba automáticamente la titularidad del correo, el administrador debe verificarla. No se asignan permisos de operación por defecto.
- Contactos por correo exacto, aceptación de solicitud, mensajes privados, fotos de perfil y archivos hasta 25 MiB (guardados en SQL Server, con descarga solo por los participantes). Prevé cuotas, antivirus, respaldos, retención y políticas de privacidad antes de producción. La bitácora administrativa se guarda en ARY_SISTEMA.
- PDF: imágenes JPG/PNG integradas. Para documentos Office instala LibreOffice y configura ARY_SOFFICE_PATH a soffice.com (Windows). Para reducir PDFs instala Ghostscript y configura ARY_GHOSTSCRIPT_PATH a gswin64c.exe. Reinicia Astro. Se prueban resoluciones 150 a 40 dpi; objetivo 2,000,000 bytes, sin garantía universal. No se modifica el original, pueden cambiar elementos interactivos y firmas digitales. No se convierte ZIP/RAR. Archivos temporales se eliminan al finalizar. Antes de habilitar Office/PDF en producción, aísla los motores en una cuenta/worker sin privilegios y sin red; mantén parches actualizados y configura límites de recursos y antivirus. La opción no debe considerarse sandbox robusto por sí sola.
- Límite de carga del proxy inverso (IIS) debe permitir al menos 26 MiB; no habilitar la aplicación por HTTP fuera de loopback.
- Esta versión no ha sido compilada ni probada contra el SQL privado; validar primero en pruebas.

Al actualizar desde v0.1, la cookie de sesión cambia para impedir que una sesión antigua se use con identificadores de la nueva BD. Inicia sesión de nuevo. No apuntes ARY_AUTH_DATABASE a ary_portal porque no contiene las tablas y columnas nuevas.

## Superadministracion exclusiva
El autorregistro esta deshabilitado por codigo, incluso si ARY_ALLOW_REGISTER=true. Configura ARY_SUPERADMIN_EMAIL con el correo del titular y asigna a esa cuenta el rol superadmin directamente en ARY_SISTEMA. No guardes el correo personal ni la contrasena en GitHub. Solo la coincidencia de correo, rol y cuenta activa permite administrar; los administradores anteriores conservan unicamente los permisos de modulos explicitamente asignados. El panel permite crear usuarios, editar permisos, modificar roles ordinarios, activar/desactivar y restablecer contrasenas. No permite crear otros superadministradores ni cambiar el propio rol. Cierra sesion e inicia de nuevo tras actualizar. Cambia el secreto de sesion si estuvo expuesto y utiliza HTTPS.

## Acceso por IP y proteccion de formularios
Configura ARY_PUBLIC_ORIGIN con el origen exacto desde el que entraran los empleados (por ejemplo http://10.20.20.154:8788 para pruebas internas). El middleware ARY verifica este origen en todas las solicitudes de escritura, incluidas las de login, sin depender de los encabezados reenviados ni del host detectado por Astro. Se desactiva la comprobacion duplicada del framework. No se permiten solicitudes sin Origin ni origen distinto. Para HTTPS actualiza el origen y habilita cookies seguras. Vuelve a compilar y reinicia tras actualizar.

## Diagnostico de acceso v0.2.1
El formulario utiliza fetch JSON y muestra errores sin abandonar la pantalla. El endpoint y el middleware validan ARY_PUBLIC_ORIGIN estrictamente. Para actualizar: detén el proceso anterior, git pull --ff-only origin sistema-astro, borra únicamente dist y .astro, npm run build y reinicia. Con el servidor en ejecución, npm run verificar-login comprueba la versión del endpoint, un POST de prueba sin credenciales desde el origen válido (400 esperado) y un POST de origen externo (403 esperado). La prueba no toca SQL ni prueba la contraseña. Si la versión no coincide, revisa el PID que escucha en 8788 y la carpeta de arranque.

## Verificación integral v0.2.4
Con los cinco backends integrados y Astro en ejecución, abre otro CMD y ejecuta `npm run verificar-sistema -- --integrado` o `VERIFICAR_SISTEMA.bat`. Consulta los catálogos de los servicios, la respuesta de inventarios, las tablas centrales y la configuración PDF. No imprime contraseñas ni envía operaciones POST. Las APIs GET originales pueden ejecutar su propia inicialización de esquema. Un OK de catálogo no prueba todos los procesos de guardado, archivos, envío SMTP ni conversiones PDF. Ejecuta `npm test` y `npm run build` antes de reiniciar. Conserva .env y los datos originales. El modo integrado arranca las copias de los backends; no arranques simultáneamente los originales. Los motores PDF y SMTP requieren su configuración local y prueba con documentos de ejemplo. Mantenimientos no es un módulo independiente incluido: su código fuente no fue proporcionado.

## Arranque integrado v0.2.5
`npm start` y `npm run start:all` ahora inician los cinco servicios internos en puertos distintos a los originales (14025, 14001, 14086, 13888, 18090), exclusivamente por loopback HTTP. Astro utiliza esas URLs en su proceso; no hay que cambiar las URLs antiguas del .env para el modo integrado. `npm run start:portal` inicia solamente Astro usando las URLs configuradas del .env, para una instalación con backends externos. No se desactiva TLS globalmente. El modo integrado conserva las bases originales; evita capturar la misma operación desde ambos sistemas al mismo tiempo. `npm run configurar` conserva los archivos .env existentes y copia los que faltan. Para reemplazar una configuración local de manera explícita, `npm run importar-env -- inventarios-combustible "C:\\ruta\\.env"`; valida la base y detecta claves duplicadas, guarda respaldo local y no publica secretos. No subir .env, certificados ni respaldos a GitHub. Ejecuta `npm run verificar-sistema` con el modo integrado en ejecución. Si usas el portal solo, `npm run verificar-sistema -- --original` consulta las URLs del .env. Los puertos originales no se detienen ni se modifican.
