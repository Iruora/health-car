import { useEffect, useState } from 'preact/hooks';
import { db } from '../db';
import type { Car, EngineScan, FuelType, Trip } from '../model';
import { chooseDevice, openBle, rememberedDevice, type BtDevice } from './ble';
import { DemoTransport } from './demo';
import { dtcFromBytes, parseDtcs } from './dtc';
import { Elm327, ObdError } from './elm';
import { DEFAULT_ENGINE_LITRES, fuelRateLph, lPer100 } from './fuel';
import { loadGears, MotionTracker, saveGears, STILL, type Motion } from './motion';
import { liveAlerts, type LiveAlert, type LiveAlertId } from './liveAlerts';
import { decodeMonitorStatus, decodePid, parseVoltage, pidData, PIDS, request, supportedPids, type MonitorStatus, type PidKey } from './pids';
import type { Transport } from './transport';

export type Phase = 'idle' | 'connecting' | 'starting' | 'live' | 'lost' | 'error';

export type Readings = Partial<Record<PidKey | 'battery', number>> & {
  /** Estimated fuel flow, L/h. */
  lph?: number | null;
  /** Estimated consumption right now, L/100 km. */
  lPer100?: number | null;
};

export interface HistoryPoint {
  /** ms since epoch. */
  t: number;
  speed?: number;
  rpm?: number;
  coolant?: number;
  stft?: number;
  ltft?: number;
  lph?: number | null;
}

export interface Recording {
  tripId?: number;
  startedAt: number;
  lastT: number;
  distanceKm: number;
  fuelL: number;
  hasFuel: boolean;
  maxCoolant?: number;
  trace: Trip['trace'];
}

export interface LiveState {
  phase: Phase;
  demo: boolean;
  deviceName?: string;
  adapter?: string;
  protocol?: string;
  /** Why the last connection failed, in plain words. */
  error?: string;
  readings: Readings;
  /** Answers per second from the adapter. */
  rate: number;
  status?: MonitorStatus;
  history: HistoryPoint[];
  recording: Recording | null;
  alerts: LiveAlert[];
  dismissed: LiveAlertId[];
  /** What the car is doing: braking, accelerating… Estimated from speed changes. */
  motion: Motion;
}

export const HISTORY_MS = 5 * 60 * 1000;
const SLOW_EVERY_MS = 2000;
const STATUS_EVERY_MS = 10000;
const SAVE_TRIP_EVERY_MS = 30000;
const CHIME_KEY = 'health-car:chime';

const INITIAL: LiveState = { phase: 'idle', demo: false, readings: {}, rate: 0, history: [], recording: null, alerts: [], dismissed: [], motion: STILL };

/** Turns a Web Bluetooth or adapter error into something a person can act on. */
export function explainError(e: unknown): string {
  const err = e as { name?: string; message?: string };
  if (err?.name === 'NotFoundError') return 'No dongle was picked.';
  if (err?.name === 'SecurityError') return 'Chrome blocked Bluetooth here. The app must be opened over https.';
  if (err?.name === 'NotAllowedError') return 'Bluetooth permission was refused. Allow it in Chrome’s site settings.';
  if (err?.name === 'NetworkError') return 'The dongle didn’t accept the connection. Check the ignition is on, then try again.';
  if (e instanceof ObdError && e.code === 'no-connect')
    return 'The dongle answered, but the engine computer didn’t. Turn the ignition on and try again.';
  if (e instanceof ObdError && e.code === 'timeout') return 'The dongle stopped answering. Unplug it for a few seconds, then try again.';
  return err?.message || 'Something went wrong while connecting.';
}

