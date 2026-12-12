import type { FuelType } from '../model';

/** Default engine size when the car's isn't set: the common 1.25 petrol of the 2009 Fiesta. */
export const DEFAULT_ENGINE_LITRES = 1.25;

/** Petrol and LPG only: a diesel's air-to-fuel ratio varies too much to estimate from air flow. */
const FUELS: Partial<Record<FuelType, { afr: number; gramsPerLitre: number }>> = {
  petrol: { afr: 14.7, gramsPerLitre: 745 },
  lpg: { afr: 15.5, gramsPerLitre: 540 },
};

/** Share of the cylinders' volume filled with air each cycle, a typical figure for a small petrol engine. */
const VOLUMETRIC_EFFICIENCY = 0.85;

export interface FuelInputs {
  rpm?: number;
  maf?: number;
  map?: number;
  intake?: number;
}

/** Air going into the engine, in g/s: from the air-flow sensor, else from manifold pressure and engine size. */
export function airFlow(r: FuelInputs, engineLitres: number): number | null {
  if (r.maf != null) return r.maf;
  if (r.map == null || r.rpm == null) return null;
  const kelvin = (r.intake ?? 20) + 273.15;
  const m3PerSecond = (engineLitres / 1000) * VOLUMETRIC_EFFICIENCY * (r.rpm / 120);
  return ((r.map * 1000 * m3PerSecond) / (287.05 * kelvin)) * 1000;
}

/** Estimated fuel flow in litres per hour, or null when it can't be estimated. */
export function fuelRateLph(r: FuelInputs, engineLitres: number, fuelType: FuelType): number | null {
  const fuel = FUELS[fuelType];
  if (!fuel) return null;
  if (r.rpm != null && r.rpm < 300) return 0;
  const air = airFlow(r, engineLitres);
  if (air == null) return null;
  return ((air / fuel.afr) * 3600) / fuel.gramsPerLitre;
}

/** L/100 km at this moment; null when standing still, where only L/h means something. */
export function lPer100(lph: number | null, speedKmh: number | undefined): number | null {
  if (lph == null || speedKmh == null || speedKmh < 5) return null;
  return (lph / speedKmh) * 100;
}
