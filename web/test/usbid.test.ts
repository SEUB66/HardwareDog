import { describe, expect, it } from 'vitest';
import { deviceCapabilities, deviceInfo, type DeviceFunctions } from '../src/core/device';
import { LabBus } from '../src/core/lab/events';
import { suggest } from '../src/core/lab/rules';
import { usbWays } from '../src/core/labways';
import { sourcesFor } from '../src/core/sources';
import { FASTBOOT_VARS, FastbootError, factsOf, getvar, getvarCommand, parseAll, readFastboot, type BulkLink } from '../src/core/usbid/fastboot';
import { identifyPad, parsePadId, type PadLike } from '../src/core/usbid/gamepad';
import { identify, type UsbSummary } from '../src/core/usbid/identify';
import { PadWatch, UsbWatch } from '../src/core/usbid/watch';
import { UsbStepError, explainUsbError, openFastboot, platformOf, summarize, type WebUsbApi, type WebUsbDevice } from '../src/core/usbid/webusb';

// ---------------------------------------------------------------- fakes

type Iface = [number, number, number, number, string?];

const summary = (vid: number, pid: number, ifaces: Iface[], names: { m?: string; p?: string; s?: string } = {}): UsbSummary => ({
  vendorId: vid,
  productId: pid,
  manufacturer: names.m ?? null,
  product: names.p ?? null,
  serial: names.s ?? null,
  deviceClass: 0,
  deviceSub: 0,
  deviceProto: 0,
  usb: '2.0',
  release: '1.0',
  interfaces: ifaces.map(([number, cls, sub, proto, name]) => ({ number, cls, sub, proto, name: name ?? null })),
});

const enc = new TextEncoder();
const dec = new TextDecoder();

