/**
 * HARDWARE DOG / FASTBOOT, READ ONLY
 *
 * An Android phone in its bootloader (fastboot) answers questions over
 * USB: its product name, its serial, its bootloader version, whether it
 * is locked. Hardware Dog asks only that: `getvar`, on a fixed list of
 * variables (and `getvar:all`, which reads them all). It never sends any
 * other command: no flash, no erase, no reboot, no oem. Nothing on the
 * phone can change.
 *
 * The protocol (AOSP, system/core/fastboot/README.md): the host sends one
 * ASCII command; the phone answers with packets that start with four
 * letters. INFO and TEXT are messages along the way, OKAY ends with the
 * value, FAIL ends with the reason. DATA asks the host for a download: a
 * getvar never gets one, so the link stops there.
 */

/** One bulk pipe each way, to the phone's fastboot interface. */
export interface BulkLink {
  send(data: Uint8Array): Promise<void>;
  /** One response packet. Rejects when the phone does not answer in time. */
  receive(): Promise<Uint8Array>;
}

/**
 * The variables Hardware Dog reads, the standard ones first, then the
 * names some vendors use for the same facts (Motorola: securestate).
 */
export const FASTBOOT_VARS = [
  'product',
  'variant',
  'serialno',
  'version-bootloader',
  'version-baseband',
  'hw-revision',
  'secure',
  'unlocked',
  'securestate',
  'current-slot',
  'slot-count',
  'is-userspace',
  'off-mode-charge',
  'battery-voltage',
  'battery-soc-ok',
  'version',
] as const;
export type FastbootVar = (typeof FASTBOOT_VARS)[number];

/** A fastboot command is 64 bytes at most. */
const MAX_COMMAND = 64;
/** INFO lines a getvar:all may send before its OKAY; more means something is wrong. */
const MAX_PACKETS = 2000;

export class FastbootError extends Error {
  constructor(message: string, readonly kind: 'timeout' | 'protocol' | 'link') {
    super(message);
    this.name = 'FastbootError';
  }
}

export type GetvarResult = { ok: true; value: string; info: string[] } | { ok: false; reason: string; info: string[] };

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** The one command this module builds. Anything else is refused before it reaches the phone. */
export function getvarCommand(name: string): Uint8Array {
  if (name !== 'all' && !(FASTBOOT_VARS as readonly string[]).includes(name)) {
    throw new FastbootError(`getvar:${name} is not one Hardware Dog reads`, 'protocol');
  }
  const bytes = encoder.encode(`getvar:${name}`);
  if (bytes.length > MAX_COMMAND) throw new FastbootError('command too long', 'protocol');
  return bytes;
}

/** Ask one variable (or `all`): the phone's INFO lines, then its OKAY value or FAIL reason. */
export async function getvar(link: BulkLink, name: FastbootVar | 'all'): Promise<GetvarResult> {
  await link.send(getvarCommand(name));
  const info: string[] = [];
  for (let n = 0; n < MAX_PACKETS; n++) {
    const text = decoder.decode(await link.receive());
    const head = text.slice(0, 4);
    const rest = text.slice(4).replace(/\0+$/, '');
    if (head === 'INFO' || head === 'TEXT') {
      info.push(rest);
      continue;
    }
    if (head === 'OKAY') return { ok: true, value: rest.trim(), info };
    if (head === 'FAIL') return { ok: false, reason: rest.trim() || 'refused', info };
    if (head === 'DATA') throw new FastbootError('the phone asked for a download: Hardware Dog sends none, the link stops', 'protocol');
    throw new FastbootError(`unexpected answer: ${JSON.stringify(text.slice(0, 32))}`, 'protocol');
  }
  throw new FastbootError('the phone keeps talking without ending its answer', 'protocol');
}

/**
 * `getvar:all` lines, as "key: value" pairs: "(bootloader) product: fogona"
 * gives product = fogona. A key may hold colons ("partition-type:boot_a").
 */
export function parseAll(lines: readonly string[]): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const raw of lines) {
    const line = raw.replace(/^\s*\(bootloader\)\s*/, '').trim();
    const at = line.indexOf(': ');
    if (at <= 0) continue;
    out.push([line.slice(0, at).trim(), line.slice(at + 2).trim()]);
  }
  return out;
}

export interface FastbootReport {
  /** Every variable read, in the order the phone gave them. */
  vars: Array<[string, string]>;
  /** The variables of the fixed list it refused, with its reason. */
  refused: Array<[string, string]>;
  /** Plain answers: what the phone is and whether its bootloader is locked. */
  facts: FastbootFacts;
}

export interface FastbootFacts {
  product: string | null;
  serial: string | null;
  bootloader: string | null;
  baseband: string | null;
  /** true: locked (secure boot on); false: unlocked; null: it did not say. */
  locked: boolean | null;
  /** The words it used: "oem_locked", "unlocked: no". */
  lockWords: string | null;
  slot: string | null;
}

const yes = (v: string | undefined) => (v === undefined ? null : /^(yes|true|1|on)$/i.test(v) ? true : /^(no|false|0|off)$/i.test(v) ? false : null);

export function factsOf(vars: ReadonlyArray<readonly [string, string]>): FastbootFacts {
  const get = (k: string) => vars.find(([key]) => key === k)?.[1];
  const unlocked = yes(get('unlocked'));
  const secure = yes(get('secure'));
  const state = get('securestate');
  let locked: boolean | null = null;
  let lockWords: string | null = null;
  if (unlocked !== null) {
    locked = !unlocked;
    lockWords = `unlocked: ${get('unlocked')}`;
  } else if (state) {
    locked = /unlock/i.test(state) ? false : /lock/i.test(state) ? true : null;
    lockWords = `securestate: ${state}`;
  } else if (secure !== null) {
    locked = secure;
    lockWords = `secure: ${get('secure')}`;
  }
  return {
    product: get('product') ?? null,
    serial: get('serialno') ?? null,
    bootloader: get('version-bootloader') ?? null,
    baseband: get('version-baseband') ?? null,
    locked,
    lockWords,
    slot: get('current-slot') ?? null,
  };
}

/**
 * Everything the phone says about itself: `getvar:all` first (one
 * question, every answer), then each variable of the fixed list it did
 * not give there.
 */
export async function readFastboot(link: BulkLink): Promise<FastbootReport> {
  const vars: Array<[string, string]> = [];
  const refused: Array<[string, string]> = [];
  const all = await getvar(link, 'all');
  if (all.ok) vars.push(...parseAll(all.info));
  for (const name of FASTBOOT_VARS) {
    if (vars.some(([k]) => k === name)) continue;
    const r = await getvar(link, name);
    if (r.ok) {
      if (r.value !== '') vars.push([name, r.value]);
    } else refused.push([name, r.reason]);
  }
  return { vars, refused, facts: factsOf(vars) };
}
