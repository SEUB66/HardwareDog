/**
 * HARDWARE DOG / HOME
 *
 * Nothing connected: the brand banners, the dog's TV, one line on what
 * this is, the tools one tap away with what this device can really do, and the start
 * guide folded underneath. Three states are kept apart, never summed up
 * as one "OFFLINE": a device (none connected yet), dogd (running on this
 * computer or not) and this browser's network (which Hardware Dog does
 * not need once loaded). When a session runs, STATUS shows it instead:
 * nothing here pushes the instrument down.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Screen } from '../../core/commands';
import { bluetoothApi } from '../../core/ble/webbt';
import { gamepadApi } from '../../core/usbid/gamepad';
import { webUsb } from '../../core/usbid/webusb';
import { DOGD_HERE, UNPAIRED, dogdHealth } from '../../core/dogd';
import { deviceInfo, type Support } from '../../core/device';
import { dogdGet } from '../../core/getdogd';
import { PhonePair } from '../components/PhonePair';
import type { Lang } from '../../core/lab/rules';
import { webSerialSupported } from '../../core/webserial';
import { BannerCarousel } from '../brand/BannerCarousel';
import { HOME_SLIDES } from '../brand/slides';
import { Icon } from '../components/Icon';
import { InstallCard } from '../Pwa';
import { DeviceTable, TAG, deviceLine, useDeviceCheck } from '../components/DeviceCheck';
import { Tag } from '../components/Tag';

/** unpaired: the dogd that served this phone answered, but refused it (no code, or an old one). */
export type DogdState = 'checking' | 'running' | 'absent' | 'unpaired';

interface HomeProps {
  lang: Lang;
  reducedMotion: boolean;
  /** Sessions kept in this browser. */
  sessions: number;
  onConsole: () => void;
  onNetwork: () => void;
  onProbe: () => void;
  onDogd: () => void;
  onOpen: (file: File) => void;
  onDemo: () => void;
  onTour: () => void;
  onGo: (s: Screen) => void;
  /** The browser's USB chooser, then the Devices Lab: called from the click (the browser wants a gesture). */
  onIdentify: () => void;
  /** The Devices Lab's controllers. */
  onControllers: () => void;
  /** A fault to show first (a source that failed). */
  children?: ComponentChildren;
  /** The companion's TV, in its place on the home. */
  tv?: ComponentChildren;
}

type T = Record<Lang, string>;
const t = (x: T, lang: Lang) => x[lang];

const TEXT = {
  tagline: {
    en: 'YOUR HARDWARE. YOUR TOOLS. YOUR RULES.',
    fr: 'VOTRE MATÉRIEL. VOS OUTILS. VOS RÈGLES.',
  },
  values: {
    en: 'Local-first. No account. No subscription.',
    fr: 'Local d’abord. Sans compte. Sans abonnement.',
  },
  privacy: {
    en: 'Your diagnostics stay on your machine. You control the export.',
    fr: 'Vos diagnostics restent sur votre machine. Vous contrôlez l’export.',
  },
  banners: {
    en: 'Hardware Dog: what it stands for',
    fr: 'Hardware Dog : ses valeurs',
  },
  tools: { en: 'TOOLS', fr: 'OUTILS' },
  sources: { en: 'Other sources', fr: 'Autres sources' },
  demo: { en: 'TRY THE DEMO', fr: 'ESSAYER LA DÉMO' },
} satisfies Record<string, T>;

/** Is dogd answering on this computer? Asked when the home opens, and on request. */
function useDogd(): [DogdState, string | null, () => void] {
  const [state, setState] = useState<DogdState>('checking');
  const [version, setVersion] = useState<string | null>(null);
  const ask = () => {
    setState('checking');
    dogdHealth().then(
      (h) => {
        setVersion(h.dogd);
        setState('running');
      },
      (e: unknown) => setState(e instanceof Error && e.message === UNPAIRED ? 'unpaired' : 'absent'),
    );
  };
  useEffect(ask, []);
  return [state, version, ask];
}

