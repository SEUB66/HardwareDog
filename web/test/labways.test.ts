import { describe, expect, it } from 'vitest';
import type { Capability } from '../src/core/ble/capabilities';
import type { DeviceCapability, Support } from '../src/core/device';
import { bleWays, byHere, cameraWays, flipperWays, type CameraNow } from '../src/core/labways';

const device = (o: Partial<Record<DeviceCapability['id'], Support>>): DeviceCapability[] =>
  (Object.entries(o) as [DeviceCapability['id'], Support][]).map(([id, state]) => ({
    id,
    tool: id.toUpperCase(),
    state,
    detail: `${id} ${state.toLowerCase()} here`,
    ...(state === 'YES' ? {} : { instead: `instead of ${id}` }),
  }));

const live = (web: Capability['state'], gatt: Capability['state'], dogd: Capability['state']): Capability[] => [
  { transport: 'WEB BLUETOOTH', feature: 'gatt', state: gatt, detail: `gatt ${gatt}` },
  { transport: 'WEB BLUETOOTH', feature: 'scan', state: web, detail: `scan ${web}` },
  { transport: 'DOGD', feature: 'scan', state: dogd, detail: dogd === 'AVAILABLE' ? 'adapter hci0' : `dogd ${dogd}` },
];

const at = <T extends { id: string; state: Support }>(rows: T[]) => rows.map((r) => [r.id, r.state]);

