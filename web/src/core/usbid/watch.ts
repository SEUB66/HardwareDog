/**
 * HARDWARE DOG / WHAT IS PLUGGED IN, FOLLOWED
 *
 * One list for the whole interface (in the lab context): the USB devices
 * this site was allowed to see, what each one is, whether it is still
 * plugged, and what a phone in fastboot answered; the controllers the
 * browser shows. Each pick, plug, unplug and read is said on the lab bus
 * (source DEVICES): the log, the TV and a recorded lab session follow it.
 *
 * Nothing here runs by itself: the person picks a device in the browser's
 * chooser, presses a button on a controller, asks for a fastboot read.
 */

import type { LabBus } from '../lab/events';
import { newOp } from '../lab/events';
import { readFastboot, type FastbootReport } from './fastboot';
import { gamepadApi, identifyPad, type PadIdentity, type PadLike } from './gamepad';
import { identify, type UsbIdentity, type UsbSummary } from './identify';
import { deviceKey, explainUsbError, openFastboot, platformOf, summarize, webUsb, type Platform, type WebUsbApi, type WebUsbConnectionEvent, type WebUsbDevice } from './webusb';

export interface FastbootRead {
  state: 'reading' | 'done' | 'failed';
  report?: FastbootReport;
  error?: string;
  at: number;
}

export interface UsbEntry {
  /** Unique in this list: two identical devices without a serial are two rows. */
  id: number;
  key: string;
  device: WebUsbDevice;
  summary: UsbSummary;
  identity: UsbIdentity;
  plugged: boolean;
  /** When it was first shown here (ms since 1970). */
  since: number;
  fastboot: FastbootRead | null;
}

/** The bus wants no final period: the companion adds its own. */
const clause = (s: string) => s.replace(/[.\s]+$/, '');

class Observable {
  private listeners = new Set<() => void>();
  private rev = 0;
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  get revision(): number {
    return this.rev;
  }
  protected changed(): void {
    this.rev++;
    for (const l of [...this.listeners]) l();
  }
}

export class UsbWatch extends Observable {
  entries: UsbEntry[] = [];
  /** Why the last pick failed, in words that say what to do. */
  error: string | null = null;
  picking = false;
  readonly platform: Platform;
  private started = false;
  private next = 1;

  constructor(
    private readonly bus: LabBus,
    private readonly api: () => WebUsbApi | null = webUsb,
    ua: string = globalThis.navigator?.userAgent ?? '',
  ) {
    super();
    this.platform = platformOf(ua);
  }

  get available(): boolean {
    return this.api() !== null;
  }

  /** The devices this site may already see, and their plugs and unplugs from now on. Once. */
  start(): void {
    const usb = this.api();
    if (this.started || !usb) return;
    this.started = true;
    usb.addEventListener('connect', (e) => this.add((e as WebUsbConnectionEvent).device, 'plugged'));
    usb.addEventListener('disconnect', (e) => this.unplug((e as WebUsbConnectionEvent).device));
    void usb
      .getDevices()
      .then((list) => {
        for (const d of list) this.add(d, 'known');
      })
      .catch(() => {});
  }

  /**
   * The browser's chooser: the person picks a device, its descriptors say
   * what it is. Call it from a click: the browser opens its chooser only
   * on a gesture (the call below happens before any wait).
   */
  async pick(): Promise<UsbEntry | null> {
    const usb = this.api();
    if (!usb) return null;
    this.start();
    const op = newOp('usb.identify');
    this.picking = true;
    this.error = null;
    this.bus.emit({ source: 'DEVICES', tool: 'usb.identify', type: 'op.start', op, severity: 'INFO', message: 'pick a USB device in the browser’s chooser', origin: 'PHYSICAL', params: { kind: 'connect' } });
    this.changed();
    try {
      const device = await usb.requestDevice({ filters: [] });
      const entry = this.add(device, 'picked');
      const who = entry.identity;
      this.bus.emit({ source: 'DEVICES', tool: 'usb.identify', type: 'op.end', op, severity: 'PASS', message: `${who.name}: ${who.what} (${who.id})`, origin: 'PHYSICAL', device: who.id, params: { kind: who.kind, vendor: who.vendor } });
      return entry;
    } catch (e) {
      const cancelled = e instanceof Error && e.name === 'NotFoundError';
      if (cancelled) {
        this.bus.emit({ source: 'DEVICES', tool: 'usb.identify', type: 'op.end', op, severity: 'INFO', message: 'nothing picked', origin: 'PHYSICAL', code: 'CANCELLED', params: { outcome: 'cancelled' } });
      } else {
        this.error = explainUsbError(e, this.platform, 'pick');
        this.bus.emit({ source: 'DEVICES', tool: 'usb.identify', type: 'op.end', op, severity: 'FAIL', message: clause(this.error), origin: 'PHYSICAL', code: e instanceof Error ? e.name : 'ERROR' });
      }
      return null;
    } finally {
      this.picking = false;
      this.changed();
    }
  }

