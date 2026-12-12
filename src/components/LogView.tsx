import { useMemo, useState } from 'preact/hooks';
import { analyze } from '../lib/alerts';
import { sortFillups, summarize } from '../lib/calc';
import { db } from '../lib/db';
import type { Car, Fillup } from '../lib/model';
import { formatMoney, formatNumber } from '../lib/numbers';
import { AlertCard } from './AlertCard';
import { FillupForm } from './FillupForm';

interface Props {
  car: Car;
  fillups: Fillup[];
  onShowStats: () => void;
}

export function LogView({ car, fillups, onShowStats }: Props) {
  const [mode, setMode] = useState<'list' | 'add' | { edit: Fillup }>('list');
  const sorted = useMemo(() => sortFillups(fillups).reverse(), [fillups]);
  const analysis = useMemo(() => analyze(fillups, car.alertThresholdPct), [fillups, car.alertThresholdPct]);
  const byEnd = useMemo(() => new Map(analysis.segments.map((s) => [s.endId, s])), [analysis]);
  const flagged = useMemo(() => new Set(analysis.alerts.filter((a) => a.kind === 'spike').map((a) => a.endId)), [analysis]);
  const editById = (id: number) => {
    const f = fillups.find((x) => x.id === id);
    if (f) setMode({ edit: f });
  };
  const summary = useMemo(() => summarize(fillups), [fillups]);

  if (mode === 'add') return <FillupForm car={car} fillups={fillups} onDone={() => setMode('list')} />;
  if (typeof mode === 'object') return <FillupForm car={car} fillups={fillups} editing={mode.edit} onDone={() => setMode('list')} />;

  async function remove(f: Fillup) {
    if (f.id != null && confirm(`Delete the fill-up of ${f.date} at ${f.odometer} km?`)) await db.fillups.delete(f.id);
  }

  return (
    <section>
      <div class="summary-strip card" onClick={onShowStats} role="button" tabIndex={0}>
        <div>
          <span class="big">{formatNumber(summary.avgLPer100km, 2)}</span>
          <span class="unit">L/100 km average</span>
        </div>
        <div>
          <span class="big">{formatNumber(summary.lastLPer100km, 2)}</span>
          <span class="unit">last tank</span>
        </div>
        <div>
          <span class="big">{formatMoney(summary.costPerKm, car.currency, 3)}</span>
          <span class="unit">per km</span>
        </div>
      </div>

      {analysis.active.map((a) => (
        <AlertCard key={a.key} alert={a} onTag={editById} />
      ))}

      <button class="primary wide" onClick={() => setMode('add')}>
        + Add a fill-up
      </button>

      {sorted.length === 0 ? (
        <div class="empty card">
          <p>No fill-ups yet.</p>
          <p class="hint">
            Log every fill-up with the odometer reading. Consumption is worked out between two full tanks, so it
            appears from your second full tank on.
          </p>
        </div>
      ) : (
        <ul class="fillups">
          {sorted.map((f) => {
            const seg = f.id != null ? byEnd.get(f.id) : undefined;
            return (
              <li key={f.id} class="card fillup">
                <div class="fillup-main">
                  <div>
                    <strong>{f.date}</strong>
                    <span class="muted"> · {f.odometer.toLocaleString()} km</span>
                  </div>
                  <div>
                    {formatNumber(f.litres, 2)} L · {formatMoney(f.totalPrice, car.currency)}
                    <span class="muted"> · {formatMoney(f.totalPrice / f.litres, car.currency, 3)}/L</span>
                  </div>
                  <div class="badges">
                    {!f.full && <span class="badge">partial</span>}
                    {f.missedPrevious && <span class="badge warn">missed one before</span>}
                    {f.station && <span class="muted">{f.station}</span>}
                    {f.tags?.map((t) => (
                      <span key={t} class="badge tag">
                        {t}
                      </span>
                    ))}
                    {f.note && <span class="muted">“{f.note}”</span>}
                  </div>
                </div>
                <div class="fillup-side">
                  {seg ? (
                    <div class="consumption">
                      <span class="big">{formatNumber(seg.lPer100km, 2)}</span>
                      <span class="unit">L/100 km over {seg.distanceKm.toLocaleString()} km</span>
                      {seg.deltaPct != null && f.id != null && flagged.has(f.id) && (
                        <span class="delta high">+{Math.round(seg.deltaPct)}% vs usual</span>
                      )}
                    </div>
                  ) : null}
                  <div class="row-actions">
                    <button class="link" onClick={() => setMode({ edit: f })}>
                      Edit
                    </button>
                    <button class="link danger" onClick={() => remove(f)}>
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
