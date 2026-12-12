/** Standard OBD-II mode 01 readings this app shows. */
export type PidKey = 'speed' | 'rpm' | 'load' | 'throttle' | 'maf' | 'map' | 'coolant' | 'intake' | 'stft' | 'ltft';

export interface PidDef {
  pid: number;
  label: string;
  unit: string;
  decode: (b: number[]) => number;
  /** Fast readings refresh every cycle, slow ones every couple of seconds. */
  fast: boolean;
}

const trim = (b: number[]) => (b[0] * 100) / 128 - 100;

export const PIDS: Record<PidKey, PidDef> = {
  speed: { pid: 0x0d, label: 'Speed', unit: 'km/h', fast: true, decode: (b) => b[0] },
  rpm: { pid: 0x0c, label: 'Engine speed', unit: 'rpm', fast: true, decode: (b) => (b[0] * 256 + b[1]) / 4 },
  load: { pid: 0x04, label: 'Engine load', unit: '%', fast: true, decode: (b) => (b[0] * 100) / 255 },
  throttle: { pid: 0x11, label: 'Throttle', unit: '%', fast: true, decode: (b) => (b[0] * 100) / 255 },
  maf: { pid: 0x10, label: 'Air flow', unit: 'g/s', fast: true, decode: (b) => (b[0] * 256 + b[1]) / 100 },
  map: { pid: 0x0b, label: 'Manifold pressure', unit: 'kPa', fast: true, decode: (b) => b[0] },
  coolant: { pid: 0x05, label: 'Coolant', unit: '°C', fast: false, decode: (b) => b[0] - 40 },
  intake: { pid: 0x0f, label: 'Intake air', unit: '°C', fast: false, decode: (b) => b[0] - 40 },
  stft: { pid: 0x06, label: 'Fuel trim, short', unit: '%', fast: false, decode: trim },
  ltft: { pid: 0x07, label: 'Fuel trim, long', unit: '%', fast: false, decode: trim },
};

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');

/** The request for a mode 01 PID, e.g. "010C". */
export function request(pid: number, mode = 1): string {
  return hex2(mode) + hex2(pid);
}

/** Reads the hex bytes of a reply line; tolerates spaces. Returns null for anything that isn't hex. */
export function hexBytes(line: string): number[] | null {
  const s = line.replace(/\s+/g, '');
  if (!/^([0-9A-Fa-f]{2})+$/.test(s)) return null;
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 2) out.push(parseInt(s.slice(i, i + 2), 16));
  return out;
}

/**
 * Finds the data bytes answering mode/pid in the reply lines, e.g. "41 0C 1A F8" -> [0x1A, 0xF8].
 * When several engine computers answer, the first is used.
 */
export function pidData(lines: string[], pid: number, mode = 1): number[] | null {
  for (const line of lines) {
    const b = hexBytes(line);
    if (b && b.length >= 2 && b[0] === mode + 0x40 && b[1] === pid) return b.slice(2);
  }
  return null;
}

export function decodePid(key: PidKey, lines: string[]): number | null {
  const def = PIDS[key];
  const data = pidData(lines, def.pid);
  if (!data || data.length < (key === 'rpm' || key === 'maf' ? 2 : 1)) return null;
  return def.decode(data);
}

/** Reads a "PIDs supported" bitmask reply (0100, 0120, 0140…) into the PID numbers it lists. */
export function supportedPids(lines: string[], base: number): number[] {
  const data = pidData(lines, base);
  if (!data || data.length < 4) return [];
  const out: number[] = [];
  for (let i = 0; i < 32; i++) {
    if (data[i >> 3] & (0x80 >> (i & 7))) out.push(base + i + 1);
  }
  return out;
}

/** Parses an ATRV reply such as "14.1V". */
export function parseVoltage(lines: string[]): number | null {
  const m = lines.join(' ').match(/(\d{1,2}(?:\.\d+)?)\s*V/i);
  return m ? Number(m[1]) : null;
}

export interface Monitor {
  name: string;
  complete: boolean;
}

export interface MonitorStatus {
  /** The check-engine light. */
  mil: boolean;
  /** Stored (confirmed) codes. */
  dtcCount: number;
  /** Self-tests this car supports, and whether each has finished since the codes were last cleared. */
  monitors: Monitor[];
}

const CONTINUOUS = ['Misfire', 'Fuel system', 'Components'];
const SPARK = ['Catalyst', 'Heated catalyst', 'Evaporative system', 'Secondary air', 'A/C refrigerant', 'Oxygen sensor', 'Oxygen sensor heater', 'EGR system'];
const DIESEL = ['NMHC catalyst', 'NOx/SCR', '', 'Boost pressure', '', 'Exhaust gas sensor', 'Particulate filter', 'EGR/VVT system'];

/** Decodes PID 01 (monitor status since codes cleared). */
export function decodeMonitorStatus(lines: string[]): MonitorStatus | null {
  const d = pidData(lines, 0x01);
  if (!d || d.length < 4) return null;
  const [a, b, c, e] = d;
  const monitors: Monitor[] = [];
  CONTINUOUS.forEach((name, i) => {
    if (b & (1 << i)) monitors.push({ name, complete: !(b & (1 << (i + 4))) });
  });
  const names = b & 0x08 ? DIESEL : SPARK;
  names.forEach((name, i) => {
    if (name && c & (1 << i)) monitors.push({ name, complete: !(e & (1 << i)) });
  });
  return { mil: !!(a & 0x80), dtcCount: a & 0x7f, monitors };
}
