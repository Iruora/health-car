import { useMemo } from 'preact/hooks';
import { analyze } from '../lib/alerts';
import { summarize } from '../lib/calc';
import type { Car, Fillup } from '../lib/model';
import { formatMoney, formatNumber } from '../lib/numbers';
import { alertText, alertTitle, dismissAlert, restoreAlert } from './AlertCard';
import { ConsumptionChart } from './ConsumptionChart';

interface Props {
  car: Car;
  fillups: Fillup[];
}

export function StatsView({ car, fillups }: Props) {
  const analysis = useMemo(() => analyze(fillups, car.alertThresholdPct), [fillups, car.alertThresholdPct]);
  const segments = analysis.segments;
  const flagged = useMemo(() => new Set(analysis.alerts.filter((a) => a.kind === 'spike').map((a) => a.endId)), [analysis]);
  const s = useMemo(() => summarize(fillups), [fillups]);
  const c = car.currency;

  const tiles: [string, string][] = [
    ['Usual (last 6 tanks)', `${formatNumber(analysis.usualLPer100km, 2)} L/100 km`],
    ['Average', `${formatNumber(s.avgLPer100km, 2)} L/100 km`],
    ['Last tank', `${formatNumber(s.lastLPer100km, 2)} L/100 km`],
    ['Best tank', `${formatNumber(s.bestLPer100km, 2)} L/100 km`],
    ['Worst tank', `${formatNumber(s.worstLPer100km, 2)} L/100 km`],
    ['Cost per km', formatMoney(s.costPerKm, c, 3)],
    ['Average price', `${formatMoney(s.avgPricePerLitre, c, 3)}/L`],
    ['Total spent', formatMoney(s.totalCost, c)],
    ['Driving', s.kmPerDay != null ? `${formatNumber(s.kmPerDay, 0)} km/day` : '–'],
  ];

  return (
    <section>
      <div class="tiles">
        {tiles.map(([label, value]) => (
          <div class="card tile" key={label}>
            <span class="unit">{label}</span>
            <span class="big">{value}</span>
          </div>
        ))}
      </div>

      <div class="card">
        <h2>Consumption per tank</h2>
        <ConsumptionChart segments={segments} flagged={flagged} />
      </div>

      <div class="card">
        <h2>Alerts</h2>
        {analysis.alerts.length === 0 ? (
          <p class="hint">
            {segments.length < 4
              ? 'Alerts start once 4 tanks are logged, so there is a usual level to compare with.'
              : `No tank has been ${car.alertThresholdPct ?? 15}% or more above your usual consumption.`}
          </p>
        ) : (
          <ul class="alert-list">
            {analysis.alerts.map((a) => (
              <li key={a.key} class={a.explained || a.dismissed ? 'quiet' : a.severity}>
                <div>
                  <strong>{alertTitle(a)}</strong>
                  {a.explained && <span class="badge">explained: {a.tags.join(', ')}</span>}
                  {!a.explained && a.dismissed && <span class="badge">dismissed</span>}
                  {!a.explained && !a.dismissed && a.current && <span class="badge warn">needs a look</span>}
                </div>
                <p>{alertText(a)}</p>
                {!a.explained && (
                  <button class="link" onClick={() => (a.dismissed ? restoreAlert(a) : dismissAlert(a))}>
                    {a.dismissed ? 'Restore' : 'Dismiss'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {segments.length > 0 && (
        <div class="card">
          <h2>Tanks</h2>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>From</th>
                  <th>To</th>
                  <th class="num">km</th>
                  <th class="num">Litres</th>
                  <th class="num">L/100 km</th>
                  <th class="num">vs usual</th>
                  <th class="num">Cost/km</th>
                  <th>Tags</th>
                </tr>
              </thead>
              <tbody>
                {[...segments].reverse().map((seg) => (
                  <tr key={seg.endId}>
                    <td>{seg.startDate}</td>
                    <td>{seg.endDate}</td>
                    <td class="num">{seg.distanceKm.toLocaleString()}</td>
                    <td class="num">{formatNumber(seg.litres, 2)}</td>
                    <td class="num">
                      <strong>{formatNumber(seg.lPer100km, 2)}</strong>
                    </td>
                    <td class={flagged.has(seg.endId) ? 'num delta high' : 'num'}>
                      {seg.deltaPct == null ? '–' : `${seg.deltaPct >= 0 ? '+' : ''}${Math.round(seg.deltaPct)}%`}
                    </td>
                    <td class="num">{formatMoney(seg.costPerKm, c, 3)}</td>
                    <td class="tags-cell">{seg.tags.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="hint">
            {s.segmentCount} tanks over {s.trackedKm.toLocaleString()} km. A tank counts from one full fill-up to the next;
            partial fill-ups in between are added in.
          </p>
        </div>
      )}
    </section>
  );
}
