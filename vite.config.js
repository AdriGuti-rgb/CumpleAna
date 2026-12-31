import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {
  EMPTY_PROGRESS,
  ProgressError,
  getDateKey,
  normalizeProgress,
  validateProgressUpdate,
} from './lib/progress.js';

function getProgressFile(testMode) {
  const fileName = testMode ? 'progress-test.json' : 'progress.json';
  return resolve(process.cwd(), 'data', fileName);
}

async function readLocalProgress(testMode) {
  const progressFile = getProgressFile(testMode);
  try {
    const saved = JSON.parse(await readFile(progressFile, 'utf8'));
    return normalizeProgress(saved);
  } catch (error) {
    if (error.code === 'ENOENT') return normalizeProgress(EMPTY_PROGRESS);
    throw error;
  }
}

async function readRequestBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16_384) throw new ProgressError(413, 'El progreso enviado es demasiado grande.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ProgressError(400, 'El cuerpo de la solicitud no contiene JSON válido.');
  }
}

function sendJson(response, status, value) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(value));
}

function localProgressApi() {
  return {
    name: 'local-progress-api',
    configureServer(server) {
      server.middlewares.use('/api/progress', async (request, response, next) => {
        try {
          const testMode = new URL(request.url, 'http://localhost').searchParams.get('test') === '1';
          if (request.method === 'GET') {
            sendJson(response, 200, await readLocalProgress(testMode));
            return;
          }
          if (request.method !== 'PUT') {
            response.setHeader('Allow', 'GET, PUT');
            sendJson(response, 405, { error: 'Método no permitido.' });
            return;
          }

          const current = await readLocalProgress(testMode);
          const incoming = await readRequestBody(request);
          const updated = validateProgressUpdate(current, incoming, getDateKey(), { testMode });
          const progressFile = getProgressFile(testMode);
          await mkdir(dirname(progressFile), { recursive: true });
          await writeFile(progressFile, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
          sendJson(response, 200, updated);
        } catch (error) {
          const status = error instanceof ProgressError ? error.status : 500;
          if (status === 500) console.error('Error en la API local de progreso:', error);
          sendJson(response, status, { error: status === 500 ? 'No se pudo guardar el progreso.' : error.message });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localProgressApi()],
});
