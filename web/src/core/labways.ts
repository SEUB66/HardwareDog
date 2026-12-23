import type { Capability } from './ble/capabilities';
import type { DeviceCapability, DeviceInfo, Support } from './device';

/**
 * HOW EACH LAB STARTS, HERE
 *
 * The Labs need no instrument, but each has ways in: this browser's
 * Bluetooth, dogd, a Flipper on USB, the camera, the demo. Like THIS DEVICE
 * (core/device.ts), each way says whether it works on this device, why, and
 * what to use instead; what works here comes first, and the first one that
 * does is the way in. The Bluetooth Lab's own live check (core/ble/
 * capabilities.ts) is more precise than THIS DEVICE's, so it decides there.
 */
export interface Way<Id extends string = string> {
  id: Id;
  name: string;
  /** What this way gives in this Lab. */
  gives: string;
  state: Support;
  why: string;
  instead?: string;
  /** Where to get what instead names (an app, a download). */
  link?: { label: string; url: string };
}

const RANK: Record<Support, number> = { YES: 0, CHECKING: 1, PARTIAL: 1, NO: 2 };

/** What works here first; the order between equals is kept. */
export const byHere = <T extends { state: Support }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => RANK[a.state] - RANK[b.state]);

const cap = (caps: readonly DeviceCapability[], id: DeviceCapability['id']) => caps.find((c) => c.id === id);
const withInstead = (instead: string | undefined) => (instead ? { instead } : {});

/** It exists, it failed: what to do, then CHECK AGAIN. */
const FIX: Partial<Record<Capability['state'], string>> = {
  NO_ADAPTER: 'turn Bluetooth on (or plug an adapter in), then CHECK AGAIN',
  PERMISSION_MISSING: 'allow Bluetooth for it, then CHECK AGAIN',
  TEMPORARY_ERROR: 'CHECK AGAIN',
};

// ---------------------------------------------------------------- bluetooth

export type BleWayId = 'browser' | 'dogd' | 'demo';
export interface BleWay extends Way<BleWayId> {
  /** This browser connects to one picked device (GATT) but does not scan. */
  gattOnly?: boolean;
}

/** The ways to scan, from the live check (null: still checking) and THIS DEVICE. */
export function bleWays(live: readonly Capability[] | null, device: readonly DeviceCapability[]): BleWay[] {
  const bt = cap(device, 'bluetooth');
  const dc = cap(device, 'dogd');
  const of = (t: Capability['transport'], f: Capability['feature']) => live?.find((c) => c.transport === t && c.feature === f);
  const rows: BleWay[] = [];

  const browser = { id: 'browser' as const, name: 'THIS BROWSER', gives: 'every advertiser this device hears, live (Web Bluetooth)' };
  const scan = of('WEB BLUETOOTH', 'scan');
  const gatt = of('WEB BLUETOOTH', 'gatt');
  if (!live || !scan) rows.push({ ...browser, state: 'CHECKING', why: 'checking this browser…' });
  else if (scan.state === 'AVAILABLE') rows.push({ ...browser, state: 'YES', why: 'the browser asks permission when the scan starts' });
  else if (scan.state !== 'UNSUPPORTED') rows.push({ ...browser, state: 'PARTIAL', why: scan.detail, ...withInstead(FIX[scan.state]) });
  else if (gatt && gatt.state !== 'UNSUPPORTED')
    rows.push({
      ...browser,
      state: 'PARTIAL',
      gattOnly: true,
      // THIS DEVICE knows the browser: a flag in Chromium, none to turn on elsewhere (Bluefy on an iPhone).
      why: bt?.state === 'PARTIAL' ? bt.detail : 'connects to one picked device (GATT); scanning is behind a browser flag (chrome://flags, Experimental Web Platform features)',
      ...withInstead(bt?.instead ?? 'dogd on this computer scans every advertiser'),
    });
  // THIS DEVICE knows the system: its words say why, and where it works.
  else rows.push({ ...browser, state: 'NO', why: bt?.state === 'NO' ? bt.detail : scan.detail, ...withInstead(bt?.instead), ...(bt?.link ? { link: bt.link } : {}) });

  const dogd = { id: 'dogd' as const, name: 'DOGD', gives: 'every advertiser the computer’s adapter hears (Windows, macOS, Linux)' };
  const ds = of('DOGD', 'scan');
  if (!live || !ds) rows.push({ ...dogd, state: dc?.state === 'NO' || dc?.state === 'PARTIAL' ? dc.state : 'CHECKING', why: dc?.state === 'NO' || dc?.state === 'PARTIAL' ? dc.detail : 'asking dogd…', ...withInstead(dc?.instead) });
  else if (ds.state === 'AVAILABLE') rows.push({ ...dogd, state: 'YES', why: `dogd answers and scans (${ds.detail})` });
  else if (ds.state === 'UNSUPPORTED') rows.push({ ...dogd, state: 'NO', why: ds.detail });
  else if (ds.state !== 'UNKNOWN') rows.push({ ...dogd, state: 'PARTIAL', why: ds.detail, ...withInstead(FIX[ds.state]) });
  // not reached: THIS DEVICE says why (asleep, on another computer, a phone not paired)
  else if (dc && dc.state !== 'YES') rows.push({ ...dogd, state: dc.state === 'CHECKING' ? 'NO' : dc.state, why: dc.detail, ...withInstead(dc.instead) });
  else rows.push({ ...dogd, state: 'NO', why: ds.detail, instead: 'CHECK AGAIN' });

  rows.push({ id: 'demo', name: 'DEMO', gives: 'simulated advertisers, every one labeled DEMO', state: 'YES', why: 'on any browser, any device' });
  return byHere(rows);
}

