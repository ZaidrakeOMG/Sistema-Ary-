# Piloto ChatGPT acoplado (Windows)

No instalar en la VM del bot de facturación. Ejecutar en el equipo de Contabilidad que abrirá ARY y ChatGPT, con la sesión de Windows habitual. No requiere administrador ni instalar un servicio.

## Probar sin desplegar Astro

1. En el Sistema ARY existente, entrar a ChatGPT Contabilidad y abrir ChatGPT oficial.
2. Si se abre en una pestaña, arrastrarla fuera de la barra de pestañas para crear otra ventana. Ambas deben ser ventanas diferentes del navegador.
3. Confirmar que la segunda ventana corresponde a https://chatgpt.com/ e iniciar sesión con la cuenta individual autorizada.
4. Descargar únicamente scripts/ARY-ChatGPT-Acoplar.ps1 desde la rama del piloto y ejecutar en PowerShell: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\ARY-ChatGPT-Acoplar.ps1"`. La excepción de ejecución afecta solamente a ese proceso.
5. Elegir por número la ventana de ARY y luego la de ChatGPT. Si no aparece, abrir el módulo en la pestaña activa y pulsar R para actualizar la lista. Confirmar SI y regresar a ARY.
6. Mover, minimizar, restaurar y maximizar ARY; comprobar si el popup acompaña la ventana. Cambiar de módulo con el menú lateral y regresar. Verificar que otras aplicaciones no se ven afectadas.
7. Para salir: icono del piloto junto al reloj > Desacoplar y salir, o Ctrl+C en la consola. El navegador y el chat quedan abiertos.

Opcional: ajustar márgenes según tamaño de pantalla: `-Sidebar 250 -Header 120` al final del comando.

## Despliegue opcional del botón popup

La rama experimental incluye un botón que solicita una ventana independiente al navegador. Si se bloquea o abre una pestaña, usar el enlace normal y separar la pestaña. No es necesario desplegarla para probar el controlador.

## Alcance

- Ventanas nativas separadas, no iframe ni proxy; sin acceso a cookies, contraseñas o datos de ChatGPT.
- La sesión de ChatGPT pertenece al usuario individual que se autentica directamente en el navegador.
- Selección explícita por número, título, proceso y ventana nativa visible. No actúa sobre otras ventanas.
- El título de ARY debe seguir siendo ChatGPT Contabilidad · Sistema ARY; el piloto minimiza ChatGPT si ARY navega a otra sección.
- Geometría aproximada, en píxeles físicos. El comportamiento con varios monitores, diferentes escalas, Chrome/Edge y el modo PWA requiere prueba real.
- No se sincroniza el cierre: cerrar una de las ventanas termina el controlador; no se cierra automáticamente la otra.
- No modificar el servidor de producción hasta validar en el equipo cliente.
