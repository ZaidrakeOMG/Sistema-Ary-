# ARY GPT integrado

El módulo conserva el permiso ChatGPT Contabilidad y funciona en el navegador dentro de Shell. No es la cuenta personal de chatgpt.com; usa la API Responses. No requiere instalar software en los clientes.

## Activar en el servidor

1. Crear un proyecto de API de OpenAI, habilitar facturación, configurar límites y generar una clave del proyecto en https://platform.openai.com/api-keys.
2. Editar el archivo .env privado del servidor (no enviar claves a GitHub, chat ni navegador):
   
   OPENAI_API_KEY=TU_CLAVE
   
   ARY_GPT_MODEL=gpt-5.4-mini

3. Reiniciar el proceso de Sistema ARY. Asignar el permiso ChatGPT Contabilidad a los usuarios elegidos desde Usuarios y permisos.
4. Probar con un mensaje sin datos confidenciales.

La interfaz se muestra aunque no haya clave, pero no permite enviar hasta configurarla. El modelo es configurable. Los usuarios no requieren cuentas individuales de OpenAI para este módulo; la organización paga la API, por separado de ChatGPT.

## Límites de esta primera versión

Conversación en memoria de la página; sin historial persistente, sin adjuntos, sin conexión a SQL ni acceso al historial de ChatGPT oficial. No hay acceso directo a archivos. Los mensajes escritos se envían a OpenAI con store:false; esto no garantiza retención cero del proveedor. No compartir datos sensibles sin autorización. La clave queda exclusivamente en el servidor.

Máximo 19 mensajes por solicitud, 48 000 caracteres de contexto, 2200 tokens de salida, 8 consultas/minuto por usuario y 40/minuto por proceso. Son límites operativos en memoria y no un límite monetario; configurar presupuesto y alertas del proyecto. Las pruebas simulan al proveedor y no generan cargos.