/** A WebUSB device as the browser gives it; its transfers answer as a phone in fastboot would. */
function usbDevice(vid: number, pid: number, ifaces: Iface[], names: { m?: string; p?: string; s?: string } = {}, phone?: { vars: Record<string, string>; all?: string[] | null; claim?: Error; silent?: boolean }) {
  const sent: string[] = [];
  const queue: string[] = [];
  const calls: string[] = [];
  const alt = ([, cls, sub, proto, name]: Iface) => ({
    alternateSetting: 0,
    interfaceClass: cls,
    interfaceSubclass: sub,
    interfaceProtocol: proto,
    interfaceName: name ?? null,
    endpoints: [
      { endpointNumber: 1, direction: 'in' as const, type: 'bulk' as const, packetSize: 512 },
      { endpointNumber: 2, direction: 'out' as const, type: 'bulk' as const, packetSize: 512 },
    ],
  });
  const configuration = { configurationValue: 1, interfaces: ifaces.map((i) => ({ interfaceNumber: i[0], alternate: alt(i), alternates: [alt(i)], claimed: false })) };
  const device: WebUsbDevice = {
    vendorId: vid,
    productId: pid,
    manufacturerName: names.m,
    productName: names.p,
    serialNumber: names.s,
    deviceClass: 0,
    deviceSubclass: 0,
    deviceProtocol: 0,
    usbVersionMajor: 2,
    usbVersionMinor: 1,
    usbVersionSubminor: 0,
    deviceVersionMajor: 1,
    deviceVersionMinor: 0,
    deviceVersionSubminor: 0,
    configuration,
    configurations: [configuration],
    opened: false,
    async open() {
      calls.push('open');
      this.opened = true;
    },
    async close() {
      calls.push('close');
      this.opened = false;
    },
    async selectConfiguration() {},
    async claimInterface(n) {
      calls.push(`claim ${n}`);
      if (phone?.claim) throw phone.claim;
    },
    async releaseInterface(n) {
      calls.push(`release ${n}`);
    },
    async selectAlternateInterface() {},
    async transferOut(_ep, data) {
      const cmd = dec.decode(data);
      sent.push(cmd);
      if (cmd === 'getvar:all') {
        if (phone?.all) queue.push(...phone.all.map((l) => `INFO${l}`), 'OKAY');
        else queue.push('FAILunknown variable');
      } else if (cmd.startsWith('getvar:')) {
        const k = cmd.slice(7);
        queue.push(phone && k in phone.vars ? `OKAY${phone.vars[k]}` : 'FAILGetVar Variable Not found');
      } else queue.push('FAILnot a getvar');
      return { bytesWritten: data.length, status: 'ok' };
    },
    async transferIn() {
      const r = phone?.silent ? undefined : queue.shift();
      if (r === undefined) return new Promise(() => {});
      const bytes = enc.encode(r);
      return { status: 'ok', data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
    },
  };
  return { device, sent, calls };
}

/** navigator.usb: the chooser picks `next` (or is cancelled). */
function usbApi(known: WebUsbDevice[] = []) {
  const target = new EventTarget();
  let next: WebUsbDevice | Error | null = null;
  const api = Object.assign(target, {
    getDevices: async () => known,
    requestDevice: async () => {
      const n = next;
      if (n instanceof Error) throw n;
      if (!n) throw Object.assign(new Error('No device selected.'), { name: 'NotFoundError' });
      return n;
    },
  }) as WebUsbApi;
  return {
    api,
    choose: (d: WebUsbDevice | Error | null) => (next = d),
    plug: (type: 'connect' | 'disconnect', device: WebUsbDevice) => target.dispatchEvent(Object.assign(new Event(type), { device })),
  };
}

const named = (name: string, message = name) => Object.assign(new Error(message), { name });
const MOTO_ALL = ['(bootloader) product: fogona', '(bootloader) serialno: ZY22K4XXXX', '(bootloader) version-bootloader: MBM-3.0-fogona_g-2c3f1e8', '(bootloader) securestate: oem_locked', '(bootloader) partition-type:boot_a: raw'];

// ---------------------------------------------------------------- what a device is

describe('what a USB device is, from what it declares', () => {
  it('a phone in fastboot, whatever its maker: the fastboot interface says it', () => {
    const who = identify(summary(0x22b8, 0x2e81, [[0, 0xff, 0x42, 0x03, 'fastboot']], { m: 'motorola', p: 'fogona' }));
    expect(who.kind).toBe('PHONE_BOOT');
    expect(who.vendor).toBe('Motorola');
    expect(who.fastboot).toBe(0);
    expect(who.what).toMatch(/fastboot/);
    expect(who.basis.join(' ')).toMatch(/FF\/42\/03: Android fastboot/);
    expect(who.basis.join(' ')).toMatch(/vendor 22B8: Motorola/);
    expect(who.next).toMatch(/Read only/i);
    // an unknown maker in fastboot is still a phone in fastboot
    expect(identify(summary(0x1234, 0x0001, [[0, 0xff, 0x42, 0x03]])).kind).toBe('PHONE_BOOT');
  });

  it('an Android phone sharing files, with USB debugging on', () => {
    const who = identify(summary(0x18d1, 0x4ee2, [[0, 0xff, 0xff, 0x00, 'MTP'], [1, 0xff, 0x42, 0x01, 'ADB Interface']], { m: 'Google', p: 'Pixel 8' }));
    expect(who.kind).toBe('PHONE');
    expect(who.name).toBe('Google Pixel 8');
    expect(who.what).toContain('sharing files (MTP)');
    expect(who.what).toContain('USB debugging on');
    expect(who.fastboot).toBeNull();
  });

  it('a phone maker’s device that shows only vendor functions: probably a phone, said as such', () => {
    const who = identify(summary(0x04e8, 0x6860, [[0, 0xff, 0xff, 0x00]], { m: 'SAMSUNG', p: 'SAMSUNG_Android' }));
    expect(who.kind).toBe('PHONE');
    expect(who.what).toMatch(/probably a phone or a tablet/);
  });

  it('MTP alone is not a phone: an e-reader shares files too', () => {
    const kindle = identify(summary(0x1949, 0x9981, [[0, 0x06, 0x01, 0x01, 'MTP']], { m: 'Amazon', p: 'Kindle' }));
    expect(kindle.kind).not.toBe('PHONE');
    expect(identify(summary(0x1949, 0x9981, [[0, 0xff, 0xff, 0x00, 'MTP']], { m: 'Amazon' })).what).toMatch(/sharing files over MTP/);
    expect(identify(summary(0xabcd, 0x0001, [[0, 0xff, 0, 0]], { m: '  ' })).vendor).toBeNull();
  });

  it('boot modes by id: Samsung Download, Qualcomm EDL, MediaTek, Apple recovery', () => {
    expect(identify(summary(0x04e8, 0x685d, [[0, 0x02, 0x02, 0x01]])).what).toMatch(/Download mode/);
    expect(identify(summary(0x05c6, 0x9008, [[0, 0xff, 0xff, 0xff]])).what).toMatch(/EDL/);
    expect(identify(summary(0x0e8d, 0x2000, [[0, 0x02, 0x02, 0x01]])).kind).toBe('PHONE_BOOT');
    expect(identify(summary(0x05ac, 0x1281, [])).what).toMatch(/Recovery/);
    const iphone = identify(summary(0x05ac, 0x12a8, [[0, 0x06, 0x01, 0x01], [1, 0xff, 0xfe, 0x02]], { m: 'Apple Inc.', p: 'iPhone' }));
    expect(iphone.kind).toBe('PHONE');
    expect(iphone.what).toBe('iPhone or iPad');
  });

  it('controllers by id, even with their audio and input functions', () => {
    const ds = identify(summary(0x054c, 0x0ce6, [[0, 0x01, 0x01, 0x00], [1, 0x01, 0x02, 0x00], [3, 0x03, 0x00, 0x00]], { m: 'Sony Interactive Entertainment', p: 'DualSense Wireless Controller' }));
    expect(ds.kind).toBe('CONTROLLER');
    expect(ds.what).toBe('Sony DualSense (PS5 controller)');
    expect(ds.vendor).toBe('Sony');
    expect(identify(summary(0x045e, 0x0b12, [[0, 0xff, 0x47, 0xd0]])).kind).toBe('CONTROLLER');
    expect(identify(summary(0x057e, 0x2009, [[0, 0x03, 0, 0]])).what).toMatch(/Switch Pro/);
  });

  it('a Flipper Zero by its name, though it shares STMicroelectronics’ serial id', () => {
    const flipper = identify(summary(0x0483, 0x5740, [[0, 0x02, 0x02, 0x01], [1, 0x0a, 0, 0]], { m: 'Flipper Devices Inc.', p: 'Flipper Wo7ak' }));
    expect(flipper.kind).toBe('FLIPPER');
    expect(identify(summary(0x0483, 0x5740, [[0, 0x02, 0x02, 0x01]], { m: 'STMicroelectronics' })).kind).toBe('SERIAL');
  });

  it('boards, adapters and the rest by their functions', () => {
    expect(identify(summary(0x303a, 0x1001, [[0, 0x02, 0x02, 0x00]])).kind).toBe('BOARD');
    expect(identify(summary(0x1a86, 0x7523, [[0, 0xff, 0x01, 0x02]])).what).toMatch(/USB-serial adapter/);
    expect(identify(summary(0x0781, 0x5581, [[0, 0x08, 0x06, 0x50]])).kind).toBe('STORAGE');
    expect(identify(summary(0x046d, 0xc31c, [[0, 0x03, 0x01, 0x01], [1, 0x03, 0x00, 0x00]])).what).toBe('keyboard');
    expect(identify(summary(0x0bda, 0x8771, [[0, 0xe0, 0x01, 0x01]])).kind).toBe('BLUETOOTH');
    expect(identify(summary(0x046d, 0x085b, [[0, 0x0e, 0x01, 0x00], [2, 0x01, 0x01, 0x00]])).kind).toBe('CAMERA');
    const unknown = identify(summary(0xabcd, 0x0001, []));
    expect(unknown.kind).toBe('OTHER');
    expect(unknown.id).toBe('ABCD:0001');
    expect(unknown.vendor).toBeNull();
    expect(unknown.basis.join(' ')).toMatch(/not in Hardware Dog’s list/);
  });
});

// ---------------------------------------------------------------- fastboot

/** A phone on a link: answers getvar, records every command it receives. */
function link(vars: Record<string, string>, all: string[] | null = null): BulkLink & { sent: string[] } {
  const sent: string[] = [];
  const queue: string[] = [];
  return {
    sent,
    async send(data) {
      const cmd = dec.decode(data);
      sent.push(cmd);
      if (cmd === 'getvar:all') queue.push(...(all ? [...all.map((l) => `INFO${l}`), 'OKAY'] : ['FAILunknown']));
      else queue.push(cmd.slice(7) in vars ? `OKAY${vars[cmd.slice(7)]}` : 'FAILGetVar Variable Not found');
    },
    async receive() {
      return enc.encode(queue.shift() ?? 'FAILnothing');
    },
  };
}

describe('fastboot, read only', () => {
  it('builds getvar commands for its fixed list only', () => {
    expect(dec.decode(getvarCommand('product'))).toBe('getvar:product');
    expect(dec.decode(getvarCommand('all'))).toBe('getvar:all');
    for (const bad of ['flash:boot', 'erase:userdata', 'reboot', 'oem unlock', 'unknown-var', 'product\0flash']) expect(() => getvarCommand(bad)).toThrow(FastbootError);
  });

  it('reads INFO lines, then OKAY; FAIL is an answer; DATA stops the link', async () => {
    const ok = await getvar(link({ product: 'fogona' }), 'product');
    expect(ok).toEqual({ ok: true, value: 'fogona', info: [] });
    const fail = await getvar(link({}), 'unlocked');
    expect(fail.ok).toBe(false);
    const data: BulkLink = { send: async () => {}, receive: async () => enc.encode('DATA00001000') };
    await expect(getvar(data, 'product')).rejects.toThrow(/download/);
    const junk: BulkLink = { send: async () => {}, receive: async () => enc.encode('HELLO') };
    await expect(getvar(junk, 'product')).rejects.toThrow(/unexpected/);
  });

  it('reads everything with getvar:all, then asks only what it did not give; sends nothing but getvar', async () => {
    const phone = link({ unlocked: 'no', 'current-slot': 'a' }, MOTO_ALL);
    const r = await readFastboot(phone);
    expect(phone.sent.every((c) => c.startsWith('getvar:'))).toBe(true);
    expect(phone.sent[0]).toBe('getvar:all');
    expect(phone.sent).not.toContain('getvar:product'); // given by getvar:all
    expect(phone.sent).toContain('getvar:unlocked');
    expect(r.facts.product).toBe('fogona');
    expect(r.facts.serial).toBe('ZY22K4XXXX');
    expect(r.facts.locked).toBe(true);
    expect(r.facts.slot).toBe('a');
    expect(r.vars).toContainEqual(['partition-type:boot_a', 'raw']);
    expect(r.refused.map(([k]) => k)).toContain('variant');
  });

  it('without getvar:all, the fixed list one by one', async () => {
    const phone = link({ product: 'akita', serialno: '3A1', unlocked: 'yes', secure: 'yes' });
    const r = await readFastboot(phone);
    expect(phone.sent.slice(1)).toEqual(FASTBOOT_VARS.map((v) => `getvar:${v}`));
    expect(r.facts.product).toBe('akita');
    expect(r.facts.locked).toBe(false);
    expect(r.facts.lockWords).toBe('unlocked: yes');
  });

  it('the lock state, in whichever words the phone uses', () => {
    expect(factsOf([['securestate', 'oem_locked']]).locked).toBe(true);
    expect(factsOf([['securestate', 'flashing_unlocked']]).locked).toBe(false);
    expect(factsOf([['secure', 'no']]).locked).toBe(false);
    expect(factsOf([]).locked).toBeNull();
    expect(parseAll(['(bootloader) a: 1', 'no pair here', 'b: two words'])).toEqual([
      ['a', '1'],
      ['b', 'two words'],
    ]);
  });
});

// ---------------------------------------------------------------- WebUSB

describe('WebUSB', () => {
  it('summarizes what a device declares, without opening it', () => {
    const { device, calls } = usbDevice(0x22b8, 0x2e81, [[0, 0xff, 0x42, 0x03, 'fastboot']], { m: 'motorola', p: 'fogona', s: 'ZY22' });
    const s = summarize(device);
    expect(s).toMatchObject({ vendorId: 0x22b8, productId: 0x2e81, manufacturer: 'motorola', product: 'fogona', serial: 'ZY22', usb: '2.1' });
    expect(s.interfaces).toEqual([{ number: 0, cls: 0xff, sub: 0x42, proto: 0x03, name: 'fastboot' }]);
    expect(calls).toEqual([]);
  });

  it('opens a fastboot link, reads, closes; a silent phone times out', async () => {
    const phone = usbDevice(0x18d1, 0x4ee0, [[0, 0xff, 0x42, 0x03]], {}, { vars: { product: 'husky' } });
    const l = await openFastboot(phone.device, 0, 200);
    expect((await getvar(l, 'product')).ok).toBe(true);
    await l.close();
    expect(phone.calls).toEqual(['open', 'claim 0', 'release 0', 'close']);
    const silent = usbDevice(0x18d1, 0x4ee0, [[0, 0xff, 0x42, 0x03]], {}, { vars: {}, silent: true });
    const s = await openFastboot(silent.device, 0, 30);
    await expect(getvar(s, 'product')).rejects.toMatchObject({ kind: 'timeout' });
    await s.close();
  });

  it('says why the browser refused, and what to do, for each system', () => {
    expect(explainUsbError(named('NotFoundError'), 'windows', 'pick')).toBe('Nothing picked.');
    expect(explainUsbError(new UsbStepError('claim', named('NetworkError', 'Unable to claim interface.')), 'windows')).toMatch(/WinUSB/);
    expect(explainUsbError(new UsbStepError('claim', named('NetworkError')), 'mac')).toMatch(/close adb, fastboot/);
    expect(explainUsbError(new UsbStepError('open', named('SecurityError', 'Access denied.')), 'linux')).toMatch(/udev/);
    // The host's header, not the device: never sent to a driver or a udev rule.
    const policy = explainUsbError(named('SecurityError', 'Failed to execute \'requestDevice\' on \'USB\': Access to the feature "usb" is disallowed by permissions policy.'), 'windows', 'pick');
    expect(policy).toMatch(/Permissions-Policy/);
    expect(policy).not.toMatch(/driver|udev/);
    expect(explainUsbError(new FastbootError('no answer', 'timeout'), 'linux')).toMatch(/stopped answering/);
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131')).toBe('windows');
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; moto g) Chrome/131 Mobile')).toBe('android');
    expect(platformOf('Mozilla/5.0 (X11; Linux x86_64) Chrome/131')).toBe('linux');
  });
});