/** dogd in a few words: where it is, and whether it answers this device. */
function dogdChip(dogd: DogdState, host: string | null, phone: boolean, lang: Lang): string {
  const fr = lang === 'fr';
  switch (dogd) {
    case 'checking':
      return fr ? 'vérification…' : 'checking…';
    case 'running':
      if (host) return fr ? `sur ${host}` : `on ${host}`;
      return fr ? 'en marche' : 'running';
    case 'unpaired':
      return fr ? 'code à scanner' : 'scan its code';
    case 'absent':
      if (host) return fr ? `${host} ne répond pas` : `${host} does not answer`;
      if (phone) return fr ? 'sur votre ordinateur' : 'on your computer';
      return fr ? 'absent sur cet ordinateur' : 'not on this computer';
  }
}

/** dogd in one sentence, for the network tool: where it runs and what to do. */
function dogdLine(dogd: DogdState, host: string | null, phone: boolean, version: string | null, os: string, lang: Lang): string {
  const fr = lang === 'fr';
  const v = version ? ` (v${version})` : '';
  switch (dogd) {
    case 'checking':
      return fr ? 'dogd : vérification…' : 'dogd: checking…';
    case 'running':
      if (host) return fr ? `dogd de votre ordinateur (${host}) répond${v}.` : `dogd on your computer (${host}) answers${v}.`;
      return fr ? `dogd tourne sur cet ordinateur${v}.` : `dogd is running on this computer${v}.`;
    case 'unpaired':
      return fr
        ? `dogd sur ${host ?? 'l’ordinateur'} ne reconnaît pas ce téléphone : sur l’ordinateur, lancez dogd phone et scannez le code.`
        : `dogd at ${host ?? 'the computer'} does not know this phone: on the computer, run dogd phone and scan the code.`;
    case 'absent':
      if (host) return fr ? `dogd sur ${host} ne répond pas : ordinateur en veille, ou dogd arrêté.` : `dogd at ${host} does not answer: the computer sleeps, or dogd stopped.`;
      if (phone) return fr ? 'dogd tourne sur un ordinateur : ce téléphone l’utilise par le Wi-Fi.' : 'dogd runs on a computer: this phone uses it over the Wi-Fi.';
      return `${fr ? 'dogd ne répond pas sur cet ordinateur.' : 'dogd does not answer on this computer.'} ${dogdGet(os).how[lang]}`;
  }
}

/** What works on this device, one line open to the full table. */
function HomeDevice({ lang, dogd }: { lang: Lang; dogd: DogdState }) {
  const { info, caps, working } = useDeviceCheck(dogd);
  const fr = lang === 'fr';
  return (
    <details class="home-device">
      <summary>
        <span class="home-state-k">{fr ? 'CET APPAREIL' : 'THIS DEVICE'}</span> {deviceLine(info)} ·{' '}
        {fr ? `${working} outils sur ${caps.length} fonctionnent ici` : `${working} of ${caps.length} tools work here`}
      </summary>
      <DeviceTable caps={caps} />
    </details>
  );
}

function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

interface CardProps {
  icon: string;
  title: string;
  text: string;
  /** What this device can do for it, said plainly; wait: still asking (dogd). */
  can: { ok: boolean | null; text: string; wait?: boolean };
  children: ComponentChildren;
  tone?: 'pink' | 'cyan';
  lang: Lang;
}

/** The card's verdict, in THIS DEVICE's words: works here, partly (elsewhere), or not. */
const verdict = (can: CardProps['can']): Support => (can.wait ? 'CHECKING' : can.ok === true ? 'YES' : can.ok === false ? 'NO' : 'PARTIAL');

function ToolCard({ icon, title, text, can, children, tone = 'cyan', lang }: CardProps) {
  const v = verdict(can);
  return (
    <article class={`tool-card tone-${tone}${can.ok === false ? ' not-here' : ''}`}>
      <header class="tool-head">
        <span class="tool-icon" aria-hidden="true">
          <Icon name={icon} size={22} />
        </span>
        <h3 class="tool-title">{title}</h3>
        <span class="tool-here">
          <span class="tool-here-k">{lang === 'fr' ? 'ICI' : 'HERE'}</span>
          <Tag status={TAG[v].status} label={TAG[v].label} />
        </span>
      </header>
      <p class="tool-text">{text}</p>
      <p class={`tool-can ${can.ok === true ? 'ok' : can.ok === false ? 'no' : 'unknown'}`}>{can.text}</p>
      <div class="tool-actions">{children}</div>
    </article>
  );
}