// ---------------------------------------------------------------- flipper

export type FlipperWayId = 'usb' | 'demo';

export function flipperWays(device: readonly DeviceCapability[]): Way<FlipperWayId>[] {
  const serial = cap(device, 'serial');
  const usb = { id: 'usb' as const, name: 'FLIPPER ON USB', gives: 'your Flipper: who it is, its SD card, GPIO, every operation logged' };
  return byHere([
    serial?.state === 'YES'
      ? { ...usb, state: 'YES', why: 'pick the Flipper in the browser’s port chooser (Web Serial)' }
      : { ...usb, state: 'NO', why: serial?.detail ?? 'no Web Serial in this browser', ...withInstead(serial?.instead) },
    { id: 'demo', name: 'DEMO FLIPPER', gives: 'a simulated Flipper: everything it shows is labeled DEMO', state: 'YES', why: 'on any browser, any device' },
  ]);
}

// ---------------------------------------------------------------- devices

export type UsbWayId = 'browser' | 'dogd';

/** The systems dogd reads USB on (and Bluetooth LE, and the local network). */
const DOGD_SYSTEMS = ['Windows', 'macOS', 'Linux'];

/**
 * The Devices Lab's two ways to see USB devices: this browser (one device
 * at a time, picked, identified, a phone in fastboot read) and dogd (every
 * device of the computer, watched, on the USB screen: Windows, macOS,
 * Linux).
 */
export function usbWays(device: readonly DeviceCapability[], here: Pick<DeviceInfo, 'os' | 'form'>): Way<UsbWayId>[] {
  const usb = cap(device, 'usb');
  const dc = cap(device, 'dogd');
  const browser = { id: 'browser' as const, name: 'THIS BROWSER', gives: 'what a device is: a phone and the mode it is in, a controller, a board; a phone in fastboot answers read-only questions' };
  const dogd = { id: 'dogd' as const, name: 'DOGD', gives: 'every USB device of the computer, watched: plugs, unplugs, speed (the USB screen)' };
  // dogd reads the system's USB list on Windows, macOS and Linux: from a phone, the computer's.
  const dogdYes: Way<UsbWayId> =
    here.form !== 'computer'
      ? { ...dogd, state: 'YES', why: `${dc?.detail ?? 'dogd answers'}; the computer’s USB devices` }
      : DOGD_SYSTEMS.includes(here.os)
        ? { ...dogd, state: 'YES', why: dc?.detail ?? 'dogd answers' }
        : { ...dogd, state: 'PARTIAL', why: `dogd answers, but it lists USB devices on Windows, macOS and Linux (this computer runs ${here.os})`, instead: 'THIS BROWSER, above' };
  return byHere([
    usb?.state === 'YES' ? { ...browser, state: 'YES', why: 'pick the device in the browser’s chooser (WebUSB)' } : { ...browser, state: 'NO', why: usb?.detail ?? 'no WebUSB in this browser', ...withInstead(usb?.instead) },
    !dc || dc.state === 'CHECKING'
      ? { ...dogd, state: 'CHECKING', why: 'asking dogd…' }
      : dc.state === 'YES'
        ? dogdYes
        : { ...dogd, state: dc.state, why: dc.detail, ...withInstead(dc.instead) },
  ]);
}

// ---------------------------------------------------------------- camera

export type CameraWayId = 'network' | 'bluetooth' | 'usb' | 'camera' | 'catalog';

