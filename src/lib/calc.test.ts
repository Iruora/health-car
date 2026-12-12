import { describe, expect, it } from 'vitest';
import { checkFillup, computeSegments, summarize } from './calc';
import type { Fillup } from './model';

let nextId = 1;
const f = (p: Partial<Fillup> & Pick<Fillup, 'date' | 'odometer' | 'litres'>): Fillup => ({
  id: nextId++,
  carId: 1,
  totalPrice: p.litres * 1.8,
  full: true,
  missedPrevious: false,
  ...p,
});

describe('computeSegments', () => {
  it('needs two full tanks before giving a figure', () => {
    expect(computeSegments([f({ date: '2026-01-01', odometer: 1000, litres: 30 })])).toEqual([]);
  });

  it('computes L/100 km between full tanks', () => {
    const log = [
      f({ date: '2026-01-01', odometer: 10000, litres: 30 }),
      f({ date: '2026-01-10', odometer: 10500, litres: 33, totalPrice: 60 }),
    ];
    const [seg] = computeSegments(log);
    expect(seg.distanceKm).toBe(500);
    expect(seg.litres).toBe(33);
    expect(seg.lPer100km).toBeCloseTo(6.6);
    expect(seg.costPerKm).toBeCloseTo(0.12);
    expect(seg.endId).toBe(log[1].id);
  });

  it('adds partial fill-ups into the next full tank', () => {
    const log = [
      f({ date: '2026-01-01', odometer: 10000, litres: 30 }),
      f({ date: '2026-01-05', odometer: 10300, litres: 10, full: false }),
      f({ date: '2026-01-10', odometer: 10600, litres: 26 }),
    ];
    const segs = computeSegments(log);
    expect(segs).toHaveLength(1);
    expect(segs[0].litres).toBe(36);
    expect(segs[0].lPer100km).toBeCloseTo(6);
  });

  it('sorts by odometer, whatever order they were entered in', () => {
    const log = [
      f({ date: '2026-01-20', odometer: 11000, litres: 35 }),
      f({ date: '2026-01-01', odometer: 10000, litres: 30 }),
      f({ date: '2026-01-10', odometer: 10500, litres: 30 }),
    ];
    expect(computeSegments(log).map((s) => Math.round(s.lPer100km * 10) / 10)).toEqual([6, 7]);
  });

  it('drops a segment that has a missed fill-up in it, then carries on', () => {
    const log = [
      f({ date: '2026-01-01', odometer: 10000, litres: 30 }),
      f({ date: '2026-01-20', odometer: 11000, litres: 30, missedPrevious: true }),
      f({ date: '2026-01-30', odometer: 11500, litres: 32 }),
    ];
    const segs = computeSegments(log);
    expect(segs).toHaveLength(1);
    expect(segs[0].startDate).toBe('2026-01-20');
    expect(segs[0].lPer100km).toBeCloseTo(6.4);
  });

  it('starts counting from the first full tank, ignoring partials before it', () => {
    const log = [
      f({ date: '2026-01-01', odometer: 9800, litres: 10, full: false }),
      f({ date: '2026-01-02', odometer: 10000, litres: 30 }),
      f({ date: '2026-01-10', odometer: 10500, litres: 30 }),
    ];
    const segs = computeSegments(log);
    expect(segs).toHaveLength(1);
    expect(segs[0].litres).toBe(30);
  });
});

describe('summarize', () => {
  it('handles an empty log', () => {
    const s = summarize([]);
    expect(s.fillupCount).toBe(0);
    expect(s.avgLPer100km).toBeNull();
    expect(s.costPerKm).toBeNull();
    expect(s.kmPerDay).toBeNull();
  });

  it('weights the average by distance, not by tank', () => {
    const log = [
      f({ date: '2026-01-01', odometer: 10000, litres: 40, totalPrice: 72 }),
      f({ date: '2026-01-11', odometer: 10100, litres: 10, totalPrice: 18 }), // 10 L/100
      f({ date: '2026-01-21', odometer: 10900, litres: 40, totalPrice: 72 }), // 5 L/100
    ];
    const s = summarize(log);
    expect(s.avgLPer100km).toBeCloseTo((50 / 900) * 100);
    expect(s.lastLPer100km).toBeCloseTo(5);
    expect(s.bestLPer100km).toBeCloseTo(5);
    expect(s.worstLPer100km).toBeCloseTo(10);
    expect(s.trackedKm).toBe(900);
    expect(s.costPerKm).toBeCloseTo(90 / 900);
    expect(s.totalCost).toBe(162);
    expect(s.avgPricePerLitre).toBeCloseTo(1.8);
    expect(s.kmPerDay).toBeCloseTo(45);
  });
});

describe('checkFillup', () => {
  const log = [f({ date: '2026-01-01', odometer: 10000, litres: 30 }), f({ date: '2026-01-10', odometer: 10500, litres: 30 })];
  const base = { date: '2026-01-20', odometer: 11000, litres: 35, totalPrice: 63, full: true, missedPrevious: false };

  it('accepts a normal fill-up', () => {
    expect(checkFillup(base, log, 42)).toEqual([]);
  });

  it('reports missing values as errors', () => {
    const issues = checkFillup({ ...base, odometer: NaN, litres: 0 }, log);
    expect(issues.map((i) => i.level)).toEqual(['error', 'error']);
  });

  it('blocks a duplicate odometer reading', () => {
    expect(checkFillup({ ...base, odometer: 10500 }, log)[0].level).toBe('error');
  });

  it('lets a fill-up keep its own odometer when edited', () => {
    expect(checkFillup({ ...log[1] }, log)).toEqual([]);
  });

  it('warns when km and dates disagree', () => {
    const issues = checkFillup({ ...base, odometer: 10200 }, log);
    expect(issues).toEqual([expect.objectContaining({ level: 'warning' })]);
  });

  it('warns when the litres exceed the tank', () => {
    expect(checkFillup({ ...base, litres: 50, totalPrice: 90 }, log, 42)[0].message).toMatch(/42 L tank/);
  });

  it('warns on an odd price per litre', () => {
    expect(checkFillup({ ...base, totalPrice: 600 }, log)[0].message).toMatch(/per litre/);
  });
});