export function chimeEnabled(): boolean {
  try {
    return localStorage.getItem(CHIME_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setChimeEnabled(on: boolean) {
  try {
    localStorage.setItem(CHIME_KEY, on ? 'on' : 'off');
  } catch {
    /* private mode */
  }
}

function chime(level: 'warn' | 'danger') {
  if (!chimeEnabled()) return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = level === 'danger' ? [880, 660, 880] : [740, 990];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + i * 0.22 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.22);
      osc.stop(ctx.currentTime + i * 0.22 + 0.21);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch {
    /* no audio */
  }
}

export interface ScanResult {
  mil: boolean;
  stored: string[];
  pending: string[];
  monitors: MonitorStatus['monitors'];
  freezeFrame?: EngineScan['freezeFrame'];
  at: string;
}

/** One connection to the dongle, shared by every screen: polls readings, keeps 5 minutes of history, records trips. */
export class LiveSession {
  state: LiveState = INITIAL;
  private listeners = new Set<(s: LiveState) => void>();
  private elm?: Elm327;
  private transport?: Transport;
  private device?: BtDevice;
  private runId = 0;
  private car: { id?: number; engineLitres: number; fuelType: FuelType } = { engineLitres: DEFAULT_ENGINE_LITRES, fuelType: 'petrol' };
  private wakeLock?: { release(): Promise<void> };

  setCar(car: Car) {
    this.car = { id: car.id, engineLitres: car.engineLitres ?? DEFAULT_ENGINE_LITRES, fuelType: car.fuelType };
  }

  subscribe(fn: (s: LiveState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<LiveState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  get connected(): boolean {
    return this.state.phase === 'live';
  }

  /** Opens Chrome's device list (or the demo) and starts reading. */
  async connect(opts: { demo?: boolean; showAll?: boolean; transport?: Transport } = {}) {
    await this.stop(false);
    const runId = ++this.runId;
    this.set({ ...INITIAL, phase: 'connecting', demo: !!opts.demo, recording: this.state.recording });
    try {
      let transport = opts.transport;
      if (!transport && opts.demo) transport = new DemoTransport();
      if (!transport) {
        this.device = await chooseDevice(opts.showAll);
        transport = await openBle(this.device);
      }
      await this.start(transport, runId);
    } catch (e) {
      if (runId !== this.runId) return;
      await this.transport?.close().catch(() => undefined);
      this.set({ phase: 'error', error: explainError(e) });
    }
  }

  /** Tries the last dongle again without showing Chrome's list, when Chrome allows it. */
  async reconnect() {
    const device = this.device ?? (await rememberedDevice());
    if (!device || this.state.demo) return this.connect({ demo: this.state.demo });
    await this.stop(false);
    const runId = ++this.runId;
    this.set({ phase: 'connecting', error: undefined });
    try {
      this.device = device;
      await this.start(await openBle(device), runId);
    } catch {
      if (runId !== this.runId) return;
      // The quiet way failed: fall back to Chrome's list.
      return this.connect();
    }
  }

  private async start(transport: Transport, runId: number) {
    this.transport = transport;
    this.elm = new Elm327(transport);
    transport.onDisconnect = () => {
      if (runId !== this.runId) return;
      this.elm?.close();
      this.set({ phase: 'lost', error: 'The connection to the dongle dropped.' });
      this.releaseWakeLock();
    };
    this.set({ phase: 'starting', deviceName: transport.name });
    const { version, protocol } = await this.elm.init();
    if (runId !== this.runId) return;
    const supported = new Set<number>();
    try {
      supportedPids(await this.elm.send('0100'), 0x00).forEach((p) => supported.add(p));
      if (supported.has(0x20)) supportedPids(await this.elm.send('0120'), 0x20).forEach((p) => supported.add(p));
    } catch {
      /* unknown: try everything */
    }
    this.set({ phase: 'live', adapter: version, protocol });
    this.requestWakeLock();
    void this.loop(runId, supported);
  }

  private async read(key: PidKey, misses: Map<PidKey, number>): Promise<number | undefined> {
    try {
      const v = decodePid(key, await this.elm!.send(request(PIDS[key].pid)));
      if (v == null) throw new ObdError('Unreadable', 'no-data');
      misses.set(key, 0);
      return v;
    } catch (e) {
      if (e instanceof ObdError && (e.code === 'no-data' || e.code === 'unknown-command')) {
        misses.set(key, (misses.get(key) ?? 0) + 1);
        return undefined;
      }
      throw e;
    }
  }

  private async loop(runId: number, supported: Set<number>) {
    const misses = new Map<PidKey, number>();
    const keys = (Object.keys(PIDS) as PidKey[]).filter((k) => supported.size === 0 || supported.has(PIDS[k].pid));
    // With an air-flow sensor, manifold pressure isn't needed for the fuel estimate.
    const wanted = keys.filter((k) => !(k === 'map' && keys.includes('maf')));
    let lastSlow = 0;
    let lastStatus = 0;
    let lastHistory = 0;
    let lastSave = Date.now();
    let answers = 0;
    let rateFrom = Date.now();
    let timeouts = 0;
    let battery = true;
    const readings: Readings = {};
    // Demo gears are kept apart so they never mix with what the real car taught.
    const gearKey = this.state.demo ? -1 : this.car.id;
    const tracker = new MotionTracker(loadGears(gearKey));
    let lastGearSave = Date.now();

    while (runId === this.runId && this.state.phase === 'live') {
      const now = Date.now();
      const slow = now - lastSlow >= SLOW_EVERY_MS;
      const active = wanted.filter((k) => (misses.get(k) ?? 0) < 3 && (PIDS[k].fast || slow));
      try {
        for (const key of active) {
          const v = await this.read(key, misses);
          if (v != null) {
            readings[key] = v;
            answers++;
          }
          if (runId !== this.runId) return;
        }
        if (slow) {
          lastSlow = now;
          if (battery) {
            const v = parseVoltage(await this.elm!.send('ATRV').catch(() => []));
            if (v != null) readings.battery = v;
            else battery = false;
          }
        }
        if (now - lastStatus >= STATUS_EVERY_MS) {
          lastStatus = now;
          const status = decodeMonitorStatus(await this.elm!.send('0101').catch(() => []));
          if (status) this.set({ status });
        }
        timeouts = 0;
      } catch (e) {
        if (runId !== this.runId) return;
        if (e instanceof ObdError && e.code === 'timeout' && ++timeouts < 4) continue;
        this.set({ phase: 'lost', error: explainError(e) });
        this.releaseWakeLock();
        return;
      }

      const motion = tracker.update(Date.now(), readings);
      if (Date.now() - lastGearSave >= SAVE_TRIP_EVERY_MS) {
        lastGearSave = Date.now();
        saveGears(gearKey, tracker.gears);
      }
      readings.lph = fuelRateLph(readings, this.car.engineLitres, this.car.fuelType);
      readings.lPer100 = lPer100(readings.lph, readings.speed);
      const t = Date.now();
      let { history, recording } = this.state;
      if (t - lastHistory >= 1000) {
        lastHistory = t;
        history = [...history.filter((p) => t - p.t <= HISTORY_MS), { t, speed: readings.speed, rpm: readings.rpm, coolant: readings.coolant, stft: readings.stft, ltft: readings.ltft, lph: readings.lph }];
        if (recording) recording = this.advanceRecording(recording, readings, t);
      }
      let rate = this.state.rate;
      if (t - rateFrom >= 2000) {
        rate = Math.round((answers * 1000) / (t - rateFrom));
        answers = 0;
        rateFrom = t;
      }
      this.updateAlerts({ ...readings }, history, recording, rate, motion);
      if (recording && t - lastSave >= SAVE_TRIP_EVERY_MS) {
        lastSave = t;
        void this.saveTrip();
      }
      // Give the screen a moment to draw on fast demo links.
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  private updateAlerts(readings: Readings, history: HistoryPoint[], recording: Recording | null, rate: number, motion: Motion) {
    const alerts = liveAlerts({ ...readings, mil: this.state.status?.mil, dtcCount: this.state.status?.dtcCount });
    const before = new Set(this.state.alerts.map((a) => a.id));
    const fresh = alerts.filter((a) => !before.has(a.id));
    if (fresh.length) chime(fresh.some((a) => a.level === 'danger') ? 'danger' : 'warn');
    // An alert dismissed and then cleared can come back later.
    const dismissed = this.state.dismissed.filter((id) => alerts.some((a) => a.id === id));
    this.set({ readings, history, recording, rate, alerts, dismissed, motion });
  }

  dismiss(id: LiveAlertId) {
    if (!this.state.dismissed.includes(id)) this.set({ dismissed: [...this.state.dismissed, id] });
  }

  private advanceRecording(r: Recording, readings: Readings, t: number): Recording {
    const dt = Math.min(5, (t - r.lastT) / 1000);
    const trace = r.trace;
    const round = (v: number | null | undefined, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
    return {
      ...r,
      lastT: t,
      distanceKm: r.distanceKm + ((readings.speed ?? 0) * dt) / 3600,
      fuelL: r.fuelL + ((readings.lph ?? 0) * dt) / 3600,
      hasFuel: r.hasFuel || readings.lph != null,
      maxCoolant: readings.coolant != null ? Math.max(r.maxCoolant ?? -99, readings.coolant) : r.maxCoolant,
      trace: {
        t: [...trace.t, Math.round((t - r.startedAt) / 1000)],
        speed: [...trace.speed, round(readings.speed)],
        rpm: [...trace.rpm, round(readings.rpm)],
        coolant: [...trace.coolant, round(readings.coolant)],
        lph: [...trace.lph, round(readings.lph, 2)],
      },
    };
  }

  startRecording() {
    if (this.state.recording) return;
    const t = Date.now();
    this.set({ recording: { startedAt: t, lastT: t, distanceKm: 0, fuelL: 0, hasFuel: false, trace: { t: [], speed: [], rpm: [], coolant: [], lph: [] } } });
  }

  private toTrip(r: Recording): Trip {
    return {
      ...(r.tripId != null ? { id: r.tripId } : {}),
      carId: this.car.id ?? 0,
      startedAt: new Date(r.startedAt).toISOString(),
      endedAt: new Date(r.lastT).toISOString(),
      distanceKm: Math.round(r.distanceKm * 100) / 100,
      durationS: Math.round((r.lastT - r.startedAt) / 1000),
      fuelL: r.hasFuel ? Math.round(r.fuelL * 1000) / 1000 : undefined,
      maxCoolant: r.maxCoolant,
      trace: r.trace,
    };
  }

  private async saveTrip() {
    const r = this.state.recording;
    if (!r || r.trace.t.length < 2) return;
    const id = await db.trips.put(this.toTrip(r));
    if (this.state.recording && this.state.recording.startedAt === r.startedAt) this.set({ recording: { ...this.state.recording, tripId: id } });
  }

  /** Stops recording and saves the trip. Trips under 10 seconds are dropped. */
  async stopRecording(): Promise<Trip | null> {
    const r = this.state.recording;
    if (!r) return null;
    this.set({ recording: null });
    const trip = this.toTrip(r);
    if (trip.durationS < 10) {
      if (r.tripId != null) await db.trips.delete(r.tripId);
      return null;
    }
    trip.id = await db.trips.put(trip);
    return trip;
  }

  /** Reads fault codes, readiness and the freeze frame. */
  async scan(): Promise<ScanResult> {
    const elm = this.elm;
    if (!elm || !this.connected) throw new Error('Connect the dongle first.');
    const status = decodeMonitorStatus(await elm.send('0101'));
    const codes = async (mode: 0x03 | 0x07) => {
      try {
        return parseDtcs(await elm.send(mode === 0x03 ? '03' : '07', 5000), mode);
      } catch (e) {
        if (e instanceof ObdError && e.code === 'no-data') return [];
        throw e;
      }
    };
    const stored = await codes(0x03);
    const pending = await codes(0x07);
    let freezeFrame: ScanResult['freezeFrame'];
    try {
      const ff = pidData(await elm.send('0202'), 0x02, 2);
      // Mode 02 replies carry the frame number before the data.
      if (ff && ff.length >= 3 && (ff[1] || ff[2])) {
        freezeFrame = { code: dtcFromBytes(ff[1], ff[2]) };
        const frame = async (key: PidKey) => {
          const d = pidData(await elm.send(request(PIDS[key].pid, 2) + '00').catch(() => []), PIDS[key].pid, 2);
          return d && d.length > 1 ? PIDS[key].decode(d.slice(1)) : undefined;
        };
        freezeFrame.rpm = await frame('rpm');
        freezeFrame.speed = await frame('speed');
        freezeFrame.coolant = await frame('coolant');
        freezeFrame.load = await frame('load');
      }
    } catch {
      /* no freeze frame */
    }
    if (status) this.set({ status });
    return { mil: status?.mil ?? false, stored, pending, monitors: status?.monitors ?? [], freezeFrame, at: new Date().toISOString() };
  }

  /** Mode 04: clears codes, turns the light off and resets readiness. */
  async clearCodes() {
    if (!this.elm || !this.connected) throw new Error('Connect the dongle first.');
    await this.elm.send('04', 5000);
    const status = decodeMonitorStatus(await this.elm.send('0101').catch(() => []));
    if (status) this.set({ status });
  }

  private async requestWakeLock() {
    try {
      const nav = navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
      this.wakeLock = await nav.wakeLock?.request('screen');
    } catch {
      /* not allowed: the screen may dim */
    }
  }

  private releaseWakeLock() {
    void this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = undefined;
  }

  private async stop(resetState: boolean) {
    this.runId++;
    this.elm?.close();
    const t = this.transport;
    this.elm = undefined;
    this.transport = undefined;
    if (t) {
      t.onDisconnect = null;
      await t.close().catch(() => undefined);
    }
    this.releaseWakeLock();
    if (resetState) this.set({ ...INITIAL });
  }

  /** Disconnects. A trip being recorded is saved first. */
  async disconnect() {
    if (this.state.recording) await this.stopRecording();
    await this.stop(true);
  }
}

export const live = new LiveSession();

export function useLive(): LiveState {
  const [state, setState] = useState(live.state);
  useEffect(() => live.subscribe(setState), []);
  return state;
}
