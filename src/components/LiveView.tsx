import { useState } from 'preact/hooks';
import { db } from '../lib/db';
import { CAR_MODE, useLiveQuery, useMedia, WIDE } from '../lib/hooks';
import type { Car, Trip } from '../lib/model';
import { bluetoothSupport } from '../lib/obd/ble';
import { COOLANT_DANGER, COOLANT_WARN, type LiveAlert } from '../lib/obd/liveAlerts';
import { chimeEnabled, live, setChimeEnabled, useLive, type LiveState, type Readings } from '../lib/obd/session';
import { pictureOf } from '../lib/carPicture';
import type { Motion } from '../lib/obd/motion';
import { CarScene } from './CarScene';
import { Icon } from './Icon';
import { LiveChart, type LiveSeries } from './LiveChart';

const fmt = (v: number | null | undefined, digits = 0) =>
  v == null || Number.isNaN(v) ? '–' : v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (v: number | undefined) => (v == null ? '–' : `${v > 0 ? '+' : ''}${Math.round(v)}`);

type Tone = 'ok' | 'warn' | 'danger' | 'none';

function coolantTone(c?: number): Tone {
  if (c == null) return 'none';
  return c >= COOLANT_DANGER ? 'danger' : c >= COOLANT_WARN ? 'warn' : 'ok';
}

function batteryTone(r: Readings): Tone {
  if (r.battery == null) return 'none';
  const running = (r.rpm ?? 0) > 400;
  return (running && r.battery < 13) || (!running && r.battery < 12) ? 'warn' : 'ok';
}

function trimTone(t?: number): Tone {
  if (t == null) return 'none';
  return Math.abs(t) >= 20 ? 'danger' : Math.abs(t) >= 10 ? 'warn' : 'ok';
}

function Tile({ label, value, unit, tone = 'none' }: { label: string; value: string; unit?: string; tone?: Tone }) {
  return (
    <div class={`live-tile tone-${tone}`}>
      <span class="label">
        {label}
        {tone !== 'none' && <i class="tone-dot" aria-hidden="true" />}
      </span>
      <span class="num">
        {value}
        {unit && <small> {unit}</small>}
      </span>
    </div>
  );
}

