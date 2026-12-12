import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { DemoTransport, DriveSim } from './demo';
import { dtcFromBytes, dtcName, isManufacturerCode, parseDtcs } from './dtc';
import { Elm327, ObdError, replyLines } from './elm';
import { airFlow, fuelRateLph, lPer100 } from './fuel';
import { liveAlerts } from './liveAlerts';
import { decodeMonitorStatus, decodePid, parseVoltage, supportedPids } from './pids';
import { LiveSession } from './session';
import type { Transport } from './transport';

describe('reply parsing', () => {
  it('drops echo, SEARCHING and blank lines', () => {
    expect(replyLines('010C\rSEARCHING...\r41 0C 1A F8\r\r', '010C')).toEqual(['41 0C 1A F8']);
  });

  it('decodes common readings with or without spaces', () => {
    expect(decodePid('rpm', ['41 0C 1A F8'])).toBe(1726);
    expect(decodePid('rpm', ['410C1AF8'])).toBe(1726);
    expect(decodePid('speed', ['41 0D 48'])).toBe(72);
    expect(decodePid('coolant', ['41 05 83'])).toBe(91);
    expect(decodePid('ltft', ['41 07 85'])).toBeCloseTo(3.9, 1);
    expect(decodePid('maf', ['41 10 01 F4'])).toBe(5);
    expect(decodePid('speed', ['41 0C 1A F8'])).toBeNull();
  });

  it('uses the first engine computer when two answer', () => {
    expect(decodePid('speed', ['41 0D 30', '41 0D 31'])).toBe(48);
  });

  it('reads the supported PIDs bitmask', () => {
    expect(supportedPids(['41 00 BE 1F A8 13'], 0)).toEqual([1, 3, 4, 5, 6, 7, 12, 13, 14, 15, 16, 17, 19, 21, 28, 31, 32]);
  });

  it('reads the battery voltage', () => {
    expect(parseVoltage(['14.1V'])).toBe(14.1);
    expect(parseVoltage(['12V'])).toBe(12);
    expect(parseVoltage(['?'])).toBeNull();
  });

  it('decodes the check-engine light and readiness', () => {
    const s = decodeMonitorStatus(['41 01 82 07 65 01'])!;
    expect(s.mil).toBe(true);
    expect(s.dtcCount).toBe(2);
    expect(s.monitors.map((m) => m.name)).toEqual(['Misfire', 'Fuel system', 'Components', 'Catalyst', 'Evaporative system', 'Oxygen sensor', 'Oxygen sensor heater']);
    expect(s.monitors.find((m) => m.name === 'Catalyst')!.complete).toBe(false);
    expect(s.monitors.filter((m) => m.complete)).toHaveLength(6);
  });
});

describe('fault codes', () => {
  it('turns bytes into codes', () => {
    expect(dtcFromBytes(0x01, 0x71)).toBe('P0171');
    expect(dtcFromBytes(0x44, 0x20)).toBe('C0420');
    expect(dtcFromBytes(0xc1, 0x00)).toBe('U0100');
    expect(dtcFromBytes(0x11, 0x31)).toBe('P1131');
  });

  it('reads a CAN reply with a count byte', () => {
    expect(parseDtcs(['43 02 01 71 04 20'], 0x03)).toEqual(['P0171', 'P0420']);
    expect(parseDtcs(['43 00'], 0x03)).toEqual([]);
    expect(parseDtcs(['47 01 03 00'], 0x07)).toEqual(['P0300']);
  });

  it('reads a multi-frame CAN reply', () => {
    expect(parseDtcs(['00A', '0: 43 04 01 71 04 20', '1: 03 00 11 31 00 00'], 0x03)).toEqual(['P0171', 'P0420', 'P0300', 'P1131']);
  });

  it('reads older 6-byte frames padded with zeros', () => {
    expect(parseDtcs(['43 01 71 04 20 00 00'], 0x03)).toEqual(['P0171', 'P0420']);
  });

  it('names common codes and spots Ford-specific ones', () => {
    expect(dtcName('P0171')).toMatch(/lean/);
    expect(dtcName('P1131')).toBeNull();
    expect(isManufacturerCode('P1131')).toBe(true);
    expect(isManufacturerCode('P0420')).toBe(false);
  });
});

describe('fuel estimate', () => {
  it('uses the air-flow sensor when there is one', () => {
    // 5 g/s of air at 14.7:1 and 745 g/L is about 1.64 L/h.
    expect(fuelRateLph({ maf: 5, rpm: 2000 }, 1.25, 'petrol')).toBeCloseTo(1.64, 2);
  });

  it('falls back on manifold pressure and engine size', () => {
    const air = airFlow({ map: 60, rpm: 2400, intake: 20 }, 1.25)!;
    expect(air).toBeGreaterThan(12);
    expect(air).toBeLessThan(18);
    expect(fuelRateLph({ map: 60, rpm: 2400, intake: 20 }, 1.4, 'petrol')!).toBeGreaterThan(fuelRateLph({ map: 60, rpm: 2400, intake: 20 }, 1.25, 'petrol')!);
  });

  it('gives nothing for diesel and zero with the engine off', () => {
    expect(fuelRateLph({ maf: 5, rpm: 2000 }, 1.4, 'diesel')).toBeNull();
    expect(fuelRateLph({ maf: 1, rpm: 0 }, 1.25, 'petrol')).toBe(0);
  });

  it('shows L/100 km only when moving', () => {
    expect(lPer100(3.6, 60)).toBeCloseTo(6);
    expect(lPer100(0.8, 0)).toBeNull();
  });
});