export function Home({ lang, reducedMotion, sessions, onConsole, onNetwork, onProbe, onDogd, onOpen, onDemo, onTour, onGo, onIdentify, onControllers, children, tv }: HomeProps) {
  const file = useRef<HTMLInputElement>(null);
  const [dogd, dogdVersion, askDogd] = useDogd();
  const online = useOnline();
  const serial = webSerialSupported();
  const bluetooth = bluetoothApi() !== null;
  const usb = webUsb() !== null;
  const pads = gamepadApi() !== null && (typeof isSecureContext === 'undefined' || isSecureContext);
  const fr = lang === 'fr';
  // A phone or a tablet: dogd is on a computer, reached over the Wi-Fi (or this page came from it).
  const here = deviceInfo(navigator);
  const phone = here.form !== 'computer';
  const get = dogdGet(here.os);
  const host = DOGD_HERE ? location.hostname : null;
  const demoBtn = (
    <button class="btn demo-btn" onClick={onDemo}>
      {t(TEXT.demo, lang)}
    </button>
  );
  const serialNo = fr ? 'Web Serial absent ici : il faut Chrome ou Edge sur un ordinateur.' : 'No Web Serial here: it needs Chrome or Edge on a computer.';
  const dogdText = dogdLine(dogd, host, phone, dogdVersion, here.os, lang);

  return (
    <div class="home">
      {children}
      <div class="home-top">
        <BannerCarousel slides={HOME_SLIDES} label={t(TEXT.banners, lang)} lang={lang} reducedMotion={reducedMotion} priority sizes="(max-width: 1099px) 100vw, 58vw" class="home-banners" />

        {tv && <div class="home-tv">{tv}</div>}
        <section class="home-hero" aria-labelledby="home-tagline">
          <h1 id="home-tagline" class="home-tagline">
            {t(TEXT.tagline, lang)}
          </h1>
          <p class="home-values">{t(TEXT.values, lang)}</p>
          <p class="home-privacy">{t(TEXT.privacy, lang)}</p>
        </section>

        <ul class="home-states" aria-label={fr ? 'États' : 'States'}>
          <li class="home-state">
            <span class="home-state-k">INSTRUMENT</span>
            <span class="home-state-v unknown">{fr ? 'aucune source branchée' : 'no source connected'}</span>
          </li>
          <li class="home-state">
            <span class="home-state-k">DOGD</span>
            <span class={`home-state-v ${dogd === 'running' ? 'ok' : dogd === 'absent' || dogd === 'unpaired' ? 'warn' : 'unknown'}`}>
              {dogdChip(dogd, host, phone, lang)}
            </span>
            {dogd !== 'checking' && (
              <button class="link home-state-act" onClick={askDogd}>
                {fr ? 'revérifier' : 'check again'}
              </button>
            )}
          </li>
          <li class="home-state">
            <span class="home-state-k">{fr ? 'NAVIGATEUR' : 'BROWSER'}</span>
            <span class={`home-state-v ${online ? 'ok' : 'warn'}`}>
              {online ? (fr ? 'en ligne' : 'online') : fr ? 'hors ligne : l’outil chargé fonctionne' : 'offline: what is loaded keeps working'}
            </span>
          </li>
        </ul>
      </div>

      <HomeDevice lang={lang} dogd={dogd} />

      <InstallCard lang={lang} />

      <section class="home-tools" aria-labelledby="home-tools-title">
        <h2 id="home-tools-title" class="home-h2">
          {t(TEXT.tools, lang)}
        </h2>
        <div class="tool-grid">
          <ToolCard
            lang={lang}
            icon="DEVICES"
            title={fr ? 'IDENTIFIER UN APPAREIL' : 'IDENTIFY A DEVICE'}
            text={
              fr
                ? 'Branchez un téléphone, une manette, une carte : il dit ce qu’il est et dans quel mode. Un téléphone en fastboot donne son modèle et l’état de son verrou, en lecture seule.'
                : 'Plug in a phone, a controller, a board: it says what it is and which mode it is in. A phone in fastboot gives its model and lock state, read only.'
            }
            can={
              usb
                ? { ok: true, text: fr ? 'WebUSB disponible : choisissez l’appareil dans la liste du navigateur. Manettes aussi.' : 'WebUSB available: pick the device in the browser’s list. Controllers too.' }
                : pads
                  ? { ok: null, text: fr ? 'Manettes : oui. USB : il faut Chrome, Edge ou Opera sur un ordinateur (ou Android).' : 'Controllers: yes. USB: it needs Chrome, Edge or Opera on a computer (or Android).' }
                  : { ok: false, text: fr ? 'Ni WebUSB ni manettes sur cette page : il faut un navigateur récent, en https.' : 'No WebUSB and no controllers on this page: it needs a current browser, over https.' }
            }
          >
            <button class="btn primary" onClick={onIdentify} disabled={!usb}>
              {fr ? 'CHOISIR UN APPAREIL USB' : 'PICK A USB DEVICE'}
            </button>
            <button class="btn" onClick={onControllers} disabled={!pads}>
              {fr ? 'MANETTES' : 'CONTROLLERS'}
            </button>
          </ToolCard>

          <ToolCard
            lang={lang}
            icon="SERIAL"
            tone="pink"
            title="SERIAL CONSOLE"
            text={fr ? 'La console série de n’importe quelle carte : Arduino, ESP32, routeur. Sans sonde.' : 'The serial console of any board: Arduino, ESP32, a router. No probe needed.'}
            can={
              serial
                ? {
                    ok: true,
                    text: fr ? 'Web Serial disponible sur ce navigateur.' : 'Web Serial available in this browser.',
                  }
                : { ok: false, text: serialNo }
            }
          >
            <button class="btn primary" onClick={onConsole} disabled={!serial}>
              {fr ? 'OUVRIR LA CONSOLE' : 'OPEN THE CONSOLE'}
            </button>
            {!serial && demoBtn}
          </ToolCard>

          <ToolCard
            lang={lang}
            icon="NET"
            title={fr ? 'RÉSEAU · USB' : 'NETWORK · USB'}
            text={
              phone || host
                ? fr
                  ? 'Le réseau de votre ordinateur (lien, DHCP, passerelle, DNS, Internet) et ses périphériques USB, par son dogd.'
                  : 'Your computer’s network (link, DHCP, gateway, DNS, Internet) and its USB devices, through its dogd.'
                : fr
                  ? 'Le réseau de cet ordinateur (lien, DHCP, passerelle, DNS, Internet) et ses périphériques USB, par dogd (Windows, macOS, Linux).'
                  : 'This computer’s network (link, DHCP, gateway, DNS, Internet) and its USB devices, through dogd (Windows, macOS, Linux).'
            }
            can={{
              ok: dogd === 'running' ? true : dogd === 'absent' || dogd === 'unpaired' ? (phone && !host ? null : false) : null,
              wait: dogd === 'checking',
              text: dogdText,
            }}
          >
            {dogd === 'absent' && !phone && !host && (
              // No dogd on this computer: the download for its system comes first.
              <a class="btn primary" href={get.url} rel="noopener">
                {fr ? `TÉLÉCHARGER DOGD · ${get.system}` : `DOWNLOAD DOGD · ${get.system}`}
              </a>
            )}
            <button class={dogd === 'absent' && !phone && !host ? 'btn' : 'btn primary'} onClick={onNetwork} disabled={dogd !== 'running'}>
              {phone || host ? (fr ? 'SURVEILLER L’ORDINATEUR' : 'WATCH THE COMPUTER') : fr ? 'SURVEILLER CET ORDINATEUR' : 'WATCH THIS COMPUTER'}
            </button>
            {dogd === 'absent' && demoBtn}
            {((phone && !host && dogd === 'absent') || dogd === 'unpaired') && (
              <details class="tool-how">
                <summary>{fr ? 'UTILISER LE DOGD DE MON ORDINATEUR' : 'USE MY COMPUTER’S DOGD'}</summary>
                <PhonePair lang={lang} phone />
              </details>
            )}
          </ToolCard>

          <ToolCard
            lang={lang}
            icon="BLE"
            title="BLUETOOTH LAB"
            text={fr ? 'Scanner, inspecter et lire les appareils Bluetooth LE autour de vous.' : 'Scan, inspect and read the Bluetooth LE devices around you.'}
            can={{
              ok: bluetooth || dogd === 'running',
              text: bluetooth
                ? fr
                  ? 'Web Bluetooth disponible ; la démo aussi.'
                  : 'Web Bluetooth available; the demo too.'
                : dogd === 'running'
                  ? fr
                    ? 'Pas de Web Bluetooth ici ; dogd scanne pour lui ; démo.'
                    : 'No Web Bluetooth here; dogd scans instead; demo.'
                  : fr
                    ? 'Pas de Web Bluetooth ici (Chrome ou Edge) : la démo marche partout.'
                    : 'No Web Bluetooth here (Chrome or Edge): the demo works anywhere.',
            }}
          >
            <button class="btn primary" onClick={() => onGo('BLE')}>
              {fr ? 'OUVRIR BLUETOOTH LAB' : 'OPEN BLUETOOTH LAB'}
            </button>
          </ToolCard>

          <ToolCard
            lang={lang}
            icon="FLIPPER"
            title="FLIPPER LAB"
            text={fr ? 'Fichiers, captures et infos d’un Flipper Zero en USB, avec la TV compagnon.' : 'Files, captures and info of a Flipper Zero over USB, with the companion TV.'}
            can={
              serial
                ? {
                    ok: true,
                    text: fr ? 'USB (Web Serial) disponible ; un Flipper de démo aussi.' : 'USB (Web Serial) available; a demo Flipper too.',
                  }
                : {
                    ok: false,
                    text: fr ? 'Pas de Web Serial ici : le Flipper de démo marche partout.' : 'No Web Serial here: the demo Flipper works anywhere.',
                  }
            }
          >
            <button class="btn primary" onClick={() => onGo('FLIPPER')}>
              {fr ? 'OUVRIR FLIPPER LAB' : 'OPEN FLIPPER LAB'}
            </button>
          </ToolCard>

          <ToolCard
            lang={lang}
            icon="CAMERA"
            tone="pink"
            title="CAMERA SNIFFER"
            text={fr ? 'Des indices de caméras : réseau, Bluetooth, USB, objets à inspecter, rapport.' : 'Clues of cameras: network, Bluetooth, USB, objects to inspect, a report.'}
            can={{
              ok: true,
              text:
                dogd === 'running'
                  ? fr
                    ? 'Catalogue et inspection hors ligne ; découverte réseau par dogd.'
                    : 'Offline catalog and inspection; network discovery through dogd.'
                  : fr
                    ? 'Catalogue et inspection hors ligne ; réseau de démo sans dogd.'
                    : 'Offline catalog and inspection; a demo network without dogd.',
            }}
          >
            <button class="btn primary" onClick={() => onGo('CAMERA')}>
              {fr ? 'OUVRIR CAMERA SNIFFER' : 'OPEN CAMERA SNIFFER'}
            </button>
          </ToolCard>

          <ToolCard
            lang={lang}
            icon="RECORDING"
            title={fr ? 'SESSIONS · RELECTURE' : 'SESSIONS · REPLAY'}
            text={fr ? 'Rejouer un enregistrement (.hdlog), en lecture seule, ou une session gardée dans ce navigateur.' : 'Replay a recording (.hdlog), read-only, or a session kept in this browser.'}
            can={{
              ok: true,
              text: fr ? `${sessions} session(s) gardée(s) dans ce navigateur.` : `${sessions} session(s) kept in this browser.`,
            }}
          >
            <button class="btn primary" onClick={() => file.current?.click()}>
              {fr ? 'OUVRIR UN FICHIER' : 'OPEN A RECORDING'}
            </button>
            <button class="btn" onClick={() => onGo('SETUP')}>
              {fr ? 'SESSIONS GARDÉES' : 'SAVED SESSIONS'}
            </button>
          </ToolCard>
        </div>

        <div class="home-sources">
          <span class="home-sources-k">{t(TEXT.sources, lang)}</span>
          <button class="btn" onClick={onProbe} disabled={!serial} title={serial ? undefined : serialNo}>
            <Icon name="WEB_SERIAL" size={15} /> {fr ? 'SONDE HARDWARE DOG' : 'HARDWARE DOG PROBE'}
          </button>
          <button class="btn" onClick={onDogd}>
            <Icon name="DOGD" size={15} /> {fr ? 'CONNECTER DOGD' : 'CONNECT DOGD'}
          </button>
          <button class="btn demo-btn" onClick={onDemo}>
            <Icon name="DEMO" size={15} /> {fr ? 'MODE DÉMO (SIMULÉ)' : 'DEMO MODE (SIMULATED)'}
          </button>
        </div>
      </section>

      <details class="home-guide">
        <summary>{fr ? 'Guide de démarrage · ce que fait Hardware Dog' : 'Start guide · what Hardware Dog does'}</summary>
        <div class="home-guide-body">
          <p>
            {fr
              ? 'Hardware Dog lit ce que dit votre matériel, le met sur une seule ligne de temps, et dit ce qui a mal tourné. Pas besoin de sonde pour commencer : la console série d’une carte, ou cet ordinateur (son réseau, ses périphériques USB) par dogd. Une sonde Hardware Dog ajoute l’alimentation, l’USB, l’I2C et le réseau de la carte elle-même.'
              : 'Hardware Dog reads what your hardware says, puts it on one timeline, and tells you what went wrong. No probe needed to start: a board’s serial console, or this computer (its network, its USB devices) through dogd. A Hardware Dog probe adds the power, USB, I2C and network of the board itself.'}
          </p>
          <ol class="start-steps">
            <li>
              <b>{fr ? 'Branchez' : 'Plug in'}</b>{' '}
              {fr
                ? 'une carte avec un port série USB (Arduino, ESP32, adaptateur USB-UART), ou surveillez cet ordinateur.'
                : 'a board with a USB serial port (Arduino, ESP32, a USB-UART adapter), or watch this computer.'}
            </li>
            <li>
              <b>{fr ? 'Observez' : 'Watch'}</b>{' '}
              {fr
                ? 'en direct : redémarrages, plantages, mauvais débit ; lien, DHCP, passerelle, DNS, Internet ; USB qui décroche.'
                : 'it live: resets, crashes, wrong baud rate; link, DHCP, gateway, DNS, Internet; USB devices that drop.'}
            </li>
            <li>
              <b>{fr ? 'Lisez' : 'Read'}</b> {fr ? 'le diagnostic : ce qui s’est passé, avec quelle certitude, quoi vérifier ensuite.' : 'the diagnosis: what happened, how sure, what to check next.'}
            </li>
          </ol>
          <p class="dim">
            {fr
              ? 'Où vont les données : le navigateur garde les réglages et les sessions (stockage local de cet appareil) ; dogd, s’il tourne, garde les siennes sur cet ordinateur. Vos diagnostics ne sont envoyés nulle part : un export est un fichier que vous téléchargez. Les tests réseau que vous lancez contactent les hôtes testés.'
              : 'Where data goes: this browser keeps settings and sessions (this device’s local storage); dogd, when it runs, keeps its own on this computer. Your diagnostics are sent nowhere: an export is a file you download. Network tests you start do reach the hosts they test.'}
          </p>
          <button class="btn" onClick={onTour}>
            {fr ? 'VISITE GUIDÉE' : 'TAKE THE TOUR'}
          </button>
        </div>
      </details>

      <input
        ref={file}
        class="sr-only"
        type="file"
        accept=".hdlog,application/x-ndjson"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const input = e.target as HTMLInputElement;
          const f = input.files?.[0];
          input.value = '';
          if (f) onOpen(f);
        }}
      />
    </div>
  );
}