export function LiveAlerts({ state, compact = false }: { state: LiveState; compact?: boolean }) {
  const shown = state.alerts.filter((a) => !state.dismissed.includes(a.id));
  if (!shown.length) return null;
  return (
    <div class="stack" role="alert">
      {shown.map((a: LiveAlert) => (
        <div key={a.id} class={`alert-card live-alert${a.level === 'danger' ? ' strong' : ''}${compact ? ' compact' : ''}`}>
          <div class="alert-head">
            <Icon name="alert" />
            <div class="alert-text">
              <h2>{a.title}</h2>
              <p>{a.detail}</p>
            </div>
            {a.id === 'mil' && !compact && (
              <a class="btn outline" href="#/live/check">
                Engine check
              </a>
            )}
            <button class="btn tonal live-alert-ok" onClick={() => live.dismiss(a.id)}>
              OK
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

const RPM_MAX = 6500;

function tripAverage(state: LiveState): number | null {
  const r = state.recording;
  if (!r || !r.hasFuel || r.distanceKm < 0.3) return null;
  return (r.fuelL / r.distanceKm) * 100;
}

function minutes(ms: number) {
  return Math.max(0, Math.round(ms / 60000));
}

function RecordButton({ state }: { state: LiveState }) {
  const r = state.recording;
  if (r)
    return (
      <button class="btn live-record recording" onClick={() => live.stopRecording()}>
        <Icon name="stop" />
        Stop recording · {fmt(r.distanceKm, 1)} km
      </button>
    );
  return (
    <button class="btn live-record" onClick={() => live.startRecording()} disabled={state.phase !== 'live'}>
      <Icon name="record" />
      Record this trip
    </button>
  );
}

function EngineRow({ state }: { state: LiveState }) {
  const st = state.status;
  const tone = !st ? 'none' : st.mil ? 'warn' : st.dtcCount ? 'warn' : 'ok';
  const title = !st
    ? 'Engine check'
    : st.mil
      ? 'Check-engine light is on'
      : st.dtcCount
        ? `${st.dtcCount} stored fault code${st.dtcCount > 1 ? 's' : ''}`
        : 'Engine check: no stored codes';
  return (
    <a class={`card live-check tone-${tone}`} href="#/live/check">
      <span class="live-check-icon">
        <Icon name={tone === 'ok' ? 'check' : 'engine'} size={20} />
      </span>
      <span class="live-check-text">
        <strong>{title}</strong>
        <small>{st ? 'Tap for codes and inspection readiness' : 'Read fault codes and inspection readiness'}</small>
      </span>
      <span class="link-small">Details</span>
    </a>
  );
}

const SPEED_RPM: LiveSeries[] = [
  { key: 'speed', label: 'km/h', color: '--accent' },
  { key: 'rpm', label: 'rpm', color: '--warn', right: true, dash: true },
];
const COOLANT: LiveSeries[] = [{ key: 'coolant', label: '°C', color: '--ok' }];
const TRIMS: LiveSeries[] = [
  { key: 'stft', label: 'Short', color: '--chart-3' },
  { key: 'ltft', label: 'Long', color: '--accent', dash: true },
];

function TripSummary({ state }: { state: LiveState }) {
  const r = state.recording;
  if (!r) return <p class="hint">Record a trip to keep its distance, time and estimated consumption.</p>;
  const avg = tripAverage(state);
  return (
    <div class="trip-summary">
      <div>
        <span class="label">This trip</span>
        <span class="num">{fmt(r.distanceKm, 1)} km</span>
      </div>
      <div>
        <span class="label">Time</span>
        <span class="num">{minutes(r.lastT - r.startedAt)} min</span>
      </div>
      <div>
        <span class="label">Average (est.)</span>
        <span class="num">{avg == null ? '–' : `${fmt(avg, 1)} L/100`}</span>
      </div>
      <div>
        <span class="label">Max coolant</span>
        <span class="num">{r.maxCoolant == null ? '–' : `${Math.round(r.maxCoolant)} °C`}</span>
      </div>
    </div>
  );
}

function Charts({ state }: { state: LiveState }) {
  return (
    <section class="card live-charts">
      <h2>Last 5 minutes</h2>
      <LiveChart history={state.history} series={SPEED_RPM} label="Speed and engine speed" />
      <LiveChart history={state.history} series={COOLANT} label="Coolant" />
      <LiveChart history={state.history} series={TRIMS} label="Fuel trims, %" />
      <TripSummary state={state} />
    </section>
  );
}

function fuelTile(r: Readings, car: Car) {
  if (car.fuelType === 'diesel' || car.fuelType === 'other') return null;
  if (r.lPer100 != null) return <Tile label="Fuel use (est.)" value={fmt(r.lPer100, 1)} unit="L/100 km" />;
  return <Tile label="Fuel use (est.)" value={fmt(r.lph, 1)} unit="L/h" />;
}

function Dashboard({ state, car }: { state: LiveState; car: Car }) {
  const wide = useMedia(WIDE);
  const r = state.readings;
  const [chime, setChime] = useState(chimeEnabled());
  const stale = state.phase !== 'live';
  return (
    <section class={`live-layout${stale ? ' stale' : ''}`}>
      <div class="stack">
        {stale && <LostBanner state={state} />}
        <LiveAlerts state={state} />
        <div class="live-hero">
          <Tile label="Speed, km/h" value={fmt(r.speed)} />
          <div class="live-tile">
            <span class="label">Engine speed, rpm</span>
            <span class="num">{fmt(r.rpm)}</span>
            <span class="bar rpm-bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, ((r.rpm ?? 0) / RPM_MAX) * 100)}%` }} />
            </span>
          </div>
        </div>
        <div class="live-tiles">
          <Tile label="Coolant" value={fmt(r.coolant)} unit="°C" tone={coolantTone(r.coolant)} />
          {fuelTile(r, car)}
          <Tile label="Battery" value={fmt(r.battery, 1)} unit="V" tone={batteryTone(r)} />
          <Tile label="Engine load" value={fmt(r.load)} unit="%" />
          <Tile label="Fuel trim, long" value={signed(r.ltft)} unit="%" tone={trimTone(r.ltft)} />
          <Tile label="Intake air" value={fmt(r.intake)} unit="°C" />
          <Tile label="Throttle" value={fmt(r.throttle)} unit="%" />
          <Tile label="Fuel trim, short" value={signed(r.stft)} unit="%" tone={trimTone(r.stft)} />
        </div>
        <EngineRow state={state} />
        <RecordButton state={state} />
        <div class="live-foot">
          <label class="switch-row live-chime">
            <span>
              <Icon name="bell" size={20} /> Chime on alerts
            </span>
            <input
              type="checkbox"
              class="switch"
              checked={chime}
              onChange={(e) => {
                setChime(e.currentTarget.checked);
                setChimeEnabled(e.currentTarget.checked);
              }}
            />
          </label>
          <button class="btn outline" onClick={() => live.disconnect()}>
            <Icon name="unlink" size={20} />
            Disconnect
          </button>
        </div>
      </div>
      {wide && <Charts state={state} />}
    </section>
  );
}

const VIEW_KEY = 'health-car:live-view';
export type CarLiveView = 'car' | 'numbers';

export function carLiveView(): CarLiveView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'numbers' ? 'numbers' : 'car';
  } catch {
    return 'car';
  }
}

function saveCarLiveView(v: CarLiveView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* private mode */
  }
}

const MOTION_LABEL: Record<Motion['kind'], string> = {
  off: 'Engine off',
  idle: 'Idling',
  accelerating: 'Accelerating',
  cruising: 'Cruising',
  coasting: 'Coasting',
  braking: 'Braking',
};

function gText(g: number) {
  const v = Math.abs(g) < 0.005 ? 0 : g;
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`;
}

function CarStatus({ state }: { state: LiveState }) {
  return (
    <div class={`car-live-status${state.phase === 'live' ? '' : ' off'}`}>
      <i aria-hidden="true" />
      {state.phase === 'live' ? 'Connected' : 'Not connected'}
      {state.recording ? ` · recording trip · ${fmt(state.recording.distanceKm, 1)} km` : ''}
      {state.demo ? ' · demo' : ''}
    </div>
  );
}

/** The head unit: big numbers, few words, everything on one screen. Numbers, or the car drawn moving. */
function CarDashboard({ state, car }: { state: LiveState; car: Car }) {
  const [view, setView] = useState<CarLiveView>(carLiveView);
  const pick = (v: CarLiveView) => {
    setView(v);
    saveCarLiveView(v);
  };
  return (
    <section class={`car-live${state.phase !== 'live' ? ' stale' : ''}`}>
      {state.phase !== 'live' && <LostBanner state={state} />}
      <LiveAlerts state={state} />
      <div class="car-live-bar">
        <CarStatus state={state} />
        <div class="segmented car-live-switch" role="group" aria-label="Live view">
          <button class={view === 'numbers' ? 'on' : ''} aria-pressed={view === 'numbers'} onClick={() => pick('numbers')}>
            Numbers
          </button>
          <button class={view === 'car' ? 'on' : ''} aria-pressed={view === 'car'} onClick={() => pick('car')}>
            Car
          </button>
        </div>
      </div>
      {view === 'car' ? <CarPictureGrid state={state} car={car} /> : <NumbersGrid state={state} car={car} />}
    </section>
  );
}

function NumbersGrid({ state, car }: { state: LiveState; car: Car }) {
  const r = state.readings;
  const avg = tripAverage(state);
  const fuelNow = r.lPer100 != null ? { v: fmt(r.lPer100, 1), u: 'L/100' } : { v: fmt(r.lph, 1), u: 'L/h' };
  const petrol = car.fuelType === 'petrol' || car.fuelType === 'lpg';
  return (
    <div class="car-live-grid">
      <div class="card car-live-hero">
        <div class="car-speed">
          <span class="num">{fmt(r.speed)}</span>
          <span class="unit">km/h</span>
        </div>
        <div>
          <div class="car-rpm">
            <span>Engine speed</span>
            <span class="num">
              {fmt(r.rpm)} <small>rpm</small>
            </span>
          </div>
          <span class="bar rpm-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, ((r.rpm ?? 0) / RPM_MAX) * 100)}%` }} />
          </span>
        </div>
      </div>
      <div class="car-live-tiles">
        <Tile label="Coolant" value={fmt(r.coolant)} unit="°C" tone={coolantTone(r.coolant)} />
        {petrol ? <Tile label="Fuel now (est.)" value={fuelNow.v} unit={fuelNow.u} /> : <Tile label="Engine load" value={fmt(r.load)} unit="%" />}
        <Tile label="Battery" value={fmt(r.battery, 1)} unit="V" tone={batteryTone(r)} />
        {state.recording && petrol ? (
          <Tile label="Trip average (est.)" value={fmt(avg, 1)} unit="L/100" />
        ) : (
          <Tile label="Fuel trim, long" value={signed(r.ltft)} unit="%" tone={trimTone(r.ltft)} />
        )}
        <RecordButton state={state} />
      </div>
    </div>
  );
}

