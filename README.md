# Un cumpleaños para recordar

Aplicación React con una API para descubrir fotos sorpresa y guardar las elecciones entre dispositivos. Las imágenes se sirven desde `public/fotos/`; solo los identificadores de las fotos elegidas se guardan en el servicio de datos.

## Cambiar las fotos

La página muestra 76 imágenes: cuatro opciones para cada uno de los 19 días. Admite archivos `.jpg`, `.jpeg`, `.png`, `.heic` y `.heif`. Antes de iniciar Vite o generar el despliegue, el proyecto crea vistas previas JPEG optimizadas de las HEIC/HEIF; los archivos originales no se modifican y esas vistas previas se regeneran automáticamente.

El número del archivo determina el orden: `01`–`04` son las opciones del día 1, `05`–`08` las del día 2, hasta `73`–`76` para el día 19. Copia las imágenes en `public/fotos/` con el número y su extensión original, por ejemplo `01.HEIC`, `02.jpg` o `03.PNG`. Al iniciar Vite o compilar, el proyecto detecta automáticamente la extensión por número y genera las vistas previas HEIC/HEIF. No hay que mantener una lista manual de imágenes. Si hay dos archivos con el mismo número, el proceso avisa y se detiene para evitar asignaciones ambiguas. Para identificar los originales al imprimir, añade una referencia o fecha con ese mismo ID en `originalReferences`.

La fecha inicial se configura en `lib/progress.js`.

Cada grupo se desbloquea en su fecha y solo se permite una elección nueva por día. “Mis elegidas” permite volver a ver las fotos, imprimir o guardar como PDF una hoja de contacto y descargar un CSV.

## Desarrollo local

```bash
npm install
npm run dev
```

La API de desarrollo guarda el progreso en `data/progress.json` (archivo ignorado por Git). Para probar desde un móvil conectado a la misma Wi-Fi:

```bash
npm run dev -- --host 0.0.0.0
```

Abre desde el móvil la dirección de red que muestra Vite. El navegador y el servidor local deben estar en la misma red.

Para probar el flujo sin esperar a las fechas, añade `?preview=1` a la dirección. Aparecerá una barra que permite simular el 31 de enero, el 1, 7, 18 o 19 de febrero. El modo evita el acceso a la API y conserva las elecciones de prueba localmente. Antes del 1 de febrero verás solo la portada; desde el 1 verás el calendario con tantos grupos desbloqueados como corresponda a la fecha simulada.

## Modo de prueba en Vercel

Para probar el flujo desplegado, añade `ENABLE_TEST_MODE=true` en las variables de entorno de Vercel y vuelve a desplegar. Abre la web con `?test=1` e introduce el mismo código de acceso. Sin fecha simulada, el modo abre todos los grupos para probarlos; sus elecciones se guardan en una clave Redis separada (`<PROGRESS_KEY>:test`). Para simular el calendario real, añade `&date=2027-02-07` (por ejemplo, `?test=1&date=2027-02-07`); se mostrarán solo los grupos desbloqueados para ese día. Las elecciones de prueba no alteran las reales. Quita o desactiva `ENABLE_TEST_MODE` y vuelve a desplegar para cerrar el modo.

## Despliegue en Vercel

1. Importa este proyecto en Vercel y conecta una base de datos **Upstash Redis** desde la integración de Vercel.
2. En la configuración del proyecto, confirma que están disponibles `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`.
3. Añade la variable `SELECTIONS_PASSWORD` con el código que compartirás para acceder al calendario.
4. Despliega el proyecto. Vercel publica la web y la función `api/progress.js`; Redis mantiene las elecciones aunque las funciones se reinicien.

Opcionalmente, configura `PROGRESS_KEY` para cambiar la clave usada en Redis (por defecto `cumple:progress:v1`). El servidor usa la zona horaria `Europe/Madrid`. La API valida los desbloqueos y el límite de una elección diaria. El código de acceso se conserva solo en la sesión del navegador y se pedirá en cada dispositivo.

`npm run build` genera los archivos de la web en `dist/`. La persistencia en producción requiere Redis: el disco de las funciones de Vercel no es permanente.
