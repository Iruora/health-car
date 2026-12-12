import { useMemo } from 'preact/hooks';
import { computeSegments, summarize } from '../lib/calc';
import type { Car, Fillup } from '../lib/model';
import { formatMoney, formatNumber } from '../lib/numbers';
import { ConsumptionChart } from './ConsumptionChart';

interface Props {
  car: Car;
  fillups: Fillup[];
}

export function StatsView({ car, fillups }: Props) {
  const segments = useMemo(() => computeSegments(fillups), [fillups]);
  const s = useMemo(() => summarize(fillups), [fillups]);
  const c = car.currency;

  const tiles: [string, string][] = [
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
        <ConsumptionChart segments={segments} average={s.avgLPer100km} />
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
                  <th class="num">Cost/km</th>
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
                    <td class="num">{formatMoney(seg.costPerKm, c, 3)}</td>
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
