import { useMemo, useState } from 'preact/hooks';
import { analyze } from '../lib/alerts';
import { summarize } from '../lib/calc';
import type { Car, Fillup } from '../lib/model';
import { formatDay, formatMoney, formatNumber } from '../lib/numbers';
import { alertText, alertTitle, dismissAlert, restoreAlert } from './AlertCard';
import { ConsumptionChart } from './ConsumptionChart';

interface Props {
  car: Car;
  fillups: Fillup[];
}

const PERIODS = [
  { id: '3m', label: '3 months', months: 3 },
  { id: '1y', label: '1 year', months: 12 },
  { id: 'all', label: 'All', months: null },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];

function cutoff(months: number | null): string | null {
  if (months == null) return null;
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d.toISOString().slice(0, 10);
}

export function StatsView({ car, fillups }: Props) {
  const [period, setPeriod] = useState<PeriodId>('all');
  const analysis = useMemo(() => analyze(fillups, car.alertThresholdPct), [fillups, car.alertThresholdPct]);
  const from = cutoff(PERIODS.find((p) => p.id === period)!.months);
  const segments = useMemo(
    () => (from ? analysis.segments.filter((s) => s.endDate >= from) : analysis.segments),
    [analysis, from],
  );
  const flagged = useMemo(
    () => new Set(analysis.alerts.filter((a) => a.kind === 'spike').map((a) => a.endId)),
    [analysis],
  );
  const explained = useMemo(
    () => new Set(analysis.alerts.filter((a) => a.kind === 'spike' && a.explained).map((a) => a.endId)),
    [analysis],
  );
  const s = useMemo(() => summarize(fillups), [fillups]);
  const c = car.currency;
  const lastHigh = analysis.active.length > 0;

  const tiles: [string, string, string?, boolean?][] = [
    ['Usual (last 6 tanks)', formatNumber(analysis.usualLPer100km, 2), 'L/100'],
    ['Last tank', formatNumber(s.lastLPer100km, 2), 'L/100', lastHigh],
    ['Average', formatNumber(s.avgLPer100km, 2), 'L/100'],
    ['Best tank', formatNumber(s.bestLPer100km, 2), 'L/100'],
    ['Worst tank', formatNumber(s.worstLPer100km, 2), 'L/100'],
    ['Cost per km', formatMoney(s.costPerKm, c, 3)],
    ['Average price', formatMoney(s.avgPricePerLitre, c, 3), '/L'],
    ['Total spent', formatMoney(s.totalCost, c)],
    ['Driving', s.kmPerDay != null ? formatNumber(s.kmPerDay, 0) : '–', 'km/day'],
  ];

  return (
    <section>
      <div class="stats-head">
        <div class="segmented" role="group" aria-label="Period shown in the chart and table">
          {PERIODS.map((p) => (
            <button key={p.id} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div class="stats-grid">
        <div class="card">
          <div class="chart-head">
            <h2>L/100 km per tank</h2>
            <div class="legend" aria-hidden="true">
              <span>
                <i style={{ background: 'var(--accent)' }} />
                per tank
              </span>
              <span>
                <i class="dash" />
                usual
              </span>
              <span>
                <i style={{ background: 'var(--danger)' }} />
                flagged
              </span>
              <span>
                <i style={{ background: 'var(--muted)' }} />
                explained
              </span>
            </div>
          </div>
          <ConsumptionChart segments={segments} flagged={flagged} explained={explained} />
        </div>

        <div class="stack">
          <div class="tiles">
            {tiles.map(([label, value, unit, high]) => (
              <div class="tile" key={label}>
                <span class="label">{label}</span>
                <span class={high ? 'num high' : 'num'}>
                  {value} {unit && <small>{unit}</small>}
                </span>
              </div>
            ))}
          </div>

          <div class="card">
            <h2>Alerts</h2>
            {analysis.alerts.length === 0 ? (
              <p class="hint">
                {analysis.segments.length < 4
                  ? 'Alerts start once 4 tanks are logged, so there is a usual level to compare with.'
                  : `No tank has been ${car.alertThresholdPct ?? 15}% or more above your usual consumption.`}
              </p>
            ) : (
              <ul class="alert-list">
                {[...analysis.alerts].reverse().map((a) => (
                  <li key={a.key} class={a.explained || a.dismissed ? 'quiet' : a.severity}>
                    <span class="dot" />
                    <div class="text">
                      <strong>{alertTitle(a)}</strong>
                      <p>{alertText(a)}</p>
                      <div class="pills">
                        {a.explained && <span class="pill neutral">explained: {a.tags.join(', ')}</span>}
                        {!a.explained && a.dismissed && <span class="pill neutral">dismissed</span>}
                        {!a.explained && !a.dismissed && a.current && <span class="pill warn">needs a look</span>}
                        {!a.explained && (
                          <button class="btn" onClick={() => (a.dismissed ? restoreAlert(a) : dismissAlert(a))}>
                            {a.dismissed ? 'Restore' : 'Dismiss'}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {segments.length > 0 && (
        <div class="card table-card">
          <h2>Tanks</h2>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Tank</th>
                  <th class="r">km</th>
                  <th class="r">Litres</th>
                  <th class="r">L/100 km</th>
                  <th class="r">vs usual</th>
                  <th class="r">Cost/km</th>
                  <th>Tags</th>
                </tr>
              </thead>
              <tbody>
                {[...segments].reverse().map((seg) => (
                  <tr key={seg.endId}>
                    <td>
                      {formatDay(seg.startDate)} → {formatDay(seg.endDate)}
                    </td>
                    <td class="r">{seg.distanceKm.toLocaleString()}</td>
                    <td class="r">{formatNumber(seg.litres, 2)}</td>
                    <td class="r">
                      <strong>{formatNumber(seg.lPer100km, 2)}</strong>
                    </td>
                    <td class={flagged.has(seg.endId) ? 'r high' : 'r'}>
                      {seg.deltaPct == null ? '–' : `${seg.deltaPct >= 0 ? '+' : ''}${Math.round(seg.deltaPct)}%`}
                    </td>
                    <td class="r">{formatMoney(seg.costPerKm, c, 3)}</td>
                    <td class="tags-cell">{seg.tags.join(', ') || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="hint">
            {s.segmentCount} tanks over {s.trackedKm.toLocaleString()} km. A tank counts from one full fill-up to the
            next; partial fill-ups in between are added in.
          </p>
        </div>
      )}
    </section>
  );
}
