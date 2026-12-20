/**
 * HARDWARE DOG / CONTROLLERS
 *
 * Every browser (Chrome, Edge, Firefox, Safari, on computers and phones)
 * sees game controllers through the Gamepad API, plugged by USB or paired
 * by Bluetooth. A page sees none until a button is pressed: the browser
 * hides them before that, so a page cannot list them in secret.
 *
 * Each browser names a controller its own way:
 *   Chrome   "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)"
 *   Firefox  "054c-0ce6-DualSense Wireless Controller"
 *   XInput   "Xbox 360 Controller (XInput STANDARD GAMEPAD)": no ids on Windows
 * The ids, when given, say the model; the name alone says the family.
 */

import { USB_VENDORS, usbId } from './identify';

export interface PadId {
  name: string;
  vendor: number | null;
  product: number | null;
}

export function parsePadId(id: string): PadId {
  const chrome = /^(.*?)\s*\((?:.*?\s)?Vendor:\s*([0-9a-f]{1,4})\s+Product:\s*([0-9a-f]{1,4})\)\s*$/i.exec(id);
  if (chrome) return { name: chrome[1].trim() || id, vendor: parseInt(chrome[2], 16), product: parseInt(chrome[3], 16) };
  const firefox = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.*)$/i.exec(id);
  if (firefox) return { name: firefox[3].trim() || id, vendor: parseInt(firefox[1], 16), product: parseInt(firefox[2], 16) };
  return { name: id.replace(/\s*\((?:XInput\s+)?STANDARD GAMEPAD\)\s*$/i, '').trim() || id, vendor: null, product: null };
}

export type PadFamily = 'playstation' | 'xbox' | 'nintendo' | 'steam' | 'generic';

export interface PadIdentity {
  name: string;
  family: PadFamily;
  /** "Sony DualSense (PS5 controller)", or the family when the model is not known. */
  what: string;
  vendor: string | null;
  /** "054C:0CE6", when the browser gives the ids. */
  id: string | null;
  /** What the browser calls each button, by index: the standard layout, in this controller's words. */
  buttons: string[];
}

const MODELS: Readonly<Record<string, string>> = {
  '054C:0CE6': 'Sony DualSense (PS5 controller)',
  '054C:0DF2': 'Sony DualSense Edge (PS5 controller)',
  '054C:05C4': 'Sony DualShock 4 (PS4 controller)',
  '054C:09CC': 'Sony DualShock 4 (PS4 controller)',
  '054C:0BA0': 'Sony DualShock 4 (through its USB adapter)',
  '054C:0268': 'Sony DualShock 3 (PS3 controller)',
  '045E:028E': 'Xbox 360 controller',
  '045E:02D1': 'Xbox One controller',
  '045E:02DD': 'Xbox One controller',
  '045E:02EA': 'Xbox One S controller',
  '045E:02E0': 'Xbox One S controller (Bluetooth)',
  '045E:02FD': 'Xbox One S controller (Bluetooth)',
  '045E:0B00': 'Xbox Elite Series 2 controller',
  '045E:0B05': 'Xbox Elite Series 2 controller (Bluetooth)',
  '045E:0B12': 'Xbox Series X|S controller',
  '045E:0B13': 'Xbox Series X|S controller (Bluetooth)',
  '045E:0B20': 'Xbox Series X|S controller (Bluetooth)',
  '057E:2009': 'Nintendo Switch Pro controller',
  '057E:2006': 'Nintendo Joy-Con (L)',
  '057E:2007': 'Nintendo Joy-Con (R)',
  '28DE:1102': 'Valve Steam Controller',
  '28DE:1142': 'Valve Steam Controller (dongle)',
  '28DE:1205': 'Steam Deck controls',
};

