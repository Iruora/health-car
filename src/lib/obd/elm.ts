import type { Transport } from './transport';

/** An answer the adapter gives instead of data. */
export class ObdError extends Error {
  constructor(
    message: string,
    readonly code: 'no-data' | 'no-connect' | 'bus' | 'unknown-command' | 'timeout' | 'closed',
  ) {
    super(message);
  }
}

const NOISE = /^(SEARCHING\.\.\.|BUS INIT:.*|OK)$/i;

/** Splits an adapter reply into its non-empty lines, without echo, prompts or "SEARCHING...". */
export function replyLines(raw: string, cmd?: string): string[] {
  return raw
    .split(/[\r\n]+/)
    .map((l) => l.replace(/\0/g, '').trim())
    .filter((l) => l && l !== cmd && !NOISE.test(l));
}

function errorFor(lines: string[]): ObdError | null {
  const text = lines.join(' ').toUpperCase();
  if (lines.length === 0) return null;
  if (text.includes('NO DATA')) return new ObdError('No data', 'no-data');
  if (text.includes('UNABLE TO CONNECT')) return new ObdError('Unable to connect to the engine computer', 'no-connect');
  if (/CAN ERROR|BUS ERROR|BUS BUSY|FB ERROR|DATA ERROR|BUFFER FULL|STOPPED|<RX ERROR/.test(text))
    return new ObdError(`Adapter reported: ${lines.join(' ')}`, 'bus');
  if (lines.length === 1 && lines[0] === '?') return new ObdError('Command not supported by the adapter', 'unknown-command');
  return null;
}

interface Pending {
  cmd: string;
  resolve: (lines: string[]) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Talks the ELM327 text protocol: one command at a time, each reply ends with the ">" prompt.
 * Commands are queued, so callers can send from anywhere without interleaving.
 */
export class Elm327 {
  private buffer = '';
  private pending: Pending | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(
    private readonly transport: Transport,
    private readonly timeoutMs = 3000,
  ) {
    transport.onData = (chunk) => this.receive(chunk);
  }

  private receive(chunk: string) {
    this.buffer += chunk;
    const end = this.buffer.indexOf('>');
    if (end < 0) return;
    const raw = this.buffer.slice(0, end);
    this.buffer = this.buffer.slice(end + 1);
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    clearTimeout(p.timer);
    p.resolve(replyLines(raw, p.cmd));
  }

  /** Sends one command and resolves with its reply lines. Rejects with ObdError on NO DATA and similar. */
  send(cmd: string, timeoutMs = this.timeoutMs): Promise<string[]> {
    const run = async () => {
      if (this.closed) throw new ObdError('Disconnected', 'closed');
      const lines = await new Promise<string[]>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending = null;
          this.buffer = '';
          reject(new ObdError(`No answer to ${cmd}`, 'timeout'));
        }, timeoutMs);
        this.pending = { cmd, resolve, reject, timer };
        this.transport.write(cmd + '\r').catch((e) => {
          clearTimeout(timer);
          this.pending = null;
          reject(e);
        });
      });
      const err = errorFor(lines);
      if (err) throw err;
      return lines;
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Resets the adapter and lets it find the car's protocol. Returns the adapter version and protocol. */
  async init(): Promise<{ version: string; protocol: string }> {
    // A clone can still be busy from a previous session: a lone CR stops it.
    await this.transport.write('\r').catch(() => undefined);
    await new Promise((r) => setTimeout(r, 200));
    this.buffer = '';
    let version = 'ELM327';
    try {
      const z = await this.send('ATZ', 5000);
      version = z.find((l) => /ELM|v\d/i.test(l)) ?? version;
    } catch {
      // Some clones answer ATZ slowly or not at all; ATWS is a lighter reset.
      await this.send('ATWS', 3000).catch(() => undefined);
    }
    for (const cmd of ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATSP0']) {
      await this.send(cmd).catch((e) => {
        // Echo off matters; the rest are nice to have.
        if (cmd === 'ATE0') throw e;
      });
    }
    // The first OBD request makes the adapter search for the protocol, which can take several seconds.
    await this.send('0100', 12000);
    const dp = await this.send('ATDP').catch(() => ['']);
    return { version, protocol: (dp[0] ?? '').replace(/^AUTO,\s*/i, '') };
  }

  close() {
    this.closed = true;
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new ObdError('Disconnected', 'closed'));
      this.pending = null;
    }
  }
}
