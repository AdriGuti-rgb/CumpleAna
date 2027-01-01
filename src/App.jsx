import React, { useEffect, useMemo, useState } from 'react';
import { days, firstDay } from './photos.js';
import { EMPTY_PROGRESS, getPagePhase, getUnlockedCount } from '../lib/progress.js';

const searchParams = new URLSearchParams(window.location.search);
const isPreview = searchParams.get('preview') === '1';
const isTestMode = !isPreview && searchParams.get('test') === '1';
const PREVIEW_STORAGE_KEY = 'cumple-sorpresas-preview-v1';
const ACCESS_CODE_KEY = 'cumple-progress-access-code-v1';
const testDate = (isPreview || isTestMode) ? searchParams.get('date') : null;
const hasInvalidTestDate = Boolean(testDate && (
  !/^\d{4}-\d{2}-\d{2}$/.test(testDate)
  || Number.isNaN(new Date(`${testDate}T00:00:00.000Z`).getTime())
  || new Date(`${testDate}T00:00:00.000Z`).toISOString().slice(0, 10) !== testDate
));

function getCalendarDateKey() {
  if (testDate && !hasInvalidTestDate) return testDate;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${date.year}-${date.month}-${date.day}`;
}

function readPreviewProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREVIEW_STORAGE_KEY) || '{}');
    return {
      selections: saved?.selections && typeof saved.selections === 'object' ? saved.selections : {},
      lastSelectedOn: typeof saved?.lastSelectedOn === 'string' ? saved.lastSelectedOn : null,
    };
  } catch {
    return { selections: {}, lastSelectedOn: null };
  }
}

function normalizeApiProgress(value) {
  if (!value || typeof value !== 'object' || !value.selections || typeof value.selections !== 'object') {
    throw new Error('La API devolvió un progreso con formato no válido.');
  }
  return {
    selections: value.selections,
    lastSelectedOn: typeof value.lastSelectedOn === 'string' ? value.lastSelectedOn : null,
  };
}

async function requestProgress(method, token, progress, testMode = false) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (progress) headers['Content-Type'] = 'application/json';
  const response = await fetch(testMode ? '/api/progress?test=1' : '/api/progress', {
    method,
    headers,
    body: progress ? JSON.stringify(progress) : undefined,
    cache: 'no-store',
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('La API no devolvió una respuesta JSON válida.');
  }
  if (!response.ok) {
    const error = new Error(result?.error || `Error al conectar con la API (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return normalizeApiProgress(result);
}

function App() {
  const [token, setToken] = useState(() => isPreview ? '' : sessionStorage.getItem(ACCESS_CODE_KEY) || '');
  const [progress, setProgress] = useState(() => isPreview ? readPreviewProgress() : { ...EMPTY_PROGRESS, selections: {} });
  const [activeChoice, setActiveChoice] = useState(null);
  const [showSelections, setShowSelections] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [apiStatus, setApiStatus] = useState(isPreview ? 'ready' : 'loading');
  const [apiError, setApiError] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [today, setToday] = useState(getCalendarDateKey);
  const phase = getPagePhase(today, firstDay, days.length);
  const calendarIsLive = phase === 'calendar';
  const [expandedDayId, setExpandedDayId] = useState(() => {
    if (!calendarIsLive) return null;
    if (isPreview || isTestMode) return days[0]?.id ?? null;
    const count = getUnlockedCount(getCalendarDateKey(), firstDay, days.length);
    return count > 0 ? days[count - 1].id : null;
  });

  useEffect(() => {
    if (isPreview) localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(progress));
  }, [progress]);

  useEffect(() => {
    if (isPreview || !calendarIsLive) return undefined;
    let active = true;
    setApiStatus('loading');
    requestProgress('GET', token, undefined, isTestMode)
      .then((latest) => {
        if (!active) return;
        setProgress(latest);
        setApiError('');
        setApiStatus('ready');
      })
      .catch((error) => {
        if (!active) return;
        if (error.status === 401) {
          if (token) sessionStorage.removeItem(ACCESS_CODE_KEY);
          setApiStatus('locked');
          setApiError(token ? 'El código guardado ya no es válido.' : '');
        } else {
          setApiStatus('error');
          setApiError(error.message);
        }
      });
    return () => {
      active = false;
    };
  }, [calendarIsLive, token, retryCount]);

  useEffect(() => {
    const timer = window.setInterval(() => setToday(getCalendarDateKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isPreview) return undefined;
    function syncProgress(event) {
      if (event.key === PREVIEW_STORAGE_KEY) setProgress(readPreviewProgress());
    }

    window.addEventListener('storage', syncProgress);
    return () => window.removeEventListener('storage', syncProgress);
  }, []);

  useEffect(() => {
    if (isPreview || !calendarIsLive || apiStatus !== 'ready') return undefined;
    let active = true;
    let loading = false;
    const timer = window.setInterval(async () => {
      if (loading || isSaving) return;
      loading = true;
      try {
        const latest = await requestProgress('GET', token, undefined, isTestMode);
        if (active) {
          setProgress(latest);
          setApiError('');
        }
      } catch (error) {
        if (active) setApiError(`No se pudo sincronizar: ${error.message}`);
      } finally {
        loading = false;
      }
    }, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [apiStatus, calendarIsLive, isSaving, isTestMode, token]);

  useEffect(() => {
    if (!isPrinting) return undefined;
    const finishPrinting = () => setIsPrinting(false);
    window.addEventListener('afterprint', finishPrinting);
    const timer = window.setTimeout(() => window.print(), 150);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', finishPrinting);
    };
  }, [isPrinting]);

  const selectedPhotos = useMemo(
    () => days.flatMap((day) => {
      const selectedId = progress.selections[day.id];
      const photo = day.photos.find((item) => item.id === selectedId);
      return photo ? [{ day, photo }] : [];
    }),
    [progress.selections],
  );
  const selectedToday = progress.lastSelectedOn === today;
  const unlockedCount = calendarIsLive
    ? (isPreview || isTestMode ? days.length : getUnlockedCount(today, firstDay, days.length))
    : 0;
  const firstDayLabel = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(`${firstDay}T12:00:00`));

  useEffect(() => {
    if (!isPreview && calendarIsLive && unlockedCount > 0) {
      setExpandedDayId(days[unlockedCount - 1].id);
    }
  }, [calendarIsLive, isPreview, unlockedCount]);

  async function choosePhoto(day, photo) {
    const selectionDay = getCalendarDateKey();
    setToday(selectionDay);
    const latest = progress;
    const dayIndex = days.findIndex((item) => item.id === day.id);
    const availableCount = isPreview || isTestMode
      ? days.length
      : getUnlockedCount(selectionDay, firstDay, days.length);
    if (dayIndex < 0 || dayIndex >= availableCount) return;
    if (
      latest.selections[day.id]
      || (!isPreview && !isTestMode && latest.lastSelectedOn === selectionDay)
    ) return;

    const next = {
      ...latest,
      selections: { ...latest.selections, [day.id]: photo.id },
      lastSelectedOn: selectionDay,
    };
    if (isPreview) {
      localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(next));
      setProgress(next);
      setActiveChoice(null);
      return;
    }

    setIsSaving(true);
    setApiError('');
    try {
      const saved = await requestProgress('PUT', token, next, isTestMode);
      setProgress(saved);
      setActiveChoice(null);
    } catch (error) {
      setApiError(error.message);
      if (error.status === 409) {
        try {
          setProgress(await requestProgress('GET', token, undefined, isTestMode));
        } catch (syncError) {
          setApiError(`${error.message} No se pudo actualizar el estado: ${syncError.message}`);
        }
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function submitAccessCode(event) {
    event.preventDefault();
    const submittedCode = accessCode.trim();
    if (!submittedCode) return;
    setApiStatus('loading');
    setApiError('');
    try {
      const latest = await requestProgress('GET', submittedCode, undefined, isTestMode);
      sessionStorage.setItem(ACCESS_CODE_KEY, submittedCode);
      setToken(submittedCode);
      setProgress(latest);
      setApiStatus('ready');
      setAccessCode('');
    } catch (error) {
      setApiStatus(error.status === 401 ? 'locked' : 'error');
      setApiError(error.status === 401 ? 'Ese código no es correcto.' : error.message);
    }
  }

  function exportSelections() {
    const rows = [
      ['Día', 'Opción', 'Archivo web', 'Referencia original'],
      ...selectedPhotos.map(({ day, photo }) => [
        day.id,
        day.photos.findIndex((item) => item.id === photo.id) + 1,
        photo.image,
        photo.reference,
      ]),
    ];
    const csv = rows
      .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fotos-elegidas-para-imprimir.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  function printSelections() {
    setIsPrinting(true);
  }

  function getChoiceStatus(day, photo) {
    const selectedId = progress.selections[day.id];
    if (selectedId === photo.id) return 'Elegida';
    if (selectedId) return 'Ya elegiste otra';
    if (isSaving) return 'Guardando…';
    if (selectedToday && !isPreview && !isTestMode) return 'Vuelve mañana';
    return 'Elegir esta foto';
  }

  function toggleSelectionView() {
    setShowSelections((current) => !current);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const simulationLinks = (isPreview || isTestMode) && (
    <nav className="simulation-links" aria-label="Simular fecha del calendario">
      <span>Simular fecha:</span>
      {[
        ['Antes', '2027-01-31'],
        ['1 feb', '2027-02-01'],
        ['14 feb', '2027-02-14'],
        ['18 feb', '2027-02-18'],
        ['19 feb', '2027-02-19'],
      ].map(([label, date]) => (
        <a
          href={`?${isTestMode ? 'test=1' : 'preview=1'}&date=${date}`}
          key={date}
          aria-current={testDate === date ? 'date' : undefined}
        >
          {label}
        </a>
      ))}
    </nav>
  );

  if (hasInvalidTestDate) {
    return (
      <main className="teaser-page">
        <section className="teaser-card">
          <p className="access-error" role="alert">
            La fecha de prueba «{testDate}» no es válida. Usa el formato AAAA-MM-DD.
          </p>
        </section>
      </main>
    );
  }

  if (!calendarIsLive) {
    const teaser = {
      before: {
        eyebrow: 'ALGO SE ESTÁ ACERCANDO',
        title: <>Hay algo<br />en camino.</>,
        copy: 'Llevo un tiempo preparando una pequeña sorpresa. Todavía no puedo contarte qué es… pero el 1 de febrero empezará todo.',
        note: 'Vuelve el 1 de febrero.',
      },
      countdown: {
        eyebrow: 'YA EMPEZÓ LA CUENTA ATRÁS',
        title: <>Cada día<br />un poco más cerca.</>,
        copy: 'Hay momentos que guardo como pequeños tesoros. En unos días entenderás por qué he estado pensando tanto en ellos.',
        note: 'La respuesta llega el 19 de febrero.',
      },
      'final-countdown': {
        eyebrow: 'QUEDA MUY POCO',
        title: <>Casi es<br />el momento.</>,
        copy: 'No es algo que se pueda envolver. Tiene que ver con nosotros, con todo lo que hemos vivido… y con lo que aún nos queda.',
        note: 'El 19 de febrero, vuelve por aquí.',
      },
    }[phase];

    return (
      <main className="teaser-page">
        {simulationLinks}
        <section className="teaser-card">
          <p className="eyebrow">{teaser.eyebrow}</p>
          <h1>{teaser.title}</h1>
          <p className="teaser-copy">{teaser.copy}</p>
          <span className="teaser-divider" aria-hidden="true">✦</span>
          <p className="teaser-note">{teaser.note}</p>
          {(isPreview || isTestMode) && testDate && (
            <p className="simulation-date">VISTA DE PRUEBA · {testDate}</p>
          )}
        </section>
      </main>
    );
  }

  if (!isPreview && apiStatus !== 'ready') {
    return (
      <main className="access-page">
        <section className="access-card">
          <p className="eyebrow">UN REGALITO HECHO CON AMOR</p>
          <h1>Un cumpleaños<br />para <em>recordar</em></h1>
          {apiStatus === 'loading' ? (
            <p className="access-message">Conectando con el calendario compartido…</p>
          ) : apiStatus === 'locked' ? (
            <form className="access-form" onSubmit={submitAccessCode}>
              <p>Introduce el código compartido para ver y guardar las elecciones.</p>
              <label htmlFor="access-code">Código de acceso</label>
              <input
                id="access-code"
                type="password"
                autoComplete="current-password"
                value={accessCode}
                onChange={(event) => setAccessCode(event.target.value)}
                required
              />
              {apiError && <p className="access-error" role="alert">{apiError}</p>}
              <button className="access-submit" type="submit">Entrar</button>
            </form>
          ) : (
            <div className="access-form">
              <p className="access-error" role="alert">{apiError}</p>
              <button className="access-submit" onClick={() => setRetryCount((count) => count + 1)}>
                Reintentar conexión
              </button>
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main>
      {simulationLinks}
      <header className="topbar">
        <a className="brand" href="#" aria-label="Inicio">
          <span className="brand-mark">✳</span> para ti
        </a>
        <button
          className={`saved-link${showSelections ? ' is-active' : ''}`}
          onClick={toggleSelectionView}
          aria-label={showSelections ? 'Volver al calendario de días' : 'Ver las fotos elegidas'}
        >
          <span aria-hidden="true">{showSelections ? '←' : '♡'}</span>
          {showSelections ? 'Volver a los días' : 'Mis elegidas'}
          <span className="favorite-count">{selectedPhotos.length}</span>
        </button>
      </header>

      <section className="intro">
        <p className="eyebrow"><span /> UN REGALITO HECHO CON AMOR <span /></p>
        <h1>Un cumpleaños<br />para <em>recordar</em></h1>
        <p className="intro-copy">
          Cada día trae cuatro recuerdos para elegir.<br className="desktop-break" />
          {isTestMode ? 'Modo de prueba: puedes elegir en varios grupos el mismo día.' : 'Escoge tu favorito; solo uno por día.'}
        </p>
        <div className="progress-wrap" aria-label={`${selectedPhotos.length} de ${days.length} fotos elegidas`}>
          <div className="progress-label">
            <span>Tus fotos elegidas</span>
            <span>{selectedPhotos.length} <i>/</i> {days.length}</span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${days.length ? (selectedPhotos.length / days.length) * 100 : 0}%` }} />
          </div>
        </div>
        <span className="sparkle sparkle-one">✳</span>
        <span className="sparkle sparkle-two">✦</span>
      </section>

      <section className="gift-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow section-eyebrow">PEQUEÑOS MOMENTOS, GRANDES RECUERDOS</p>
            <h2>{showSelections ? 'Tus fotos elegidas' : 'Elige una foto para cada día'}</h2>
          </div>
          {showSelections && (
            <div className="section-actions">
              <button className="back-button" onClick={toggleSelectionView}>
                <span aria-hidden="true">←</span> Volver al listado de días
              </button>
              {selectedPhotos.length > 0 && (
                <div className="export-actions">
                  <button className="export-button" onClick={printSelections}>
                    <span aria-hidden="true">▧</span> Imprimir / Guardar PDF
                  </button>
                  <button className="export-button" onClick={exportSelections}>
                    <span aria-hidden="true">↓</span> Descargar CSV
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {showSelections ? (
          selectedPhotos.length === 0 ? (
            <div className="empty-state compact-empty">
              <span className="empty-icon">♡</span>
              <h3>Aún no has elegido ninguna</h3>
              <p>En cada grupo podrás escoger una de las cuatro fotos.</p>
            </div>
          ) : (
            <div className="selections-grid">
              {selectedPhotos.map(({ day, photo }) => (
                <button
                  type="button"
                  className="selection-card"
                  key={day.id}
                  onClick={() => setActiveChoice({ day, photo })}
                  aria-label={`Ver de nuevo la foto elegida para el día ${day.id}`}
                >
                  <img src={photo.image} alt={`Foto elegida para el día ${day.id}`} />
                  <div className="selection-card-caption">
                    <p className="eyebrow">DÍA {day.id} DE FEBRERO</p>
                    <h3>Tu foto elegida</h3>
                    <span>{photo.reference}</span>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : (
          <>
            {!isPreview && apiError && <p className="sync-error" role="alert">{apiError}</p>}
            <div className="daily-note" aria-live="polite">
              <span aria-hidden="true">✦</span>
              <p>
                {isTestMode
                  ? 'MODO DE PRUEBA EN VERCEL: los 19 grupos están desbloqueados y puedes elegir en varios grupos el mismo día. Estas elecciones se guardan aparte.'
                  : isPreview
                  ? 'MODO DE PRUEBA: los 19 grupos están desbloqueados. Puedes elegir una foto de cada uno.'
                  : unlockedCount === 0
                    ? `La primera selección se abre el ${firstDayLabel}; cada día aparece un grupo de cuatro fotos.`
                    : selectedPhotos.length === days.length
                      ? 'Ya elegiste tus 19 fotos. ¡Qué bonito!'
                      : selectedToday
                        ? 'Ya elegiste una foto hoy. Mañana podrás escoger otra.'
                        : `${unlockedCount} ${unlockedCount === 1 ? 'grupo disponible' : 'grupos disponibles'}. Elige una foto de cualquiera de ellos.`}
              </p>
            </div>

            <div className="day-list">
              {days.map((day, dayIndex) => {
                const isUnlocked = dayIndex < unlockedCount;
                const isExpanded = expandedDayId === day.id;
                const selectedId = progress.selections[day.id];
                const canChoose = isUnlocked
                  && !selectedId
                  && (isPreview || isTestMode || !selectedToday)
                  && !isSaving;

                return (
                  <section className={`day-group${isUnlocked ? ' available' : ' locked'}${isExpanded ? ' expanded' : ''}`} key={day.id}>
                    <button
                      type="button"
                      className="day-header"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedDayId((current) => current === day.id ? null : day.id)}
                    >
                      <div className="day-heading">
                        <span className="day-number">{day.id}</span>
                        <div>
                          <p className="eyebrow">DÍA {day.id} DE FEBRERO</p>
                          <h3>{selectedId ? 'Tu elección' : `Elige entre estas cuatro`}</h3>
                        </div>
                      </div>
                      <span className={`day-status${selectedId ? ' chosen' : ''}`}>
                        {selectedId ? '♥ Elegida' : isUnlocked ? '4 fotos' : 'Cerrado'}
                      </span>
                      <span className="day-chevron" aria-hidden="true">⌄</span>
                    </button>

                    {isExpanded && (
                      <div className="day-content" id={`day-content-${day.id}`}>
                        {isUnlocked ? (
                          <div className="options-grid">
                            {day.photos.map((photo, optionIndex) => {
                              const isChosen = selectedId === photo.id;
                              const isUnavailable = !canChoose && !isChosen;
                              return (
                                <article
                                  className={`photo-option${isChosen ? ' chosen' : ''}${isUnavailable ? ' unavailable' : ''}`}
                                  key={photo.id}
                                >
                                  <button
                                    className="photo-preview"
                                    onClick={() => setActiveChoice({ day, photo })}
                                    aria-label={`Ver opción ${optionIndex + 1} del día ${day.id}`}
                                  >
                                    <img src={photo.image} alt={`Opción ${optionIndex + 1} para el día ${day.id}`} />
                                    <span className="option-label">OPCIÓN {optionIndex + 1}</span>
                                    {isChosen && <span className="chosen-badge">♥ Elegida</span>}
                                  </button>
                                  <button
                                    className="choose-button"
                                    disabled={!canChoose}
                                    onClick={() => choosePhoto(day, photo)}
                                  >
                                    {getChoiceStatus(day, photo)}
                                  </button>
                                </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="day-lock">
                            <span aria-hidden="true">✳</span>
                            <p>Las cuatro fotos estarán disponibles el {day.id} de febrero.</p>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </section>

      <footer>
        <span>Hecho con mucho amor, solo para ti</span>
        <span className="footer-heart">♥</span>
      </footer>

      {isPrinting && (
        <section className="print-sheet">
          <header className="print-header">
            <p className="print-kicker">UN CUMPLEAÑOS PARA RECORDAR</p>
            <h1>Fotos elegidas para imprimir</h1>
            <p>Usa las referencias para encontrar cada original en Google Fotos.</p>
          </header>
          <div className="print-grid">
            {selectedPhotos.map(({ day, photo }) => (
              <article className="print-item" key={day.id}>
                <img src={photo.image} alt={`Foto elegida para el día ${day.id}`} />
                <p className="print-day">
                  Día {day.id} · Opción {day.photos.findIndex((item) => item.id === photo.id) + 1}
                </p>
                <p className="print-reference">{photo.reference}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeChoice && (
        <div className="modal-backdrop" onClick={() => setActiveChoice(null)} role="presentation">
          <section
            className="photo-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Opción de foto para el día ${activeChoice.day.id}`}
            onClick={(event) => event.stopPropagation()}
          >
            <button className="close-button" onClick={() => setActiveChoice(null)} aria-label="Cerrar">×</button>
            <img src={activeChoice.photo.image} alt={`Foto para el día ${activeChoice.day.id}`} />
            <div className="modal-details">
              <div>
                <p className="eyebrow">DÍA {activeChoice.day.id} · OPCIÓN {activeChoice.day.photos.findIndex((photo) => photo.id === activeChoice.photo.id) + 1}</p>
                <h2>
                  {progress.selections[activeChoice.day.id] === activeChoice.photo.id
                    ? 'Tu foto elegida'
                    : '¿Quieres elegir esta foto?'}
                </h2>
                <p className="modal-reference">{activeChoice.photo.reference}</p>
              </div>
              {progress.selections[activeChoice.day.id] === activeChoice.photo.id ? (
                <p className="modal-selected-note">♥ Seleccionada para el día {activeChoice.day.id}</p>
              ) : (
                <button
                  className="choose-button modal-choose"
                  disabled={
                    progress.selections[activeChoice.day.id] !== undefined
                    || (selectedToday && !isPreview)
                    || isSaving
                  }
                  onClick={() => choosePhoto(activeChoice.day, activeChoice.photo)}
                >
                  {progress.selections[activeChoice.day.id]
                    ? 'Ya elegiste una foto para este día'
                    : isSaving
                      ? 'Guardando…'
                    : selectedToday && !isPreview
                      ? 'Ya elegiste la foto de hoy'
                      : 'Elegir esta foto'}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default App;
