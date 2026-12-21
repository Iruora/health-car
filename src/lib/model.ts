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
  /** Engine size in litres, used to estimate fuel use from live engine data. */
  engineLitres?: number;
  /** How the car is drawn on the Live tab's Car view. */
  picture?: CarPicture;
}

export type BodyShape = 'hatchback' | 'saloon' | 'estate' | 'suv';

export interface CarPicture {
  body: BodyShape;
  /** Paint colour, #rrggbb. */
  paint: string;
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

/** A drive recorded from live engine data. Figures marked "est." are estimates. */
export interface Trip {
  id?: number;
  carId: number;
  /** ISO timestamps. */
  startedAt: string;
  endedAt: string;
  distanceKm: number;
  durationS: number;
  /** Estimated litres used, from air flow or manifold pressure. Absent for diesel. */
  fuelL?: number;
  maxCoolant?: number;
  /** Once-a-second trace: seconds since start, and the readings at that moment. */
  trace: { t: number[]; speed: (number | null)[]; rpm: (number | null)[]; coolant: (number | null)[]; lph: (number | null)[] };
}

/** One read of the engine computer's fault codes. */
export interface EngineScan {
  id?: number;
  carId: number;
  /** ISO timestamp. */
  at: string;
  mil: boolean;
  stored: string[];
  pending: string[];
  /** Readiness monitors: name and whether it has completed. */
  monitors: { name: string; complete: boolean }[];
  /** Conditions recorded with the code that set the freeze frame, if any. */
  freezeFrame?: { code: string; rpm?: number; speed?: number; coolant?: number; load?: number };
  /** True when the codes were cleared right after this scan. */
  cleared?: boolean;
}
