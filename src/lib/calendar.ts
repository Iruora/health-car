import type { Car } from './model';
import { todayIso } from './numbers';
import { addDays, dueLine, formatInterval, type ServiceStatus } from './service';

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds lines longer than 75 octets, as RFC 5545 asks (counting characters, close enough here). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}

const compact = (iso: string) => iso.replace(/-/g, '');

function stamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * Builds an iCalendar file with one all-day event per item that has a due date.
 * Each event keeps the same UID across exports, so importing again moves it
 * instead of adding a copy (in calendars that honour UIDs). Overdue items are
 * put on today.
 */
export function buildIcs(car: Car, statuses: readonly ServiceStatus[], now = new Date()): string {
  const today = todayIso(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    "PRODID:-//Health'car//Service reminders//EN",
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`${car.name} service`)}`,
  ];
  for (const s of statuses) {
    if (!s.estimatedDate || s.item.id == null) continue;
    const date = s.estimatedDate < today ? today : s.estimatedDate;
    const estimate = s.first === 'km' ? ' The date is estimated from your average km per day.' : '';
    const description = `${dueLine(s)}.\n${formatInterval(s.item)}.${estimate}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:health-car-car${car.id ?? 0}-item${s.item.id}@health-car`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${compact(date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(date, 1))}`,
      `SUMMARY:${escapeText(`${car.name}: ${s.item.name}`)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(`${s.item.name} is due in a week`)}`,
      'TRIGGER:-P7D',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
