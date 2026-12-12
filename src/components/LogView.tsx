import { useMemo, useState } from 'preact/hooks';
import { analyze } from '../lib/alerts';
import { sortFillups, summarize } from '../lib/calc';
import type { Car, Fillup } from '../lib/model';
import { formatDay, formatMoney, formatNumber } from '../lib/numbers';
import { AlertCard } from './AlertCard';
import { FillupForm } from './FillupForm';
import { Icon } from './Icon';
import { statusLine, type ServiceStatus } from '../lib/service';

interface Props {
  car: Car;
  fillups: Fillup[];
  /** Service items past their km or date limit. */
  overdue?: ServiceStatus[];
}

export function LogView({ car, fillups, overdue = [] }: Props) {
  const [editing, setEditing] = useState<Fillup | null>(null);
  const sorted = useMemo(() => sortFillups(fillups).reverse(), [fillups]);
  const analysis = useMemo(() => analyze(fillups, car.alertThresholdPct), [fillups, car.alertThresholdPct]);
  const byEnd = useMemo(() => new Map(analysis.segments.map((s) => [s.endId, s])), [analysis]);
  const flagged = useMemo(
    () => new Set(analysis.alerts.filter((a) => a.kind === 'spike').map((a) => a.endId)),
    [analysis],
  );
  const summary = useMemo(() => summarize(fillups), [fillups]);
  const editById = (id: number) => {
    const f = fillups.find((x) => x.id === id);
    if (f) setEditing(f);
  };

  if (editing) return <FillupForm car={car} fillups={fillups} editing={editing} onDone={() => setEditing(null)} />;

  const last = analysis.segments.at(-1);
  const delta = last?.deltaPct ?? null;
  const threshold = car.alertThresholdPct ?? 15;
  const pill =
    delta == null
      ? null
      : delta >= threshold
        ? { cls: 'warn', text: `+${Math.round(delta)}% vs usual` }
        : delta <= -5
          ? { cls: 'ok', text: `${Math.round(delta)}% vs usual` }
          : { cls: 'ok', text: 'Usual level' };
  const year = String(new Date().getFullYear());
  const thisYear = fillups.filter((f) => f.date.startsWith(year)).length;

  return (
    <section class="log-layout">
      <div class="stack">
        <a class="card hero" href="#/stats" aria-label="Open consumption details">
          <div class="hero-top">
            <span class="eyebrow">Last tank</span>
            {pill && <span class={`pill ${pill.cls}`}>{pill.text}</span>}
          </div>
          <div class="hero-value">
            <span class="num">{formatNumber(summary.lastLPer100km, 2)}</span>
            <span class="unit">L/100 km</span>
          </div>
          <div class="minis">
            <div class="mini">
              <span class="label">Usual</span>
              <span class="num">{formatNumber(analysis.usualLPer100km, 2)}</span>
            </div>
            <div class="mini">
              <span class="label">Average</span>
              <span class="num">{formatNumber(summary.avgLPer100km, 2)}</span>
            </div>
            <div class="mini">
              <span class="label">Per km</span>
              <span class="num">{formatMoney(summary.costPerKm, car.currency, 3)}</span>
            </div>
          </div>
        </a>

        {overdue.length > 0 && (
          <section class="alert-card strong" role="alert">
            <div class="alert-head">
              <Icon name="wrench" />
              <div>
                <h2>
                  {overdue.length === 1 ? `${overdue[0].item.name} is overdue` : `${overdue.length} service items are overdue`}
                </h2>
                <p>{overdue.map((o) => (overdue.length === 1 ? statusLine(o) : `${o.item.name}: ${statusLine(o).toLowerCase()}`)).join(' · ')}.</p>
              </div>
            </div>
            <div class="alert-actions alert-body">
              <a class="btn primary" href={overdue.length === 1 ? `#/service/${overdue[0].item.id}` : '#/service'}>
                Open service
              </a>
            </div>
          </section>
        )}

        {analysis.active.map((a) => (
          <AlertCard key={a.key} alert={a} onTag={editById} />
        ))}
      </div>

      <div class="stack">
        {sorted.length > 0 && <p class="hint list-hint">Tap a fill-up to edit or delete it.</p>}
        {sorted.length === 0 ? (
          <div class="card empty">
            <p>No fill-ups yet.</p>
            <p class="hint">
              Log every fill-up with the odometer reading. Consumption is worked out between two full tanks, so it
              appears from your second full tank on.
            </p>
          </div>
        ) : (
          <>
            <div class="section-head">
              <h2>Recent fill-ups</h2>
              <span>{thisYear} this year</span>
            </div>
            <ul class="list">
              {sorted.map((f) => {
                const seg = f.id != null ? byEnd.get(f.id) : undefined;
                const high = f.id != null && flagged.has(f.id);
                return (
                  <li key={f.id}>
                    <button class="row" onClick={() => setEditing(f)}>
                      <span class="row-icon">
                        <Icon name="fuel" size={20} />
                      </span>
                      <div class="row-main">
                        <div class="row-title">
                          {formatDay(f.date)} <span class="muted">· {f.odometer.toLocaleString()} km</span>
                        </div>
                        <div class="row-detail">
                          {formatNumber(f.litres, 2)} L · {formatMoney(f.totalPrice, car.currency)} ·{' '}
                          {formatMoney(f.totalPrice / f.litres, car.currency, 3)}/L
                          {f.station ? ` · ${f.station}` : ''}
                        </div>
                        {(!f.full || f.missedPrevious || f.tags?.length || f.note) && (
                          <div class="row-badges">
                            {!f.full && <span class="pill neutral">partial</span>}
                            {f.missedPrevious && <span class="pill warn">missed one before</span>}
                            {f.tags?.map((t) => (
                              <span key={t} class="pill tag">
                                {t}
                              </span>
                            ))}
                            {f.note && <span class="pill neutral">“{f.note}”</span>}
                          </div>
                        )}
                      </div>
                      {seg && (
                        <div class="row-side">
                          <span class={high ? 'num high' : 'num'}>{formatNumber(seg.lPer100km, 2)}</span>
                          <small>L/100 km</small>
                          <small>over {seg.distanceKm.toLocaleString()} km</small>
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <a href="#/add" class="fab">
        <Icon name="plus" size={22} />
        Add a fill-up
      </a>
    </section>
  );
}
