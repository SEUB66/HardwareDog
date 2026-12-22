/**
 * HARDWARE DOG / DOGD TRANSPORT
 *
 * dogd is the local daemon (dogd/). It owns the device link; this
 * transport receives the device bytes through it, unchanged, and feeds
 * them to the same line decoder as Web Serial. After open(), nothing in
 * the System can tell it apart from any other transport.
 *
 * Several sources (dogd serve --source A --source B) are several links,
 * D1, D2...: each is opened as its own DogdTransport, and together they
 * are a pack (docs/PACK.md). dogd never merges them: the one timeline and
 * the one clock are the engine's.
 *
 * Local only: dogd listens on this machine (127.0.0.1). No account, no
 * cloud. docs/LAWS.md. A phone reaches the dogd of a computer on the same
 * network when dogd serves it this interface (dogd --listen-lan): the page
 * then talks to the address it came from, with the token of its link.
 */

import type { HostCommand } from './protocol';
import { encodeCommand, PROTOCOL_VERSION } from './protocol';
import type { Origin } from './session';
import type { Transport, TransportSink } from './transport';
import { PackTransport, createLineDecoder } from './transport';

/**
 * This page was served by dogd itself (a phone, dogd --listen-lan): dogd
 * names itself in it (<meta name="hwdog-dogd">, dogd/src/api/ui.rs).
 */
export const DOGD_HERE: boolean = typeof document !== 'undefined' && document.querySelector('meta[name="hwdog-dogd"]') !== null;

/** Where dogd is: this machine, or the computer that served this page. */
export const DOGD_URL = DOGD_HERE ? location.origin : 'http://127.0.0.1:4782';

/** The pairing of this page with the dogd that served it, kept for that address only. */
export const PAIR_KEY = 'hwdog.dogd.pair';

/**
 * The token a phone shows dogd. It came in the link the phone opened,
 * after '#': a browser never sends that part, so it is in no request and no
 * log. It is kept in this page's storage (an address's own) and taken off
 * the address bar, so a screenshot or a shared address does not carry it.
 */
export function takePairing(
  loc: Pick<Location, 'hash' | 'pathname' | 'search'>,
  store: Pick<Storage, 'getItem' | 'setItem'> | null,
  replace: (url: string) => void,
): string | null {
  const m = /(?:^#|&)pair=([0-9a-f]{16,128})(?:&|$)/i.exec(loc.hash);
  if (m) {
    try {
      store?.setItem(PAIR_KEY, m[1]!);
    } catch {
      // storage refused (private window): the pairing lasts as long as the tab
    }
    replace(loc.pathname + loc.search);
    return m[1]!;
  }
  try {
    return store?.getItem(PAIR_KEY) ?? null;
  } catch {
    return null;
  }
}

let token: string | null = null;
if (DOGD_HERE) {
  let store: Storage | null = null;
  try {
    store = localStorage;
  } catch {
    store = null;
  }
  token = takePairing(location, store, (url) => history.replaceState(history.state, '', url));
}

/** This page is paired with the dogd that served it (a phone with its token). */
export const dogdPaired = (): boolean => token !== null;

/** Forget the pairing: the next request is refused until a code is scanned again. */
export function forgetPairing(): void {
  token = null;
  try {
    localStorage.removeItem(PAIR_KEY);
  } catch {
    // nothing kept
  }
}

/** This page's address is this machine (127.0.0.1, localhost, [::1]). */
export const onThisMachine = (host: string): boolean => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host);

/** A request to dogd, with the token when this page has one (a phone). */
function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (!token) return fetch(url, init);
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

/** dogd refused this phone: its token changes each time it starts. */
export const UNPAIRED =
  'dogd did not accept this phone: it makes a new code each time it starts. On the computer, run dogd phone and scan the code it shows';

/** What a refusal says, in words that name the way out. */
async function refusal(what: string, res: Response): Promise<Error> {
  if (res.status === 401) return new Error(UNPAIRED);
  return new Error(`${what}: ${res.status} ${await res.text()}`);
}

/** The device id of dogd --source host: this computer, for the network. */
export const HOST_DEVICE = 'HOST';

export interface DogdLink {
  /** Its place among dogd's links: D1, D2... (older dogd: absent, one link). */
  dog?: string;
  state: 'NONE' | 'CONNECTING' | 'ONLINE' | 'LOST';
  source: string;
  origin: Origin;
  label: string;
  device: { device: string; rev: string; fw: string; proto: number } | null;
  epoch: number;
  reason: string | null;
}

/** dogd answers on this machine in milliseconds: past this, it is hung, and that is said. */
const DOGD_ANSWER_MS = 4000;