// The standard layout (W3C Gamepad, "standard" mapping): 0-3 face buttons
// bottom/right/left/top, 4-7 shoulders and triggers, 8-9 the two middle
// buttons, 10-11 stick clicks, 12-15 the d-pad, 16 the home button.
const DPAD = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
const NAMES: Record<PadFamily, string[]> = {
  playstation: ['CROSS', 'CIRCLE', 'SQUARE', 'TRIANGLE', 'L1', 'R1', 'L2', 'R2', 'CREATE', 'OPTIONS', 'L3', 'R3', ...DPAD, 'PS', 'TOUCHPAD'],
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'LS', 'RS', ...DPAD, 'XBOX', 'SHARE'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'MINUS', 'PLUS', 'LS', 'RS', ...DPAD, 'HOME', 'CAPTURE'],
  steam: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'LS', 'RS', ...DPAD, 'STEAM', 'QUICK'],
  generic: ['BOTTOM', 'RIGHT', 'LEFT', 'TOP', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3', ...DPAD, 'HOME', 'EXTRA'],
};

const FAMILY_VENDOR: Readonly<Record<number, PadFamily>> = { 0x054c: 'playstation', 0x045e: 'xbox', 0x057e: 'nintendo', 0x28de: 'steam' };

/** The vendor id decides when given; else the name ("Xbox Wireless Controller" is not Sony's "Wireless Controller"). */
function familyOf(p: PadId, raw: string): PadFamily {
  if (p.vendor !== null && FAMILY_VENDOR[p.vendor]) return FAMILY_VENDOR[p.vendor];
  if (/xbox|xinput/i.test(raw)) return 'xbox';
  if (/dualsense|dualshock|playstation|^wireless controller$/i.test(p.name)) return 'playstation';
  if (/joy-con|pro controller|nintendo/i.test(p.name)) return 'nintendo';
  if (/steam/i.test(p.name)) return 'steam';
  return 'generic';
}

const FAMILY_WHAT: Record<PadFamily, string> = {
  playstation: 'PlayStation controller',
  xbox: 'Xbox controller (or one in Xbox mode)',
  nintendo: 'Nintendo controller',
  steam: 'Valve controller',
  generic: 'game controller',
};

/** What a controller is, from the id the browser gives and its button layout. */
export function identifyPad(id: string, mapping: string, buttonCount: number): PadIdentity {
  const p = parsePadId(id);
  const family = familyOf(p, id);
  const key = p.vendor !== null && p.product !== null ? usbId(p.vendor, p.product) : null;
  const model = key ? MODELS[key] : undefined;
  const names = mapping === 'standard' ? [...NAMES[family]] : [];
  if (key === '054C:05C4' || key === '054C:09CC' || key === '054C:0BA0') names[8] = 'SHARE';
  const buttons = Array.from({ length: buttonCount }, (_, i) => names[i] ?? `B${i}`);
  return {
    name: p.name,
    family,
    what: model ?? FAMILY_WHAT[family],
    vendor: p.vendor !== null ? (USB_VENDORS[p.vendor] ?? null) : null,
    id: key,
    buttons,
  };
}

/** The browser's controller, typed as far as this page reads it. */
export interface PadLike {
  index: number;
  id: string;
  connected: boolean;
  mapping: string;
  timestamp: number;
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
  axes: readonly number[];
  vibrationActuator?: { playEffect?(type: string, params: object): Promise<string> } | null;
}

export function gamepadApi(): (() => ReadonlyArray<PadLike | null>) | null {
  const nav = globalThis.navigator as (Navigator & { getGamepads?: () => ReadonlyArray<PadLike | null> }) | undefined;
  return typeof nav?.getGamepads === 'function' ? () => nav.getGamepads!.call(nav) : null;
}

/** A short rumble, where the browser offers it (Chrome, Edge, Safari; not Firefox). */
export async function rumble(pad: PadLike): Promise<boolean> {
  const act = pad.vibrationActuator;
  if (!act?.playEffect) return false;
  try {
    const r = await act.playEffect('dual-rumble', { startDelay: 0, duration: 400, weakMagnitude: 0.6, strongMagnitude: 1 });
    return r === 'complete' || r === 'preempted';
  } catch {
    return false;
  }
}
