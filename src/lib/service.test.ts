import { describe, expect, it } from 'vitest';
import { buildIcs } from './calendar';
import type { Car, ServiceItem, ServiceRecord } from './model';
import {
  addMonths,
  leftLine,
  needsAttention,
  presetsFor,
  serviceStatus,
  serviceStatuses,
  statusLine,
  type StatusContext,
} from './service';

const ctx: StatusContext = { odometer: 148920, kmPerDay: 36, today: '2026-12-12' };
const item = (id: number, name: string, intervalKm?: number, intervalMonths?: number): ServiceItem => ({
  id,
  carId: 1,
  name,
  intervalKm,
  intervalMonths,
});
const rec = (itemId: number, date: string, odometer?: number, id = itemId * 100): ServiceRecord => ({
  id,
  carId: 1,
  itemId,
  date,
  odometer,
});

describe('addMonths', () => {
  it('adds months and clamps to the end of the month', () => {
    expect(addMonths('2026-01-05', 12)).toBe('2027-01-05');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2017-03-10', 120)).toBe('2027-03-10');
  });
});

describe('serviceStatus', () => {
  it('is unknown until something is logged', () => {
    const s = serviceStatus(item(1, 'Oil', 20000, 12), [], ctx);
    expect(s.state).toBe('unknown');
    expect(statusLine(s)).toBe('Not logged yet');
  });

  it('flags overdue by time', () => {
    const s = serviceStatus(item(1, 'Brake fluid', undefined, 24), [rec(1, '2024-10-01')], ctx);
    expect(s.state).toBe('overdue');
    expect(s.dueDate).toBe('2026-10-01');
    expect(statusLine(s)).toBe('Overdue by 2 months');
  });

  it('flags overdue by km', () => {
    const s = serviceStatus(item(1, 'Tyres', 10000), [rec(1, '2026-06-01', 138000)], ctx);
    expect(s.state).toBe('overdue');
    expect(s.kmLeft).toBe(-920);
    expect(statusLine(s)).toBe('Overdue by 920 km');
  });

  it('is due soon when 10% of the interval is left, whichever limit is closer', () => {
    // 3,480 km left of 20,000 (83% used) but 24 days left of a year (93% used).
    const s = serviceStatus(item(1, 'Oil', 20000, 12), [rec(1, '2026-01-05', 132400)], ctx);
    expect(s.state).toBe('soon');
    expect(s.kmLeft).toBe(3480);
    expect(s.daysLeft).toBe(24);
    expect(s.first).toBe('time');
    expect(s.estimatedDate).toBe('2027-01-05');
    expect(statusLine(s)).toBe('Due in 24 days');
  });

  it('estimates a date for a km limit from km per day', () => {
    const s = serviceStatus(item(1, 'Tyres', 10000), [rec(1, '2026-09-01', 145000)], ctx);
    expect(s.state).toBe('ok');
    expect(s.kmLeft).toBe(6080);
    expect(s.first).toBe('km');
    // 6,080 km / 36 km a day = 169 days after 12 Dec 2026.
    expect(s.kmDueDate).toBe('2027-05-30');
    expect(leftLine(s)).toMatch(/^6,080 km · ~/);
  });

  it('counts time only when the last record has no km', () => {
    const s = serviceStatus(item(1, 'Belt', 160000, 120), [rec(1, '2017-03-10')], ctx);
    expect(s.dueKm).toBeNull();
    expect(s.state).toBe('soon');
    expect(s.estimatedDate).toBe('2027-03-10');
  });

  it('uses the latest record', () => {
    const s = serviceStatus(item(1, 'Oil', 20000, 12), [rec(1, '2025-01-01', 120000, 1), rec(1, '2026-11-01', 147000, 2)], ctx);
    expect(s.last?.id).toBe(2);
    expect(s.state).toBe('ok');
  });
});

describe('serviceStatuses', () => {
  it('puts overdue first, then due soon, then the rest', () => {
    const items = [item(1, 'Tyres', 10000), item(2, 'Oil', 20000, 12), item(3, 'Brake fluid', undefined, 24), item(4, 'Coolant', undefined, 60)];
    const records = [rec(1, '2026-09-01', 145000), rec(2, '2026-01-05', 132400), rec(3, '2024-10-01')];
    const list = serviceStatuses(items, records, ctx);
    expect(list.map((s) => s.item.name)).toEqual(['Brake fluid', 'Oil', 'Tyres', 'Coolant']);
    expect(needsAttention(list).map((s) => s.state)).toEqual(['overdue', 'soon']);
  });
});

describe('presets', () => {
  it('has spark plugs for petrol and a fuel filter for diesel', () => {
    const petrol = presetsFor('petrol').map((p) => p.preset);
    const diesel = presetsFor('diesel').map((p) => p.preset);
    expect(petrol).toContain('plugs');
    expect(petrol).not.toContain('fuel-filter');
    expect(diesel).toContain('fuel-filter');
    expect(diesel).not.toContain('plugs');
  });
});

describe('buildIcs', () => {
  const car: Car = { id: 1, name: 'My Fiesta', make: 'Ford', model: 'Fiesta', fuelType: 'petrol', currency: 'EUR' };

  it('writes one all-day event per dated item, overdue ones on today', () => {
    const items = [item(2, 'Oil, filter', 20000, 12), item(3, 'Brake fluid', undefined, 24), item(5, 'Wipers', undefined, 12)];
    const list = serviceStatuses(items, [rec(2, '2026-01-05', 132400), rec(3, '2024-10-01')], ctx);
    const ics = buildIcs(car, list, new Date('2026-12-12T10:00:00'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('UID:health-car-car1-item2@health-car');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270105');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261212');
    expect(ics).toContain('SUMMARY:My Fiesta: Oil\\, filter');
    expect(ics).toContain('TRIGGER:-P7D');
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
});
