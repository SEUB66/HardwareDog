import type { DeviceCapability, Support } from './device';
import { byHere } from './labways';

/**
 * WHERE A SCREEN'S DATA COMES FROM
 *
 * An instrument screen with nothing connected has nothing to show. Instead of
 * empty fields, it says which sources fill it, whether each works on this
 * device (THIS DEVICE's own verdicts, web/src/core/device.ts), what each one
 * shows there, and what to do instead: the same table, the same words.
 */
export type GuideScreen = 'TRACE' | 'POWER' | 'USB' | 'SERIAL' | 'BUS' | 'NET';
export type SourceId = 'browser' | 'console' | 'probe' | 'dogd' | 'demo';

export interface SourceRow {
  id: SourceId;
  source: string;
  /** What this source shows on this screen. */
  gives: string;
  state: Support;
  why: string;
  instead?: string;
}

const NAME: Record<SourceId, string> = {
  browser: 'THIS BROWSER',
  console: 'SERIAL CONSOLE',
  probe: 'HARDWARE DOG PROBE',
  dogd: 'DOGD',
  demo: 'DEMO',
};

const DEMO = 'a simulated incident: nothing comes from your hardware';
const VIA_DOGD = 'a probe plugged into the computer dogd runs on';

/** Which sources fill which screen, and with what. A source missing here shows nothing there. */
const GIVES: Record<GuideScreen, Partial<Record<SourceId, string>>> = {
  TRACE: {
    console: 'every line a board prints, in order',
    probe: 'every event the probe sees: power, USB, serial, I2C, network',
    dogd: 'the computer’s network and USB events, or what a probe plugged into it sees',
    demo: DEMO,
  },
  POWER: {
    probe: 'the target’s supply: voltage, current, drops',
    dogd: VIA_DOGD,
    demo: DEMO,
  },
  USB: {
    // not a stream for this screen: the Devices Lab, one device at a time, what it is
    browser: 'what a device plugged here is (a phone and its mode, a controller, a board), in DEVICES',
    probe: 'the device on the cable: enumeration, speed, disconnects',
    dogd: 'the USB devices of the computer dogd runs on',
    demo: DEMO,
  },
  SERIAL: {
    console: 'any board’s UART: Arduino, ESP32, a router',
    probe: 'the target console, beside its power and USB',
    dogd: 'a serial port of the computer (dogd --source serial:...)',
    demo: DEMO,
  },
  BUS: {
    probe: 'the I2C chips on the board: scan and traffic',
    dogd: VIA_DOGD,
    demo: DEMO,
  },
  NET: {
    dogd: 'the computer’s network: link, DHCP, gateway, DNS, Internet',
    probe: 'the board’s own network, tested from the board',
    demo: DEMO,
  },
};

export const isGuideScreen = (s: string): s is GuideScreen => s in GIVES;

/** The sources of one screen, those that work here first. */
export function sourcesFor(screen: GuideScreen, caps: readonly DeviceCapability[]): SourceRow[] {
  const cap = (id: DeviceCapability['id']) => caps.find((c) => c.id === id);
  const rows: SourceRow[] = [];
  for (const [id, gives] of Object.entries(GIVES[screen]) as [SourceId, string][]) {
    if (id === 'demo') {
      rows.push({ id, source: NAME[id], gives, state: 'YES', why: 'on any browser, any device' });
      continue;
    }
    const from = cap(id === 'dogd' ? 'dogd' : id === 'browser' ? 'usb' : 'serial');
    if (!from) continue;
    rows.push({ id, source: NAME[id], gives, state: from.state, why: from.detail, ...(from.instead ? { instead: from.instead } : {}) });
  }
  return byHere(rows);
}
