/**
 * HARDWARE DOG / A PHONE ON THE COMPUTER'S DOGD
 *
 * A phone cannot run dogd, and a page from the Internet cannot reach the
 * dogd of a computer on the network (an https page may not call plain http
 * there; 127.0.0.1 on a phone is the phone). dogd serves this interface
 * itself instead: started with --listen-lan, it shows a code; the phone
 * scans it and opens the interface from the computer, paired (core/dogd.ts).
 *
 * What is said depends on where this page is: on the phone that dogd
 * served (paired or not), on the computer in the page dogd served (the code
 * itself), or anywhere else (the steps).
 */

import { useEffect, useState } from 'preact/hooks';
import { deviceInfo } from '../../core/device';
import { DOGD_HERE, dogdPair, dogdPaired, forgetPairing, onThisMachine, type DogdPair } from '../../core/dogd';
import { dogdPhoneStart } from '../../core/getdogd';
import type { Lang } from '../../core/lab/rules';

type T = Record<Lang, string>;

const TEXT = {
  steps: { en: 'On the computer, on the same Wi-Fi as this phone:', fr: 'Sur l’ordinateur, sur le même Wi-Fi que ce téléphone :' },
  scan: {
    en: 'It shows a code: scan it with this phone’s camera. Hardware Dog opens from the computer, connected.',
    fr: 'Il affiche un code : scannez-le avec l’appareil photo du téléphone. Hardware Dog s’ouvre depuis l’ordinateur, connecté.',
  },
  again: {
    en: 'dogd as a service, or the code scrolled away? dogd phone shows it again. The code changes each time dogd starts.',
    fr: 'dogd en service, ou le code a défilé ? dogd phone le réaffiche. Le code change à chaque démarrage de dogd.',
  },
  fromComputer: {
    en: 'Your phone can use this computer’s dogd too, on the same Wi-Fi. Start dogd on the network:',
    fr: 'Votre téléphone peut aussi utiliser le dogd de cet ordinateur, sur le même Wi-Fi. Lancez dogd sur le réseau :',
  },
  codeWhere: {
    en: 'Its window shows the code to scan; so does SETUP · PHONE in the interface dogd serves on this computer (127.0.0.1:4782).',
    fr: 'Sa fenêtre affiche le code à scanner, tout comme SETUP · PHONE dans l’interface que dogd sert sur cet ordinateur (127.0.0.1:4782).',
  },
} satisfies Record<string, T>;

/** What starts dogd for a phone: on this computer's system, or (a phone, which cannot tell) on each. */
function PhoneStart({ lang, os }: { lang: Lang; os: string }) {
  const ways = dogdPhoneStart(os);
  return (
    <ul class="phone-start">
      {ways.map((s) => (
        <li key={s.name}>
          {ways.length > 1 && <b>{s.name.toUpperCase()} · </b>}
          {s.how[lang]}
          {s.cmd && <code class="phone-cmd">{s.cmd}</code>}
          {/* the download is for that computer: on a phone, which lists every system, no link */}
          {s.url && ways.length === 1 && (
            <>
              {' '}
              <a href={s.url} rel="noopener">
                {lang === 'fr' ? 'Télécharger' : 'Download'} {s.url.split('/').pop()}
              </a>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function Steps({ lang, phone }: { lang: Lang; phone: boolean }) {
  const fr = lang === 'fr';
  return (
    <ol class="phone-steps">
      <li>
        {phone ? TEXT.steps[lang] : TEXT.fromComputer[lang]}
        <PhoneStart lang={lang} os={phone ? '' : deviceInfo().os} />
      </li>
      <li>{phone ? TEXT.scan[lang] : TEXT.codeWhere[lang]}</li>
      {phone && <li class="dim">{TEXT.again[lang]}</li>}
      {!phone && <li class="dim">{fr ? 'Le code change à chaque démarrage de dogd. Réseau de confiance seulement : le lien est en HTTP simple (docs/SECURITY.md).' : 'The code changes each time dogd starts. A trusted network only: the link is plain HTTP (docs/SECURITY.md).'}</li>}
    </ol>
  );
}

/** The code to scan, from the dogd that served this page on its own computer. */
function Codes({ lang }: { lang: Lang }) {
  const fr = lang === 'fr';
  const [pair, setPair] = useState<DogdPair | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    dogdPair().then(setPair, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  if (error) return <p class="note warn">{error}</p>;
  if (!pair) return <p class="note">{fr ? 'Demande du code à dogd…' : 'Asking dogd for the code…'}</p>;
  if (!pair.lan)
    return (
      <>
        <p class="note">{fr ? 'dogd n’écoute que cet ordinateur. Pour un téléphone, relancez-le sur le réseau :' : 'dogd listens on this computer only. For a phone, start it again on the network:'}</p>
        <PhoneStart lang={lang} os={deviceInfo().os} />
      </>
    );
  const phones = pair.phones ?? [];
  if (phones.length === 0) return <p class="note warn">{fr ? 'Aucune adresse de réseau privé sur cet ordinateur : un téléphone ne peut pas le joindre.' : 'No private network address on this computer: a phone cannot reach it.'}</p>;
  return (
    <div class="phone-codes">
      {phones.map((p) => (
        <figure key={p.link} class="phone-code">
          {p.svg && <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svg)}`} width={200} height={200} alt={fr ? `Code à scanner pour ${p.address}` : `Code to scan for ${p.address}`} />}
          <figcaption>
            <b>{p.address}</b> <span class="dim">({p.iface})</span>
          </figcaption>
        </figure>
      ))}
      <p class="note">{fr ? 'Même Wi-Fi que cet ordinateur ; scannez avec l’appareil photo du téléphone. Le code change à chaque démarrage de dogd.' : 'Same Wi-Fi as this computer; scan with the phone’s camera. The code changes each time dogd starts.'}</p>
    </div>
  );
}

/** This phone, on the page a computer's dogd served. */
function Paired({ lang }: { lang: Lang }) {
  const fr = lang === 'fr';
  const [paired, setPaired] = useState(dogdPaired());
  const host = location.host;
  return paired ? (
    <>
      <p class="note">
        {fr ? `Ce téléphone utilise dogd sur l’ordinateur ${host}.` : `This phone uses dogd on the computer at ${host}.`}{' '}
        {fr ? 'Ses outils (réseau, USB, Bluetooth par dogd, réseau de Camera Sniffer) marchent ici.' : 'Its tools (network, USB, Bluetooth through dogd, Camera Sniffer’s network) work here.'}
      </p>
      <button
        class="btn"
        onClick={() => {
          forgetPairing();
          setPaired(false);
        }}
      >
        {fr ? 'OUBLIER CET ORDINATEUR' : 'FORGET THIS COMPUTER'}
      </button>
    </>
  ) : (
    <p class="note warn">
      {fr ? `Page servie par dogd sur ${host}, sans code : sur l’ordinateur, lancez dogd phone et scannez le code.` : `Page served by dogd at ${host}, without its code: on the computer, run dogd phone and scan the code.`}
    </p>
  );
}

/** Phone and dogd: the code, the steps, or this phone's pairing. */
export function PhonePair({ lang, phone }: { lang: Lang; phone: boolean }) {
  if (DOGD_HERE) return onThisMachine(location.host) ? <Codes lang={lang} /> : <Paired lang={lang} />;
  return <Steps lang={lang} phone={phone} />;
}