export interface CameraNow {
  /** dogd's network discovery: true, false (it answered: not here), null (not known yet). */
  netAvailable: boolean | null;
  netDetail: string;
  /** dogd was not reached for the networks: why. */
  netError: string | null;
  networks: number;
  netDemo: boolean;
  bleScanning: boolean;
  bleObserved: number;
  signatures: string;
  /** USB read through dogd, once asked: devices other than hubs, or why it failed. */
  usb: { supported: boolean; devices: number; error: string | null } | null;
  catalog: { families: number; version: string };
}

/** What the Camera Sniffer's tools can do on this device, now. */
export function cameraWays(now: CameraNow, device: readonly DeviceCapability[]): Way<CameraWayId>[] {
  const dc = cap(device, 'dogd');
  const bt = cap(device, 'bluetooth');
  const cam = cap(device, 'camera');
  /** dogd not heard from for this tool: THIS DEVICE says why; it answers there but failed here: the failure. */
  const dogdOff = (base: Omit<Way<CameraWayId>, 'state' | 'why'>, failed: string | null): Way<CameraWayId> =>
    dc?.state === 'YES'
      ? failed
        ? { ...base, state: 'NO', why: failed, instead: 'CHECK AGAIN in a moment' }
        : { ...base, state: 'CHECKING', why: 'asking dogd…' }
      : { ...base, state: dc?.state ?? 'NO', why: dc?.detail ?? 'dogd not reached', ...withInstead(dc?.instead) };

  const network = { id: 'network' as const, name: 'NETWORK DISCOVERY', gives: 'what devices announce on the chosen network (dogd)' };
  const usbBase = { id: 'usb' as const, name: 'USB', gives: 'interfaces declared by devices plugged into the computer dogd runs on' };
  const bleObserved = now.bleScanning ? 'Bluetooth Lab is scanning' : now.bleObserved ? `${now.bleObserved} device(s) observed in Bluetooth Lab` : null;
  const bleState: Support = bt?.state === 'YES' || dc?.state === 'YES' ? 'YES' : bt?.state === 'PARTIAL' || dc?.state === 'PARTIAL' ? 'PARTIAL' : 'NO';
  const bleWhy =
    bt?.state === 'YES' ? bt.detail : dc?.state === 'YES' ? 'dogd scans for this page' : dc?.state === 'PARTIAL' ? `${bt?.detail ?? 'no Web Bluetooth here'}; dogd on a computer can scan for it` : (bt?.detail ?? 'no Web Bluetooth here');
  const bleInstead = bleState === 'YES' ? undefined : bt?.state !== 'PARTIAL' && dc?.state === 'PARTIAL' ? dc.instead : (bt?.instead ?? 'the demo works here');

  const rows: Way<CameraWayId>[] = [
    now.netAvailable === true
      ? { ...network, state: 'YES', why: `${now.networks} network(s) listed${now.netDemo ? ' (DEMO)' : ''}` }
      : now.netAvailable === false
        ? { ...network, state: 'NO', why: now.netDetail }
        : dogdOff(network, now.netError),
    {
      id: 'bluetooth',
      name: 'BLUETOOTH',
      gives: `Bluetooth Lab’s observations, read as clues (${now.signatures})`,
      state: bleState,
      why: bleObserved ? `${bleWhy} · ${bleObserved}` : bleWhy,
      ...withInstead(bleInstead),
    },
    now.usb?.error
      ? dogdOff(usbBase, now.usb.error)
      : now.usb
        ? now.usb.supported
          ? { ...usbBase, state: 'YES', why: `read: ${now.usb.devices} device(s), hubs aside` }
          : { ...usbBase, state: 'NO', why: 'dogd answered: it does not read USB interfaces on its system' }
        : dc?.state === 'YES'
          ? { ...usbBase, state: 'YES', why: 'read on demand, in BLE · USB' }
          : dogdOff(usbBase, null),
    cam?.state === 'YES'
      ? { id: 'camera', name: 'CAMERA', gives: 'photos for the inspection, kept in this browser', state: 'YES', why: `${cam.detail}; the torch only if the camera says it has one` }
      : { id: 'camera', name: 'CAMERA', gives: 'photos for the inspection, kept in this browser', state: cam?.state ?? 'PARTIAL', why: cam?.detail ?? 'no live camera in this browser', ...withInstead(cam?.instead) },
    { id: 'catalog', name: 'CATALOG', gives: `${now.catalog.families} object families, version ${now.catalog.version}`, state: 'YES', why: 'bundled with the interface: works offline' },
  ];
  return byHere(rows);
}