/** dogd does not answer: where to look depends on where it runs. */
const unreachable = (host: string) =>
  DOGD_HERE
    ? `dogd at ${host} does not answer: the computer is asleep or off the Wi-Fi, or dogd stopped. Start it again there (dogd serve --listen-lan ...) and scan its new code`
    : `no dogd at ${host}. Start it on this computer: dogd serve --source host (its network), or --source serial:PORT (a probe). docs/DOGD.md`;

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await call(url, { cache: 'no-store', signal: AbortSignal.timeout(DOGD_ANSWER_MS) });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') throw new Error(`dogd at ${new URL(url).host} did not answer within ${DOGD_ANSWER_MS / 1000} s: it is starting, or hung. Restart it: docs/DOGD.md`);
    throw new Error(unreachable(new URL(url).host));
  }
  if (!res.ok) throw await refusal('dogd', res);
  return (await res.json()) as T;
}

const LINK_STATES = ['NONE', 'CONNECTING', 'ONLINE', 'LOST'] as const;

/**
 * A link as dogd describes it, checked: what goes into a recording's
 * header must be what the reader accepts later (origin PHYSICAL or
 * SIMULATED, a Dog id D1..D99, a label of 256 characters at most). A dogd
 * of another version, or another service on its port, is refused here.
 */
export function checkLink(v: unknown): DogdLink {
  const bad = (why: string) => new Error(`dogd answered something that is not a link (${why}): another version, or another program on port 4782?`);
  if (typeof v !== 'object' || v === null) throw bad('not an object');
  const l = v as Record<string, unknown>;
  if (!LINK_STATES.includes(l['state'] as (typeof LINK_STATES)[number])) throw bad('state');
  if (l['origin'] !== 'PHYSICAL' && l['origin'] !== 'SIMULATED') throw bad(`origin ${String(l['origin'])}`);
  if (l['dog'] !== undefined && (typeof l['dog'] !== 'string' || !/^D[1-9][0-9]?$/.test(l['dog']))) throw bad('dog');
  if (typeof l['source'] !== 'string' || typeof l['label'] !== 'string') throw bad('source / label');
  return { ...(l as unknown as DogdLink), label: (l['label'] as string).slice(0, 256), source: (l['source'] as string).slice(0, 256) };
}

export const dogdLink = async (base = DOGD_URL): Promise<DogdLink> => checkLink(await getJson<unknown>(`${base}/v1/link`));

/** What a phone needs, as dogd gives it on its own computer (GET /v1/pair). */
export interface DogdPair {
  /** Open to the network (dogd --listen-lan). */
  lan: boolean;
  /** This dogd serves the interface (built with it). */
  ui: boolean;
  port: number;
  /** One per address of the computer a phone may reach: the link (token after '#') and its code. */
  phones?: { iface: string; address: string; link: string; svg: string | null }[];
}

/**
 * The phone link and code. dogd gives them to a terminal or to the page it
 * served on its own computer only: from another site, even an allowed one,
 * it refuses (the code lets another machine in).
 */
export const dogdPair = (base = DOGD_URL): Promise<DogdPair> => getJson<DogdPair>(`${base}/v1/pair`);

/** Is dogd running on this computer? Its version when it answers (nothing is started by asking). */
export const dogdHealth = (base = DOGD_URL): Promise<{ dogd: string; hdp: number; status: string }> => getJson(`${base}/v1/health`);

/** Every link dogd holds, D1 first. A dogd older than packs has one: /v1/link. */
export async function dogdLinks(base = DOGD_URL): Promise<DogdLink[]> {
  try {
    const links = (await getJson<{ links?: unknown }>(`${base}/v1/links`)).links;
    if (!Array.isArray(links)) throw new Error('dogd answered something that is not its links: another version, or another program on port 4782?');
    return links.map(checkLink);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('dogd: 404')) return [{ ...(await dogdLink(base)), dog: 'D1' }];
    throw e;
  }
}

const notOnline = (l: DogdLink) => `dogd ${l.dog ?? 'D1'} ${l.source} is not online (${l.reason ?? l.state})`;

/**
 * Whatever dogd holds, as one transport: one link is one device; two or
 * more are a pack, every Dog on its own stream. A pack starts with every
 * Dog online: one missing at the start would be a hole nobody sees.
 */
export async function connectDogd(base = DOGD_URL): Promise<Transport> {
  const links = (await dogdLinks(base)).filter((l) => l.state !== 'NONE');
  if (links.length === 0) throw new Error('dogd has no device online (no source: dogd serve --source ...)');
  const offline = links.find((l) => l.state !== 'ONLINE');
  if (offline) throw new Error(notOnline(offline));
  if (links.length === 1) return DogdTransport.prepare(base);
  return new PackTransport(links.map((l) => ({ dog: l.dog!, link: DogdTransport.of(base, l) })));
}

/** Whether a session's evidence came through dogd (its store then keeps the file). */
export const viaDogd = (t: Transport | null): boolean =>
  t instanceof DogdTransport || (t instanceof PackTransport && t.links.every((l) => l.kind === 'DOGD'));

