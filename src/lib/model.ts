export type FuelType = 'petrol' | 'diesel' | 'lpg' | 'other';

export interface Car {
  id?: number;
  name: string;
  make: string;
  model: string;
  year?: number;
  fuelType: FuelType;
  /** Tank capacity in litres, used to sanity-check fill-ups. */
  tankLitres?: number;
  /** ISO 4217 code, e.g. EUR. */
  currency: string;
  /** Flag a tank this many percent above the usual consumption. Defaults to 15. */
  alertThresholdPct?: number;
  /** True once the default service items have been created for this car. */
  serviceSeeded?: boolean;
}

export type AlertKind = 'spike' | 'drift';

export interface Fillup {
  id?: number;
  carId: number;
  /** Local date, YYYY-MM-DD. */
  date: string;
  /** Odometer reading in km at the pump. */
  odometer: number;
  litres: number;
  /** Total paid for this fill-up, in the car's currency. */
  totalPrice: number;
  /** True when the tank was filled to the brim (the pump clicked off). */
  full: boolean;
  /** True when a fill-up before this one was not logged, so the segment can't be trusted. */
  missedPrevious: boolean;
  station?: string;
  note?: string;
  /** How the tank this fill-up closes was driven: city, motorway, winter tyres… */
  tags?: string[];
  /** Alerts the person has looked at and dismissed for the tank this fill-up closes. */
  dismissedAlerts?: AlertKind[];
}

/** One stretch of driving between two full tanks. */
export interface Segment {
  /** Fill-up that closes the segment (a full tank). */
  endId: number;
  startDate: string;
  endDate: string;
  distanceKm: number;
  litres: number;
  cost: number;
  lPer100km: number;
  costPerKm: number;
  /** Tags of the fill-ups after the start, up to and including the end. */
  tags: string[];
}

export interface Summary {
  fillupCount: number;
  segmentCount: number;
  /** Distance-weighted average over all valid segments. */
  avgLPer100km: number | null;
  lastLPer100km: number | null;
  bestLPer100km: number | null;
  worstLPer100km: number | null;
  totalCost: number;
  totalLitres: number;
  trackedKm: number;
  costPerKm: number | null;
  avgPricePerLitre: number | null;
  kmPerDay: number | null;
}

/** Something to service on a schedule: due at a km reading or a date, whichever comes first. */
export interface ServiceItem {
  id?: number;
  carId: number;
  name: string;
  /** Every this many km. Empty when only time matters (brake fluid, inspection). */
  intervalKm?: number;
  /** Every this many months. Empty when only distance matters (tyre rotation). */
  intervalMonths?: number;
  /** Which built-in default this item came from, if any. */
  preset?: string;
  /** Sort position in lists. */
  order?: number;
}

/** One time an item was done. A visit covering several items stores one record per item. */
export interface ServiceRecord {
  id?: number;
  carId: number;
  itemId: number;
  /** Local date, YYYY-MM-DD. */
  date: string;
  /** Odometer in km when it was done, if known. */
  odometer?: number;
  cost?: number;
  garage?: string;
  note?: string;
}
