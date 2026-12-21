import { BODIES, mix } from '../lib/carPicture';
import type { CarPicture } from '../lib/model';
import { COOLANT_DANGER, COOLANT_WARN } from '../lib/obd/liveAlerts';
import type { Motion } from '../lib/obd/motion';
import type { Readings } from '../lib/obd/session';

/** Below this the engine counts as cold. */
export const COOLANT_COLD = 50;

const SPOKES = [0, 1, 2, 3, 4].map((i) => {
  const a = ((-90 + i * 72) * Math.PI) / 180;
  const p = (r: number, d: number) => `${(r * Math.cos(a + d)).toFixed(1)},${(r * Math.sin(a + d)).toFixed(1)}`;
  return `${p(7, -0.16)} ${p(21, -0.22)} ${p(21, 0.22)} ${p(7, 0.16)}`;
});

export type Heat = 'cold' | 'ok' | 'warm' | 'hot';

export function heatOf(coolant?: number): Heat | null {
  if (coolant == null) return null;
  return coolant >= COOLANT_DANGER ? 'hot' : coolant >= COOLANT_WARN ? 'warm' : coolant < COOLANT_COLD ? 'cold' : 'ok';
}

const HEAT_COLOR: Record<Heat, string> = { cold: '#5b9dff', ok: 'transparent', warm: '#f2b441', hot: '#ff4b3e' };

function Wheel({ cx, cy, speed }: { cx: number; cy: number; speed: number }) {
  const moving = speed >= 1;
  // A wheel turning at its true rate strobes on screen; this only has to look like it rolls faster.
  const dur = moving ? Math.max(0.18, 9 / speed) : 1;
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <circle r="35" fill="#0b0e13" />
      <circle r="25" fill="url(#cs-rim)" />
      <g class={`cs-spokes${moving ? ' spinning' : ''}`} style={{ animationDuration: `${dur.toFixed(2)}s` }} fill="#0b0e13" opacity="0.85">
        {SPOKES.map((pts) => (
          <polygon key={pts} points={pts} />
        ))}
      </g>
      <circle r="23" fill="#b9c2cc" opacity={moving ? Math.min(0.5, speed / 120) : 0} />
      <circle r="25" fill="none" stroke="#6e7885" stroke-width="1.5" />
      <circle r="6" fill="#59626d" />
    </g>
  );
}