function CarPictureGrid({ state, car }: { state: LiveState; car: Car }) {
  const r = state.readings;
  const m = state.motion;
  const petrol = car.fuelType === 'petrol' || car.fuelType === 'lpg';
  const fuelNow = r.lPer100 != null ? { v: fmt(r.lPer100, 1), u: 'L/100' } : { v: fmt(r.lph, 1), u: 'L/h' };
  const gear = m.gear == null ? '–' : String(m.gear);
  const gPct = Math.min(50, (Math.abs(m.g) / 0.5) * 50);
  const gTone = m.g >= 0.05 ? 'accel' : m.g <= -0.05 ? 'brake' : 'still';
  return (
    <div class="car-live-grid car-pic-grid">
      <div class="card car-stage">
        <div class="car-stage-head">
          <div class="car-speed">
            <span class="num">{fmt(r.speed)}</span>
            <span class="unit">km/h</span>
          </div>
          <div class="car-stage-side">
            <span class={`motion-pill kind-${m.kind}`}>
              <i aria-hidden="true" />
              {MOTION_LABEL[m.kind]}
            </span>
            <span class="car-gear">
              Gear <b class="num">{gear}</b> {m.gearsLearned < 3 && m.gear !== 'N' ? '(learning)' : '(est.)'}
            </span>
          </div>
        </div>
        <CarScene picture={pictureOf(car)} readings={r} motion={m} />
        <div class="g-meter">
          <div class="g-meter-head">
            <span>Braking ← g-force (est.) → Accelerating</span>
            <span class={`num g-${gTone}`}>{gText(m.g)} g</span>
          </div>
          <span class="g-track" aria-hidden="true">
            <i class="g-zero" />
            <i class={`g-fill g-${gTone}`} style={{ left: m.g >= 0 ? '50%' : `${50 - gPct}%`, width: `${gPct}%` }} />
          </span>
        </div>
      </div>
      <div class="car-live-tiles car-pic-tiles">
        <div class="live-tile car-pic-rpm">
          <span class="label">Engine speed</span>
          <span class="num">
            {fmt(r.rpm)}
            <small> rpm</small>
          </span>
          <span class="bar rpm-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, ((r.rpm ?? 0) / RPM_MAX) * 100)}%` }} />
          </span>
        </div>
        <Tile label="Coolant" value={fmt(r.coolant)} unit="°C" tone={coolantTone(r.coolant)} />
        <Tile label="Throttle" value={fmt(r.throttle)} unit="%" />
        {petrol ? <Tile label="Fuel now (est.)" value={fuelNow.v} unit={fuelNow.u} /> : <Tile label="Engine load" value={fmt(r.load)} unit="%" />}
        <Tile label="Battery" value={fmt(r.battery, 1)} unit="V" tone={batteryTone(r)} />
        <RecordButton state={state} />
        <p class="car-pic-legend">
          <span>
            <b>Measured:</b> speed, rpm, throttle, coolant, battery
          </span>
          <span>
            <b>Estimated:</b> braking, g-force, gear, fuel use
          </span>
          <span>
            <b>Not available yet:</b> lights, brake pedal, doors
          </span>
        </p>
      </div>
    </div>
  );
}

