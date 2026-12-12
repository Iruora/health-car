import Dexie, { type EntityTable } from 'dexie';
import type { Car, Fillup } from './model';

export class HealthCarDb extends Dexie {
  cars!: EntityTable<Car, 'id'>;
  fillups!: EntityTable<Fillup, 'id'>;

  constructor(name = 'health-car') {
    super(name);
    this.version(1).stores({
      cars: '++id, name',
      fillups: '++id, carId, date, odometer, [carId+odometer]',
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
