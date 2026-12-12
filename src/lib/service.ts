import type { FuelType, ServiceItem, ServiceRecord } from './model';
import { daysBetween } from './numbers';

export interface ServicePreset {
  preset: string;
  name: string;
  intervalKm?: number;
  intervalMonths?: number;
  /** Only for these fuel types. Empty means every car. */
  fuels?: FuelType[];
}

/**
 * Ford's typical schedule for a 2009 Fiesta (1.25/1.4 petrol Duratec), used as
 * editable starting points until the owner enters the service book's figures.
 */
export const SERVICE_PRESETS: ServicePreset[] = [
  { preset: 'oil', name: 'Engine oil and filter', intervalKm: 20000, intervalMonths: 12 },
  { preset: 'pollen', name: 'Pollen filter', intervalKm: 20000, intervalMonths: 12 },
  { preset: 'brake-pads', name: 'Brake pads check', intervalKm: 20000, intervalMonths: 12 },
  { preset: 'tyres', name: 'Tyre rotation and check', intervalKm: 10000 },
  { preset: 'air', name: 'Air filter', intervalKm: 60000, intervalMonths: 48 },
  { preset: 'plugs', name: 'Spark plugs', intervalKm: 60000, intervalMonths: 72, fuels: ['petrol', 'lpg'] },
  { preset: 'fuel-filter', name: 'Fuel filter', intervalKm: 40000, intervalMonths: 24, fuels: ['diesel'] },
  { preset: 'belt', name: 'Timing belt and water pump', intervalKm: 160000, intervalMonths: 120 },
  { preset: 'brake-fluid', name: 'Brake fluid', intervalMonths: 24 },
  { preset: 'coolant', name: 'Coolant', intervalMonths: 60 },
  { preset: 'inspection', name: 'Technical inspection', intervalMonths: 12 },
];

export function presetsFor(fuel: FuelType): ServicePreset[] {
  return SERVICE_PRESETS.filter((p) => !p.fuels || p.fuels.includes(fuel));
}

/** Reminder starts when this share of the interval is used. */
export const DUE_SOON_FRACTION = 0.9;

export type ServiceState = 'overdue' | 'soon' | 'ok' | 'unknown';

export interface ServiceStatus {
  item: ServiceItem;
  state: ServiceState;
  last?: ServiceRecord;
  history: ServiceRecord[];
  dueKm: number | null;
  /** Due date from the time interval, YYYY-MM-DD. */
  dueDate: string | null;
  kmLeft: number | null;
  daysLeft: number | null;
  /** Date the km limit is expected, from the average km per day. */
  kmDueDate: string | null;
  /** Earliest of dueDate and kmDueDate: the date to put on a calendar. */
  estimatedDate: string | null;
  /** Days from today to estimatedDate. */
  daysToDue: number | null;
  /** Which limit comes first. */
  first: 'km' | 'time' | null;
  /** Share of the interval used, the larger of distance and time. */
  usedFraction: number | null;
  kmFraction: number | null;
  timeFraction: number | null;
}

export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

export function addDays(iso: string, days: number): string {
  const t = Date.parse(`${iso}T00:00:00Z`) + Math.round(days) * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Latest first: by date, then km, then id. */
export function sortRecords(records: readonly ServiceRecord[]): ServiceRecord[] {
  return [...records].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || (b.odometer ?? 0) - (a.odometer ?? 0) || (b.id ?? 0) - (a.id ?? 0),
  );
}

export interface StatusContext {
  /** Current odometer, the highest known reading. */
  odometer: number | null;
  /** Average km per day, from the fill-ups. */
  kmPerDay: number | null;
  today: string;
}

export function serviceStatus(item: ServiceItem, records: readonly ServiceRecord[], ctx: StatusContext): ServiceStatus {
  const history = sortRecords(records.filter((r) => r.itemId === item.id));
  const last = history[0];
  // The km baseline is the latest record that has an odometer reading.
  const lastWithKm = history.find((r) => r.odometer != null);
  const base: ServiceStatus = {
    item,
    state: 'unknown',
    last,
    history,
    dueKm: null,
    dueDate: null,
    kmLeft: null,
    daysLeft: null,
    kmDueDate: null,
    estimatedDate: null,
    daysToDue: null,
    first: null,
    usedFraction: null,
    kmFraction: null,
    timeFraction: null,
  };
  if (!last) return base;

  const s = { ...base };
  if (item.intervalKm && lastWithKm?.odometer != null) {
    s.dueKm = lastWithKm.odometer + item.intervalKm;
    if (ctx.odometer != null) {
      s.kmLeft = s.dueKm - ctx.odometer;
      s.kmFraction = Math.max(0, (ctx.odometer - lastWithKm.odometer) / item.intervalKm);
      if (ctx.kmPerDay && ctx.kmPerDay > 0) s.kmDueDate = addDays(ctx.today, Math.max(0, s.kmLeft) / ctx.kmPerDay);
    }
  }
  if (item.intervalMonths) {
    s.dueDate = addMonths(last.date, item.intervalMonths);
    s.daysLeft = daysBetween(ctx.today, s.dueDate);
    const span = daysBetween(last.date, s.dueDate);
    s.timeFraction = span > 0 ? Math.max(0, daysBetween(last.date, ctx.today) / span) : 1;
  }
  const dates = [s.dueDate, s.kmDueDate].filter((d): d is string => d != null).sort();
  s.estimatedDate = dates[0] ?? null;
  s.daysToDue = s.estimatedDate ? daysBetween(ctx.today, s.estimatedDate) : null;
  if (s.dueDate && s.kmDueDate) s.first = s.kmDueDate < s.dueDate ? 'km' : 'time';
  else if (s.dueDate) s.first = 'time';
  else if (s.dueKm != null) s.first = 'km';

  const fractions = [s.kmFraction, s.timeFraction].filter((f): f is number => f != null);
  s.usedFraction = fractions.length ? Math.max(...fractions) : null;

  if ((s.kmLeft != null && s.kmLeft <= 0) || (s.daysLeft != null && s.daysLeft <= 0)) s.state = 'overdue';
  else if (s.usedFraction == null) s.state = 'unknown';
  else s.state = s.usedFraction >= DUE_SOON_FRACTION ? 'soon' : 'ok';
  return s;
}

