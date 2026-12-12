import { beforeEach, describe, expect, it } from 'vitest';
import { csvToFillups, exportBackup, fillupsToCsv, parseBackup, parseCsv, restoreBackup } from './backup';
import { DEFAULT_CAR, HealthCarDb, ensureCar, ensureServiceItems } from './db';
import type { Fillup } from './model';

const sample: Fillup[] = [
  { carId: 1, date: '2026-01-01', odometer: 10000, litres: 30.5, totalPrice: 55.2, full: true, missedPrevious: false, station: 'Total, Lyon', tags: ['motorway', 'roof box'] },
  { carId: 1, date: '2026-01-10', odometer: 10480, litres: 12, totalPrice: 21.6, full: false, missedPrevious: false, note: 'said "hi"' },
];

describe('CSV', () => {
  it('round-trips fill-ups, including quotes and commas', () => {
    const csv = fillupsToCsv(sample);
    const { fillups, errors } = csvToFillups(csv, 1);
    expect(errors).toEqual([]);
    expect(fillups).toEqual(sample);
  });

  it('reads a French spreadsheet: semicolons, decimal commas, DD/MM/YYYY', () => {
    const csv = '﻿Date;Kilometrage;Litres;Prix;Plein\n05/02/2026;152 340;38,52;66,40;oui\n20/02/2026;152 900;20;35;non\n';
    const { fillups, errors } = csvToFillups(csv, 7);
    expect(errors).toEqual([]);
    expect(fillups).toEqual([
      { carId: 7, date: '2026-02-05', odometer: 152340, litres: 38.52, totalPrice: 66.4, full: true, missedPrevious: false },
      { carId: 7, date: '2026-02-20', odometer: 152900, litres: 20, totalPrice: 35, full: false, missedPrevious: false },
    ]);
  });

  it('defaults to a full tank when the column is absent', () => {
    const { fillups } = csvToFillups('date,odometer,litres,price\n2026-01-01,100,30,50\n', 1);
    expect(fillups[0].full).toBe(true);
  });

  it('names missing columns and bad lines', () => {
    expect(csvToFillups('date,litres\n2026-01-01,30\n', 1).errors).toEqual(['Missing column: odometer_km.', 'Missing column: total_price.']);
    const r = csvToFillups('date,odometer,litres,price\nyesterday,100,30,50\n2026-01-02,200,30,50\n', 1);
    expect(r.fillups).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^Line 2:/);
  });

  it('parses quoted cells with line breaks and CRLF endings', () => {
    expect(parseCsv('a,b\r\n"x\ny","z ""q"""\r\n')).toEqual([
      ['a', 'b'],
      ['x\ny', 'z "q"'],
    ]);
  });
});

describe('JSON backup', () => {
  let database: HealthCarDb;
  beforeEach(async () => {
    database = new HealthCarDb(`test-${Math.random()}`);
    await database.open();
  });

  it('creates the default car once', async () => {
    const a = await ensureCar(database);
    const b = await ensureCar(database);
    expect(a.id).toBe(b.id);
    expect(a).toMatchObject(DEFAULT_CAR);
    expect(await database.cars.count()).toBe(1);
  });

  it('exports and restores everything', async () => {
    const car = await ensureCar(database);
    await database.fillups.bulkAdd(sample.map((s) => ({ ...s, carId: car.id! })));
    const backup = await exportBackup(database, new Date('2026-12-12T10:00:00Z'));
    expect(backup.exportedAt).toBe('2026-12-12T10:00:00.000Z');

    const other = new HealthCarDb(`test-${Math.random()}`);
    await ensureCar(other);
    await other.fillups.add({ ...sample[0], odometer: 1 });
    await restoreBackup(other, parseBackup(JSON.stringify(backup)));
    expect(await other.fillups.toArray()).toEqual(await database.fillups.toArray());
    expect(await other.cars.toArray()).toEqual(await database.cars.toArray());
  });

  it('creates the default service items once, and carries them and their history in the backup', async () => {
    const car = await ensureCar(database);
    await ensureServiceItems(car, database);
    await ensureServiceItems((await database.cars.get(car.id!))!, database);
    const items = await database.serviceItems.toArray();
    expect(items.length).toBeGreaterThan(5);
    expect(items.map((i) => i.name)).toContain('Spark plugs');
    await database.serviceRecords.add({ carId: car.id!, itemId: items[0].id!, date: '2026-01-05', odometer: 132400, cost: 90 });

    const backup = await exportBackup(database);
    expect(backup.version).toBe(3);
    const other = new HealthCarDb(`test-${Math.random()}`);
    await restoreBackup(other, parseBackup(JSON.stringify(backup)));
    expect(await other.serviceItems.toArray()).toEqual(items);
    expect(await other.serviceRecords.toArray()).toEqual(await database.serviceRecords.toArray());
  });

  it('restores a version 1 backup and lets the default service items come back', async () => {
    const v1 = JSON.stringify({ format: 'health-car-backup', version: 1, exportedAt: '2026-12-01T00:00:00Z', cars: [{ ...DEFAULT_CAR, id: 1, serviceSeeded: true }], fillups: [] });
    await restoreBackup(database, parseBackup(v1));
    const car = (await database.cars.get(1))!;
    expect(car.serviceSeeded).toBe(false);
    await ensureServiceItems(car, database);
    expect(await database.serviceItems.count()).toBeGreaterThan(5);
  });

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('nope')).toThrow(/not valid JSON/);
    expect(() => parseBackup('{"a":1}')).toThrow(/not a Health'car backup/);
    expect(() => parseBackup('{"format":"health-car-backup","version":99,"cars":[],"fillups":[]}')).toThrow(/newer version/);
  });
});
