import { describe, expect, it } from 'vitest';
import { analyze, median } from './alerts';
import type { Fillup } from './model';

/** Builds a log of full tanks of 500 km each, one per L/100 km value given. */
function log(values: number[], extra: Record<number, Partial<Fillup>> = {}): Fillup[] {
  const out: Fillup[] = [{ id: 1, carId: 1, date: '2026-01-01', odometer: 10000, litres: 30, totalPrice: 54, full: true, missedPrevious: false }];
  values.forEach((v, i) => {
    const day = String(i + 2).padStart(2, '0');
    out.push({
      id: i + 2,
      carId: 1,
      date: `2026-02-${day}`,
      odometer: 10000 + 500 * (i + 1),
      litres: v * 5,
      totalPrice: v * 9,
      full: true,
      missedPrevious: false,
      ...extra[i],
    });
  });
  return out;
}

describe('median', () => {
  it('handles odd and even counts', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('analyze', () => {
  it('stays quiet with too little history', () => {
    const a = analyze(log([6, 6, 9]));
    expect(a.alerts).toEqual([]);
    expect(a.segments[2].baseline).toBeNull();
    expect(a.usualLPer100km).toBe(6);
  });

  it('stays quiet on normal variation', () => {
    expect(analyze(log([6.4, 6.6, 6.2, 6.7, 6.5, 6.9, 6.3, 6.6])).alerts).toEqual([]);
  });

  it('flags a tank well above the usual', () => {
    const a = analyze(log([6.5, 6.4, 6.6, 6.5, 7.6]));
    expect(a.alerts).toHaveLength(1);
    const [alert] = a.alerts;
    expect(alert).toMatchObject({ kind: 'spike', baseline: 6.5, severity: 'warning', current: true, explained: false, dismissed: false });
    expect(alert.deltaPct).toBeCloseTo(16.9, 1);
    expect(a.active).toEqual([alert]);
  });

  it('calls a big jump strong', () => {
    expect(analyze(log([6.5, 6.5, 6.5, 8.5])).alerts[0].severity).toBe('strong');
  });

  it('treats a tagged tank as explained, and keeps it out of the active list', () => {
    const a = analyze(log([6.5, 6.4, 6.6, 6.5, 7.8], { 4: { tags: ['roof box'] } }));
    expect(a.alerts[0]).toMatchObject({ explained: true, tags: ['roof box'] });
    expect(a.active).toEqual([]);
  });

  it('remembers a dismissal on the fill-up', () => {
    const a = analyze(log([6.5, 6.4, 6.6, 6.5, 7.8], { 4: { dismissedAlerts: ['spike'] } }));
    expect(a.alerts[0].dismissed).toBe(true);
    expect(a.active).toEqual([]);
  });

  it('marks an old spike as not current once a normal tank follows', () => {
    const a = analyze(log([6.5, 6.4, 6.6, 6.5, 7.8, 6.5]));
    expect(a.alerts[0].current).toBe(false);
    expect(a.active).toEqual([]);
  });

  it('respects a custom threshold', () => {
    expect(analyze(log([6.5, 6.4, 6.6, 6.5, 7.2]), 10).alerts).toHaveLength(1);
    expect(analyze(log([6.5, 6.4, 6.6, 6.5, 7.6]), 20).alerts).toEqual([]);
  });

  it('flags a slow drift that no single tank would trip', () => {
    const a = analyze(log([6.0, 6.1, 6.0, 6.1, 6.0, 6.7, 6.8, 6.8]));
    const drift = a.alerts.filter((x) => x.kind === 'drift');
    expect(drift).toHaveLength(1);
    expect(drift[0]).toMatchObject({ current: true, explained: false });
    expect(drift[0].deltaPct).toBeGreaterThanOrEqual(10);
    expect(a.alerts.filter((x) => x.kind === 'spike')).toEqual([]);
    expect(a.active.map((x) => x.kind)).toEqual(['drift']);
  });

  it('does not call one high tank a drift', () => {
    const a = analyze(log([6.0, 6.1, 6.0, 6.1, 6.0, 6.0, 7.5, 6.0]));
    expect(a.alerts.map((x) => x.kind)).toEqual(['spike']);
  });

  it('does not call two separate high tanks with a normal one between a drift', () => {
    const a = analyze(log([6.45, 6.39, 6.5, 6.4, 7.81, 6.53, 7.8], { 4: { tags: ['roof box'] } }));
    expect(a.alerts.map((x) => x.kind)).toEqual(['spike', 'spike']);
    expect(a.active.map((x) => x.endDate)).toEqual(['2026-02-08']);
  });

  it('shows only the drift when it and a spike land on the same tank', () => {
    const a = analyze(log([6.0, 6.1, 6.0, 6.1, 6.0, 6.7, 6.8, 7.4]));
    expect(a.alerts.map((x) => x.kind).sort()).toEqual(['drift', 'spike']);
    expect(a.active.map((x) => x.kind)).toEqual(['drift']);
  });

  it('raises a drift once, where it starts', () => {
    const a = analyze(log([6.0, 6.1, 6.0, 6.1, 6.0, 6.7, 6.8, 6.8, 6.9, 6.8]));
    expect(a.alerts.filter((x) => x.kind === 'drift')).toHaveLength(1);
  });

  it('ignores tanks broken by a missed fill-up', () => {
    const a = analyze(log([6.5, 6.4, 6.6, 6.5, 12], { 4: { missedPrevious: true } }));
    expect(a.alerts).toEqual([]);
  });
});
