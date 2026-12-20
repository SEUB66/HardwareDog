/**
 * HARDWARE DOG / WHAT A USB DEVICE IS
 *
 * A device plugged into this computer (or this phone) says who it is in its
 * descriptors: a vendor and product id, names it gives itself, a class, and
 * the functions it offers (its interfaces). That is enough to tell a phone
 * sharing files from one in its bootloader, a PS5 controller from a
 * keyboard, an ESP32 from a USB key. Read only: nothing here opens or
 * writes to a device.
 *
 * What it says is what the device declares, matched against public
 * numbers (USB-IF classes, the Android fastboot and adb interfaces, vendor
 * ids): it LOOKS LIKE, with the clues listed. A name proves no model.
 */

export interface UsbInterfaceInfo {
  number: number;
  cls: number;
  sub: number;
  proto: number;
  /** The interface's own name (iInterface), when the browser gives it. */
  name: string | null;
}

/** A device as the browser (or dogd) lists it: no transfer needed. */
export interface UsbSummary {
  vendorId: number;
  productId: number;
  manufacturer: string | null;
  product: string | null;
  serial: string | null;
  deviceClass: number;
  deviceSub: number;
  deviceProto: number;
  /** "2.0", "3.2": the USB version it declares. */
  usb: string | null;
  /** Its own release number (bcdDevice), "4.04". */
  release: string | null;
  /** Interfaces of its active (or first) configuration; empty when not read. */
  interfaces: UsbInterfaceInfo[];
}

export type UsbKind =
  | 'PHONE'
  | 'PHONE_BOOT'
  | 'CONTROLLER'
  | 'FLIPPER'
  | 'BOARD'
  | 'SERIAL'
  | 'STORAGE'
  | 'CAMERA'
  | 'AUDIO'
  | 'NETWORK'
  | 'BLUETOOTH'
  | 'INPUT'
  | 'HUB'
  | 'OTHER';

export interface UsbIdentity {
  kind: UsbKind;
  /** What it looks like, in a few words: "Android phone in fastboot (its bootloader)". */
  what: string;
  /** "Motorola", from the vendor id; else the name the device gives; else null. */
  vendor: string | null;
  /** Its own words (manufacturer, product), else a known name, else the id. */
  name: string;
  /** "22B8:2E81". */
  id: string;
  /** Why: one clue per line, each with what it rests on. */
  basis: string[];
  /** What can be done with it here, or why not. */
  next: string | null;
  /** The fastboot interface, when it has one: READ FASTBOOT INFO. */
  fastboot: number | null;
}

const hex4 = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
export const usbId = (vid: number, pid: number) => `${hex4(vid)}:${hex4(pid)}`;
const triple = (i: { cls: number; sub: number; proto: number }) => `${hex2(i.cls)}/${hex2(i.sub)}/${hex2(i.proto)}`;

/** USB-IF base classes, as the interface (or the device) declares them. */
export function usbClassName(cls: number): string {
  const name: Record<number, string> = {
    0x01: 'AUDIO',
    0x02: 'CDC (communications)',
    0x03: 'HID (input)',
    0x05: 'PHYSICAL',
    0x06: 'IMAGE (PTP)',
    0x07: 'PRINTER',
    0x08: 'MASS STORAGE',
    0x09: 'HUB',
    0x0a: 'CDC DATA',
    0x0b: 'SMART CARD',
    0x0d: 'CONTENT SECURITY',
    0x0e: 'VIDEO',
    0x0f: 'HEALTH',
    0x10: 'AUDIO/VIDEO',
    0x11: 'BILLBOARD',
    0x12: 'TYPE-C BRIDGE',
    0xdc: 'DIAGNOSTIC',
    0xe0: 'WIRELESS',
    0xef: 'MISC',
    0xfe: 'APPLICATION',
    0xff: 'VENDOR',
  };
  return name[cls] ?? `0x${hex2(cls)}`;
}

/**
 * Vendor ids, from the USB-IF assignments as published in the usb.ids list:
 * the makers people plug in most (phones, controllers, boards, adapters).
 * Not every vendor: an id missing here is said as it is.
 */
