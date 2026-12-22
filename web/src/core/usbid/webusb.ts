/**
 * HARDWARE DOG / WEBUSB
 *
 * What the browser's USB API offers, typed here (it is not part of
 * TypeScript's DOM library), and what this page does with it:
 *
 *   requestDevice    the browser's chooser lists the USB devices on this
 *                    computer (or this phone, through an OTG adapter); the
 *                    operator picks one. Chromium (Chrome, Edge, Opera) on
 *                    Windows, macOS, Linux, ChromeOS, Android. Not Firefox,
 *                    not Safari. Secure pages only (https, or localhost).
 *   getDevices       the devices this site was already allowed to see.
 *   descriptors      vendor, product, names, serial, functions: read from
 *                    what the system already holds, without opening it.
 *   fastboot         the one thing it opens: a phone's fastboot interface,
 *                    to ask read-only questions (fastboot.ts).
 *
 * The browser hides some devices (security keys) and never opens the
 * functions the system owns (keyboards, mice, storage, cameras, audio):
 * those are listed, not read.
 */

import type { BulkLink } from './fastboot';
import { FastbootError } from './fastboot';
import type { UsbSummary } from './identify';
import { usbVersion } from './identify';

export interface WebUsbEndpoint {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
  packetSize: number;
}
export interface WebUsbAlternate {
  alternateSetting: number;
  interfaceClass: number;
  interfaceSubclass: number;
  interfaceProtocol: number;
  interfaceName?: string | null;
  endpoints: WebUsbEndpoint[];
}
export interface WebUsbInterface {
  interfaceNumber: number;
  alternate: WebUsbAlternate | null;
  alternates: WebUsbAlternate[];
  claimed: boolean;
}
export interface WebUsbConfiguration {
  configurationValue: number;
  configurationName?: string | null;
  interfaces: WebUsbInterface[];
}
export interface WebUsbTransferIn {
  data?: DataView;
  status: 'ok' | 'stall' | 'babble';
}
export interface WebUsbDevice {
  vendorId: number;
  productId: number;
  manufacturerName?: string | null;
  productName?: string | null;
  serialNumber?: string | null;
  deviceClass: number;
  deviceSubclass: number;
  deviceProtocol: number;
  usbVersionMajor: number;
  usbVersionMinor: number;
  usbVersionSubminor: number;
  deviceVersionMajor: number;
  deviceVersionMinor: number;
  deviceVersionSubminor: number;
  configuration: WebUsbConfiguration | null;
  configurations: WebUsbConfiguration[];
  opened: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  forget?(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  releaseInterface(n: number): Promise<void>;
  selectAlternateInterface(n: number, alt: number): Promise<void>;
  transferIn(endpoint: number, length: number): Promise<WebUsbTransferIn>;
  transferOut(endpoint: number, data: Uint8Array): Promise<{ bytesWritten: number; status: 'ok' | 'stall' }>;
}
export interface WebUsbConnectionEvent extends Event {
  device: WebUsbDevice;
}
export interface WebUsbApi extends EventTarget {
  getDevices(): Promise<WebUsbDevice[]>;
  requestDevice(o: { filters: object[] }): Promise<WebUsbDevice>;
}

/** The browser's USB API, when this page may use it. */
export function webUsb(): WebUsbApi | null {
  const nav = globalThis.navigator as (Navigator & { usb?: WebUsbApi }) | undefined;
  if (!nav?.usb) return null;
  if ((globalThis as { isSecureContext?: boolean }).isSecureContext === false) return null;
  return nav.usb;
}

/** What it declares, without opening it. */
export function summarize(d: WebUsbDevice): UsbSummary {
  const conf = d.configuration ?? d.configurations?.[0] ?? null;
  const interfaces = (conf?.interfaces ?? []).map((i) => {
    let alt: WebUsbAlternate | null = null;
    try {
      alt = i.alternate ?? i.alternates[0] ?? null;
    } catch {
      alt = i.alternates[0] ?? null;
    }
    return {
      number: i.interfaceNumber,
      cls: alt?.interfaceClass ?? 0,
      sub: alt?.interfaceSubclass ?? 0,
      proto: alt?.interfaceProtocol ?? 0,
      name: alt?.interfaceName?.trim() || null,
    };
  });
  return {
    vendorId: d.vendorId,
    productId: d.productId,
    manufacturer: d.manufacturerName?.trim() || null,
    product: d.productName?.trim() || null,
    serial: d.serialNumber?.trim() || null,
    deviceClass: d.deviceClass,
    deviceSub: d.deviceSubclass,
    deviceProto: d.deviceProtocol,
    usb: usbVersion(d.usbVersionMajor, d.usbVersionMinor, d.usbVersionSubminor),
    release: usbVersion(d.deviceVersionMajor, d.deviceVersionMinor, d.deviceVersionSubminor),
    interfaces,
  };
}

/** One key per plugged device, as stable as the browser allows. */
export const deviceKey = (d: WebUsbDevice) => `${d.vendorId}:${d.productId}:${d.serialNumber ?? ''}`;

export type Platform = 'windows' | 'mac' | 'linux' | 'android' | 'chromeos' | 'other';

export function platformOf(ua: string): Platform {
  if (/Android/i.test(ua)) return 'android';
  if (/CrOS/i.test(ua)) return 'chromeos';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
  if (/Linux/i.test(ua)) return 'linux';
  return 'other';
}

/** A step of opening a device that failed: which one, and the browser's own error. */
export class UsbStepError extends Error {
  constructor(
    readonly stage: 'open' | 'claim',
    readonly inner: unknown,
  ) {
    super(inner instanceof Error ? inner.message : String(inner));
    this.name = inner instanceof Error ? inner.name : 'Error';
  }
}

/** Why the browser refused, in words that say what to do. */
export function explainUsbError(e: unknown, platform: Platform, stage: 'pick' | 'open' | 'claim' | 'transfer' = 'transfer'): string {
  if (e instanceof UsbStepError) return explainUsbError(e.inner, platform, e.stage);
  const name = e instanceof Error ? e.name : '';
  const message = e instanceof Error ? e.message : String(e);
  if (e instanceof FastbootError) {
    return e.kind === 'timeout'
      ? 'The phone stopped answering. Unplug it, plug it back, keep it on the fastboot screen, and read again.'
      : `Fastboot: ${e.message}.`;
  }
  if (stage === 'pick' && name === 'NotFoundError') return 'Nothing picked.';
  // The page's host forbids USB (a Permissions-Policy header): not the device, not the system.
  if (name === 'SecurityError' && /permissions? policy/i.test(message))
    return 'This page’s host does not allow USB access (its Permissions-Policy header): open hardwaredog.org, or the interface dogd serves on this computer.';
  if (/disconnected/i.test(message)) return 'The device was unplugged (or it restarted into another mode): pick it again.';
  if (stage === 'open' || name === 'SecurityError') {
    if (platform === 'linux') return 'The system refused access: on Linux a udev rule must give your user the device (for phones: the android-udev-rules package), then plug it again.';
    if (platform === 'windows') return 'Windows keeps this device for its own driver. A phone in fastboot needs the WinUSB driver: install the Google USB Driver (Android SDK), or your phone maker’s USB driver, then plug it again.';
    return `The browser could not open it (${message || name}).`;
  }
  if (stage === 'claim' || name === 'NetworkError') {
    const holders = 'Another program holds it: close adb, fastboot, Android Studio, your phone maker’s tool, and other browser tabs using it, then read again.';
    return platform === 'windows' ? `${holders} On Windows the fastboot interface also needs the WinUSB driver (Google USB Driver).` : holders;
  }
  return `${name || 'Error'}: ${message}`;
}

/**
 * Open a phone's fastboot interface: one bulk pipe each way. Every packet
 * the phone sends must arrive within `timeoutMs`; when it does not, the
 * read rejects and closing the link drops the waiting transfer.
 */
export async function openFastboot(d: WebUsbDevice, iface: number, timeoutMs = 5000): Promise<BulkLink & { close(): Promise<void> }> {
  const step = async (stage: 'open' | 'claim', fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      throw new UsbStepError(stage, e);
    }
  };
  await step('open', async () => {
    if (!d.opened) await d.open();
    if (!d.configuration) await d.selectConfiguration(d.configurations[0]?.configurationValue ?? 1);
  });
  const it = d.configuration?.interfaces.find((i) => i.interfaceNumber === iface);
  const alt = it?.alternates.find((a) => a.interfaceClass === 0xff && a.interfaceSubclass === 0x42 && a.interfaceProtocol === 0x03) ?? it?.alternates[0];
  if (!it || !alt) throw new FastbootError(`no interface ${iface} on this device`, 'link');
  await step('claim', async () => {
    await d.claimInterface(iface);
    if (alt.alternateSetting !== 0) await d.selectAlternateInterface(iface, alt.alternateSetting);
  });
  const epIn = alt.endpoints.find((e) => e.direction === 'in' && e.type === 'bulk');
  const epOut = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
  if (!epIn || !epOut) throw new FastbootError('its fastboot interface has no bulk pipes', 'link');
  // A multiple of the packet size, and room for the longest answer (256 bytes).
  const length = Math.max(epIn.packetSize, 64) >= 256 ? epIn.packetSize : 64;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    async send(data) {
      const r = await d.transferOut(epOut.endpointNumber, data);
      if (r.status !== 'ok') throw new FastbootError(`the phone refused the command (${r.status})`, 'link');
    },
    async receive() {
      const read = d.transferIn(epIn.endpointNumber, length).then((r) => {
        if (r.status !== 'ok' || !r.data) throw new FastbootError(`the phone’s answer was cut (${r.status})`, 'link');
        return new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
      });
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new FastbootError('no answer', 'timeout')), timeoutMs);
      });
      try {
        return await Promise.race([read, late]);
      } finally {
        clearTimeout(timer);
      }
    },
    async close() {
      try {
        await d.releaseInterface(iface);
      } catch {
        /* already released, or unplugged */
      }
      try {
        await d.close();
      } catch {
        /* already closed */
      }
    },
  };
}
