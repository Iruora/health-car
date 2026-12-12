import type { Transport } from './transport';

// Minimal Web Bluetooth types: only what this file uses.
interface BtCharacteristic extends EventTarget {
  uuid: string;
  properties: { notify: boolean; indicate: boolean; write: boolean; writeWithoutResponse: boolean };
  value?: DataView;
  startNotifications(): Promise<BtCharacteristic>;
  writeValueWithResponse?(v: BufferSource): Promise<void>;
  writeValueWithoutResponse?(v: BufferSource): Promise<void>;
  writeValue(v: BufferSource): Promise<void>;
}
interface BtService {
  uuid: string;
  getCharacteristics(): Promise<BtCharacteristic[]>;
}
interface BtServer {
  connected: boolean;
  connect(): Promise<BtServer>;
  disconnect(): void;
  getPrimaryService(uuid: string | number): Promise<BtService>;
}
export interface BtDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: BtServer;
}
interface Bluetooth {
  getAvailability?(): Promise<boolean>;
  getDevices?(): Promise<BtDevice[]>;
  requestDevice(options: unknown): Promise<BtDevice>;
}

function bluetooth(): Bluetooth | undefined {
  return (navigator as unknown as { bluetooth?: Bluetooth }).bluetooth;
}

/**
 * GATT services that ELM327 Bluetooth LE clones use for their serial link.
 * FFF0 (FFF1 notify, FFF2 write) and FFE0 (FFE1 both) are the usual ones; 18F0 and the Vgate UUID cover a few more.
 */
export const OBD_SERVICES: (number | string)[] = [0xfff0, 0xffe0, 0x18f0, 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'];

const NAME_PREFIXES = ['OBD', 'obd', 'V-LINK', 'IOS-Vlink', 'Vlink', 'ELM', 'Elm', 'Vgate', 'VEEPEAK', 'Viecar', 'KONNWEI', 'Android-Vlink'];

export type BluetoothSupport = 'ok' | 'no-api' | 'insecure';

export function bluetoothSupport(): BluetoothSupport {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure';
  return bluetooth() ? 'ok' : 'no-api';
}

const LAST_DEVICE_KEY = 'health-car:obd-device';

/** Asks Chrome to show its device list. With showAll, every nearby Bluetooth LE device is listed. */
export async function chooseDevice(showAll = false): Promise<BtDevice> {
  const bt = bluetooth();
  if (!bt) throw new Error('This browser has no Bluetooth support. Use Chrome on Android.');
  const options = showAll
    ? { acceptAllDevices: true, optionalServices: OBD_SERVICES }
    : {
        filters: [...OBD_SERVICES.map((s) => ({ services: [s] })), ...NAME_PREFIXES.map((namePrefix) => ({ namePrefix }))],
        optionalServices: OBD_SERVICES,
      };
  const device = await bt.requestDevice(options);
  try {
    localStorage.setItem(LAST_DEVICE_KEY, JSON.stringify({ id: device.id, name: device.name }));
  } catch {
    /* private mode */
  }
  return device;
}

/** The dongle picked last time, if Chrome still allows the page to use it without asking. */
export async function rememberedDevice(): Promise<BtDevice | null> {
  const bt = bluetooth();
  if (!bt?.getDevices) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_DEVICE_KEY) ?? 'null') as { id: string } | null;
    if (!saved) return null;
    const devices = await bt.getDevices();
    return devices.find((d) => d.id === saved.id) ?? null;
  } catch {
    return null;
  }
}

function pickCharacteristics(chars: BtCharacteristic[]) {
  const notify = chars.find((c) => c.properties.notify || c.properties.indicate);
  // Prefer a characteristic that both notifies and takes writes (FFE1), else a separate write one (FFF2).
  const write =
    chars.find((c) => c === notify && (c.properties.write || c.properties.writeWithoutResponse)) ??
    chars.find((c) => c.properties.writeWithoutResponse || c.properties.write);
  return notify && write ? { notify, write } : null;
}

const hexUuid = (u: number | string) => (typeof u === 'number' ? u.toString(16).toUpperCase().padStart(4, '0') : u);

/** Connects to the dongle's serial service and returns a text transport over it. */
export async function openBle(device: BtDevice): Promise<Transport> {
  if (!device.gatt) throw new Error('This device has no Bluetooth LE services.');
  const server = await device.gatt.connect();
  let found: { notify: BtCharacteristic; write: BtCharacteristic } | null = null;
  for (const uuid of OBD_SERVICES) {
    try {
      const service = await server.getPrimaryService(uuid);
      found = pickCharacteristics(await service.getCharacteristics());
      if (found) break;
    } catch {
      // Not on this dongle: try the next one.
    }
  }
  if (!found) {
    server.disconnect();
    throw new Error(
      `Connected to ${device.name ?? 'the device'}, but it offers none of the usual OBD services (${OBD_SERVICES.map(hexUuid).join(', ')}). ` +
        'If you can, send a screenshot of it in nRF Connect.',
    );
  }
  const { notify, write } = found;
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let closing = false;

  const transport: Transport = {
    name: device.name || 'OBD dongle',
    onData: null,
    onDisconnect: null,
    async write(text: string) {
      const bytes = encoder.encode(text);
      // Clones accept 20 bytes per packet at most.
      for (let i = 0; i < bytes.length; i += 20) {
        const chunk = bytes.slice(i, i + 20);
        if (write.properties.writeWithoutResponse && write.writeValueWithoutResponse) await write.writeValueWithoutResponse(chunk);
        else if (write.writeValueWithResponse) await write.writeValueWithResponse(chunk);
        else await write.writeValue(chunk);
      }
    },
    async close() {
      closing = true;
      notify.removeEventListener('characteristicvaluechanged', onValue);
      if (server.connected) server.disconnect();
    },
  };
  function onValue() {
    if (notify.value) transport.onData?.(decoder.decode(notify.value, { stream: true }));
  }
  notify.addEventListener('characteristicvaluechanged', onValue);
  device.addEventListener(
    'gattserverdisconnected',
    () => {
      if (!closing) transport.onDisconnect?.();
    },
    { once: true },
  );
  await notify.startNotifications();
  return transport;
}