export const USB_VENDORS: Readonly<Record<number, string>> = {
  0x03e7: 'Intel (Movidius)',
  0x03f0: 'HP',
  0x0403: 'FTDI',
  0x0408: 'Quanta',
  0x040a: 'Kodak',
  0x041e: 'Creative',
  0x0424: 'Microchip (SMSC)',
  0x0451: 'Texas Instruments',
  0x045e: 'Microsoft',
  0x046d: 'Logitech',
  0x0483: 'STMicroelectronics',
  0x0489: 'Foxconn',
  0x04a9: 'Canon',
  0x04b0: 'Nikon',
  0x04b4: 'Cypress',
  0x04ca: 'Lite-On',
  0x04d8: 'Microchip',
  0x04e8: 'Samsung',
  0x04f2: 'Chicony',
  0x0502: 'Acer',
  0x050d: 'Belkin',
  0x054c: 'Sony',
  0x056a: 'Wacom',
  0x057e: 'Nintendo',
  0x058f: 'Alcor Micro',
  0x05ac: 'Apple',
  0x05c6: 'Qualcomm',
  0x05e3: 'Genesys Logic',
  0x0627: 'QEMU',
  0x067b: 'Prolific',
  0x06cb: 'Synaptics',
  0x0781: 'SanDisk',
  0x07ca: 'AVerMedia',
  0x0846: 'Netgear',
  0x08bb: 'Texas Instruments (audio)',
  0x0930: 'Toshiba',
  0x0951: 'Kingston',
  0x0b05: 'ASUS',
  0x0b95: 'ASIX',
  0x0bb4: 'HTC',
  0x0bda: 'Realtek',
  0x0c45: 'Microdia',
  0x0cf3: 'Qualcomm Atheros',
  0x0d8c: 'C-Media',
  0x0e8d: 'MediaTek',
  0x0e0f: 'VMware',
  0x0fce: 'Sony Mobile',
  0x1004: 'LG Electronics',
  0x1050: 'Yubico',
  0x10c4: 'Silicon Labs',
  0x1209: 'pid.codes (open hardware)',
  0x12d1: 'Huawei',
  0x13d3: 'AzureWave',
  0x152d: 'JMicron',
  0x1532: 'Razer',
  0x1618: 'Bosch',
  0x16c0: 'Van Ooijen (V-USB, Teensy)',
  0x174c: 'ASMedia',
  0x17ef: 'Lenovo',
  0x18d1: 'Google',
  0x19d2: 'ZTE',
  0x1a40: 'Terminus (hubs)',
  0x1a86: 'WCH (CH340)',
  0x1b1c: 'Corsair',
  0x1bcf: 'Sunplus',
  0x1d50: 'OpenMoko (open hardware)',
  0x1d6b: 'Linux Foundation (root hubs)',
  0x1e71: 'NZXT',
  0x1fc9: 'NXP',
  0x2109: 'VIA Labs',
  0x2341: 'Arduino',
  0x2357: 'TP-Link',
  0x239a: 'Adafruit',
  0x22b8: 'Motorola',
  0x22d9: 'OPPO',
  0x2717: 'Xiaomi',
  0x2a03: 'Arduino (dog hunter)',
  0x2a70: 'OnePlus',
  0x2ae5: 'Fairphone',
  0x2b4c: 'Nothing',
  0x2c7c: 'Quectel',
  0x2d95: 'vivo',
  0x2dc8: '8BitDo',
  0x2e04: 'HMD Global (Nokia)',
  0x2e8a: 'Raspberry Pi',
  0x28de: 'Valve',
  0x303a: 'Espressif',
  0x30c9: 'Luxvisions',
  0x31ef: 'Honor',
  0x32ac: 'Framework',
  0x339b: 'Honor',
  0x3297: 'ZSA',
  0x0e6f: 'PDP (Logic3)',
  0x0f0d: 'Hori',
  0x20d6: 'PowerA',
  0x24c6: 'PowerA (ThrustMaster)',
  0x044f: 'Thrustmaster',
  0x0738: 'Mad Catz',
  0x0079: 'DragonRise (generic pads)',
};

