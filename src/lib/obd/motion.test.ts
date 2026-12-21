import { describe, expect, it } from 'vitest';
import { DriveSim } from './demo';
import { classify, GearLearner, kmhPerSecondToG, MotionTracker, speedSlope } from './motion';

describe('speed slope', () => {
  it('fits km/h per second through noisy whole-number speeds', () => {
    const samples = [0, 400, 800, 1200, 1600].map((t, i) => ({ t, speed: [50, 48, 46, 43, 42][i] }));
    expect(speedSlope(samples)).toBeCloseTo(-5.2, 1);
  });
  it('needs at least three readings', () => {
    expect(speedSlope([{ t: 0, speed: 10 }, { t: 500, speed: 12 }])).toBeNull();
  });
  it('converts to g', () => {
    expect(kmhPerSecondToG(35.3)).toBeCloseTo(1, 1);
  });
});

describe('classify', () => {
  it('tells braking from coasting and accelerating', () => {
    expect(classify({ g: -0.2, speed: 50, rpm: 1500, throttleClosed: true })).toBe('braking');
    expect(classify({ g: -0.05, speed: 50, rpm: 1500, throttleClosed: true })).toBe('coasting');
    expect(classify({ g: -0.15, speed: 50, rpm: 1500, throttleClosed: false })).toBe('cruising');
    expect(classify({ g: -0.3, speed: 50, rpm: 1500, throttleClosed: false })).toBe('braking');
    expect(classify({ g: 0.15, speed: 50, rpm: 3000, throttleClosed: false })).toBe('accelerating');
    expect(classify({ g: 0, speed: 0, rpm: 800, throttleClosed: true })).toBe('idle');
    expect(classify({ g: 0, speed: 0, rpm: 0, throttleClosed: true })).toBe('off');
  });
});

describe('gear learner', () => {
  const RATIOS = [120, 70, 48, 36, 29];
  function taught() {
    const l = new GearLearner();
    let t = 0;
    for (let round = 0; round < 40; round++)
      RATIOS.forEach((r, i) => {
        for (let k = 0; k < 3; k++) {
          const speed = 15 + i * 15 + k * 3;
          l.observe((t += 600), speed, speed * r * (1 + (k - 1) * 0.01), 0);
        }
      });
    return l;
  }

  it('finds each gear as a peak, 1st gear first', () => {
    const ratios = taught().ratios();
    expect(ratios).toHaveLength(5);
    ratios.forEach((r, i) => expect(Math.abs(Math.log(r / RATIOS[i]))).toBeLessThan(0.04));
  });

  it('names the gear, N when stopped, and nothing with the clutch down', () => {
    const l = taught();
    expect(l.gear(50, 50 * 48)).toBe(3);
    expect(l.gear(90, 90 * 29.5)).toBe(5);
    expect(l.gear(0, 800)).toBe('N');
    expect(l.gear(50, 50 * 58)).toBeNull();
  });

  it('says nothing until it has learned a few gears', () => {
    expect(new GearLearner().gear(50, 2400)).toBeNull();
  });

  it('ignores readings taken while speeding up or slowing down', () => {
    const l = new GearLearner();
    l.observe(1000, 50, 2400, 0.2);
    expect(l.total()).toBe(0);
  });
});

describe('motion tracker', () => {
  it('sees braking when the speed drops fast with the pedal up, even if the throttle sensor never reads 0', () => {
    const m = new MotionTracker();
    let out = m.update(0, { speed: 60, rpm: 2000, throttle: 25 });
    for (let i = 1; i <= 6; i++) out = m.update(i * 300, { speed: 60, rpm: 2000, throttle: 25 });
    // The pedal comes up: the sensor reads 14%, which is this car's closed position.
    for (let i = 7; i <= 9; i++) out = m.update(i * 300, { speed: 60, rpm: 2000, throttle: 14 });
    for (let i = 10; i <= 16; i++) out = m.update(i * 300, { speed: 60 - (i - 9) * 2.4, rpm: 1800, throttle: 14 });
    expect(out.kind).toBe('braking');
    expect(out.g).toBeLessThan(-0.15);
  });

  it('follows the demo drive through each kind of motion', () => {
    const sim = new DriveSim(0);
    const m = new MotionTracker();
    const seen = new Set<string>();
    for (let t = 0; t <= 240_000; t += 300) seen.add(m.update(t, sim.at(t)).kind);
    expect([...seen].sort()).toEqual(['accelerating', 'braking', 'coasting', 'cruising', 'idle']);
    expect(m.gears.ratios().length).toBeGreaterThanOrEqual(3);
  });
});

describe('motion tracker and the clock', () => {
  it('forgets readings from the future when the clock goes back', () => {
    const m = new MotionTracker();
    for (let i = 0; i < 6; i++) m.update(100_000 + i * 300, { speed: 50, rpm: 2000, throttle: 20 });
    let out = m.update(0, { speed: 50, rpm: 2000, throttle: 0 });
    for (let i = 1; i <= 6; i++) out = m.update(i * 300, { speed: 50 - i * 2.4, rpm: 1800, throttle: 0 });
    expect(out.kind).toBe('braking');
  });
});