describe('live alerts', () => {
  it('warns on hot coolant, then turns red', () => {
    expect(liveAlerts({ coolant: 95 })).toEqual([]);
    expect(liveAlerts({ coolant: 103 })[0]).toMatchObject({ id: 'coolant-warm', level: 'warn' });
    expect(liveAlerts({ coolant: 111 })[0]).toMatchObject({ id: 'coolant-hot', level: 'danger' });
  });

  it('checks charging only with the engine running', () => {
    expect(liveAlerts({ battery: 12.6, rpm: 0 })).toEqual([]);
    expect(liveAlerts({ battery: 12.6, rpm: 850 })[0].id).toBe('battery-charging');
    expect(liveAlerts({ battery: 11.7, rpm: 0 })[0].id).toBe('battery-low');
  });

  it('puts the most urgent first', () => {
    expect(liveAlerts({ mil: true, dtcCount: 1, coolant: 112 }).map((a) => a.id)).toEqual(['coolant-hot', 'mil']);
  });
});

/** A transport that answers from a table, for adapter behaviour the demo doesn't cover. */
class ScriptTransport implements Transport {
  readonly name = 'Script';
  onData: ((c: string) => void) | null = null;
  onDisconnect: (() => void) | null = null;
  sent: string[] = [];
  constructor(private readonly answers: Record<string, string | null>) {}
  async write(text: string) {
    const cmd = text.trim();
    if (!cmd) return;
    this.sent.push(cmd);
    const a = this.answers[cmd] ?? (cmd.startsWith('AT') ? 'OK' : 'NO DATA');
    if (a === null) return; // never answers
    // Split the reply in two chunks, as Bluetooth LE packets do.
    const text2 = `${cmd}\r${a}\r\r>`;
    setTimeout(() => this.onData?.(text2.slice(0, 5)), 1);
    setTimeout(() => this.onData?.(text2.slice(5)), 2);
  }
  async close() {}
}

describe('ELM327 driver', () => {
  it('initialises, reassembles split replies and strips the echo', async () => {
    const t = new ScriptTransport({ ATZ: 'ELM327 v2.1', '0100': 'SEARCHING...\r41 00 BE 1F A8 13', ATDP: 'AUTO, ISO 15765-4 (CAN 11/500)', '010D': '41 0D 48' });
    const elm = new Elm327(t, 200);
    expect(await elm.init()).toEqual({ version: 'ELM327 v2.1', protocol: 'ISO 15765-4 (CAN 11/500)' });
    expect(t.sent.slice(0, 7)).toEqual(['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATSP0']);
    expect(await elm.send('010D')).toEqual(['41 0D 48']);
  });

  it('reports NO DATA and timeouts as errors, and keeps going after them', async () => {
    const t = new ScriptTransport({ '0110': 'NO DATA', '0111': null, '010D': '41 0D 10' });
    const elm = new Elm327(t, 50);
    await expect(elm.send('0110')).rejects.toMatchObject({ code: 'no-data' });
    await expect(elm.send('0111')).rejects.toBeInstanceOf(ObdError);
    expect(await elm.send('010D')).toEqual(['41 0D 10']);
  });

  it('runs commands one at a time', async () => {
    const elm = new Elm327(new DemoTransport(new DriveSim(Date.now() - 60000), 1));
    const [a, b] = await Promise.all([elm.send('010D'), elm.send('0105')]);
    expect(a[0]).toMatch(/^41 0D/);
    expect(b[0]).toMatch(/^41 05/);
  });
});

describe('live session with the demo dongle', () => {
  const session = new LiveSession();
  afterEach(async () => {
    await session.disconnect();
    await db.trips.clear();
  });

  const waitFor = async (ok: () => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (!ok()) {
      if (Date.now() > end) throw new Error('timed out');
      await new Promise((r) => setTimeout(r, 20));
    }
  };

  it('connects, reads live values and estimates fuel use', async () => {
    session.setCar({ id: 1, name: 'x', make: 'Ford', model: 'Fiesta', fuelType: 'petrol', currency: 'EUR', engineLitres: 1.25 });
    await session.connect({ transport: new DemoTransport(new DriveSim(Date.now() - 60000), 1) });
    await waitFor(() => session.state.readings.coolant != null && session.state.readings.battery != null);
    const r = session.state.readings;
    expect(session.state.phase).toBe('live');
    expect(session.state.protocol).toMatch(/CAN/);
    expect(r.speed).toBeGreaterThan(20);
    expect(r.rpm).toBeGreaterThan(800);
    expect(r.lph).toBeGreaterThan(0);
    expect(r.battery).toBeCloseTo(14.1, 0);
    await waitFor(() => session.state.status != null);
    expect(session.state.status!.mil).toBe(false);
  });

  it('reads and clears fault codes', async () => {
    await session.connect({ transport: new DemoTransport(new DriveSim(), 1) });
    await waitFor(() => session.state.phase === 'live');
    const scan = await session.scan();
    expect(scan.stored).toEqual(['P0171']);
    expect(scan.pending).toEqual(['P0300']);
    expect(scan.freezeFrame?.code).toBe('P0171');
    expect(scan.monitors.length).toBeGreaterThan(3);
    await session.clearCodes();
    expect((await session.scan()).stored).toEqual([]);
  });

  it('goes to "lost" when the link drops', async () => {
    const t = new DemoTransport(new DriveSim(), 1);
    await session.connect({ transport: t });
    await waitFor(() => session.state.phase === 'live');
    t.onDisconnect?.();
    expect(session.state.phase).toBe('lost');
  });
});