  /**
   * Ask a phone in fastboot what it is: `getvar` only, nothing written.
   * The device is opened for the read and closed after it, so adb,
   * fastboot or another tool can take it again.
   */
  async readFastboot(entry: UsbEntry): Promise<void> {
    const iface = entry.identity.fastboot;
    if (iface === null || entry.fastboot?.state === 'reading' || !entry.plugged) return;
    const op = newOp('usb.fastboot');
    const who = entry.identity;
    entry.fastboot = { state: 'reading', at: Date.now() };
    this.bus.emit({ source: 'DEVICES', tool: 'usb.fastboot', type: 'op.start', op, severity: 'INFO', message: `fastboot getvar, read only: ${who.name}`, origin: 'PHYSICAL', device: who.id, params: { kind: 'read' } });
    this.changed();
    let link: Awaited<ReturnType<typeof openFastboot>> | null = null;
    try {
      link = await openFastboot(entry.device, iface);
      const report = await readFastboot(link);
      entry.fastboot = { state: 'done', report, at: Date.now() };
      const f = report.facts;
      const said = [f.product && `product ${f.product}`, f.locked !== null && (f.locked ? 'bootloader locked' : 'bootloader unlocked')].filter(Boolean).join(', ');
      this.bus.emit({ source: 'DEVICES', tool: 'usb.fastboot', type: 'op.end', op, severity: 'PASS', message: `${who.name}: ${report.vars.length} variables${said ? `, ${said}` : ''}`, origin: 'PHYSICAL', device: who.id, params: { variables: report.vars.length, locked: f.locked } });
    } catch (e) {
      const error = explainUsbError(e, this.platform);
      entry.fastboot = { state: 'failed', error, at: Date.now() };
      this.bus.emit({ source: 'DEVICES', tool: 'usb.fastboot', type: 'op.end', op, severity: 'FAIL', message: clause(error), origin: 'PHYSICAL', device: who.id, code: e instanceof Error ? e.name : 'ERROR' });
    } finally {
      await link?.close();
      this.changed();
    }
  }

  /** The site no longer sees it (until picked again); unplugged ones leave the list. */
  async forget(entry: UsbEntry): Promise<void> {
    this.entries = this.entries.filter((x) => x !== entry);
    this.changed();
    if (entry.plugged) {
      try {
        await entry.device.forget?.();
      } catch {
        /* a browser without forget(): it stays allowed, only hidden here */
      }
    }
  }

  private add(d: WebUsbDevice, how: 'known' | 'plugged' | 'picked'): UsbEntry {
    const key = deviceKey(d);
    const same = this.entries.find((x) => x.device === d) ?? this.entries.find((x) => x.key === key && !x.plugged);
    const summary = summarize(d);
    const identity = identify(summary);
    if (same) {
      const back = !same.plugged;
      Object.assign(same, { device: d, summary, identity, plugged: true });
      if (back) this.say('plugged back', same);
      this.changed();
      return same;
    }
    const entry: UsbEntry = { id: this.next++, key, device: d, summary, identity, plugged: true, since: Date.now(), fastboot: null };
    this.entries = [entry, ...this.entries];
    if (how === 'plugged') this.say('plugged', entry);
    this.changed();
    return entry;
  }

  private unplug(d: WebUsbDevice): void {
    const entry = this.entries.find((x) => x.device === d);
    if (!entry || !entry.plugged) return;
    entry.plugged = false;
    if (entry.fastboot?.state === 'reading') entry.fastboot = { state: 'failed', error: 'The device was unplugged during the read.', at: Date.now() };
    this.say('unplugged', entry);
    this.changed();
  }

  private say(what: string, e: UsbEntry): void {
    this.bus.emit({ source: 'DEVICES', tool: 'usb.plug', type: 'info', severity: 'INFO', message: `${what}: ${e.identity.name} (${e.identity.id})`, origin: 'PHYSICAL', device: e.identity.id });
  }
}

export interface PadEntry {
  index: number;
  id: string;
  identity: PadIdentity;
  mapping: string;
  connected: boolean;
  since: number;
}

/**
 * Controllers, as the browser shows them: none before a button is
 * pressed (the browser's rule), then each one with its name and layout.
 */
export class PadWatch extends Observable {
  pads: PadEntry[] = [];
  private started = false;

  constructor(
    private readonly bus: LabBus,
    private readonly api: () => (() => ReadonlyArray<PadLike | null>) | null = gamepadApi,
  ) {
    super();
  }

  get available(): boolean {
    return this.api() !== null;
  }

  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    window.addEventListener('gamepadconnected', () => this.poll());
    window.addEventListener('gamepaddisconnected', () => this.poll());
    this.poll();
  }

  /** The controllers now, live: what the screen draws each frame. */
  live(): PadLike[] {
    const get = this.api();
    if (!get) return [];
    try {
      return get().filter((p): p is PadLike => !!p && p.connected);
    } catch {
      return [];
    }
  }

  /** Compare with what the browser shows now: a new one, one gone. Cheap: call it each frame. */
  poll(): PadLike[] {
    const now = this.live();
    let changed = false;
    for (const p of now) {
      const known = this.pads.find((x) => x.index === p.index && x.id === p.id);
      if (known && known.connected) continue;
      const who = known?.identity ?? identifyPad(p.id, p.mapping, p.buttons.length);
      if (known) known.connected = true;
      else this.pads = [...this.pads.filter((x) => x.index !== p.index), { index: p.index, id: p.id, identity: who, mapping: p.mapping, connected: true, since: Date.now() }];
      this.bus.emit({ source: 'DEVICES', tool: 'pad', type: 'info', severity: 'INFO', message: `controller: ${who.name} (${who.what}${who.id ? `, ${who.id}` : ''})`, origin: 'PHYSICAL', device: who.id ?? `pad ${p.index}` });
      changed = true;
    }
    for (const x of this.pads) {
      if (!x.connected || now.some((p) => p.index === x.index && p.id === x.id)) continue;
      x.connected = false;
      this.bus.emit({ source: 'DEVICES', tool: 'pad', type: 'info', severity: 'INFO', message: `controller gone: ${x.identity.name}`, origin: 'PHYSICAL', device: x.identity.id ?? `pad ${x.index}` });
      changed = true;
    }
    if (changed) this.changed();
    return now;
  }
}
