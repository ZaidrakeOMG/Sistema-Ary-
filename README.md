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
