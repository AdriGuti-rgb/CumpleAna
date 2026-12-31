# Un cumpleaños para recordar

Aplicación React con una API para descubrir fotos sorpresa y guardar las elecciones entre dispositivos. Las imágenes se sirven desde `public/fotos/`; solo los identificadores de las fotos elegidas se guardan en el servicio de datos.

## Cambiar las fotos

La página incluye 76 imágenes de muestra: cuatro opciones para cada uno de los 19 días. Reemplaza `public/fotos/01.jpg` a `public/fotos/76.jpg`, conservando esos nombres. En `src/photos.js`, completa `originalReferences` con el nombre original o la fecha de cada foto para localizarla luego en Google Fotos. La fecha inicial se configura en `lib/progress.js`.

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

Para probar el flujo sin esperar a las fechas, añade `?preview=1` a la dirección. Ese modo desbloquea los 19 grupos y guarda las elecciones de prueba localmente, separadas del progreso normal.

## Modo de prueba en Vercel

Para probar el flujo desplegado, añade `ENABLE_TEST_MODE=true` en las variables de entorno de Vercel y vuelve a desplegar. Abre la web con `?test=1` (por ejemplo, `https://tu-dominio.vercel.app/?test=1`) e introduce el mismo código de acceso. Los 19 grupos estarán desbloqueados y podrás hacer elecciones en varios días seguidos. El modo conserva una sola elección por grupo y guarda sus datos en una clave Redis separada (`<PROGRESS_KEY>:test`), sin tocar las elecciones normales. Quita o desactiva `ENABLE_TEST_MODE` y vuelve a desplegar para cerrar el modo.

## Despliegue en Vercel

1. Importa este proyecto en Vercel y conecta una base de datos **Upstash Redis** desde la integración de Vercel.
2. En la configuración del proyecto, confirma que están disponibles `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`.
3. Añade la variable `SELECTIONS_PASSWORD` con el código que compartirás para acceder al calendario.
4. Despliega el proyecto. Vercel publica la web y la función `api/progress.js`; Redis mantiene las elecciones aunque las funciones se reinicien.

Opcionalmente, configura `PROGRESS_KEY` para cambiar la clave usada en Redis (por defecto `cumple:progress:v1`). El servidor usa la zona horaria `Europe/Madrid`. La API valida los desbloqueos y el límite de una elección diaria. El código de acceso se conserva solo en la sesión del navegador y se pedirá en cada dispositivo.

`npm run build` genera los archivos de la web en `dist/`. La persistencia en producción requiere Redis: el disco de las funciones de Vercel no es permanente.
