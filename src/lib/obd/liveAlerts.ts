export type LiveAlertId = 'coolant-hot' | 'coolant-warm' | 'battery-charging' | 'battery-low' | 'mil';

export interface LiveAlert {
  id: LiveAlertId;
  level: 'warn' | 'danger';
  title: string;
  detail: string;
}

export interface AlertInputs {
  coolant?: number;
  battery?: number;
  rpm?: number;
  mil?: boolean;
  dtcCount?: number;
}

export const COOLANT_WARN = 100;
export const COOLANT_DANGER = 110;
export const CHARGING_MIN = 13.0;
export const BATTERY_MIN = 12.0;

/** What to tell the driver right now, the most urgent first. */
export function liveAlerts(r: AlertInputs): LiveAlert[] {
  const out: LiveAlert[] = [];
  if (r.coolant != null && r.coolant >= COOLANT_DANGER) {
    out.push({
      id: 'coolant-hot',
      level: 'danger',
      title: `Coolant ${Math.round(r.coolant)} °C: the engine is overheating`,
      detail: "Pull over when safe and switch off. Don't open the coolant cap while it's hot.",
    });
  } else if (r.coolant != null && r.coolant >= COOLANT_WARN) {
    out.push({
      id: 'coolant-warm',
      level: 'warn',
      title: `Coolant ${Math.round(r.coolant)} °C, hotter than usual`,
      detail: `Keep an eye on it. Pull over when safe if it reaches ${COOLANT_DANGER} °C.`,
    });
  }
  const running = r.rpm != null && r.rpm > 400;
  if (r.battery != null && running && r.battery < CHARGING_MIN) {
    out.push({
      id: 'battery-charging',
      level: 'warn',
      title: `Battery ${r.battery.toFixed(1)} V with the engine running`,
      detail: 'The alternator may not be charging. Have the battery and alternator checked.',
    });
  } else if (r.battery != null && !running && r.battery < BATTERY_MIN) {
    out.push({
      id: 'battery-low',
      level: 'warn',
      title: `Battery low: ${r.battery.toFixed(1)} V`,
      detail: 'The car may struggle to start. Charge it or have it tested.',
    });
  }
  if (r.mil) {
    const n = r.dtcCount ?? 0;
    out.push({
      id: 'mil',
      level: 'warn',
      title: 'Check-engine light is on',
      detail: n ? `${n} fault code${n > 1 ? 's' : ''} stored. Open Engine check for details.` : 'Open Engine check for details.',
    });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'danger' ? -1 : 1));
}
