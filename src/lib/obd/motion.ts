/**
 * What the car is doing, worked out from speed, engine speed and throttle.
 * The engine computer doesn't report braking, g-force or the gear, so these are estimates.
 */

export type MotionKind = 'off' | 'idle' | 'accelerating' | 'cruising' | 'coasting' | 'braking';

export interface Motion {
  kind: MotionKind;
  /** Lengthwise g-force, estimated from how fast the speed changes. Positive = speeding up. */
  g: number;
  /** Estimated gear: a number, 'N' when stopped, or null while still learning or with the clutch down. */
  gear: number | 'N' | null;
  /** How many gears have been learned so far. */
  gearsLearned: number;
}

export const STILL: Motion = { kind: 'off', g: 0, gear: null, gearsLearned: 0 };

/** Slows faster than this with the throttle closed: braking. About 1 m/s². */
export const BRAKE_G = -0.1;
/** Slows faster than this with the throttle closed: coasting on the engine. */
const COAST_G = -0.03;
/** Speeds up faster than this: accelerating. */
const ACCEL_G = 0.05;
/** Seconds of speed readings used for the slope. Speed only comes in whole km/h, so a short window is noisy. */
const WINDOW_S = 1.6;
const G = 9.81;

interface Sample {
  t: number;
  speed: number;
}

/** Least-squares slope of speed over time, in km/h per second. */
export function speedSlope(samples: Sample[]): number | null {
  if (samples.length < 3) return null;
  const n = samples.length;
  const t0 = samples[0].t;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (const s of samples) {
    const x = (s.t - t0) / 1000;
    sx += x;
    sy += s.speed;
    sxx += x * x;
    sxy += x * s.speed;
  }
  const d = n * sxx - sx * sx;
  if (d < 1e-6) return null;
  return (n * sxy - sx * sy) / d;
}

export const kmhPerSecondToG = (v: number) => v / 3.6 / G;

export function classify(m: { g: number; speed?: number; rpm?: number; throttleClosed: boolean }): MotionKind {
  if (!m.rpm || m.rpm < 300) return 'off';
  if ((m.speed ?? 0) < 2) return 'idle';
  if (m.throttleClosed && m.g <= BRAKE_G) return 'braking';
  // Hard deceleration is braking even if the throttle sensor reads oddly.
  if (m.g <= BRAKE_G * 2.5) return 'braking';
  if (m.g >= ACCEL_G) return 'accelerating';
  if (m.throttleClosed && m.g <= COAST_G) return 'coasting';
  return 'cruising';
}

/**
 * Learns the car's gear ratios (rpm ÷ km/h) from the way it is driven, so it works for any make and model.
 * Each gear shows up as a peak in a histogram of ratios seen while driving steadily.
 */
export class GearLearner {
  /** Counts per bin; bin i covers ratios around exp(i * STEP). */
  bins: Record<number, number> = {};
  private lastT = 0;
  static readonly STEP = 0.03;

  constructor(bins?: Record<number, number>) {
    if (bins) this.bins = { ...bins };
  }

  static bin(ratio: number) {
    return Math.round(Math.log(ratio) / GearLearner.STEP);
  }

  observe(t: number, speed: number, rpm: number, g: number) {
    if (speed < 12 || rpm < 1000 || Math.abs(g) > 0.08 || t - this.lastT < 500) return;
    this.lastT = t;
    const b = GearLearner.bin(rpm / speed);
    this.bins[b] = (this.bins[b] ?? 0) + 1;
    const total = this.total();
    if (total > 20000) for (const k of Object.keys(this.bins)) this.bins[+k] = Math.floor(this.bins[+k] / 2);
  }

  total() {
    return Object.values(this.bins).reduce((a, b) => a + b, 0);
  }

  /** Learned ratios, highest first (1st gear first). */
  ratios(): number[] {
    const keys = Object.keys(this.bins).map(Number);
    if (!keys.length) return [];
    const total = this.total();
    const smooth = (k: number) => (this.bins[k - 1] ?? 0) + 2 * (this.bins[k] ?? 0) + (this.bins[k + 1] ?? 0);
    const min = Math.max(12, total * 0.03);
    const peaks = keys
      .filter((k) => smooth(k) >= min && smooth(k) >= smooth(k - 1) && smooth(k) > smooth(k + 1))
      .sort((a, b) => smooth(b) - smooth(a));
    // Real gears are at least ~12% apart: keep the strongest peak of any close pair.
    const kept: number[] = [];
    for (const k of peaks) if (kept.every((j) => Math.abs(j - k) > 4)) kept.push(k);
    return kept.sort((a, b) => b - a).map((k) => Math.exp(k * GearLearner.STEP));
  }

  /** The gear for this rpm and speed, or null if it matches none (clutch down, or not learned yet). */
  gear(speed: number | undefined, rpm: number | undefined): number | 'N' | null {
    if ((speed ?? 0) < 2) return 'N';
    if (!rpm || !speed) return null;
    const ratios = this.ratios();
    if (ratios.length < 3) return null;
    const r = rpm / speed;
    let best = -1;
    let bestErr = Infinity;
    ratios.forEach((x, i) => {
      const err = Math.abs(Math.log(r / x));
      if (err < bestErr) {
        bestErr = err;
        best = i;
      }
    });
    return bestErr <= 0.07 ? best + 1 : null;
  }
}

const GEARS_KEY = (carId: number | undefined) => `health-car:gears:${carId ?? 0}`;

export function loadGears(carId: number | undefined): GearLearner {
  try {
    const raw = localStorage.getItem(GEARS_KEY(carId));
    return new GearLearner(raw ? JSON.parse(raw) : undefined);
  } catch {
    return new GearLearner();
  }
}

export function saveGears(carId: number | undefined, learner: GearLearner) {
  try {
    localStorage.setItem(GEARS_KEY(carId), JSON.stringify(learner.bins));
  } catch {
    /* private mode */
  }
}

/** Follows speed readings and says what the car is doing. One per connection. */
export class MotionTracker {
  private samples: Sample[] = [];
  private g = 0;
  /** Lowest throttle seen with the engine running: many cars read 10–17% with the pedal up. */
  private throttleFloor: number | null = null;

  constructor(public gears: GearLearner = new GearLearner()) {}

  update(t: number, r: { speed?: number; rpm?: number; throttle?: number }): Motion {
    if (r.speed != null) {
      const last = this.samples[this.samples.length - 1];
      if (!last || last.t !== t) this.samples.push({ t, speed: r.speed });
      // A clock set backwards would leave readings in the future: drop those too.
      this.samples = this.samples.filter((s) => s.t <= t && t - s.t <= WINDOW_S * 1000);
      const slope = speedSlope(this.samples);
      if (slope != null) {
        const g = Math.max(-1.2, Math.min(1.2, kmhPerSecondToG(slope)));
        this.g = this.g * 0.5 + g * 0.5;
      }
    }
    if (r.throttle != null && (r.rpm ?? 0) > 300) this.throttleFloor = Math.min(this.throttleFloor ?? r.throttle, r.throttle);
    const throttleClosed = r.throttle == null ? true : r.throttle <= (this.throttleFloor ?? 0) + 3;
    const g = Math.abs(this.g) < 0.01 ? 0 : this.g;
    if (r.speed != null && r.rpm != null) this.gears.observe(t, r.speed, r.rpm, g);
    const kind = classify({ g, speed: r.speed, rpm: r.rpm, throttleClosed });
    return { kind, g, gear: kind === 'off' ? null : this.gears.gear(r.speed, r.rpm), gearsLearned: this.gears.ratios().length };
  }
}
