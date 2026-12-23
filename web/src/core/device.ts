/**
 * HARDWARE DOG / WHAT WORKS ON THIS DEVICE
 *
 * The browser, the system and the kind of device, as the browser says them,
 * and for each tool whether it works here, checked on the spot (the
 * functions exist or not), with what to use instead when it does not.
 * Nothing leaves the page: this is read, shown, and forgotten.
 */

import { BLUEFY, dogdGet, dogdPhoneStart } from './getdogd';

/** How a computer starts dogd for a phone, every system named (a phone does not know the computer's). */
const PHONE_START = dogdPhoneStart('')
  .map((s) => `${s.name}: ${s.short}`)
  .join('; ');

export type Form = 'phone' | 'tablet' | 'computer';

export interface DeviceInfo {
  browser: string;
  os: string;
  form: Form;
  /** https or localhost: what Web Serial, Bluetooth, the camera and offline need. */
  secure: boolean;
  /** Opened as an installed app. */
  installed: boolean;
}

export type Support = 'YES' | 'PARTIAL' | 'NO' | 'CHECKING';

export interface DeviceCapability {
  id: 'usb' | 'gamepad' | 'serial' | 'bluetooth' | 'camera' | 'dogd' | 'offline' | 'storage' | 'install' | 'window' | 'demo';
  tool: string;
  state: Support;
  detail: string;
  /** What to use instead, when it does not work here. */
  instead?: string;
  /** Where to get what instead names (an app, a download). */
  link?: { label: string; url: string };
}

interface UaData {
  brands?: { brand: string; version: string }[];
  mobile?: boolean;
  platform?: string;
}