/** Phone makers: a device of theirs offering files, photos or debugging is a phone (or a tablet). */
const PHONE_VENDORS = new Set([0x22b8, 0x18d1, 0x04e8, 0x2717, 0x2a70, 0x12d1, 0x339b, 0x31ef, 0x22d9, 0x2d95, 0x1004, 0x0bb4, 0x0fce, 0x2e04, 0x19d2, 0x17ef, 0x0b05, 0x2b4c, 0x2ae5, 0x05c6, 0x0e8d]);

interface Known {
  name: string;
  kind: UsbKind;
  what: string;
  next?: string;
}

/** Known products, by vendor:product. Modes before models: a phone's boot modes change its id. */
const KNOWN: Readonly<Record<string, Known>> = {
  // controllers
  '054C:0CE6': { name: 'DualSense Wireless Controller', kind: 'CONTROLLER', what: 'Sony DualSense (PS5 controller)' },
  '054C:0DF2': { name: 'DualSense Edge Wireless Controller', kind: 'CONTROLLER', what: 'Sony DualSense Edge (PS5 controller)' },
  '054C:05C4': { name: 'DualShock 4', kind: 'CONTROLLER', what: 'Sony DualShock 4 (PS4 controller)' },
  '054C:09CC': { name: 'DualShock 4 (2nd gen)', kind: 'CONTROLLER', what: 'Sony DualShock 4 (PS4 controller)' },
  '054C:0BA0': { name: 'DualShock 4 USB Wireless Adaptor', kind: 'CONTROLLER', what: 'Sony PS4 controller adapter' },
  '054C:0268': { name: 'DualShock 3', kind: 'CONTROLLER', what: 'Sony DualShock 3 (PS3 controller)' },
  '045E:028E': { name: 'Xbox 360 Controller', kind: 'CONTROLLER', what: 'Microsoft Xbox 360 controller' },
  '045E:02D1': { name: 'Xbox One Controller', kind: 'CONTROLLER', what: 'Microsoft Xbox One controller' },
  '045E:02DD': { name: 'Xbox One Controller', kind: 'CONTROLLER', what: 'Microsoft Xbox One controller' },
  '045E:02EA': { name: 'Xbox One S Controller', kind: 'CONTROLLER', what: 'Microsoft Xbox One S controller' },
  '045E:0B00': { name: 'Xbox Elite Series 2', kind: 'CONTROLLER', what: 'Microsoft Xbox Elite controller' },
  '045E:0B12': { name: 'Xbox Series X|S Controller', kind: 'CONTROLLER', what: 'Microsoft Xbox Series controller' },
  '045E:0B13': { name: 'Xbox Series X|S Controller', kind: 'CONTROLLER', what: 'Microsoft Xbox Series controller' },
  '045E:02E6': { name: 'Xbox Wireless Adapter', kind: 'CONTROLLER', what: 'Microsoft Xbox wireless adapter' },
  '045E:02FE': { name: 'Xbox Wireless Adapter', kind: 'CONTROLLER', what: 'Microsoft Xbox wireless adapter' },
  '057E:2009': { name: 'Switch Pro Controller', kind: 'CONTROLLER', what: 'Nintendo Switch Pro controller' },
  '057E:2006': { name: 'Joy-Con (L)', kind: 'CONTROLLER', what: 'Nintendo Joy-Con' },
  '057E:2007': { name: 'Joy-Con (R)', kind: 'CONTROLLER', what: 'Nintendo Joy-Con' },
  '28DE:1102': { name: 'Steam Controller', kind: 'CONTROLLER', what: 'Valve Steam Controller' },
  '28DE:1142': { name: 'Steam Controller dongle', kind: 'CONTROLLER', what: 'Valve Steam Controller dongle' },
  // phones in their boot modes: the lowest levels first
  '05C6:9008': {
    name: 'Qualcomm HS-USB QDLoader 9008',
    kind: 'PHONE_BOOT',
    what: 'phone in Qualcomm EDL (emergency download): its boot ROM',
    next: 'The lowest boot mode of a Qualcomm phone: it waits for a signed loader. Hardware Dog only reads what it declares.',
  },
  '0E8D:0003': { name: 'MediaTek BROM', kind: 'PHONE_BOOT', what: 'phone in MediaTek boot ROM mode', next: 'The boot ROM of a MediaTek phone: it waits a few seconds for a flashing tool, then restarts.' },
  '0E8D:2000': { name: 'MediaTek PreLoader', kind: 'PHONE_BOOT', what: 'phone in MediaTek preloader mode', next: 'The first boot stage of a MediaTek phone: it waits a few seconds for a flashing tool, then goes on.' },
  '04E8:685D': { name: 'Samsung Download mode', kind: 'PHONE_BOOT', what: 'Samsung phone in Download mode (Odin)', next: 'Samsung’s flashing mode. Hardware Dog only reads what it declares. To leave it: hold power and volume down.' },
  '05AC:1281': { name: 'Apple Recovery Mode', kind: 'PHONE_BOOT', what: 'iPhone or iPad in Recovery mode', next: 'Its recovery mode: Finder (macOS) or Apple Devices / iTunes (Windows) restores or updates it.' },
  '05AC:1227': { name: 'Apple DFU mode', kind: 'PHONE_BOOT', what: 'iPhone or iPad in DFU mode', next: 'Its lowest restore mode (Device Firmware Update): Finder or Apple Devices restores it.' },
  // boards and tools
  '0483:5740': { name: 'STM32 Virtual COM Port', kind: 'SERIAL', what: 'serial port over USB (STM32)' },
  '303A:1001': { name: 'USB JTAG/serial debug unit', kind: 'BOARD', what: 'ESP32 board (its built-in USB serial/JTAG)', next: 'An ESP32-S3, -C3 or -C6 board: SERIAL CONSOLE reads it. A Hardware Dog probe is one: connect it as the probe.' },
  '2E8A:0003': { name: 'RP2 Boot', kind: 'BOARD', what: 'Raspberry Pi Pico in its USB boot mode (BOOTSEL)', next: 'It shows as a USB drive: copy a .uf2 file onto it to program it.' },
  '2E8A:000A': { name: 'Pico', kind: 'BOARD', what: 'Raspberry Pi Pico (USB serial)' },
  '2E8A:0005': { name: 'Board in MicroPython', kind: 'BOARD', what: 'Raspberry Pi Pico running MicroPython' },
};

