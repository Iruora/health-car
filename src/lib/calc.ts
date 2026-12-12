import type { Fillup, Segment, Summary } from './model';
import { daysBetween } from './numbers';

/** Orders fill-ups by odometer, then date, then id, which is how they happened. */
export function sortFillups(fillups: readonly Fillup[]): Fillup[] {
  return [...fillups].sort(
    (a, b) => a.odometer - b.odometer || a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0),
  );
}

/**
 * Splits the log into full-to-full segments. A segment starts at a full tank and
 * ends at the next full tank; partial fill-ups in between add their litres and cost.
 * A segment is dropped when any fill-up in it is flagged missedPrevious, or when
 * its distance is not positive.
 */
export function computeSegments(fillups: readonly Fillup[]): Segment[] {
  const sorted = sortFillups(fillups);
  const segments: Segment[] = [];
  let start: Fillup | null = null;
  let litres = 0;
  let cost = 0;
  let broken = false;
  let tags = new Set<string>();

  for (const f of sorted) {
    if (start) {
      litres += f.litres;
      cost += f.totalPrice;
      if (f.missedPrevious) broken = true;
      for (const t of f.tags ?? []) tags.add(t);
    }
    if (!f.full) continue;
    if (start && !broken) {
      const distanceKm = f.odometer - start.odometer;
      if (distanceKm > 0 && litres > 0) {
        segments.push({
          endId: f.id ?? -1,
          startDate: start.date,
          endDate: f.date,
          distanceKm,
          litres,
          cost,
          lPer100km: (litres / distanceKm) * 100,
          costPerKm: cost / distanceKm,
          tags: [...tags],
        });
      }
    }
    start = f;
    litres = 0;
    cost = 0;
    broken = false;
    tags = new Set();
  }
  return segments;
}

export function summarize(fillups: readonly Fillup[]): Summary {
  const sorted = sortFillups(fillups);
  const segments = computeSegments(sorted);
  const segKm = segments.reduce((s, x) => s + x.distanceKm, 0);
  const segLitres = segments.reduce((s, x) => s + x.litres, 0);
  const segCost = segments.reduce((s, x) => s + x.cost, 0);
  const totalCost = sorted.reduce((s, f) => s + f.totalPrice, 0);
  const totalLitres = sorted.reduce((s, f) => s + f.litres, 0);
  const values = segments.map((s) => s.lPer100km);

  let kmPerDay: number | null = null;
  if (sorted.length >= 2) {
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const days = daysBetween(first.date, last.date);
    if (days > 0) kmPerDay = (last.odometer - first.odometer) / days;
  }

  return {
    fillupCount: sorted.length,
    segmentCount: segments.length,
    avgLPer100km: segKm > 0 ? (segLitres / segKm) * 100 : null,
    lastLPer100km: values.length ? values[values.length - 1] : null,
    bestLPer100km: values.length ? Math.min(...values) : null,
    worstLPer100km: values.length ? Math.max(...values) : null,
    totalCost,
    totalLitres,
    trackedKm: segKm,
    costPerKm: segKm > 0 ? segCost / segKm : null,
    avgPricePerLitre: totalLitres > 0 ? totalCost / totalLitres : null,
    kmPerDay,
  };
}

export interface FillupIssue {
  level: 'error' | 'warning';
  message: string;
}

/**
 * Checks a new or edited fill-up against the rest of the log before saving.
 * Errors block saving; warnings ask the person to double-check.
 */
export function checkFillup(
  candidate: Omit<Fillup, 'carId'> & { carId?: number },
  others: readonly Fillup[],
  tankLitres?: number,
): FillupIssue[] {
  const issues: FillupIssue[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate.date)) issues.push({ level: 'error', message: 'Enter a date.' });
  if (!(candidate.odometer > 0)) issues.push({ level: 'error', message: 'Enter the odometer reading in km.' });
  if (!(candidate.litres > 0)) issues.push({ level: 'error', message: 'Enter the litres put in.' });
  if (!(candidate.totalPrice >= 0)) issues.push({ level: 'error', message: 'Enter the total price.' });
  if (issues.length) return issues;

  const rest = others.filter((f) => f.id !== candidate.id);
  const sameOdo = rest.find((f) => f.odometer === candidate.odometer);
  if (sameOdo) issues.push({ level: 'error', message: `A fill-up at ${candidate.odometer} km is already logged (${sameOdo.date}).` });

  const before = rest.filter((f) => f.date <= candidate.date);
  const after = rest.filter((f) => f.date > candidate.date);
  const maxBefore = Math.max(...before.map((f) => f.odometer), -Infinity);
  const minAfter = Math.min(...after.map((f) => f.odometer), Infinity);
  if (candidate.odometer < maxBefore || candidate.odometer > minAfter) {
    issues.push({ level: 'warning', message: 'The odometer is out of order with the dates of other fill-ups. Check the date and km.' });
  }
  if (tankLitres && candidate.litres > tankLitres * 1.05) {
    issues.push({ level: 'warning', message: `That's more than the ${tankLitres} L tank holds.` });
  }
  const ppl = candidate.totalPrice / candidate.litres;
  if (ppl < 0.5 || ppl > 4) {
    issues.push({ level: 'warning', message: `That's ${ppl.toFixed(3)} per litre, which looks unusual.` });
  }
  return issues;
}
