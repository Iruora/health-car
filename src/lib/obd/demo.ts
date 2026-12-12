import type { Transport } from './transport';

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).toUpperCase().padStart(2, '0');

const SUPPORTED = [0x01, 0x04, 0x05, 0x06, 0x07, 0x0b, 0x0c, 0x0d, 0x0f, 0x11, 0x1c, 0x20];

function bitmask(base: number, pids: number[]): string {
  const bytes = [0, 0, 0, 0];
  for (const p of pids) {
    const i = p - base - 1;
    if (i >= 0 && i < 32) bytes[i >> 3] |= 0x80 >> (i & 7);
  }
  return bytes.map(hex2).join(' ');
}

/** A pretend drive: town, a faster road, stops. Values are smooth so the screens look real. */
export class DriveSim {
  constructor(private readonly start = Date.now()) {}

  at(now = Date.now()) {
    const t = (now - this.start) / 1000;
    const cycle = t % 120;
    // 0-10 s stopped, 10-40 town, 40-90 faster road, 90-110 slowing, 110-120 stopped.
    let speed: number;
    if (cycle < 10) speed = 0;
    else if (cycle < 40) speed = 30 + 15 * Math.sin((cycle - 10) / 4) * Math.min(1, (cycle - 10) / 5);
    else if (cycle < 90) speed = 85 + 8 * Math.sin(cycle / 6);
    else if (cycle < 110) speed = 85 * (1 - (cycle - 90) / 20);
    else speed = 0;
    speed = Math.max(0, speed);
    const gear = speed < 1 ? 0 : speed < 20 ? 1 : speed < 35 ? 2 : speed < 55 ? 3 : speed < 75 ? 4 : 5;
    const ratio = [0, 120, 70, 48, 36, 29][gear];
    const rpm = gear === 0 ? 820 + 20 * Math.sin(t) : Math.max(900, speed * ratio);
    const accelerating = cycle > 10 && cycle < 45;
    const load = gear === 0 ? 22 : Math.min(95, 25 + (accelerating ? 30 : 12) + 10 * Math.sin(t / 3));
    const throttle = gear === 0 ? 0 : Math.max(5, load * 0.55);
    const map = 30 + load * 0.7;
    // Warms up over the first ~3 minutes, then settles around 90 °C.
    const coolant = Math.min(90 + 1.5 * Math.sin(t / 40), 20 + t * 0.4);
    return {
      speed,
      rpm,
      load,
      throttle,
      map,
      coolant,
      intake: 18 + Math.min(8, t / 60),
      stft: 1.5 * Math.sin(t / 2),
      ltft: 3.9,
      battery: rpm > 400 ? 14.1 + 0.1 * Math.sin(t / 5) : 12.6,
    };
  }
}

/** Answers like an ELM327 on a 2009 petrol car, so every screen can be tried while parked. */
export class DemoTransport implements Transport {
  readonly name = 'Demo dongle';
  onData: ((chunk: string) => void) | null = null;
  onDisconnect: (() => void) | null = null;
  private closed = false;
  private stored = ['0171'];
  private pending = ['0300'];
  private mil = false;

  constructor(
    // Starts a few minutes into the drive, so the engine is already warm.
    private readonly sim = new DriveSim(Date.now() - 200_000),
    private readonly delayMs = 20,
  ) {}

  reply(cmd: string): string {
    const c = cmd.trim().toUpperCase().replace(/\s+/g, '');
    if (c === 'ATZ' || c === 'ATWS') return 'ELM327 v1.5';
    if (c === 'ATRV') return `${this.sim.at().battery.toFixed(1)}V`;
    if (c === 'ATDP') return 'AUTO, ISO 15765-4 (CAN 11/500)';
    if (c === 'ATDPN') return 'A6';
    if (c.startsWith('AT')) return 'OK';
    if (c === '0100') return `41 00 ${bitmask(0x00, SUPPORTED)}`;
    if (c === '0120') return `41 20 ${bitmask(0x20, [])}`;
    if (c === '03') return `43 ${hex2(this.stored.length)} ${this.stored.map((d) => d.slice(0, 2) + ' ' + d.slice(2)).join(' ')}`.trim();
    if (c === '07') return `47 ${hex2(this.pending.length)} ${this.pending.map((d) => d.slice(0, 2) + ' ' + d.slice(2)).join(' ')}`.trim();
    if (c === '04') {
      this.stored = [];
      this.pending = [];
      this.mil = false;
      return '44';
    }
    if (c === '0101') {
      const a = (this.mil ? 0x80 : 0) | this.stored.length;
      // Spark engine: misfire, fuel, components complete; catalyst, evap, O2, O2 heater supported; catalyst not complete.
      return `41 01 ${hex2(a)} 07 65 ${hex2(this.stored.length || this.pending.length ? 0x01 : 0x00)}`;
    }
    if (c === '0202') return this.stored.length ? `42 02 00 ${this.stored[0].slice(0, 2)} ${this.stored[0].slice(2)}` : 'NO DATA';
    const s = this.sim.at();
    const freeze = c.length === 6 && c.startsWith('02');
    const pid = c.slice(2, 4);
    const head = freeze ? `42 ${pid} 00` : `41 ${pid}`;
    if (!/^0[12]/.test(c)) return '?';
    switch (pid) {
      case '04':
        return `${head} ${hex2((s.load * 255) / 100)}`;
      case '05':
        return `${head} ${hex2(s.coolant + 40)}`;
      case '06':
        return `${head} ${hex2(((s.stft + 100) * 128) / 100)}`;
      case '07':
        return `${head} ${hex2(((s.ltft + 100) * 128) / 100)}`;
      case '0B':
        return `${head} ${hex2(s.map)}`;
      case '0C': {
        const v = Math.round(s.rpm * 4);
        return `${head} ${hex2(v >> 8)} ${hex2(v & 0xff)}`;
      }
      case '0D':
        return `${head} ${hex2(s.speed)}`;
      case '0F':
        return `${head} ${hex2(s.intake + 40)}`;
      case '11':
        return `${head} ${hex2((s.throttle * 255) / 100)}`;
      case '1C':
        return `${head} 06`;
      default:
        return 'NO DATA';
    }
  }

  async write(text: string) {
    if (this.closed) throw new Error('Closed');
    const cmd = text.replace(/\r/g, '');
    if (!cmd) return;
    const answer = this.reply(cmd);
    setTimeout(() => {
      if (!this.closed) this.onData?.(`${answer}\r\r>`);
    }, this.delayMs);
  }

  async close() {
    this.closed = true;
  }
}