/** Apple's normal-mode mobiles: iPhone, iPad, iPod touch (05AC:12A0..12AF). */
const appleMobile = (vid: number, pid: number) => vid === 0x05ac && pid >= 0x12a0 && pid <= 0x12af;

const has = (s: UsbSummary, cls: number, sub?: number, proto?: number) =>
  s.interfaces.some((i) => i.cls === cls && (sub === undefined || i.sub === sub) && (proto === undefined || i.proto === proto));

/** The name it gives itself, without the maker repeated: "motorola moto g play 2024". */
function ownName(s: UsbSummary): string | null {
  const m = s.manufacturer?.trim() || null;
  const p = s.product?.trim() || null;
  if (m && p) return p.toLowerCase().startsWith(m.toLowerCase()) ? p : `${m} ${p}`;
  return p ?? m;
}

/** What it looks like, and why. */
export function identify(s: UsbSummary): UsbIdentity {
  const id = usbId(s.vendorId, s.productId);
  const vendorName = USB_VENDORS[s.vendorId] ?? null;
  const known = KNOWN[id] ?? null;
  const name = ownName(s) ?? known?.name ?? id;
  const basis: string[] = [];
  const vendorClue = vendorName ? `vendor ${hex4(s.vendorId)}: ${vendorName}` : `vendor ${hex4(s.vendorId)}: not in Hardware Dog’s list`;
  const out = (kind: UsbKind, what: string, next: string | null, fastboot: number | null = null): UsbIdentity => ({
    kind,
    what,
    vendor: vendorName ?? (s.manufacturer?.trim() || null),
    name,
    id,
    basis: [...basis, vendorClue],
    next,
    fastboot,
  });

  // A phone's modes, from the functions it offers: they hold whatever the vendor.
  const fastboot = s.interfaces.find((i) => i.cls === 0xff && i.sub === 0x42 && i.proto === 0x03);
  if (fastboot) {
    basis.push(`interface ${fastboot.number} is ${triple(fastboot)}: Android fastboot`);
    return out(
      'PHONE_BOOT',
      'Android phone or tablet in fastboot (its bootloader)',
      'READ FASTBOOT INFO asks it its model, serial, bootloader version and lock state. Read only: nothing is written, nothing is flashed.',
      fastboot.number,
    );
  }
  if (known && known.kind === 'PHONE_BOOT') {
    basis.push(`id ${id}: ${known.name}`);
    return out('PHONE_BOOT', known.what, known.next ?? null);
  }
  if (appleMobile(s.vendorId, s.productId)) {
    basis.push(`id ${id}: an Apple mobile device (iPhone, iPad, iPod touch)`);
    if (has(s, 0xff, 0xfe, 0x02)) basis.push('it offers Apple’s usbmux (sync, backup, developer tools)');
    return out('PHONE', 'iPhone or iPad', 'Its name and serial are above. On Windows, Apple Devices (or iTunes) must be installed for it to be seen at all.');
  }
  const adb = s.interfaces.find((i) => i.cls === 0xff && i.sub === 0x42 && i.proto === 0x01);
  const mtp = s.interfaces.find((i) => /\bMTP\b/i.test(i.name ?? ''));
  const ptp = s.interfaces.find((i) => i.cls === 0x06 && i.sub === 0x01 && i.proto === 0x01);
  const tether = s.interfaces.find((i) => (i.cls === 0xe0 && i.sub === 0x01 && i.proto === 0x03) || (i.cls === 0x02 && [0x06, 0x0d, 0x0e].includes(i.sub)));
  const phoneVendor = PHONE_VENDORS.has(s.vendorId);
  // adb is Android's own; files, photos and tethering are a phone's only from a phone maker
  if (adb || (phoneVendor && (mtp || ptp || tether))) {
    const modes: string[] = [];
    if (mtp) {
      basis.push(`interface ${mtp.number} is named MTP: file transfer`);
      modes.push('sharing files (MTP)');
    }
    if (ptp) {
      basis.push(`interface ${ptp.number} is ${triple(ptp)}: photo transfer (PTP)`);
      if (!mtp) modes.push('sharing photos (PTP)');
    }
    if (tether) {
      basis.push(`interface ${tether.number} is ${triple(tether)}: network over USB`);
      modes.push('sharing its connection (USB tethering)');
    }
    if (adb) {
      basis.push(`interface ${adb.number} is ${triple(adb)}: Android debugging (adb)`);
      modes.push('USB debugging on');
    }
    return out(
      'PHONE',
      `Android phone or tablet${modes.length ? `: ${modes.join(', ')}` : ''}`,
      adb
        ? 'USB debugging is on: the phone asks once to allow each computer. Its name and serial are above; reading more through adb is not built yet.'
        : 'Its name and serial are above. For more, turn on USB debugging (developer options), or reboot it to fastboot.',
    );
  }
  if (phoneVendor && s.interfaces.length > 0 && s.interfaces.every((i) => i.cls === 0xff)) {
    basis.push('it offers its maker’s own functions only (no standard class): file transfer and charging look alike from here');
    return out(
      'PHONE',
      `${vendorName ?? 'phone'} device: probably a phone or a tablet`,
      'Its name and serial are above. For more: turn on USB debugging (developer options), or reboot it into fastboot, then pick it again.',
    );
  }
  if (mtp) {
    basis.push(`interface ${mtp.number} is named MTP: file transfer`);
    return out('OTHER', 'a device sharing files over MTP (a phone, a tablet, a camera, a player)', null);
  }

  // The Flipper Zero uses STMicroelectronics' generic serial id (0483:5740): its name tells it apart.
  if (/flipper/i.test(s.manufacturer ?? '') || /flipper/i.test(s.product ?? '')) {
    basis.push(`it names itself ${name}`);
    return out('FLIPPER', 'Flipper Zero', 'FLIPPER LAB reads it: its files, its GPIO, its info (Web Serial).');
  }
  // Controllers, boards: by id first, then by function.
  if (known) {
    basis.push(`id ${id}: ${known.name}`);
    if (known.kind === 'CONTROLLER') return out('CONTROLLER', known.what, 'CONTROLLERS shows its buttons and sticks live; a rumble test where the browser offers it.');
    return out(known.kind, known.what, known.next ?? (known.kind === 'SERIAL' || known.kind === 'BOARD' ? 'SERIAL CONSOLE reads it (Web Serial).' : null));
  }
  if (has(s, 0x03) && /controller|gamepad|joystick|joy-con|dualsense|dualshock|xbox/i.test(name)) {
    basis.push(`it names itself ${name}, with an input (HID) interface`);
    return out('CONTROLLER', 'game controller', 'CONTROLLERS shows its buttons and sticks live.');
  }
  if (s.vendorId === 0x303a) {
    basis.push('vendor 303A is Espressif, the maker of the ESP32');
    return out('BOARD', 'ESP32 board', 'SERIAL CONSOLE reads it (Web Serial). A Hardware Dog probe is one: connect it as the probe.');
  }
  if (s.vendorId === 0x2341 || s.vendorId === 0x2a03) return out('BOARD', 'Arduino board', 'SERIAL CONSOLE reads it (Web Serial).');
  if (s.vendorId === 0x2e8a) return out('BOARD', 'Raspberry Pi board (RP2040 / RP2350)', 'SERIAL CONSOLE reads it when it runs code that prints (Web Serial).');
  if ([0x0403, 0x10c4, 0x1a86, 0x067b].includes(s.vendorId)) {
    basis.push(`${vendorName} makes USB-serial chips`);
    return out('SERIAL', 'USB-serial adapter (a board’s console, a router’s UART)', 'SERIAL CONSOLE reads it (Web Serial): pick the speed of the board behind it.');
  }
  if (has(s, 0x02, 0x02)) {
    basis.push('it offers a CDC-ACM interface: a serial port');
    return out('SERIAL', 'serial port over USB (a board, a modem)', 'SERIAL CONSOLE reads it (Web Serial).');
  }
  if (has(s, 0xe0, 0x01, 0x01)) {
    basis.push('it offers a Bluetooth radio interface (E0/01/01)');
    return out('BLUETOOTH', 'Bluetooth adapter', null);
  }
  if (tether) {
    basis.push(`interface ${tether.number} is ${triple(tether)}: network over USB`);
    return out('NETWORK', 'network over USB (an adapter, a modem, a phone sharing its connection)', null);
  }
  if (has(s, 0x0e)) {
    basis.push('it offers a video (UVC) interface');
    return out('CAMERA', 'camera (USB video)', 'A video interface is a camera, or a capture card: Camera Sniffer counts it as a clue.');
  }
  if (has(s, 0x08)) {
    basis.push('it offers a mass-storage interface');
    return out('STORAGE', 'USB storage (a key, a disk, a card reader)', null);
  }
  if (has(s, 0x01)) {
    basis.push('it offers an audio interface');
    return out('AUDIO', 'audio device (a headset, a sound card, a microphone)', null);
  }
  if (has(s, 0x03)) {
    const boot = s.interfaces.find((i) => i.cls === 0x03 && i.sub === 0x01);
    basis.push(boot ? `interface ${boot.number} is a boot ${boot.proto === 1 ? 'keyboard' : boot.proto === 2 ? 'mouse' : 'input device'}` : 'it offers an input (HID) interface');
    return out('INPUT', boot?.proto === 1 ? 'keyboard' : boot?.proto === 2 ? 'mouse' : 'input device (HID: keyboard, mouse, controller, security key)', null);
  }
  if (s.deviceClass === 0x09 || has(s, 0x09)) return out('HUB', 'USB hub', null);
  if (s.interfaces.length === 0) basis.push('its interfaces were not read: the system keeps them, or it was not opened');
  return out('OTHER', 'USB device', null);
}

/** "2.10" from a version's three parts, as WebUSB gives them. */
export const usbVersion = (major: number, minor: number, sub: number) => `${major}.${minor}${sub ? sub : ''}`;
