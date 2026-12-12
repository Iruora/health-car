import { useMemo, useState } from 'preact/hooks';
import { computeSegments, sortFillups, summarize } from '../lib/calc';
import { db } from '../lib/db';
import type { Car, Fillup } from '../lib/model';
import { formatMoney, formatNumber } from '../lib/numbers';
import { FillupForm } from './FillupForm';

interface Props {
  car: Car;
  fillups: Fillup[];
  onShowStats: () => void;
}

export function LogView({ car, fillups, onShowStats }: Props) {
  const [mode, setMode] = useState<'list' | 'add' | { edit: Fillup }>('list');
  const sorted = useMemo(() => sortFillups(fillups).reverse(), [fillups]);
  const byEnd = useMemo(() => new Map(computeSegments(fillups).map((s) => [s.endId, s])), [fillups]);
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
                    {f.note && <span class="muted">“{f.note}”</span>}
                  </div>
                </div>
                <div class="fillup-side">
                  {seg ? (
                    <div class="consumption">
                      <span class="big">{formatNumber(seg.lPer100km, 2)}</span>
                      <span class="unit">L/100 km over {seg.distanceKm.toLocaleString()} km</span>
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