const RANK: Record<ServiceState, number> = { overdue: 0, soon: 1, ok: 2, unknown: 3 };

/** Overdue first, then due soon, then the rest by how soon they come. */
export function serviceStatuses(
  items: readonly ServiceItem[],
  records: readonly ServiceRecord[],
  ctx: StatusContext,
): ServiceStatus[] {
  return items
    .map((i) => serviceStatus(i, records, ctx))
    .sort(
      (a, b) =>
        RANK[a.state] - RANK[b.state] ||
        (a.usedFraction != null && b.usedFraction != null ? b.usedFraction - a.usedFraction : 0) ||
        (a.item.order ?? 0) - (b.item.order ?? 0),
    );
}

export function needsAttention(statuses: readonly ServiceStatus[]): ServiceStatus[] {
  return statuses.filter((s) => s.state === 'overdue' || s.state === 'soon');
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** "12 days", "3 months", "2 years". */
export function formatSpan(days: number): string {
  const d = Math.abs(days);
  if (d < 45) return plural(d, 'day');
  if (d < 730) return plural(Math.round(d / 30.44), 'month');
  return plural(Math.round(d / 365.25), 'year');
}

export function formatMonth(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

export function formatInterval(item: ServiceItem): string {
  const parts: string[] = [];
  if (item.intervalKm) parts.push(`${item.intervalKm.toLocaleString()} km`);
  if (item.intervalMonths) {
    const m = item.intervalMonths;
    parts.push(m % 12 === 0 ? plural(m / 12, 'year') : plural(m, 'month'));
  }
  if (!parts.length) return 'No interval set';
  return parts.length === 2 ? `Every ${parts[0]} or ${parts[1]}` : `Every ${parts[0]}`;
}

/** The headline for an item: "Overdue by 2 months", "Due in 24 days", "6,080 km left". */
export function statusLine(s: ServiceStatus): string {
  if (s.state === 'unknown') return s.last ? 'Set an interval' : 'Not logged yet';
  if (s.state === 'overdue') {
    const kmOver = s.kmLeft != null && s.kmLeft <= 0 ? -s.kmLeft : null;
    const daysOver = s.daysLeft != null && s.daysLeft <= 0 ? -s.daysLeft : null;
    if (daysOver != null && (kmOver == null || s.first === 'time')) return daysOver === 0 ? 'Due today' : `Overdue by ${formatSpan(daysOver)}`;
    if (kmOver != null) return kmOver === 0 ? 'Due now' : `Overdue by ${kmOver.toLocaleString()} km`;
    return 'Overdue';
  }
  if (s.daysToDue != null) return `Due in ${formatSpan(s.daysToDue)}`;
  if (s.kmLeft != null) return `${s.kmLeft.toLocaleString()} km left`;
  return 'Up to date';
}

/** Short "what's left" for the up-to-date list: "6,080 km · ~May", "Jun 2027". */
export function leftLine(s: ServiceStatus): string {
  if (s.state === 'unknown') return s.last ? '' : 'Log when it was last done';
  const parts: string[] = [];
  if (s.kmLeft != null) parts.push(`${Math.max(0, s.kmLeft).toLocaleString()} km`);
  if (s.first === 'time' && s.dueDate) parts.push(formatMonth(s.dueDate));
  else if (s.kmDueDate) parts.push(`~${formatMonth(s.kmDueDate)}`);
  return parts.join(' · ');
}

/** "3,480 km or 5 Jan 2027, whichever first" */
export function dueLine(s: ServiceStatus): string {
  const parts: string[] = [];
  if (s.dueKm != null) parts.push(`at ${s.dueKm.toLocaleString()} km`);
  if (s.dueDate) parts.push(`on ${new Date(`${s.dueDate}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`);
  if (!parts.length) return '';
  return parts.length === 2 ? `Due ${parts[0]} or ${parts[1]}, whichever comes first` : `Due ${parts[0]}`;
}
