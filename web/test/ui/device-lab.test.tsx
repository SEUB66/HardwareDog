// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { createLab } from '../../src/core/lab/context';
import type { PadLike } from '../../src/core/usbid/gamepad';
import type { WebUsbApi, WebUsbDevice } from '../../src/core/usbid/webusb';
import { DeviceLab, type DeviceTool } from '../../src/ui/lab/DeviceLab';
import { TvPlacement } from '../../src/ui/lab/TvHost';
import { button, mount, unmountAll, wait } from './dom';

const enc = new TextEncoder();
const dec = new TextDecoder();

/** A Motorola in fastboot, on the browser's USB: it answers getvar, records every command. */
function motoInFastboot() {
  const sent: string[] = [];
  const queue: string[] = [];
  const alt = { alternateSetting: 0, interfaceClass: 0xff, interfaceSubclass: 0x42, interfaceProtocol: 0x03, interfaceName: 'fastboot', endpoints: [{ endpointNumber: 1, direction: 'in' as const, type: 'bulk' as const, packetSize: 512 }, { endpointNumber: 1, direction: 'out' as const, type: 'bulk' as const, packetSize: 512 }] };
  const configuration = { configurationValue: 1, interfaces: [{ interfaceNumber: 0, alternate: alt, alternates: [alt], claimed: false }] };
  const vars: Record<string, string> = { product: 'fogona', serialno: 'ZY22K4XXXX', securestate: 'oem_locked', 'version-bootloader': 'MBM-3.0' };
  const device: WebUsbDevice = {
    vendorId: 0x22b8,
    productId: 0x2e81,
    manufacturerName: 'motorola',
    productName: 'fogona',
    serialNumber: 'ZY22K4XXXX',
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
    open: async () => {},
    close: async () => {},
    selectConfiguration: async () => {},
    claimInterface: async () => {},
    releaseInterface: async () => {},
    selectAlternateInterface: async () => {},
    transferOut: async (_ep, data) => {
      const cmd = dec.decode(data);
      sent.push(cmd);
      queue.push(cmd === 'getvar:all' ? 'FAILunknown' : cmd.slice(7) in vars ? `OKAY${vars[cmd.slice(7)]}` : 'FAILnot found');
      return { bytesWritten: data.length, status: 'ok' };
    },
    transferIn: async () => {
      const b = enc.encode(queue.shift() ?? 'FAILempty');
      return { status: 'ok', data: new DataView(b.buffer, b.byteOffset, b.byteLength) };
    },
  };
  return { device, sent };
}

function setUsb(device: WebUsbDevice | null) {
  const api = Object.assign(new EventTarget(), { getDevices: async () => [], requestDevice: async () => device ?? Promise.reject(Object.assign(new Error('none'), { name: 'NotFoundError' })) }) as WebUsbApi;
  Object.defineProperty(navigator, 'usb', { value: api, configurable: true });
}

function setPads(pads: PadLike[]) {
  Object.defineProperty(navigator, 'getGamepads', { value: () => pads, configurable: true });
}

afterEach(() => {
  unmountAll();
  delete (navigator as { usb?: unknown }).usb;
});

async function lab() {
  globalThis.fetch = async () => {
    throw new TypeError('no dogd in this test');
  };
  return createLab('test', () => true);
}

const until = async (ok: () => boolean) => {
  for (let n = 0; n < 60 && !ok(); n++) await wait(25);
};

describe('the Devices Lab', () => {
  it('picks a phone, says what it is and how we know, reads fastboot with getvar only', async () => {
    const moto = motoInFastboot();
    setUsb(moto.device);
    const l = await lab();
    let tool: DeviceTool = 'USB';
    const root = mount(<DeviceLab lab={l} placement={new TvPlacement()} reducedMotion={true} tool={tool} onTool={(t) => (tool = t)} onGo={() => {}} />);
    await wait(30);
    const pick = button(root, 'PICK A USB DEVICE')!;
    expect(pick.className).toContain('primary');
    expect(root.textContent).toContain('THIS BROWSER');
    pick.click();
    await until(() => !!root.querySelector('.usb-card'));
    const card = root.querySelector('.usb-card')!;
    expect(card.textContent).toContain('PHONE · BOOT MODE');
    expect(card.textContent).toContain('Android phone or tablet in fastboot');
    expect(card.textContent).toContain('Motorola');
    expect(card.textContent).toContain('HOW WE KNOW');
    button(card, 'READ FASTBOOT INFO')!.click();
    await until(() => !!root.querySelector('.fastboot'));
    const fb = root.querySelector('.fastboot')!;
    expect(fb.textContent).toContain('fogona');
    expect(fb.textContent).toContain('LOCKED');
    expect(fb.textContent).toContain('securestate: oem_locked');
    expect(moto.sent.length).toBeGreaterThan(1);
    expect(moto.sent.every((c) => c.startsWith('getvar:'))).toBe(true);
    // the log has it, under the lab's own source
    expect(l.bus.recent((e) => e.source === 'DEVICES' && e.type === 'op.end').map((e) => e.tool)).toEqual(['usb.identify', 'usb.fastboot']);
  });

  it('controllers: waits for a button, then shows the PS5 controller live', async () => {
    setUsb(null);
    const pads: PadLike[] = [];
    setPads(pads);
    const l = await lab();
    const root = mount(<DeviceLab lab={l} placement={new TvPlacement()} reducedMotion={true} tool="CONTROLLERS" onTool={() => {}} onGo={() => {}} />);
    await wait(40);
    expect(root.textContent).toContain('PRESS ANY BUTTON ON THE CONTROLLER');
    const buttons = Array.from({ length: 18 }, (_, i) => ({ pressed: i === 0, value: i === 0 ? 1 : 0 }));
    pads.push({ index: 0, id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', connected: true, mapping: 'standard', timestamp: 1, buttons, axes: [0.5, 0, 0, 0] });
    await until(() => (root.textContent ?? '').includes('Sony DualSense'));
    expect(root.textContent).toContain('Sony DualSense (PS5 controller)');
    expect(root.textContent).toContain('054C:0CE6');
    const cross = [...root.querySelectorAll('.pad-btn')].find((b) => b.textContent === 'CROSS')!;
    expect(cross.className).toContain('on');
    expect(root.textContent).not.toContain('PRESS ANY BUTTON');
    expect(button(root, 'TEST RUMBLE')!.disabled).toBe(true); // this fake has no vibrationActuator
  });

  it('no WebUSB here: says where it works, and that controllers work here', async () => {
    setPads([]);
    const l = await lab();
    const root = mount(<DeviceLab lab={l} placement={new TvPlacement()} reducedMotion={true} tool="USB" onTool={() => {}} onGo={() => {}} />);
    await wait(30);
    expect(button(root, 'PICK A USB DEVICE')!.disabled).toBe(true);
    expect(root.textContent).toContain('Controllers work here');
  });
});
