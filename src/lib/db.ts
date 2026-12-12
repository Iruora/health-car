import Dexie, { type EntityTable } from 'dexie';
import type { Car, EngineScan, Fillup, ServiceItem, ServiceRecord, Trip } from './model';
import { presetsFor } from './service';

export class HealthCarDb extends Dexie {
  cars!: EntityTable<Car, 'id'>;
  fillups!: EntityTable<Fillup, 'id'>;
  serviceItems!: EntityTable<ServiceItem, 'id'>;
  serviceRecords!: EntityTable<ServiceRecord, 'id'>;
  trips!: EntityTable<Trip, 'id'>;
  scans!: EntityTable<EngineScan, 'id'>;

  constructor(name = 'health-car') {
    super(name);
    this.version(1).stores({
      cars: '++id, name',
      fillups: '++id, carId, date, odometer, [carId+odometer]',
    });
    this.version(2).stores({
      serviceItems: '++id, carId',
      serviceRecords: '++id, carId, itemId, date',
    });
    this.version(3).stores({
      trips: '++id, carId, startedAt',
      scans: '++id, carId, at',
    });
  }
}

export const db = new HealthCarDb();

export const DEFAULT_CAR: Car = {
  name: 'My Fiesta',
  make: 'Ford',
  model: 'Fiesta',
  year: 2009,
  fuelType: 'petrol',
  tankLitres: 42,
  engineLitres: 1.25,
  currency: 'EUR',
};

/** Returns the first car, creating the default one on first run. */
export async function ensureCar(database: HealthCarDb = db): Promise<Car> {
  const existing = await database.cars.orderBy('id').first();
  if (existing) return existing;
  const id = await database.cars.add({ ...DEFAULT_CAR });
  return { ...DEFAULT_CAR, id };
}

/** Asks the browser not to evict the data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Creates the default service items for a car once, from its fuel type. */
export async function ensureServiceItems(car: Car, database: HealthCarDb = db): Promise<void> {
  if (car.id == null || car.serviceSeeded) return;
  await database.transaction('rw', database.cars, database.serviceItems, async () => {
    const fresh = await database.cars.get(car.id!);
    if (!fresh || fresh.serviceSeeded) return;
    const existing = await database.serviceItems.where('carId').equals(car.id!).count();
    if (!existing) {
      await database.serviceItems.bulkAdd(
        presetsFor(fresh.fuelType).map((p, i) => ({
          carId: car.id!,
          name: p.name,
          intervalKm: p.intervalKm,
          intervalMonths: p.intervalMonths,
          preset: p.preset,
          order: i,
        })),
      );
    }
    await database.cars.update(car.id!, { serviceSeeded: true });
  });
}
