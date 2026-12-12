import { computeSegments } from './calc';
import type { AlertKind, Fillup, Segment } from './model';

/** Trip tags offered on the fill-up form. Each one can explain higher consumption. */
export const TRIP_TAGS = [
  'city',
  'short trips',
  'motorway',
  'cold weather',
  'winter tyres',
  'air con',
  'heavy load',
  'roof box',
  'towing',
] as const;

export const DEFAULT_THRESHOLD_PCT = 15;
/** Recent tanks used as "usual" consumption. */
const BASELINE_WINDOW = 6;
/** Tanks needed before anything is compared. */
const MIN_HISTORY = 3;
/** Tanks that make up "recently" for the drift check. */
const DRIFT_RECENT = 3;

export interface AnalyzedSegment extends Segment {
  /** Median of up to the 6 tanks before this one, or null when there are fewer than 3. */
  baseline: number | null;
  /** How far this tank sits above (or below) the baseline, in percent. */
  deltaPct: number | null;
}

export interface ConsumptionAlert {
  /** Stable key: kind + the fill-up that closes the tank it is attached to. */
  key: string;
  kind: AlertKind;
  /** Fill-up that closes the tank the alert is attached to; dismissals are stored on it. */
  endId: number;
  endDate: string;
  /** L/100 km of the tank (spike) or median of the recent tanks (drift). */
  value: number;
  /** Usual L/100 km it is compared with. */
  baseline: number;
  deltaPct: number;
  severity: 'warning' | 'strong';
  /** Tags that may explain it. */
  tags: string[];
  /** Every tank involved carries a trip tag, so there is a likely cause. */
  explained: boolean;
  dismissed: boolean;
  /** Concerns the latest tank, so it is about the car as it is now. */
  current: boolean;
}

export interface Analysis {
  segments: AnalyzedSegment[];
  alerts: ConsumptionAlert[];
  /** Alerts on the latest tank that are neither explained nor dismissed. */
  active: ConsumptionAlert[];
  /** Usual consumption now: median of the last 6 tanks. */
  usualLPer100km: number | null;
}

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Compares each tank with the median of the tanks before it.
 * - spike: one tank at least `thresholdPct` above usual (strong at 1.75 times the threshold).
 * - drift: the last 3 tanks each at least a third of the threshold above the older usual,
 *   and their median at least two thirds of the threshold above it. Raised once, where
 *   the drift starts. One high tank between normal ones is a spike, not a drift.
 */
export function analyze(fillups: readonly Fillup[], thresholdPct = DEFAULT_THRESHOLD_PCT): Analysis {
  const raw = computeSegments(fillups);
  const byId = new Map(fillups.map((f) => [f.id, f]));
  const dismissed = (endId: number, kind: AlertKind) => byId.get(endId)?.dismissedAlerts?.includes(kind) ?? false;
  const values = raw.map((s) => s.lPer100km);
  const last = raw.length - 1;
  const driftPct = (thresholdPct * 2) / 3;

  const segments: AnalyzedSegment[] = raw.map((s, i) => {
    const prior = values.slice(Math.max(0, i - BASELINE_WINDOW), i);
    const baseline = prior.length >= MIN_HISTORY ? median(prior) : null;
    return { ...s, baseline, deltaPct: baseline ? ((s.lPer100km - baseline) / baseline) * 100 : null };
  });

  const alerts: ConsumptionAlert[] = [];
  segments.forEach((s, i) => {
    if (s.baseline == null || s.deltaPct == null || s.deltaPct < thresholdPct) return;
    alerts.push({
      key: `spike-${s.endId}`,
      kind: 'spike',
      endId: s.endId,
      endDate: s.endDate,
      value: s.lPer100km,
      baseline: s.baseline,
      deltaPct: s.deltaPct,
      severity: s.deltaPct >= thresholdPct * 1.75 ? 'strong' : 'warning',
      tags: s.tags,
      explained: s.tags.length > 0,
      dismissed: dismissed(s.endId, 'spike'),
      current: i === last,
    });
  });

  const drifting = (i: number) => {
    const recent = values.slice(i - DRIFT_RECENT + 1, i + 1);
    const older = values.slice(Math.max(0, i - DRIFT_RECENT + 1 - BASELINE_WINDOW), i - DRIFT_RECENT + 1);
    if (recent.length < DRIFT_RECENT || older.length < MIN_HISTORY) return null;
    const base = median(older);
    const now = median(recent);
    const delta = ((now - base) / base) * 100;
    const floor = base * (1 + driftPct / 2 / 100);
    return recent.every((v) => v >= floor) && delta >= driftPct ? { base, now, delta } : null;
  };
  let wasDrifting = false;
  segments.forEach((s, i) => {
    const d = drifting(i);
    if (d && !wasDrifting) {
      const recent = segments.slice(i - DRIFT_RECENT + 1, i + 1);
      // The drift is still going if every tank since it started keeps drifting.
      let ongoing = true;
      for (let j = i + 1; j <= last; j++) if (!drifting(j)) ongoing = false;
      alerts.push({
        key: `drift-${s.endId}`,
        kind: 'drift',
        endId: s.endId,
        endDate: s.endDate,
        value: d.now,
        baseline: d.base,
        deltaPct: d.delta,
        severity: d.delta >= thresholdPct ? 'strong' : 'warning',
        tags: [...new Set(recent.flatMap((r) => r.tags))],
        explained: recent.every((r) => r.tags.length > 0),
        dismissed: dismissed(s.endId, 'drift'),
        current: ongoing,
      });
    }
    wasDrifting = d != null;
  });

  alerts.sort((a, b) => b.endDate.localeCompare(a.endDate) || a.kind.localeCompare(b.kind));
  const tail = values.slice(-BASELINE_WINDOW);
  return {
    segments,
    alerts,
    active: dedupe(alerts.filter((a) => a.current && !a.explained && !a.dismissed)),
    usualLPer100km: tail.length >= MIN_HISTORY ? median(tail) : null,
  };
}

/** When a drift and a spike both point at the latest tank, the drift says more: show it alone. */
function dedupe(active: ConsumptionAlert[]): ConsumptionAlert[] {
  const drift = active.some((a) => a.kind === 'drift');
  return drift ? active.filter((a) => a.kind === 'drift') : active;
}

/** Things worth checking when consumption rises with no obvious cause. */
export const CHECKS = [
  'Tyre pressures, cold, against the sticker in the door frame',
  'A dragging brake: one wheel much hotter than the others after a drive',
  'Air filter condition',
  'A change in driving: more short trips, more motorway, a heavier load',
  'Engine warning light or rough idle (step 4 will read the fault codes)',
];
