import type { Car, EngineScan, Fillup, ServiceItem, ServiceRecord, Trip } from './model';
import { parseNumber } from './numbers';
import type { HealthCarDb } from './db';

export const BACKUP_FORMAT = 'health-car-backup';
export const BACKUP_VERSION = 3;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  cars: Car[];
  fillups: Fillup[];
  /** Added in version 2. */
  serviceItems?: ServiceItem[];
  serviceRecords?: ServiceRecord[];
  /** Added in version 3. */
  trips?: Trip[];
  scans?: EngineScan[];
}

export async function exportBackup(database: HealthCarDb, now = new Date()): Promise<Backup> {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    cars: await database.cars.toArray(),
    fillups: await database.fillups.toArray(),
    serviceItems: await database.serviceItems.toArray(),
    serviceRecords: await database.serviceRecords.toArray(),
    trips: await database.trips.toArray(),
    scans: await database.scans.toArray(),
  };
}

export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const b = data as Partial<Backup>;
  if (b?.format !== BACKUP_FORMAT || !Array.isArray(b.cars) || !Array.isArray(b.fillups)) {
    throw new Error("This file is not a Health'car backup.");
  }
  if ((b.version ?? 0) > BACKUP_VERSION) {
    throw new Error('This backup comes from a newer version of the app. Update the app first.');
  }
  return b as Backup;
}

/** Replaces everything in the database with the backup's contents. */
export async function restoreBackup(database: HealthCarDb, backup: Backup): Promise<void> {
  const tables = [database.cars, database.fillups, database.serviceItems, database.serviceRecords, database.trips, database.scans];
  await database.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()));
    // A version 1 backup has no service data: its cars get the default items again on next start.
    const hasService = Array.isArray(backup.serviceItems);
    await database.cars.bulkAdd(hasService ? backup.cars : backup.cars.map((c) => ({ ...c, serviceSeeded: false })));
    await database.fillups.bulkAdd(backup.fillups);
    if (hasService) {
      await database.serviceItems.bulkAdd(backup.serviceItems!);
      await database.serviceRecords.bulkAdd(backup.serviceRecords ?? []);
    }
    await database.trips.bulkAdd(backup.trips ?? []);
    await database.scans.bulkAdd(backup.scans ?? []);
  });
}

const CSV_COLUMNS = ['date', 'odometer_km', 'litres', 'total_price', 'full_tank', 'missed_previous', 'station', 'note', 'tags'] as const;

function csvCell(value: string | number | boolean | undefined): string {
  const s = value == null ? '' : String(value);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function fillupsToCsv(fillups: readonly Fillup[]): string {
  const rows = [CSV_COLUMNS.join(',')];
  for (const f of fillups) {
    rows.push(
      [f.date, f.odometer, f.litres, f.totalPrice, f.full ? 'yes' : 'no', f.missedPrevious ? 'yes' : 'no', f.station, f.note, f.tags?.join('|')]
        .map(csvCell)
        .join(','),
    );
  }
  return rows.join('\n') + '\n';
}

/** Splits CSV text into rows of cells. Handles quotes, and comma or semicolon delimiters. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const HEADER_ALIASES: Record<string, (typeof CSV_COLUMNS)[number]> = {
  date: 'date',
  odometer: 'odometer_km',
  odometer_km: 'odometer_km',
  km: 'odometer_km',
  kilometrage: 'odometer_km',
  litres: 'litres',
  liters: 'litres',
  l: 'litres',
  total_price: 'total_price',
  price: 'total_price',
  total: 'total_price',
  prix: 'total_price',
  full_tank: 'full_tank',
  full: 'full_tank',
  plein: 'full_tank',
  missed_previous: 'missed_previous',
  missed: 'missed_previous',
  station: 'station',
  note: 'note',
  notes: 'note',
  tags: 'tags',
};

function parseBool(s: string | undefined, fallback: boolean): boolean {
  if (s == null || s.trim() === '') return fallback;
  return /^(y|yes|true|1|oui|o|x)$/i.test(s.trim());
}

/** Accepts YYYY-MM-DD, or DD/MM/YYYY as French spreadsheets write it. */
function parseDate(s: string): string | null {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

export interface CsvImportResult {
  fillups: Omit<Fillup, 'id'>[];
  errors: string[];
}

export function csvToFillups(text: string, carId: number): CsvImportResult {
  const rows = parseCsv(text);
  const errors: string[] = [];
  if (rows.length < 2) return { fillups: [], errors: ['The file has no data rows.'] };
  const header = rows[0].map((h) => HEADER_ALIASES[h.trim().toLowerCase().replace(/[\s-]+/g, '_')]);
  for (const required of ['date', 'odometer_km', 'litres', 'total_price'] as const) {
    if (!header.includes(required)) errors.push(`Missing column: ${required}.`);
  }
  if (errors.length) return { fillups: [], errors };
  const col = (r: string[], name: (typeof CSV_COLUMNS)[number]) => {
    const i = header.indexOf(name);
    return i >= 0 ? r[i] : undefined;
  };
  const fillups: Omit<Fillup, 'id'>[] = [];
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const date = parseDate(col(r, 'date') ?? '');
    const odometer = parseNumber(col(r, 'odometer_km'));
    const litres = parseNumber(col(r, 'litres'));
    const totalPrice = parseNumber(col(r, 'total_price'));
    if (!date || odometer == null || litres == null || totalPrice == null) {
      errors.push(`Line ${line}: date, km, litres or price is missing or unreadable.`);
      return;
    }
    const station = col(r, 'station')?.trim();
    const note = col(r, 'note')?.trim();
    const tags = (col(r, 'tags') ?? '')
      .split('|')
      .map((t) => t.trim())
      .filter(Boolean);
    fillups.push({
      carId,
      date,
      odometer,
      litres,
      totalPrice,
      full: parseBool(col(r, 'full_tank'), true),
      missedPrevious: parseBool(col(r, 'missed_previous'), false),
      ...(station ? { station } : {}),
      ...(note ? { note } : {}),
      ...(tags.length ? { tags } : {}),
    });
  });
  return { fillups, errors };
}

export function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