describe('how each Lab starts here', () => {
  it('puts what works here first, and keeps the order between equals', () => {
    const rows = byHere([
      { id: 'a', state: 'NO' as Support },
      { id: 'b', state: 'YES' as Support },
      { id: 'c', state: 'PARTIAL' as Support },
      { id: 'd', state: 'YES' as Support },
    ]);
    expect(rows.map((r) => r.id)).toEqual(['b', 'd', 'c', 'a']);
  });

  it('Bluetooth: the live check decides, THIS DEVICE says why and what instead', () => {
    // Linux with dogd: dogd scans, the browser has neither scan nor GATT
    const linux = bleWays(live('UNSUPPORTED', 'UNSUPPORTED', 'AVAILABLE'), device({ bluetooth: 'NO', dogd: 'YES' }));
    expect(at(linux)).toEqual([
      ['dogd', 'YES'],
      ['demo', 'YES'],
      ['browser', 'NO'],
    ]);
    expect(linux.find((w) => w.id === 'browser')).toMatchObject({ why: 'bluetooth no here', instead: 'instead of bluetooth' });
    expect(linux[0]!.why).toMatch(/hci0/);

    // Chrome on Windows: GATT on one picked device, no scan without a flag
    const windows = bleWays(live('UNSUPPORTED', 'AVAILABLE', 'UNKNOWN'), device({ bluetooth: 'PARTIAL', dogd: 'NO' }));
    expect(windows.find((w) => w.id === 'browser')).toMatchObject({ state: 'PARTIAL', gattOnly: true });
    expect(windows.find((w) => w.id === 'dogd')).toMatchObject({ state: 'NO', why: 'dogd no here', instead: 'instead of dogd' });

    // an adapter turned off: it exists, so PARTLY, and how to fix it
    const off = bleWays(live('NO_ADAPTER', 'NO_ADAPTER', 'NO_ADAPTER'), device({ bluetooth: 'YES', dogd: 'YES' }));
    expect(off.filter((w) => w.id !== 'demo').every((w) => w.state === 'PARTIAL' && /CHECK AGAIN/.test(w.instead ?? ''))).toBe(true);
    expect(off[0]!.id).toBe('demo');
  });

  it('Bluetooth: while the live check runs, nothing is claimed', () => {
    const rows = bleWays(null, device({ bluetooth: 'YES', dogd: 'YES' }));
    expect(at(rows)).toEqual([
      ['demo', 'YES'],
      ['browser', 'CHECKING'],
      ['dogd', 'CHECKING'],
    ]);
    // a phone: dogd is on the computer, known before any check
    const phone = bleWays(null, device({ bluetooth: 'NO', dogd: 'PARTIAL' }));
    expect(phone.find((w) => w.id === 'dogd')).toMatchObject({ state: 'PARTIAL', instead: 'instead of dogd' });
  });

  it('Bluetooth: dogd not reached on a phone says why (THIS DEVICE), not "unknown"', () => {
    const rows = bleWays(live('UNSUPPORTED', 'UNSUPPORTED', 'UNKNOWN'), device({ bluetooth: 'NO', dogd: 'PARTIAL' }));
    expect(rows.find((w) => w.id === 'dogd')).toMatchObject({ state: 'PARTIAL', why: 'dogd partial here' });
  });

  it('Bluetooth on an iPhone: the app to get (Safari), the device to pick (Bluefy), never a Chrome flag', () => {
    const bluefy = 'https://apps.apple.com/app/id1492822055';
    // Safari: no Web Bluetooth; THIS DEVICE names the app, and its link reaches the row
    const safari = device({ bluetooth: 'NO', dogd: 'PARTIAL' }).map((c) => (c.id === 'bluetooth' ? { ...c, link: { label: 'BLUEFY · APP STORE', url: bluefy } } : c));
    const s = bleWays(live('UNSUPPORTED', 'UNSUPPORTED', 'UNKNOWN'), safari).find((w) => w.id === 'browser')!;
    expect(s).toMatchObject({ state: 'NO', link: { url: bluefy } });
    // Bluefy: GATT without a scan, said in THIS DEVICE's words (no flag to turn on there)
    const inBluefy = device({ bluetooth: 'PARTIAL', dogd: 'PARTIAL' }).map((c) => (c.id === 'bluetooth' ? { ...c, detail: 'GATT on one device picked in the browser’s list of nearby devices' } : c));
    const b = bleWays(live('UNSUPPORTED', 'UNKNOWN', 'UNKNOWN'), inBluefy).find((w) => w.id === 'browser')!;
    expect(b).toMatchObject({ state: 'PARTIAL', gattOnly: true, why: 'GATT on one device picked in the browser’s list of nearby devices' });
    expect(b.why).not.toMatch(/chrome:\/\/flags/);
    expect(b.link).toBeUndefined();
  });

  it('Flipper: USB where Web Serial is, the demo everywhere', () => {
    expect(at(flipperWays(device({ serial: 'YES' })))).toEqual([
      ['usb', 'YES'],
      ['demo', 'YES'],
    ]);
    const phone = flipperWays(device({ serial: 'NO' }));
    expect(at(phone)).toEqual([
      ['demo', 'YES'],
      ['usb', 'NO'],
    ]);
    expect(phone[1]).toMatchObject({ why: 'serial no here', instead: 'instead of serial' });
  });

  describe('Camera Sniffer', () => {
    const now = (o: Partial<CameraNow> = {}): CameraNow => ({
      netAvailable: null,
      netDetail: '',
      netError: null,
      networks: 0,
      netDemo: false,
      bleScanning: false,
      bleObserved: 0,
      signatures: 'sig 1',
      usb: null,
      catalog: { families: 16, version: 'v1' },
      ...o,
    });

    it('without dogd: the camera and the catalog work, the rest says why', () => {
      const rows = cameraWays(now(), device({ dogd: 'NO', bluetooth: 'NO', camera: 'YES' }));
      expect(at(rows)).toEqual([
        ['camera', 'YES'],
        ['catalog', 'YES'],
        ['network', 'NO'],
        ['bluetooth', 'NO'],
        ['usb', 'NO'],
      ]);
      expect(rows.find((w) => w.id === 'network')).toMatchObject({ why: 'dogd no here', instead: 'instead of dogd' });
    });

    it('with dogd: networks listed, USB on demand, Bluetooth through dogd', () => {
      const rows = cameraWays(now({ netAvailable: true, networks: 2, bleObserved: 3 }), device({ dogd: 'YES', bluetooth: 'NO', camera: 'PARTIAL' }));
      expect(rows.find((w) => w.id === 'network')).toMatchObject({ state: 'YES', why: '2 network(s) listed' });
      expect(rows.find((w) => w.id === 'usb')).toMatchObject({ state: 'YES' });
      expect(rows.find((w) => w.id === 'bluetooth')).toMatchObject({ state: 'YES', why: 'dogd scans for this page · 3 device(s) observed in Bluetooth Lab' });
      expect(rows.find((w) => w.id === 'camera')).toMatchObject({ state: 'PARTIAL', instead: 'instead of camera' });
    });

    it('dogd answers THIS DEVICE but failed here: the failure, not "checking"', () => {
      const rows = cameraWays(now({ netError: 'connection refused', usb: { supported: false, devices: 0, error: 'timed out' } }), device({ dogd: 'YES' }));
      expect(rows.find((w) => w.id === 'network')).toMatchObject({ state: 'NO', why: 'connection refused' });
      expect(rows.find((w) => w.id === 'usb')).toMatchObject({ state: 'NO', why: 'timed out' });
      // not asked yet: asking, never YES
      expect(cameraWays(now(), device({ dogd: 'YES' })).find((w) => w.id === 'network')!.state).toBe('CHECKING');
    });

    it('dogd answered it does not do it on its system: NO, with its words', () => {
      const rows = cameraWays(now({ netAvailable: false, netDetail: 'not on macOS yet', usb: { supported: false, devices: 0, error: null } }), device({ dogd: 'YES' }));
      expect(rows.find((w) => w.id === 'network')).toMatchObject({ state: 'NO', why: 'not on macOS yet' });
      expect(rows.find((w) => w.id === 'usb')!.state).toBe('NO');
    });
  });
});