function LostBanner({ state }: { state: LiveState }) {
  const busy = state.phase === 'connecting' || state.phase === 'starting';
  return (
    <div class="alert-card live-lost">
      <div class="alert-head">
        <Icon name="unlink" />
        <div class="alert-text">
          <h2>{busy ? 'Reconnecting…' : 'Connection lost'}</h2>
          <p>{state.error ?? 'The figures below are the last ones received.'}</p>
        </div>
        <button class="btn primary" disabled={busy} onClick={() => live.reconnect()}>
          Reconnect
        </button>
        <button class="btn outline" onClick={() => live.disconnect()}>
          Stop
        </button>
      </div>
    </div>
  );
}

function TripsCard({ car }: { car: Car }) {
  const trips = useLiveQuery<Trip[]>(
    () => (car.id != null ? db.trips.where('carId').equals(car.id).reverse().sortBy('startedAt').then((t) => t.slice(0, 5)) : []),
    [car.id],
    [],
  );
  if (!trips.length) return null;
  return (
    <section class="card trips-card">
      <h2>Recent trips</h2>
      <ul class="trips">
        {trips.map((t) => {
          const avg = t.fuelL != null && t.distanceKm >= 0.3 ? (t.fuelL / t.distanceKm) * 100 : null;
          return (
            <li key={t.id}>
              <span class="row-main">
                <span class="row-title">
                  {new Date(t.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{' '}
                  <span class="muted">{new Date(t.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </span>
                <span class="row-detail">
                  {fmt(t.distanceKm, 1)} km · {minutes(t.durationS * 1000)} min
                  {t.maxCoolant != null ? ` · max ${Math.round(t.maxCoolant)} °C` : ''}
                </span>
              </span>
              <span class="row-side">
                <span class="num">{avg == null ? '–' : fmt(avg, 1)}</span>
                <small>L/100 km est.</small>
              </span>
              <button class="icon-btn danger" aria-label="Delete this trip" onClick={() => db.trips.delete(t.id!)}>
                <Icon name="trash" size={20} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ConnectPanel({ state, car }: { state: LiveState; car: Car }) {
  const support = bluetoothSupport();
  const busy = state.phase === 'connecting' || state.phase === 'starting';
  const label = state.phase === 'starting' ? 'Setting up the dongle…' : state.phase === 'connecting' ? 'Connecting…' : 'Connect';
  return (
    <section class="live-connect">
      <div class="stack">
        <div class="card connect-card">
          <div class="connect-head">
            <span class="connect-icon">
              <Icon name="bluetooth" size={30} />
            </span>
            <div>
              <h2>Connect your OBD-II dongle</h2>
              <p class="muted">Bluetooth, straight from Chrome</p>
            </div>
          </div>
          <ol class="steps">
            <li>Plug it into the socket under the dashboard, left of the steering column.</li>
            <li>Ignition on. Start the engine for live readings.</li>
            <li>Tap Connect and pick the dongle in Chrome's list. It is often called OBDII, OBDBLE, V-LINK or IOS-Vlink.</li>
          </ol>
          {state.phase === 'error' && state.error && (
            <p class="notice error" role="alert">
              {state.error}
            </p>
          )}
          {support !== 'ok' && (
            <p class="notice error">
              {support === 'insecure'
                ? 'Bluetooth only works when the app is opened over https.'
                : 'This browser has no Bluetooth support. Open the app in Chrome on Android, or try the demo.'}
            </p>
          )}
          <button class="btn primary block connect-btn" disabled={busy || support !== 'ok'} onClick={() => live.connect()}>
            <Icon name="bluetooth" size={22} />
            {label}
          </button>
          <button class="btn outline block" disabled={busy} onClick={() => live.connect({ demo: true })}>
            Try it with demo data
          </button>
          {support === 'ok' && (
            <button class="btn block link-btn" disabled={busy} onClick={() => live.connect({ showAll: true })}>
              Dongle not in the list? Show all Bluetooth devices
            </button>
          )}
        </div>
        <section class="card">
          <h2>If the dongle doesn't show up</h2>
          <ul class="tips">
            <li>Turn on Bluetooth and Location, and let Chrome use them.</li>
            <li>Don't pair it in Android settings. The app connects to it directly.</li>
            <li>If it only works with a pairing PIN (1234), it's Bluetooth Classic, which browsers can't reach.</li>
          </ul>
        </section>
      </div>
      <TripsCard car={car} />
    </section>
  );
}

export function LiveView({ car }: { car: Car }) {
  const state = useLive();
  const carMode = useMedia(CAR_MODE);
  const hasData = state.history.length > 0;
  const showDash = state.phase === 'live' || (state.phase === 'lost' && hasData) || ((state.phase === 'connecting' || state.phase === 'starting') && hasData);
  if (!showDash) return <ConnectPanel state={state} car={car} />;
  return carMode ? <CarDashboard state={state} car={car} /> : <Dashboard state={state} car={car} />;
}

/** A one-line connection status for the top bar. */
export function liveSubtitle(state: LiveState): string | null {
  switch (state.phase) {
    case 'live':
      return ['Connected', state.deviceName, state.rate ? `${state.rate} readings/s` : null].filter(Boolean).join(' · ');
    case 'connecting':
      return 'Connecting…';
    case 'starting':
      return 'Setting up the dongle…';
    case 'lost':
      return 'Connection lost';
    default:
      return 'Not connected';
  }
}