/** What the browser says about itself (no fingerprinting: only names, read once). */
export function deviceInfo(nav: Navigator = navigator, standalone = false, secure = typeof isSecureContext === 'undefined' ? true : isSecureContext): DeviceInfo {
  const ua = nav.userAgent ?? '';
  const data = (nav as Navigator & { userAgentData?: UaData }).userAgentData;
  const touch = (nav.maxTouchPoints ?? 0) > 1;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch);
  const os = ios
    ? /iPhone|iPod/.test(ua)
      ? 'iOS'
      : 'iPadOS'
    : /Android/.test(ua)
      ? 'Android'
      : /CrOS/.test(ua)
        ? 'ChromeOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Macintosh|Mac OS X/.test(ua)
            ? 'macOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : (data?.platform ?? 'unknown system');
  const version = (re: RegExp) => re.exec(ua)?.[1]?.split('.')[0] ?? '';
  const named = (name: string, re: RegExp) => `${name} ${version(re)}`.trim();
  let browser: string;
  if (/Edg(e|A|iOS)?\//.test(ua)) browser = named('Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/);
  else if (/OPR\/|Opera/.test(ua)) browser = named('Opera', /OPR\/([\d.]+)/);
  else if (/SamsungBrowser\//.test(ua)) browser = named('Samsung Internet', /SamsungBrowser\/([\d.]+)/);
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = named('Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/);
  else if (/CriOS\//.test(ua)) browser = named('Chrome', /CriOS\/([\d.]+)/);
  else if (/Chrome\//.test(ua)) browser = named('Chrome', /Chrome\/([\d.]+)/);
  else if (/Safari\//.test(ua)) browser = named('Safari', /Version\/([\d.]+)/);
  else browser = data?.brands?.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand))?.brand ?? 'unknown browser';
  // Every browser on iPhone and iPad runs Safari's engine: what Safari cannot do, none of them can.
  if (ios && !/^Safari/.test(browser)) browser += " (Safari's engine)";
  const form: Form = ios ? (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? 'tablet' : 'phone') : data?.mobile || /Mobile/.test(ua) ? 'phone' : /Android/.test(ua) ? 'tablet' : 'computer';
  return { browser, os, form, secure, installed: standalone };
}

/** What the page can see of this browser's functions: given by the caller, so it can be tested. */
export interface DeviceFunctions {
  /** WebUSB: the browser's chooser lists the USB devices plugged here. */
  usb: boolean;
  /** The Gamepad API: controllers, plugged or paired. */
  gamepad: boolean;
  serial: boolean;
  bluetooth: boolean;
  bluetoothScan: boolean;
  camera: boolean;
  serviceWorker: boolean;
  indexedDb: boolean;
  /** Persistent storage granted (navigator.storage.persisted), when known. */
  persisted: boolean | null;
  installPrompt: boolean;
  documentPip: boolean;
  /** unpaired: the dogd that served this phone answers, but refuses it (no code, or an old one). */
  dogd: 'running' | 'absent' | 'checking' | 'unpaired';
  /** The address of the dogd that served this page (a phone, dogd --listen-lan); null: none did. */
  dogdHere: string | null;
}

/** The browser's own functions, read here and now. */
export function readFunctions(dogd: DeviceFunctions['dogd'], persisted: boolean | null, installPrompt: boolean, dogdHere: string | null = null): DeviceFunctions {
  const nav = navigator as Navigator & { serial?: unknown; usb?: unknown; bluetooth?: { requestLEScan?: unknown } };
  let indexedDb = false;
  try {
    indexedDb = !!globalThis.indexedDB;
  } catch {
    indexedDb = false;
  }
  return {
    usb: !!nav.usb,
    gamepad: typeof nav.getGamepads === 'function',
    serial: !!nav.serial,
    bluetooth: !!nav.bluetooth,
    bluetoothScan: !!nav.bluetooth?.requestLEScan,
    camera: !!nav.mediaDevices?.getUserMedia,
    serviceWorker: 'serviceWorker' in nav,
    indexedDb,
    persisted,
    installPrompt,
    documentPip: 'documentPictureInPicture' in globalThis,
    dogd,
    dogdHere,
  };
}

const DOGD_TOOL = "NETWORK · THE COMPUTER'S USB · CAMERA SNIFFER NETWORK";

/** For each tool: works here, partly, or not, and what to use instead. */
export function deviceCapabilities(d: DeviceInfo, f: DeviceFunctions): DeviceCapability[] {
  const apple = d.os === 'iOS' || d.os === 'iPadOS';
  const insecure = 'this page is not https or localhost: the browser keeps it from devices';
  const chromium = !apple && /^(Chrome|Edge|Opera|Samsung Internet)/.test(d.browser);
  const out: DeviceCapability[] = [];
  out.push(
    f.usb && d.secure
      ? {
          id: 'usb',
          tool: 'DEVICES · WHAT IS PLUGGED IN (USB)',
          state: 'YES',
          detail:
            d.form === 'computer'
              ? 'WebUSB: a phone (and its mode), a controller, a board, picked in the browser\'s chooser; a phone in fastboot answers read-only questions'
              : 'WebUSB: a device plugged into this phone or tablet through an OTG adapter',
        }
      : {
          id: 'usb',
          tool: 'DEVICES · WHAT IS PLUGGED IN (USB)',
          state: 'NO',
          detail: !d.secure ? insecure : apple ? 'no browser on iPhone or iPad has WebUSB' : `${d.browser} has no WebUSB`,
          instead:
            d.form === 'computer'
              ? 'Chrome, Edge or Opera on this computer; or dogd, which lists every USB device of this computer'
              : 'a computer with Chrome, Edge or Opera; controllers work here (CONTROLLERS)',
        },
  );
  out.push(
    // The Gamepad API is for secure pages only: a page dogd serves over the Wi-Fi (http) has none.
    !d.secure
      ? { id: 'gamepad', tool: 'DEVICES · CONTROLLERS', state: 'NO', detail: insecure, instead: 'open hardwaredog.org (https) on this device' }
      : f.gamepad
        ? { id: 'gamepad', tool: 'DEVICES · CONTROLLERS', state: 'YES', detail: 'a controller on USB or Bluetooth shows up once a button is pressed: its name, buttons, sticks' }
        : { id: 'gamepad', tool: 'DEVICES · CONTROLLERS', state: 'NO', detail: `${d.browser} has no Gamepad API`, instead: 'any current browser: Chrome, Edge, Firefox, Safari' },
  );
  out.push(
    f.serial && d.secure
      ? { id: 'serial', tool: 'SERIAL CONSOLE · HARDWARE DOG PROBE · FLIPPER LAB (USB)', state: 'YES', detail: 'Web Serial: a board, a probe or a Flipper on USB, picked in the browser\'s chooser' }
      : {
          id: 'serial',
          tool: 'SERIAL CONSOLE · HARDWARE DOG PROBE · FLIPPER LAB (USB)',
          state: 'NO',
          detail: !d.secure ? insecure : apple ? 'no browser on iPhone or iPad has Web Serial (Apple allows only its engine, which has none)' : `${d.browser} has no Web Serial`,
          instead: d.form === 'computer' ? 'Chrome, Edge or Opera on this computer; or dogd, which reads a probe on a serial port' : 'a computer with Chrome, Edge or Opera; the demo works here',
        },
  );
  // A phone or tablet scans through the dogd of a computer, opened on it with dogd's code.
  const dogdScans = d.form === 'computer' ? 'dogd on this computer scans every advertiser' : 'dogd on a computer scans every advertiser, shown on this device (SETUP · PHONE)';
  out.push(
    f.bluetooth && d.secure
      ? {
          id: 'bluetooth',
          tool: 'BLUETOOTH LAB',
          state: f.bluetoothScan ? 'YES' : 'PARTIAL',
          detail: f.bluetoothScan
            ? 'GATT on a picked device, and scanning'
            : chromium
              ? 'GATT on one picked device; scanning is behind a browser flag (chrome://flags, Experimental Web Platform features)'
              : // Bluefy on an iPhone, for one: its chooser lists the devices around, the page reads the one picked.
                'GATT on one device picked in the browser’s list of nearby devices; this browser gives the page no scan',
          instead: f.bluetoothScan ? undefined : dogdScans,
        }
      : {
          id: 'bluetooth',
          tool: 'BLUETOOTH LAB',
          state: 'NO',
          detail: !d.secure
            ? insecure
            : apple
              ? 'Safari has no Web Bluetooth, and every browser on iPhone and iPad runs Safari’s engine'
              : chromium && d.os === 'Linux'
                ? `Web Bluetooth is off in ${d.browser} on Linux (behind chrome://flags, Experimental Web Platform features)`
                : `${d.browser} has no Web Bluetooth`,
          instead:
            d.form === 'computer'
              ? `dogd on this computer scans every advertiser${chromium && d.os === 'Linux' ? '; or turn the flag on' : ''}; the demo works here`
              : // the page a computer's dogd served (http): dogd is the way, no browser changes that
                !d.secure
                ? dogdScans
                : apple
                  ? `Bluefy, a free App Store browser with Web Bluetooth: open hardwaredog.org in it, pick a device in its list of nearby devices, read it (GATT). ${dogdScans}`
                  : `Chrome or Edge on Android; ${dogdScans}; the demo works here`,
          ...(apple && d.secure ? { link: { label: 'BLUEFY · APP STORE', url: BLUEFY } } : {}),
        },
  );
  out.push(
    f.camera && d.secure
      ? { id: 'camera', tool: 'CAMERA SNIFFER · PHOTOS', state: 'YES', detail: 'the live camera (asked when you open it); a photo file works too' }
      : { id: 'camera', tool: 'CAMERA SNIFFER · PHOTOS', state: 'PARTIAL', detail: !d.secure ? insecure : 'no live camera in this browser', instead: 'ADD A PHOTO FILE (the phone\'s own camera app)' },
  );
  out.push(
    f.dogdHere
      ? f.dogd === 'running'
        ? { id: 'dogd', tool: DOGD_TOOL, state: 'YES', detail: `dogd on your computer (${f.dogdHere}) answers: this page came from it` }
        : f.dogd === 'checking'
          ? { id: 'dogd', tool: DOGD_TOOL, state: 'CHECKING', detail: `asking dogd on ${f.dogdHere}…` }
          : f.dogd === 'unpaired'
            ? {
                id: 'dogd',
                tool: DOGD_TOOL,
                state: 'NO',
                detail: `dogd on ${f.dogdHere} answers, but not to this phone: it makes a new code each time it starts`,
                instead: 'on the computer: SETUP · PHONE in the interface dogd opened there (or dogd phone), and scan the code it shows',
              }
            : {
              id: 'dogd',
              tool: DOGD_TOOL,
              state: 'NO',
              detail: `dogd on ${f.dogdHere} does not answer: the computer sleeps or left the Wi-Fi, or dogd stopped`,
              instead: `start it there again (${PHONE_START}) and scan its new code`,
            }
      : f.dogd === 'running'
        ? { id: 'dogd', tool: DOGD_TOOL, state: 'YES', detail: 'dogd answers on this computer' }
        : f.dogd === 'checking'
          ? { id: 'dogd', tool: DOGD_TOOL, state: 'CHECKING', detail: 'asking dogd on this computer…' }
          : d.form === 'computer'
            ? {
                id: 'dogd',
                tool: DOGD_TOOL,
                state: 'NO',
                detail: 'dogd does not answer on this computer',
                instead: dogdGet(d.os).how.en,
              }
            : {
                id: 'dogd',
                tool: DOGD_TOOL,
                state: 'PARTIAL',
                detail: 'dogd runs on a computer: this phone uses it over the same Wi-Fi',
                instead: `on the computer, start dogd for the phone (${PHONE_START}), then scan the code it shows (SETUP · PHONE)`,
              },
  );
  out.push(
    f.serviceWorker && d.secure
      ? { id: 'offline', tool: 'OFFLINE', state: 'YES', detail: 'after one visit, the tool opens without a connection' }
      : { id: 'offline', tool: 'OFFLINE', state: 'NO', detail: !d.secure ? insecure : 'this browser keeps no offline copy (a private window often refuses it)', instead: 'keep the tab open; exports work offline' },
  );
  out.push(
    !f.indexedDb
      ? { id: 'storage', tool: 'SESSIONS KEPT IN THIS BROWSER', state: 'NO', detail: 'this browser refuses storage: sessions last until the tab closes', instead: 'export each session (.hdlog, .hdlab)' }
      : f.persisted === false
        ? { id: 'storage', tool: 'SESSIONS KEPT IN THIS BROWSER', state: 'PARTIAL', detail: 'kept, but the browser may evict them when space runs low', instead: 'export what matters; recording real hardware asks the browser to keep them' }
        : { id: 'storage', tool: 'SESSIONS KEPT IN THIS BROWSER', state: 'YES', detail: f.persisted ? 'kept: the browser will not evict them' : 'kept in this browser' },
  );
  out.push(
    d.installed
      ? { id: 'install', tool: 'INSTALL AS AN APP', state: 'YES', detail: 'opened as an installed app' }
      : f.installPrompt
        ? { id: 'install', tool: 'INSTALL AS AN APP', state: 'YES', detail: 'the browser offers it: INSTALL on the home' }
        : apple
          ? { id: 'install', tool: 'INSTALL AS AN APP', state: 'PARTIAL', detail: 'Safari: Share, then Add to Home Screen' }
          : { id: 'install', tool: 'INSTALL AS AN APP', state: 'PARTIAL', detail: 'not offered by this browser now (or already installed): Hardware Dog works the same in a tab' },
  );
  out.push(
    f.documentPip
      ? { id: 'window', tool: 'TV IN ITS OWN WINDOW', state: 'YES', detail: 'always on top, same session' }
      : { id: 'window', tool: 'TV IN ITS OWN WINDOW', state: 'NO', detail: 'no Document Picture-in-Picture in this browser', instead: 'FLOAT: the TV stays on top of the page and follows you' },
  );
  out.push({ id: 'demo', tool: 'DEMO · REPLAY · REPORTS', state: 'YES', detail: 'every screen with simulated data, recordings replayed, reports exported: on any browser' });
  return out;
}
