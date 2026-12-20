/**
 * HARDWARE DOG / DEVICES LAB
 *
 * What is plugged in, said by the device itself: a phone and the mode it
 * is in, a controller, a board, an adapter. In the browser, nothing to
 * install: WebUSB lists the USB devices (Chrome, Edge, Opera), the
 * Gamepad API the controllers (every browser). Read only: a phone in
 * fastboot is asked `getvar` questions and nothing else
 * (core/usbid/fastboot.ts).
 */

import { useEffect, useState } from 'preact/hooks';
import type { Screen } from '../../core/commands';
import type { Lab } from '../../core/lab/context';
import { usbWays } from '../../core/labways';
import type { FastbootReport } from '../../core/usbid/fastboot';
import { rumble, type PadLike } from '../../core/usbid/gamepad';
import { usbClassName, type UsbKind } from '../../core/usbid/identify';
import type { UsbEntry, UsbWatch } from '../../core/usbid/watch';
import { useDeviceCheck } from '../components/DeviceCheck';
import { Panel } from '../components/Panel';
import { Tag } from '../components/Tag';
import { LabLog } from './LabLog';
import { LabWays } from './LabWays';
import { SessionStrip } from './SessionStrip';
import { TvDocked, type TvPlacement } from './TvHost';
import { download } from './download';
import { useRev } from './useRev';

export const DEVICE_TOOLS = ['USB', 'CONTROLLERS', 'LOG'] as const;
export type DeviceTool = (typeof DEVICE_TOOLS)[number];

const TOOL_PURPOSE: Record<DeviceTool, string> = {
  USB: 'phones, boards, adapters',
  CONTROLLERS: 'gamepads, live',
  LOG: 'what was read, when',
};

const KIND: Record<UsbKind, string> = {
  PHONE: 'PHONE',
  PHONE_BOOT: 'PHONE · BOOT MODE',
  CONTROLLER: 'CONTROLLER',
  FLIPPER: 'FLIPPER',
  BOARD: 'BOARD',
  SERIAL: 'SERIAL',
  STORAGE: 'STORAGE',
  CAMERA: 'CAMERA',
  AUDIO: 'AUDIO',
  NETWORK: 'NETWORK',
  BLUETOOTH: 'BLUETOOTH',
  INPUT: 'INPUT',
  HUB: 'HUB',
  OTHER: 'USB DEVICE',
};

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
const time = (at: number) => new Date(at).toLocaleTimeString();

// ---------------------------------------------------------------- USB