/**
 * Why the HDP socket closed, in words that name who dropped: dogd gives a
 * reason when it closes on purpose (the device behind it was lost, the
 * client was too slow); with none and code 1006, dogd itself went away.
 */
export function dogdClosed(code: number, reason: string): string {
  if (reason) return reason;
  if (code === 1006) return 'dogd stopped answering: it quit or was stopped, or the connection to it dropped';
  return `dogd closed the HDP socket (${code})`;
}

/** Hand a finished .hdlog to dogd's local store. The file is the evidence; dogd indexes it. */
export async function dogdStore(recording: string, hdlog: string, base = DOGD_URL): Promise<void> {
  const res = await call(`${base}/v1/sessions/${encodeURIComponent(recording)}/hdlog`, {
    method: 'PUT',
    headers: { 'content-type': 'application/x-ndjson' },
    body: hdlog,
  });
  if (!res.ok) throw await refusal('dogd store', res);
}

export class DogdTransport implements Transport {
  readonly kind = 'DOGD' as const;
  label = 'DOGD';
  /** Told by dogd: a serial port is PHYSICAL; a TCP source is what the operator declared. */
  origin: Origin = 'PHYSICAL';

  private socket: WebSocket | null = null;
  private closing = false;

  /** undefined: dogd's first link, on /v1/hdp, as before packs. */
  private constructor(
    readonly base: string,
    readonly dog?: string,
  ) {}

  /** One Dog of a pack: its own link, its own stream. */
  static of(base: string, link: DogdLink): DogdTransport {
    const t = new DogdTransport(base, link.dog);
    t.label = link.label;
    t.origin = link.origin;
    return t;
  }

  private async link(): Promise<DogdLink> {
    if (this.dog === undefined) return dogdLink(this.base);
    const link = (await dogdLinks(this.base)).find((l) => l.dog === this.dog);
    if (!link) throw new Error(`dogd has no link ${this.dog} any more`);
    return link;
  }

  /**
   * Ask dogd which device it holds before the session starts: the session
   * header records where its evidence comes from, before the first frame.
   */
  static async prepare(base = DOGD_URL): Promise<DogdTransport> {
    const t = new DogdTransport(base);
    const link = await dogdLink(base);
    if (link.state !== 'ONLINE') throw new Error(`dogd has no device online (${link.reason ?? link.state})`);
    t.label = link.label;
    t.origin = link.origin;
    return t;
  }

  async open(sink: TransportSink): Promise<void> {
    const link = await this.link();
    if (link.state !== 'ONLINE') throw new Error(this.dog === undefined ? `dogd has no device online (${link.reason ?? link.state})` : notOnline(link));
    if (link.origin !== this.origin) throw new Error(`dogd source changed to ${link.origin} since the session started`);

    const path = this.dog === undefined ? '/v1/hdp' : `/v1/hdp/${encodeURIComponent(this.dog)}`;
    // A browser sets no header on a WebSocket: a phone shows its token in the query.
    const query = token ? `?token=${encodeURIComponent(token)}` : '';
    const socket = new WebSocket(`${this.base.replace(/^http/, 'ws')}${path}${query}`);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    const decoder = new TextDecoder();
    const lines = createLineDecoder(sink);

    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onclose = (e) => reject(new Error(dogdClosed(e.code, e.reason)));
      socket.onerror = () => reject(new Error('dogd HDP socket failed'));
    });
    socket.onmessage = (e) => {
      lines.push(typeof e.data === 'string' ? e.data : decoder.decode(new Uint8Array(e.data as ArrayBuffer), { stream: true }));
    };
    socket.onclose = (e) => {
      this.socket = null;
      if (!this.closing) sink.lost(dogdClosed(e.code, e.reason));
    };
    socket.onerror = null;
    this.send({ cmd: 'hello', proto: PROTOCOL_VERSION });
  }

  send(cmd: HostCommand): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(encodeCommand(cmd));
  }

  async close(): Promise<void> {
    this.closing = true;
    this.socket?.close(1000, 'session closed');
    this.socket = null;
  }
}


/** A USB device plugged into the computer dogd runs on (GET /v1/usb). */
export interface HostUsbDevice {
  port: string;
  vid: number;
  pid: number;
  manufacturer: string | null;
  product: string | null;
  serial: string | null;
  speed: string | null;
  cls: string;
  power: string | null;
  max_ma: number | null;
  /** Every interface of its configuration by class (VIDEO, MSC, CDC...). Absent from an older dogd. */
  interfaces?: string[];
}

/** The USB devices of dogd's computer. supported false: not read on that system. */
export async function dogdUsb(base = DOGD_URL): Promise<{ supported: boolean; devices: HostUsbDevice[] }> {
  const res = await call(`${base}/v1/usb`);
  if (!res.ok) throw await refusal('dogd usb', res);
  return (await res.json()) as { supported: boolean; devices: HostUsbDevice[] };
}

