// Bluetooth link to the self-built sensor. On hardware, only the connection itself is confirmed.
// These UUIDs are our own; the firmware must use the same ones.
import { parseFrame, parseFault } from './core.js';

export const SERVICE = '5d1e0001-6f0b-4c7a-9a42-3be87c21d9f4';
export const STREAM = '5d1e0002-6f0b-4c7a-9a42-3be87c21d9f4';
const RATE = 52; // samples per second
const RETRY_FOR = 120e3; // ms; the sensor itself gives up after 60 s without an app
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const supported = () => Boolean(globalThis.navigator?.bluetooth);

/**
 * Asks for a sensor and streams it until disconnect(). A dropped link is picked up again:
 * onState gets 'on', 'lost' (still trying) or 'off' (given up or disconnected).
 */
export async function connect({ onSample, onFault, onBattery, onVersion, onState }, retryFor = RETRY_FOR) {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [SERVICE] }], optionalServices: ['battery_service', 'device_information'],
  });
  const started = performance.now();
  let wanted = true;

  async function open() {
    const server = await device.gatt.connect();
    const stream = await (await server.getPrimaryService(SERVICE)).getCharacteristic(STREAM);
    // The sensor's index is the clock. It starts over after a gap, so take the time so far as its base.
    const base = (performance.now() - started) / 1000;
    let ticks = null, last = 0;
    const read = (e) => {
      const fault = parseFault(e.target.value);
      if (fault) { onFault(fault); return; }
      for (const s of parseFrame(e.target.value) ?? []) {
        // Unwrap the 16-bit index, so lost frames leave a gap in time.
        ticks = ticks === null ? 0 : ticks + ((s.index - last) & 0xffff);
        last = s.index;
        onSample(base + ticks / RATE, s);
      }
    };
    stream.addEventListener('characteristicvaluechanged', read);
    device.addEventListener('gattserverdisconnected', () => {
      stream.removeEventListener('characteristicvaluechanged', read);
      if (wanted) again();
    }, { once: true });
    await stream.startNotifications();
    if (!wanted) { device.gatt.disconnect(); return; }
    onState('on');
    // Extras: not every board has them, and the angle matters more than either.
    watchBattery(server, onBattery).catch(() => {}).then(() => readVersion(server, onVersion)).catch(() => {});
  }

  async function again() {
    onState('lost');
    for (const end = performance.now() + retryFor; wanted && performance.now() < end; await wait(1000)) {
      try { return await open(); } catch { /* asleep or out of range */ }
    }
    if (wanted) { wanted = false; onState('off'); }
  }

  await open();
  return () => { wanted = false; device.gatt.disconnect(); onState('off'); };
}

async function watchBattery(server, onBattery) {
  const level = await (await server.getPrimaryService('battery_service')).getCharacteristic('battery_level');
  level.addEventListener('characteristicvaluechanged', (e) => onBattery(e.target.value.getUint8(0)));
  await level.startNotifications();
  onBattery((await level.readValue()).getUint8(0));
}

async function readVersion(server, onVersion) {
  const rev = await (await server.getPrimaryService('device_information')).getCharacteristic('firmware_revision_string');
  onVersion(new TextDecoder().decode(await rev.readValue()));
}