// ---------------------------------------------------------------- the list

describe('what is plugged in, followed', () => {
  it('a pick identifies the device and says it on the bus; a cancel says nothing failed', async () => {
    const bus = new LabBus();
    const fake = usbApi();
    const usb = new UsbWatch(bus, () => fake.api, 'Windows');
    const moto = usbDevice(0x22b8, 0x2e81, [[0, 0xff, 0x42, 0x03]], { m: 'motorola', p: 'fogona' });
    fake.choose(moto.device);
    const e = await usb.pick();
    expect(e?.identity.kind).toBe('PHONE_BOOT');
    expect(usb.entries).toHaveLength(1);
    const evs = bus.recent((x) => x.source === 'DEVICES');
    expect(evs[0]).toMatchObject({ type: 'op.start', params: { kind: 'connect' } });
    expect(evs[1]).toMatchObject({ type: 'op.end', severity: 'PASS', device: '22B8:2E81' });
    fake.choose(null);
    expect(await usb.pick()).toBeNull();
    expect(usb.error).toBeNull();
    expect(bus.recent((x) => x.source === 'DEVICES').at(-1)).toMatchObject({ severity: 'INFO', code: 'CANCELLED' });
  });

  it('follows unplugs and plugs, and reads a phone in fastboot (getvar only)', async () => {
    const bus = new LabBus();
    const fake = usbApi();
    const usb = new UsbWatch(bus, () => fake.api, 'Linux');
    const moto = usbDevice(0x22b8, 0x2e81, [[0, 0xff, 0x42, 0x03]], { m: 'motorola', p: 'fogona', s: 'ZY22' }, { vars: { unlocked: 'no' }, all: MOTO_ALL });
    fake.choose(moto.device);
    const e = (await usb.pick())!;
    await usb.readFastboot(e);
    expect(e.fastboot?.state).toBe('done');
    expect(e.fastboot?.report?.facts.product).toBe('fogona');
    expect(moto.sent.every((c) => c.startsWith('getvar:'))).toBe(true);
    expect(moto.calls.at(-1)).toBe('close');
    fake.plug('disconnect', moto.device);
    expect(e.plugged).toBe(false);
    fake.plug('connect', moto.device);
    expect(e.plugged).toBe(true);
    expect(usb.entries).toHaveLength(1);
    const plugs = bus.recent((x) => x.tool === 'usb.plug').map((x) => x.message);
    expect(plugs).toEqual(['unplugged: motorola fogona (22B8:2E81)', 'plugged back: motorola fogona (22B8:2E81)']);
  });

  it('a refused fastboot read says what to do; the companion says it in those words', async () => {
    const bus = new LabBus();
    const fake = usbApi();
    const usb = new UsbWatch(bus, () => fake.api, 'Windows');
    const held = usbDevice(0x22b8, 0x2e81, [[0, 0xff, 0x42, 0x03]], {}, { vars: {}, claim: named('NetworkError', 'Unable to claim interface.') });
    fake.choose(held.device);
    const e = (await usb.pick())!;
    await usb.readFastboot(e);
    expect(e.fastboot?.state).toBe('failed');
    expect(e.fastboot?.error).toMatch(/WinUSB/);
    const end = bus.recent((x) => x.tool === 'usb.fastboot' && x.type === 'op.end').at(-1)!;
    expect(end).toMatchObject({ severity: 'FAIL', code: 'NetworkError' });
    const said = suggest(end, 'en')!;
    expect(said.text).toMatch(/^Failed: Another program holds it/);
    expect(said.text).not.toMatch(/Bluetooth|GATT/i);
  });

  it('controllers appear after a button press, and leave', () => {
    const bus = new LabBus();
    let now: PadLike[] = [];
    const pads = new PadWatch(bus, () => () => now);
    expect(pads.poll()).toEqual([]);
    const ds: PadLike = { index: 0, id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', connected: true, mapping: 'standard', timestamp: 1, buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    now = [ds];
    pads.poll();
    expect(pads.pads[0]!.identity.what).toBe('Sony DualSense (PS5 controller)');
    pads.poll(); // same controller: said once
    now = [];
    pads.poll();
    expect(pads.pads[0]!.connected).toBe(false);
    expect(bus.recent((x) => x.tool === 'pad').map((x) => x.message)).toEqual(['controller: DualSense Wireless Controller (Sony DualSense (PS5 controller), 054C:0CE6)', 'controller gone: DualSense Wireless Controller']);
  });
});

describe('controllers, as each browser names them', () => {
  it('parses Chrome’s, Firefox’s and XInput’s ids', () => {
    expect(parsePadId('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toEqual({ name: 'DualSense Wireless Controller', vendor: 0x054c, product: 0x0ce6 });
    expect(parsePadId('054c-0ce6-DualSense Wireless Controller')).toEqual({ name: 'DualSense Wireless Controller', vendor: 0x054c, product: 0x0ce6 });
    expect(parsePadId('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toEqual({ name: 'Xbox 360 Controller', vendor: null, product: null });
  });

  it('names the buttons in the controller’s own words', () => {
    const ds = identifyPad('054c-0ce6-DualSense Wireless Controller', 'standard', 18);
    expect(ds.buttons.slice(0, 4)).toEqual(['CROSS', 'CIRCLE', 'SQUARE', 'TRIANGLE']);
    expect(ds.buttons[8]).toBe('CREATE');
    expect(identifyPad('054c-09cc-Wireless Controller', 'standard', 18).buttons[8]).toBe('SHARE');
    // "Xbox Wireless Controller" holds Sony's "Wireless Controller": the name says Xbox
    const xbox = identifyPad('Xbox Wireless Controller (STANDARD GAMEPAD)', 'standard', 17);
    expect(xbox.family).toBe('xbox');
    expect(xbox.buttons.slice(0, 2)).toEqual(['A', 'B']);
    expect(identifyPad('057e-2009-Pro Controller', 'standard', 18).buttons.slice(0, 2)).toEqual(['B', 'A']);
    // not mapped by the browser: buttons by number
    expect(identifyPad('Some Pad', '', 3).buttons).toEqual(['B0', 'B1', 'B2']);
  });
});

// ---------------------------------------------------------------- verdicts

const fns = (o: Partial<DeviceFunctions> = {}): DeviceFunctions => ({ usb: true, gamepad: true, serial: true, bluetooth: true, bluetoothScan: false, camera: true, serviceWorker: true, indexedDb: true, persisted: null, installPrompt: false, documentPip: false, dogd: 'absent', dogdHere: null, ...o });
const nav = (ua: string) => ({ userAgent: ua, maxTouchPoints: 0 }) as unknown as Navigator;
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

describe('THIS DEVICE: USB and controllers', () => {
  it('USB in Chrome on a computer; not on an iPhone; controllers everywhere, on a secure page', () => {
    const win = Object.fromEntries(deviceCapabilities(deviceInfo(nav(WIN)), fns()).map((c) => [c.id, c]));
    expect(win['usb']!.state).toBe('YES');
    expect(win['gamepad']!.state).toBe('YES');
    const ios = Object.fromEntries(deviceCapabilities(deviceInfo(nav(IPHONE)), fns({ usb: false })).map((c) => [c.id, c]));
    expect(ios['usb']).toMatchObject({ state: 'NO', detail: expect.stringMatching(/iPhone/) });
    expect(ios['gamepad']!.state).toBe('YES');
    const lan = Object.fromEntries(deviceCapabilities(deviceInfo(nav(WIN), false, false), fns()).map((c) => [c.id, c]));
    expect(lan['usb']!.state).toBe('NO');
    expect(lan['gamepad']).toMatchObject({ state: 'NO', detail: expect.stringMatching(/https/) });
  });

  it('dogd absent: the download for this system, and what to do with it', () => {
    const win = deviceCapabilities(deviceInfo(nav(WIN)), fns()).find((c) => c.id === 'dogd')!;
    expect(win.state).toBe('NO');
    expect(win.instead).toMatch(/double-click/);
    expect(win.instead).not.toMatch(/no download|build it|Linux/);
    const linux = deviceCapabilities(deviceInfo(nav(LINUX)), fns()).find((c) => c.id === 'dogd')!;
    expect(linux.instead).toMatch(/hardwaredog\.org\/install/);
  });

  it('the Devices Lab’s ways: dogd lists USB on Windows and Linux alike', () => {
    const dogdUp = (ua: string) => deviceCapabilities(deviceInfo(nav(ua)), fns({ dogd: 'running' }));
    for (const ua of [WIN, LINUX]) {
      expect(usbWays(dogdUp(ua), deviceInfo(nav(ua))).map((w) => [w.id, w.state])).toEqual([
        ['browser', 'YES'],
        ['dogd', 'YES'],
      ]);
    }
    // Not running on Windows: how to get it, never "Linux only".
    const absent = usbWays(deviceCapabilities(deviceInfo(nav(WIN)), fns()), deviceInfo(nav(WIN))).find((w) => w.id === 'dogd')!;
    expect(absent.state).toBe('NO');
    expect(absent.instead).toMatch(/double-click/);
    const noUsb = usbWays(deviceCapabilities(deviceInfo(nav(IPHONE)), fns({ usb: false })), deviceInfo(nav(IPHONE)));
    expect(noUsb.find((w) => w.id === 'browser')!.state).toBe('NO');
  });

  it('the USB screen’s guide offers this browser', () => {
    const rows = sourcesFor('USB', deviceCapabilities(deviceInfo(nav(WIN)), fns()));
    expect(rows.find((r) => r.id === 'browser')).toMatchObject({ source: 'THIS BROWSER', state: 'YES' });
    expect(rows[0]!.state).toBe('YES');
  });
});
