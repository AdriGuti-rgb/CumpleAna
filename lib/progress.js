export const FIRST_DAY = '2027-02-01';
export const EMPTY_PROGRESS = { selections: {}, lastSelectedOn: null };

export class ProgressError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function getUnlockedCount(today, startDate, total) {
  if (today < startDate) return 0;
  const toUtcDay = (dateKey) => {
    const [year, month, day] = dateKey.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };
  return Math.min(total, toUtcDay(today) - toUtcDay(startDate) + 1);
}

export function getPagePhase(today, startDate, total) {
  const unlockedCount = getUnlockedCount(today, startDate, total);
  if (unlockedCount === 0) return 'before';
  if (unlockedCount >= total) return 'calendar';
  if (unlockedCount <= 14) return 'countdown';
  return 'final-countdown';
}

export function getDateKey(timeZone = 'Europe/Madrid') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${date.year}-${date.month}-${date.day}`;
}

function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function normalizeProgress(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProgressError(400, 'El progreso debe ser un objeto JSON.');
  }
  if (!value.selections || typeof value.selections !== 'object' || Array.isArray(value.selections)) {
    throw new ProgressError(400, 'Falta el mapa de selecciones.');
  }
  if (value.lastSelectedOn !== null && !isDateKey(value.lastSelectedOn)) {
    throw new ProgressError(400, 'La fecha de la última selección no es válida.');
  }

  const selections = {};
  for (const [dayId, photoId] of Object.entries(value.selections)) {
    if (!/^(0[1-9]|1[0-9])$/.test(dayId) || typeof photoId !== 'string' || !/^\d{2}$/.test(photoId)) {
      throw new ProgressError(400, 'La selección contiene un día o una foto no válida.');
    }
    const photoNumber = Number(photoId);
    const firstOption = (Number(dayId) - 1) * 4 + 1;
    if (photoNumber < firstOption || photoNumber > firstOption + 3) {
      throw new ProgressError(400, `La foto no pertenece al día ${dayId}.`);
    }
    selections[dayId] = photoId;
  }

  return {
    selections,
    lastSelectedOn: value.lastSelectedOn,
  };
}

export function validateProgressUpdate(currentValue, incomingValue, today, { testMode = false } = {}) {
  const current = normalizeProgress(currentValue);
  const incoming = normalizeProgress(incomingValue);
  const addedSelections = Object.entries(incoming.selections)
    .filter(([dayId, photoId]) => current.selections[dayId] !== photoId);

  for (const dayId of Object.keys(current.selections)) {
    if (incoming.selections[dayId] !== current.selections[dayId]) {
      throw new ProgressError(409, 'No se puede cambiar una foto ya elegida.');
    }
  }
  if (addedSelections.length > 1) {
    throw new ProgressError(409, 'Solo puedes elegir una foto nueva al día.');
  }
  if (addedSelections.length === 0) {
    if (incoming.lastSelectedOn !== current.lastSelectedOn) {
      throw new ProgressError(409, 'No se puede modificar la fecha de la última elección.');
    }
    return incoming;
  }

  if (!testMode) {
    const unlockedCount = getUnlockedCount(today, FIRST_DAY, 19);
    if (Number(addedSelections[0][0]) > unlockedCount) {
      throw new ProgressError(409, 'Ese día todavía no está desbloqueado.');
    }
    if (current.lastSelectedOn === today) {
      throw new ProgressError(409, 'Ya se hizo una elección hoy.');
    }
  }
  if (!testMode && incoming.lastSelectedOn !== today) {
    throw new ProgressError(400, 'La fecha de la nueva elección no coincide con hoy.');
  }

  return incoming;
}