// ------------------------------------------------------------------ BLE

/** dogd's Bluetooth scanner (BlueZ on Linux; Windows and macOS, their own stack). supported false: not on this system. */
export interface DogdBleStatus {
  supported: boolean;
  state: 'unsupported' | 'no_adapter' | 'permission' | 'ready' | 'scanning' | 'error';
  adapter: string | null;
  detail: string;
}

/** One advertisement report, as BlueZ gave it to dogd. Times are dogd's (same computer). */
export interface DogdBleObservation {
  seq: number;
  mono_ms: number;
  wall_ms: number;
  adapter: string;
  address: string;
  address_type: 'public' | 'random' | null;
  name: string | null;
  alias: string | null;
  rssi: number | null;
  tx_power: number | null;
  uuids: string[];
  /** company id (decimal) -> hex bytes */
  manufacturer: Record<string, string>;
  /** service UUID -> hex bytes */
  service_data: Record<string, string>;
}

export const dogdBleStatus = (base = DOGD_URL): Promise<DogdBleStatus> => getJson<DogdBleStatus>(`${base}/v1/ble/status`);

/** Start or stop dogd's scan. Discovery on the adapter: nothing is sent to any device. */
export async function dogdBleScan(on: boolean, base = DOGD_URL): Promise<DogdBleStatus> {
  let res: Response;
  try {
    res = await call(`${base}/v1/ble/scan`, { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: on ? 'start' : 'stop' });
  } catch {
    throw new Error(DOGD_HERE ? unreachable(new URL(base).host) : 'no dogd on this computer: start it (docs/INSTALL.md)');
  }
  if (!res.ok) throw await refusal('dogd ble', res);
  return (await res.json()) as DogdBleStatus;
}

/** Reports after `since`, oldest first; `lost`: reports dogd had to drop (its buffer was full). */
export const dogdBleObservations = (since: number, base = DOGD_URL): Promise<{ now_mono_ms: number; next: number; lost: number; observations: DogdBleObservation[] }> =>
  getJson(`${base}/v1/ble/observations?since=${since}`);

// ------------------------------------------------------------------ LAN (Camera Sniffer)

/** One IPv4 network of dogd's computer, and why a scan of it would be refused (null: allowed). */
export interface DogdLanIface {
  name: string;
  address: string;
  prefix: number;
  network: string;
  up: boolean;
  private: boolean;
  loopback: boolean;
  refused: string | null;
}

export interface DogdLanStatus {
  supported: boolean;
  state: 'unsupported' | 'idle' | 'scanning' | 'done' | 'cancelled' | 'error';
  detail: string;
  scan: number;
  iface: string | null;
  methods: string[];
  step: string | null;
  done: number;
  total: number | null;
  started_wall_ms: number | null;
  finished_wall_ms: number | null;
  oui_source: string | null;
}

/** What a device said about itself, as dogd received it. */
export interface DogdLanObservation {
  seq: number;
  scan: number;
  mono_ms: number;
  wall_ms: number;
  kind: 'neighbor' | 'mdns' | 'ssdp' | 'upnp' | 'wsd' | 'service' | 'note';
  method: string;
  iface: string;
  ip: string | null;
  mac: string | null;
  vendor: string | null;
  vendor_source: string | null;
  name: string | null;
  service: string | null;
  port: number | null;
  fields: Record<string, string>;
  raw: string | null;
}

export const dogdLanInterfaces = (base = DOGD_URL): Promise<{ supported: boolean; interfaces: DogdLanIface[]; detail?: string }> => getJson(`${base}/v1/lan/interfaces`);

export const dogdLanStatus = (base = DOGD_URL): Promise<DogdLanStatus> => getJson<DogdLanStatus>(`${base}/v1/lan/status`);

/** Start a scan of one interface with the chosen methods, or stop the running one. */
export async function dogdLanScan(req: { action: 'start'; iface: string; methods: string[] } | { action: 'stop' }, base = DOGD_URL): Promise<DogdLanStatus> {
  let res: Response;
  try {
    res = await call(`${base}/v1/lan/scan`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
  } catch {
    throw new Error(DOGD_HERE ? unreachable(new URL(base).host) : 'no dogd on this computer: start it (docs/INSTALL.md)');
  }
  if (!res.ok) throw res.status === 401 ? new Error(UNPAIRED) : new Error(await res.text());
  return (await res.json()) as DogdLanStatus;
}

export const dogdLanObservations = (since: number, base = DOGD_URL): Promise<{ now_mono_ms: number; next: number; lost: number; observations: DogdLanObservation[] }> =>
  getJson(`${base}/v1/lan/observations?since=${since}`);