function FastbootView({ entry, report, at }: { entry: UsbEntry; report: FastbootReport; at: number }) {
  const f = report.facts;
  const save = () => {
    const lines = [`# fastboot getvar, read by Hardware Dog at ${new Date(at).toISOString()}`, `# ${entry.identity.name} (${entry.identity.id})`, ...report.vars.map(([k, v]) => `${k}: ${v}`), ...report.refused.map(([k, why]) => `# ${k}: not given (${why})`)];
    download(`fastboot-${f.product ?? entry.identity.id}.txt`, 'text/plain', `${lines.join('\n')}\n`);
  };
  return (
    <section class="fastboot" aria-label="What the phone answered in fastboot">
      <p class="usb-k">
        FASTBOOT · WHAT THE PHONE ANSWERED <span class="dim">· read only · {time(at)}</span>
      </p>
      <dl class="kv">
        <dt>PRODUCT</dt>
        <dd>{f.product ?? 'not given'}</dd>
        <dt>SERIAL</dt>
        <dd class="mono">{f.serial ?? 'not given'}</dd>
        <dt>BOOTLOADER</dt>
        <dd class="mono">{f.bootloader ?? 'not given'}</dd>
        <dt>BASEBAND</dt>
        <dd class="mono">{f.baseband ?? 'not given'}</dd>
        <dt>LOCK</dt>
        <dd>
          {f.locked === null ? 'not given' : f.locked ? <Tag status="PASS" label="LOCKED" /> : <Tag status="WARN" label="UNLOCKED" />}
          {f.lockWords && <span class="dim"> {f.lockWords}</span>}
        </dd>
        {f.slot && (
          <>
            <dt>SLOT</dt>
            <dd>{f.slot}</dd>
          </>
        )}
      </dl>
      <details>
        <summary>ALL {report.vars.length} VARIABLES, AS THE PHONE GAVE THEM</summary>
        <div class="table-scroll">
          <table class="trace">
            <tbody>
              {report.vars.map(([k, v], i) => (
                <tr key={`${k}-${i}`}>
                  <td>{k}</td>
                  <td class="mono">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report.refused.length > 0 && <p class="note dim">Not given by this phone: {report.refused.map(([k]) => k).join(', ')}.</p>}
      </details>
      <div class="actions">
        <button class="btn" onClick={save}>
          SAVE AS TEXT
        </button>
      </div>
    </section>
  );
}

function UsbCard({ entry, usb, onTool, onGo }: { entry: UsbEntry; usb: UsbWatch; onTool: (t: DeviceTool) => void; onGo: (s: Screen) => void }) {
  const who = entry.identity;
  const fb = entry.fastboot;
  const s = entry.summary;
  return (
    <article class={`usb-card kind-${who.kind.toLowerCase()}${entry.plugged ? '' : ' is-gone'}`} aria-label={`${who.name}: ${who.what}`}>
      <header class="usb-card-head">
        <span class="usb-kind">{KIND[who.kind]}</span>
        <b class="usb-name">{who.name}</b>
        <span class="usb-id mono">{who.id}</span>
        <Tag status={entry.plugged ? 'PASS' : 'UNKNOWN'} label={entry.plugged ? 'PLUGGED' : 'UNPLUGGED'} />
      </header>
      <p class="usb-what">{who.what}</p>
      <dl class="kv usb-facts">
        <dt>MAKER</dt>
        <dd>{who.vendor ?? 'not in Hardware Dog’s list'}</dd>
        <dt>SERIAL</dt>
        <dd class="mono">{s.serial ?? 'not given'}</dd>
        <dt>USB</dt>
        <dd>
          {s.usb ?? '--'}
          {s.release && <span class="dim"> · device release {s.release}</span>}
        </dd>
      </dl>
      <p class="usb-basis">
        <span class="usb-k">HOW WE KNOW</span> {who.basis.join(' · ')}
      </p>
      {who.next && <p class="usb-next">{who.next}</p>}
      <div class="actions">
        {who.fastboot !== null && (
          <button class="btn primary" disabled={!entry.plugged || fb?.state === 'reading'} onClick={() => void usb.readFastboot(entry)}>
            {fb?.state === 'reading' ? 'READING…' : fb?.report ? 'READ AGAIN' : 'READ FASTBOOT INFO'}
          </button>
        )}
        {who.kind === 'CONTROLLER' && (
          <button class="btn" onClick={() => onTool('CONTROLLERS')}>
            SEE IT LIVE
          </button>
        )}
        {who.kind === 'FLIPPER' && (
          <button class="btn" onClick={() => onGo('FLIPPER')}>
            FLIPPER LAB
          </button>
        )}
        {(who.kind === 'BOARD' || who.kind === 'SERIAL') && (
          <button class="btn" onClick={() => onGo('SERIAL')}>
            SERIAL CONSOLE
          </button>
        )}
        <button class="btn" onClick={() => void usb.forget(entry)} title="This site no longer sees it, until it is picked again">
          FORGET
        </button>
      </div>
      {fb?.state === 'failed' && <p class="note warn">{fb.error}</p>}
      {fb?.report && <FastbootView entry={entry} report={fb.report} at={fb.at} />}
      {s.interfaces.length > 0 && (
        <details class="usb-functions">
          <summary>WHAT IT OFFERS: {s.interfaces.length} FUNCTION{s.interfaces.length > 1 ? 'S' : ''} (USB INTERFACES)</summary>
          <div class="table-scroll">
            <table class="trace">
              <thead>
                <tr>
                  <th>#</th>
                  <th>CLASS</th>
                  <th>SUB/PROTO</th>
                  <th>ITS NAME</th>
                </tr>
              </thead>
              <tbody>
                {s.interfaces.map((i) => (
                  <tr key={i.number}>
                    <td>{i.number}</td>
                    <td>{usbClassName(i.cls)}</td>
                    <td class="mono">
                      {hex2(i.sub)}/{hex2(i.proto)}
                    </td>
                    <td>{i.name ?? '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </article>
  );
}

function UsbTool({ lab, onTool, onGo }: { lab: Lab; onTool: (t: DeviceTool) => void; onGo: (s: Screen) => void }) {
  const usb = lab.devices.usb;
  useRev(usb);
  useEffect(() => usb.start(), [usb]);
  const { info, caps } = useDeviceCheck();
  const ways = usbWays(caps, info);
  const browser = ways.find((w) => w.id === 'browser');
  const plugged = usb.entries.filter((e) => e.plugged).length;
  return (
    <>
      <Panel title="USB DEVICES" info="USB devices this browser was shown, and what each one is, from what it declares: its ids, its names, the functions it offers. Read only." aside={plugged ? `${plugged} PLUGGED` : undefined}>
        <LabWays
          label="Ways to see USB devices on this device"
          ways={ways}
          act={(w) =>
            w.id === 'browser'
              ? { label: usb.picking ? 'CHOOSER OPEN…' : 'PICK A USB DEVICE', run: () => void usb.pick(), disabled: w.state !== 'YES' || usb.picking }
              : w.state === 'YES'
                ? { label: 'USB SCREEN', run: () => onGo('USB') }
                : info.form !== 'computer' && w.state !== 'CHECKING'
                  ? { label: 'PHONE SETUP', run: () => onGo('SETUP') }
                  : null
          }
        />
        {usb.error && <p class="note warn">{usb.error}</p>}
        {browser?.state === 'YES' && (
          <ul class="usb-hints" aria-label="Before picking">
            <li>
              <b>A phone</b> shows once it is unlocked, on a data cable (some cables only charge). Android: in its USB notification, pick <i>File transfer</i>. iPhone: tap <i>Trust</i>.
            </li>
            <li>
              <b>Its bootloader</b> (fastboot: power and volume down on most Android phones) shows too: READ FASTBOOT INFO then reads its model and lock state, without changing anything.
            </li>
            <li>
              <b>Not in the list?</b> The browser leaves some out (security keys, devices a system driver holds). A controller: CONTROLLERS, any browser.
            </li>
          </ul>
        )}
      </Panel>
      {usb.entries.length === 0 ? (
        <p class="note">{browser?.state === 'YES' ? 'Nothing picked yet: PICK A USB DEVICE opens the browser’s list of what is plugged in.' : 'This browser cannot list USB devices: the rows above say where it works. Controllers work here: CONTROLLERS.'}</p>
      ) : (
        <div class="usb-cards">
          {usb.entries.map((e) => (
            <UsbCard key={e.id} entry={e} usb={usb} onTool={onTool} onGo={onGo} />
          ))}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- controllers

interface PadFrame {
  index: number;
  id: string;
  mapping: string;
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
  rumble: boolean;
}

const snapshot = (p: PadLike): PadFrame => ({
  index: p.index,
  id: p.id,
  mapping: p.mapping,
  buttons: p.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
  axes: [...p.axes],
  rumble: !!p.vibrationActuator?.playEffect,
});

/** What changed enough to draw again: a button, a trigger by a tenth, a stick by a twentieth. */
const signature = (pads: readonly PadLike[]) => pads.map((p) => `${p.index}:${p.buttons.map((b) => (b.pressed ? 'x' : Math.round(b.value * 10))).join('')}:${p.axes.map((a) => Math.round(a * 20)).join(',')}`).join('|');

function Controllers({ lab }: { lab: Lab }) {
  const pads = lab.devices.pads;
  useRev(pads);
  const [frame, setFrame] = useState<PadFrame[]>([]);
  const [said, setSaid] = useState<Record<number, string>>({});
  useEffect(() => {
    pads.start();
    let raf = 0;
    let last = '';
    const loop = () => {
      const now = pads.poll();
      const sig = signature(now);
      if (sig !== last) {
        last = sig;
        setFrame(now.map(snapshot));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [pads]);
  const shake = async (index: number) => {
    const pad = pads.live().find((p) => p.index === index);
    const ok = pad ? await rumble(pad) : false;
    setSaid({ ...said, [index]: ok ? 'it rumbled (if you felt nothing: the browser sent it, the controller did not play it)' : 'this browser or this controller refused the rumble' });
  };
  const gone = pads.pads.filter((p) => !p.connected);
  if (!pads.available) {
    return (
      <Panel title="CONTROLLERS" info="Game controllers as the browser shows them (the Gamepad API), on USB or Bluetooth.">
        <p class="note warn">This browser has no Gamepad API. Any current browser has one: Chrome, Edge, Firefox, Safari.</p>
      </Panel>
    );
  }
  return (
    <>
      {frame.length === 0 && (
        <Panel title="CONTROLLERS" info="Game controllers as the browser shows them (the Gamepad API), on USB or Bluetooth. The browser shows none before a button is pressed.">
          <div class="pad-wait">
            <p class="pad-wait-big">PRESS ANY BUTTON ON THE CONTROLLER</p>
            <p>The browser shows no controller before a button is pressed: its rule, so that a page cannot list them in secret.</p>
            <ul class="usb-hints">
              <li>
                <b>USB:</b> plug it in, then press a button.
              </li>
              <li>
                <b>Bluetooth:</b> pair it with this device first (a PS5 controller: hold PS and Create until its light flashes, then pick it in the system’s Bluetooth settings).
              </li>
            </ul>
          </div>
        </Panel>
      )}
      {frame.map((p) => {
        const who = pads.pads.find((x) => x.index === p.index && x.id === p.id)?.identity;
        if (!who) return null;
        const sticks = Math.floor(p.axes.length / 2);
        return (
          <Panel key={`${p.index}-${p.id}`} title={`CONTROLLER ${p.index + 1}`} aside={<Tag status="LIVE" label="LIVE" />} info="One controller, live: what the browser reports about it, its buttons and sticks as they move.">
            <header class="usb-card-head">
              <span class="usb-kind">{who.what}</span>
              <b class="usb-name">{who.name}</b>
              <span class="usb-id mono">{who.id ?? 'ids not given by this browser'}</span>
            </header>
            <dl class="kv usb-facts">
              <dt>MAKER</dt>
              <dd>{who.vendor ?? (who.family === 'generic' ? 'not said' : who.family)}</dd>
              <dt>LAYOUT</dt>
              <dd>{p.mapping === 'standard' ? 'standard: the browser maps it, buttons named below' : 'its own: the browser does not map it, buttons by number'}</dd>
              <dt>INPUTS</dt>
              <dd>
                {p.buttons.length} buttons · {p.axes.length} axes
              </dd>
            </dl>
            <div class="pad-buttons" role="list" aria-label="Buttons">
              {p.buttons.map((b, i) => (
                <span key={i} role="listitem" class={`pad-btn${b.pressed ? ' on' : ''}`} style={{ '--v': String(b.value) }} aria-label={`${who.buttons[i]}${b.pressed ? ', pressed' : ''}`}>
                  {who.buttons[i]}
                </span>
              ))}
            </div>
            {sticks > 0 && (
              <div class="pad-sticks" aria-label="Sticks">
                {Array.from({ length: sticks }, (_, s) => {
                  const x = p.axes[s * 2] ?? 0;
                  const y = p.axes[s * 2 + 1] ?? 0;
                  return (
                    <figure key={s} class="pad-stick">
                      <span class="pad-stick-well" aria-hidden="true">
                        <i style={{ left: `${50 + x * 42}%`, top: `${50 + y * 42}%` }} />
                      </span>
                      <figcaption class="mono">
                        {sticks === 2 ? (s === 0 ? 'LEFT' : 'RIGHT') : `AXES ${s * 2}-${s * 2 + 1}`} {x.toFixed(2)} {y.toFixed(2)}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            )}
            <div class="actions">
              <button class="btn" disabled={!p.rumble} onClick={() => void shake(p.index)} title={p.rumble ? 'A short rumble' : 'This browser offers no rumble for it (Firefox has none)'}>
                TEST RUMBLE
              </button>
              {said[p.index] && <span class="dim">{said[p.index]}</span>}
            </div>
          </Panel>
        );
      })}
      {gone.length > 0 && <p class="note dim">Gone since: {gone.map((g) => g.identity.name).join(', ')}.</p>}
    </>
  );
}

// ---------------------------------------------------------------- the lab

export function DeviceLab({ lab, placement, reducedMotion, tool, onTool, onGo }: { lab: Lab; placement: TvPlacement; reducedMotion: boolean; tool: DeviceTool; onTool: (t: DeviceTool) => void; onGo: (s: Screen) => void }) {
  useRev(lab.devices.usb);
  useRev(lab.devices.pads);
  const count: Partial<Record<DeviceTool, number>> = {
    USB: lab.devices.usb.entries.filter((e) => e.plugged).length,
    CONTROLLERS: lab.devices.pads.pads.filter((p) => p.connected).length,
  };
  return (
    <div class="lab devices-lab">
      <header class="lab-title">
        <h1>
          DEVICES <b>LAB</b>
        </h1>
        <p>What is plugged in, said by the device itself: a phone and the mode it is in, a controller, a board. In this browser, nothing to install. Read only.</p>
      </header>
      <div class="lab-body">
        <div class="lab-main">
          <nav class="lab-tools" aria-label="Devices Lab tools">
            {DEVICE_TOOLS.map((t) => (
              <button key={t} aria-current={tool === t ? 'page' : undefined} onClick={() => onTool(t)} title={TOOL_PURPOSE[t]}>
                <span class="lab-tool-name">
                  {t}
                  {count[t] ? <span class="lab-tool-count"> {count[t]}</span> : null}
                </span>
                <span class="lab-tool-purpose">{TOOL_PURPOSE[t]}</span>
              </button>
            ))}
          </nav>
          <div class="lab-workspace">
            {tool === 'USB' && <UsbTool lab={lab} onTool={onTool} onGo={onGo} />}
            {tool === 'CONTROLLERS' && <Controllers lab={lab} />}
            {tool === 'LOG' && <LabLog lab={lab} only="DEVICES" />}
          </div>
        </div>
        <aside class="lab-side" aria-label="Companion TV">
          <TvDocked companion={lab.companion} registry={lab.registry} placement={placement} reducedMotion={reducedMotion} />
          <SessionStrip lab={lab} />
        </aside>
      </div>
    </div>
  );
}