/** The car seen from the side, moving with the live readings. */
export function CarScene({ picture, readings, motion }: { picture: CarPicture; readings: Readings; motion: Motion }) {
  const art = BODIES[picture.body];
  const speed = readings.speed ?? 0;
  const running = motion.kind !== 'off';
  const braking = motion.kind === 'braking';
  // Nose dips under braking and lifts when pulling away.
  const pitch = Math.max(-2, Math.min(2, -motion.g * 6));
  const heat = heatOf(readings.coolant);
  const heatLabel =
    heat === 'cold' ? `Engine cold · ${Math.round(readings.coolant!)} °C` : heat === 'warm' || heat === 'hot' ? `Engine ${heat} · ${Math.round(readings.coolant!)} °C` : '';
  const exhaust = running ? Math.min(0.8, 0.15 + (readings.load ?? 0) / 120) : 0;
  const streaks = Math.min(1, speed / 60);
  const fast = Math.max(0, Math.min(1, (speed - 50) / 40));
  const arrow = Math.abs(motion.g) >= 0.05 ? (motion.g > 0 ? 'accel' : 'brake') : null;
  const [ex, ey] = art.exhaust;
  const [bx, by] = art.beam;
  const label = [
    `Car ${motion.kind === 'off' ? 'with the engine off' : motion.kind}`,
    speed ? `at ${Math.round(speed)} km/h` : null,
    braking ? 'brake lights on (estimated)' : null,
    heatLabel || null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <svg class={`car-scene kind-${motion.kind}`} viewBox="0 0 640 236" role="img" aria-label={label}>
      <defs>
        <linearGradient id="cs-paint" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={mix(picture.paint, '#ffffff', 0.35)} />
          <stop offset="0.45" stop-color={picture.paint} />
          <stop offset="1" stop-color={mix(picture.paint, '#000000', 0.45)} />
        </linearGradient>
        <linearGradient id="cs-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#3b4a5c" />
          <stop offset="0.55" stop-color="#1a2330" />
          <stop offset="1" stop-color="#2c3a4b" />
        </linearGradient>
        <radialGradient id="cs-rim" cx="0.4" cy="0.35" r="0.8">
          <stop offset="0" stop-color="#e4e9ee" />
          <stop offset="1" stop-color="#8e98a4" />
        </radialGradient>
        <radialGradient id="cs-brake">
          <stop offset="0" stop-color="#ff3b2f" stop-opacity="0.9" />
          <stop offset="1" stop-color="#ff3b2f" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="cs-heat">
          <stop offset="0" stop-color={HEAT_COLOR[heat ?? 'ok']} stop-opacity="0.9" />
          <stop offset="1" stop-color={HEAT_COLOR[heat ?? 'ok']} stop-opacity="0" />
        </radialGradient>
      </defs>

      <line class="cs-road" x1="0" y1="221" x2="640" y2="221" />
      <line class="cs-road cs-dash" x1="0" y1="229" x2="640" y2="229" opacity={streaks} />
      <g class="cs-streaks" opacity={streaks}>
        <line x1="0" y1="120" x2="30" y2="120" />
        <line x1="0" y1="160" x2="36" y2="160" />
      </g>
      <g class="cs-streaks" opacity={fast}>
        <line x1="0" y1="90" x2="22" y2="90" />
        <line x1="0" y1="186" x2="28" y2="186" />
      </g>
      <ellipse cx="330" cy="218" rx="285" ry="7" fill="#000" opacity="0.3" />

      <g class="cs-body" style={{ transform: `rotate(${pitch.toFixed(2)}deg)` }}>
        <polygon class="cs-beam" points={`${bx},${by - 2} 640,${by - 22} 640,${by + 24}`} />
        <ellipse cx={art.brake[0]} cy={art.brake[1]} rx="46" ry="34" fill="url(#cs-brake)" class="cs-fade" opacity={braking ? 1 : 0} />
        <g class="cs-exhaust" opacity={exhaust}>
          <circle cx={ex - 4} cy={ey} r="6" />
          <circle cx={ex - 18} cy={ey - 5} r="9" opacity="0.7" />
          <circle cx={ex - 34} cy={ey - 12} r="12" opacity="0.45" />
        </g>
        {art.wheels.map((x) => (
          <path key={x} d={`M${x - 46},${art.wheelY + 3} A46 46 0 0 1 ${x + 46},${art.wheelY + 3} Z`} fill="#0b0e13" />
        ))}
        <path d={art.body} fill="url(#cs-paint)" />
        <path d={art.body} fill="none" stroke="#000" stroke-opacity="0.25" />
        <path d={`M50,${art.wheelY - 18} L612,${art.wheelY - 18} L612,${art.wheelY + 3} L50,${art.wheelY + 3} Z`} fill="#000" opacity="0.18" clip-path="url(#cs-clip)" />
        <clipPath id="cs-clip">
          <path d={art.body} />
        </clipPath>
        <path d={`M58,${art.brake[1] - 4} Q300,${art.brake[1] + 2} 590,${art.bonnet[1] + 26}`} fill="none" stroke="#fff" stroke-width="2" opacity="0.28" clip-path="url(#cs-clip)" />
        <ellipse cx={art.bonnet[0]} cy={art.bonnet[1]} rx="54" ry="11" fill="url(#cs-heat)" class="cs-fade" opacity={heat && heat !== 'ok' ? 0.9 : 0} />
        {art.glass.map((d) => (
          <path key={d} d={d} fill="url(#cs-glass)" />
        ))}
        <g fill="none" stroke="#000" stroke-width="1.6" opacity="0.35">
          {art.lines.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <path d={art.head} fill="#dde5ee" stroke="#59626d" stroke-width="1.5" />
        <path d={art.tail} class="cs-tail" fill={braking ? '#ff4b3e' : '#7a2b27'} stroke="#000" stroke-opacity="0.35" />
        <Wheel cx={art.wheels[0]} cy={art.wheelY} speed={speed} />
        <Wheel cx={art.wheels[1]} cy={art.wheelY} speed={speed} />
      </g>

      {arrow && (
        <path
          class={`cs-arrow ${arrow}`}
          d={arrow === 'accel' ? 'M250,30 L410,30 M392,16 L410,30 L392,44' : 'M410,30 L250,30 M268,16 L250,30 L268,44'}
        />
      )}
      <text class="cs-note" x="636" y="20" text-anchor="end">
        Lights: not available yet
      </text>
      {braking && (
        <text class="cs-note brake" x="40" y="20">
          Brake lights (est.)
        </text>
      )}
      {heatLabel && (
        <text class={`cs-note heat-${heat}`} x={art.bonnet[0]} y={art.bonnet[1] - 26} text-anchor="middle">
          {heatLabel}
        </text>
      )}
    </svg>
  );
}

/** A small, still drawing of a body shape, for picking one. */
export function CarThumb({ picture }: { picture: CarPicture }) {
  const art = BODIES[picture.body];
  return (
    <svg class="car-thumb" viewBox="30 20 600 220" aria-hidden="true">
      <path d={art.body} fill={picture.paint} />
      <path d={art.body} fill="none" stroke="#000" stroke-opacity="0.25" />
      {art.glass.map((d) => (
        <path key={d} d={d} fill="#1e2834" />
      ))}
      {art.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy={art.wheelY} r="34" fill="#0b0e13" />
          <circle cx={x} cy={art.wheelY} r="22" fill="#a9b3be" />
        </g>
      ))}
    </svg>
  );
}
