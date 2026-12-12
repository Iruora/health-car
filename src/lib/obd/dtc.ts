import { hexBytes } from './pids';

const LETTERS = ['P', 'C', 'B', 'U'];

/** Turns the two bytes of a fault code into its text form, e.g. 0x01 0x71 -> P0171. */
export function dtcFromBytes(a: number, b: number): string {
  return LETTERS[a >> 6] + ((a >> 4) & 3).toString() + (a & 0x0f).toString(16).toUpperCase() + b.toString(16).toUpperCase().padStart(2, '0');
}

/**
 * Reads the fault codes in a mode 03 (stored), 07 (pending) or 0A (permanent) reply.
 * Handles CAN replies (with a count byte and multi-frame "0:", "1:" lines) and older 6-byte frames.
 */
export function parseDtcs(lines: string[], mode: 0x03 | 0x07 | 0x0a): string[] {
  const answer = mode + 0x40;
  const frames: number[][] = [];
  let multi: number[] | null = null;
  for (const raw of lines) {
    const m = raw.match(/^([0-9A-F]):\s*(.*)$/i);
    if (m) {
      const bytes = hexBytes(m[2]);
      if (!bytes) continue;
      if (m[1] === '0') {
        multi = [...bytes];
        frames.push(multi);
      } else if (multi) multi.push(...bytes);
      continue;
    }
    const bytes = hexBytes(raw);
    // A lone 3-digit line is the length header of a multi-frame reply.
    if (!bytes || /^[0-9A-F]{3}$/i.test(raw.trim())) continue;
    multi = null;
    frames.push(bytes);
  }
  const codes: string[] = [];
  for (const f of frames) {
    if (f[0] !== answer) continue;
    let data = f.slice(1);
    // CAN replies start with a count: data is then 1 + 2n bytes.
    if (data.length % 2 === 1) {
      const n = data[0];
      data = data.slice(1, 1 + n * 2);
    }
    for (let i = 0; i + 1 < data.length; i += 2) {
      if (data[i] === 0 && data[i + 1] === 0) continue;
      const code = dtcFromBytes(data[i], data[i + 1]);
      if (!codes.includes(code)) codes.push(code);
    }
  }
  return codes;
}

/** Plain-language names for common generic codes. Ford-specific codes (P1xxx…) aren't listed. */
const NAMES: Record<string, string> = {
  P0010: 'Camshaft timing actuator circuit (bank 1)',
  P0011: 'Camshaft timing over-advanced (bank 1)',
  P0016: 'Crankshaft and camshaft positions disagree',
  P0030: 'Oxygen sensor heater circuit (bank 1, sensor 1)',
  P0036: 'Oxygen sensor heater circuit (bank 1, sensor 2)',
  P0100: 'Air flow sensor circuit',
  P0101: 'Air flow sensor range or performance',
  P0102: 'Air flow sensor reading low',
  P0103: 'Air flow sensor reading high',
  P0105: 'Manifold pressure sensor circuit',
  P0106: 'Manifold pressure sensor range or performance',
  P0110: 'Intake air temperature sensor circuit',
  P0115: 'Coolant temperature sensor circuit',
  P0116: 'Coolant temperature sensor range or performance',
  P0117: 'Coolant temperature sensor reading low',
  P0118: 'Coolant temperature sensor reading high',
  P0120: 'Throttle position sensor circuit',
  P0121: 'Throttle position sensor range or performance',
  P0125: 'Engine slow to reach working temperature',
  P0128: 'Thermostat: coolant below regulating temperature',
  P0130: 'Oxygen sensor circuit (bank 1, sensor 1)',
  P0131: 'Oxygen sensor low voltage (bank 1, sensor 1)',
  P0132: 'Oxygen sensor high voltage (bank 1, sensor 1)',
  P0133: 'Oxygen sensor slow response (bank 1, sensor 1)',
  P0134: 'Oxygen sensor no activity (bank 1, sensor 1)',
  P0135: 'Oxygen sensor heater (bank 1, sensor 1)',
  P0136: 'Oxygen sensor circuit (bank 1, sensor 2)',
  P0141: 'Oxygen sensor heater (bank 1, sensor 2)',
  P0171: 'Fuel mixture too lean (bank 1)',
  P0172: 'Fuel mixture too rich (bank 1)',
  P0190: 'Fuel rail pressure sensor circuit',
  P0230: 'Fuel pump circuit',
  P0261: 'Injector 1 circuit low',
  P0300: 'Random or multiple misfires detected',
  P0301: 'Misfire in cylinder 1',
  P0302: 'Misfire in cylinder 2',
  P0303: 'Misfire in cylinder 3',
  P0304: 'Misfire in cylinder 4',
  P0325: 'Knock sensor circuit',
  P0335: 'Crankshaft position sensor circuit',
  P0340: 'Camshaft position sensor circuit',
  P0351: 'Ignition coil A circuit',
  P0352: 'Ignition coil B circuit',
  P0400: 'Exhaust gas recirculation flow',
  P0401: 'Exhaust gas recirculation flow too low',
  P0420: 'Catalytic converter below efficiency (bank 1)',
  P0440: 'Evaporative emission system',
  P0442: 'Evaporative system: small leak',
  P0443: 'Evaporative purge valve circuit',
  P0455: 'Evaporative system: large leak (check the fuel cap)',
  P0456: 'Evaporative system: very small leak',
  P0480: 'Cooling fan 1 control circuit',
  P0500: 'Vehicle speed sensor',
  P0505: 'Idle air control system',
  P0506: 'Idle speed lower than expected',
  P0507: 'Idle speed higher than expected',
  P0560: 'System voltage',
  P0562: 'System voltage low',
  P0563: 'System voltage high',
  P0600: 'Engine computer communication link',
  P0603: 'Engine computer memory error',
  P0605: 'Engine computer internal error',
  P0700: 'Gearbox control system (ask the gearbox computer)',
};

/** Short hints for the codes people meet most. */
const HINTS: Record<string, string> = {
  P0171: 'Often a vacuum leak, a dirty air sensor or a weak fuel pump. A long-term fuel trim above +10% agrees.',
  P0172: 'Often a leaking injector, a stuck purge valve or a dirty air sensor.',
  P0300: 'Check the spark plugs and ignition coils first.',
  P0420: 'Common on older cars. If it comes back after clearing, have the catalyst and rear oxygen sensor checked.',
  P0128: 'Usually a thermostat stuck open. Fuel use goes up in winter.',
  P0455: 'Check the fuel cap is closed properly, then clear the code.',
  P0562: 'Battery or alternator. Compare with the battery voltage on the Live screen.',
};

export function dtcName(code: string): string | null {
  return NAMES[code] ?? null;
}

export function dtcHint(code: string): string | null {
  return HINTS[code] ?? null;
}

/** Ford-specific and other manufacturer codes have no generic meaning. */
export function isManufacturerCode(code: string): boolean {
  return /^[PCBU][13]/.test(code);
}
