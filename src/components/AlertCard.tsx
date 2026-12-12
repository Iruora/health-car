import { CHECKS, type ConsumptionAlert } from '../lib/alerts';
import { db } from '../lib/db';
import { formatNumber } from '../lib/numbers';

export function alertTitle(a: ConsumptionAlert): string {
  return a.kind === 'spike' ? 'Higher consumption on the last tank' : 'Consumption is creeping up';
}

export function alertText(a: ConsumptionAlert): string {
  const pct = `${Math.round(a.deltaPct)}%`;
  return a.kind === 'spike'
    ? `The tank ending ${a.endDate} used ${formatNumber(a.value, 2)} L/100 km, ${pct} above your usual ${formatNumber(a.baseline, 2)}.`
    : `Your last 3 tanks, up to ${a.endDate}, ran at ${formatNumber(a.value, 2)} L/100 km, ${pct} above the ${formatNumber(a.baseline, 2)} before them.`;
}

export async function dismissAlert(a: ConsumptionAlert): Promise<void> {
  await db.fillups
    .where('id')
    .equals(a.endId)
    .modify((f) => {
      f.dismissedAlerts = [...new Set([...(f.dismissedAlerts ?? []), a.kind])];
    });
}

export async function restoreAlert(a: ConsumptionAlert): Promise<void> {
  await db.fillups
    .where('id')
    .equals(a.endId)
    .modify((f) => {
      f.dismissedAlerts = (f.dismissedAlerts ?? []).filter((k) => k !== a.kind);
      if (!f.dismissedAlerts.length) delete f.dismissedAlerts;
    });
}

interface Props {
  alert: ConsumptionAlert;
  onTag: (endId: number) => void;
}

/** A prominent card for an alert that needs a look. */
export function AlertCard({ alert, onTag }: Props) {
  return (
    <div class={`card alert ${alert.severity}`} role="alert">
      <h2>{alertTitle(alert)}</h2>
      <p>{alertText(alert)}</p>
      <details>
        <summary>What to check</summary>
        <ul>
          {CHECKS.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </details>
      <p class="hint">If you know why (a roof box, city driving, cold weather), tag the fill-up and the alert is marked as explained.</p>
      <div class="actions start">
        <button class="primary" onClick={() => onTag(alert.endId)}>
          Add a trip tag
        </button>
        <button class="secondary" onClick={() => dismissAlert(alert)}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
