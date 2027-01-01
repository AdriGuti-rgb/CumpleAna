import { timingSafeEqual } from 'node:crypto';
import { Redis } from '@upstash/redis';
import {
  EMPTY_PROGRESS,
  FIRST_DAY,
  ProgressError,
  getDateKey,
  getUnlockedCount,
  normalizeProgress,
  validateProgressUpdate,
} from '../lib/progress.js';

const progressKey = process.env.PROGRESS_KEY || 'cumple:progress:v1';
const writeScript = `
local raw = redis.call('GET', KEYS[1])
local current = raw and cjson.decode(raw) or { selections = {}, lastSelectedOn = cjson.null }
local incoming = cjson.decode(ARGV[1])
local testMode = ARGV[4] == '1'
local old = current.selections or {}
local new = incoming.selections or {}
local added = 0

for day, photo in pairs(old) do
  if new[day] ~= photo then return -1 end
end
for day, photo in pairs(new) do
  if old[day] ~= photo then
    added = added + 1
    if not testMode and tonumber(day) > tonumber(ARGV[3]) then return -2 end
  end
end
if added > 1 then return -3 end
if not testMode and added == 1 and current.lastSelectedOn == ARGV[2] then return -4 end
if not testMode and added == 1 and incoming.lastSelectedOn ~= ARGV[2] then return -5 end
if added == 0 and incoming.lastSelectedOn ~= current.lastSelectedOn then return -6 end
redis.call('SET', KEYS[1], ARGV[1])
return 1
`;

function isAuthorized(request, password) {
  const header = request.headers.authorization || '';
  const supplied = Buffer.from(header.replace(/^Bearer\s+/i, ''));
  const expected = Buffer.from(password);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function sendError(response, status, message) {
  return response.status(status).json({ error: message });
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET' && request.method !== 'PUT') {
    response.setHeader('Allow', 'GET, PUT');
    return sendError(response, 405, 'Método no permitido.');
  }

  const testMode = new URL(request.url, 'http://localhost').searchParams.get('test') === '1';
  if (testMode && process.env.ENABLE_TEST_MODE !== 'true') {
    return sendError(response, 403, 'El modo de prueba no está habilitado en este despliegue.');
  }

  const password = process.env.SELECTIONS_PASSWORD;
  if (!password) return sendError(response, 503, 'Falta configurar SELECTIONS_PASSWORD en Vercel.');
  if (!isAuthorized(request, password)) return sendError(response, 401, 'Código de acceso incorrecto.');

  try {
    const redis = Redis.fromEnv();
    const selectedProgressKey = testMode ? `${progressKey}:test` : progressKey;
    const stored = await redis.get(selectedProgressKey);
    const current = normalizeProgress(stored ?? EMPTY_PROGRESS);

    if (request.method === 'GET') return response.status(200).json(current);

    const incoming = typeof request.body === 'string' ? JSON.parse(request.body) : request.body;
    const today = getDateKey();
    const updated = validateProgressUpdate(current, incoming, today, { testMode });
    const result = Number(await redis.eval(writeScript, [selectedProgressKey], [
      JSON.stringify(updated),
      today,
      getUnlockedCount(today, FIRST_DAY, 19),
      testMode ? '1' : '0',
    ]));
    if (result !== 1) {
      return sendError(response, 409, 'El progreso cambió en otro dispositivo. Actualiza la página e inténtalo de nuevo.');
    }
    return response.status(200).json(updated);
  } catch (error) {
    const status = error instanceof ProgressError ? error.status : 500;
    if (status === 500) console.error('Error en la API de progreso:', error);
    return sendError(response, status, status === 500 ? 'No se pudo guardar el progreso.' : error.message);
  }
}
