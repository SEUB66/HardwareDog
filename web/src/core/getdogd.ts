/**
 * HARDWARE DOG / GET DOGD
 *
 * The dogd download for this computer's system, and what to do with it,
 * in one sentence. The release (.github/workflows/release.yml) keeps
 * these file names from one release to the next, so a link to
 * releases/latest/download/NAME is always the newest dogd.
 */

export const DOGD_RELEASES = 'https://github.com/SEUB66/HardwareDog/releases/latest';

/** Debian, Ubuntu, Kali: the one-command install (web/public/install). */
export const DOGD_INSTALL_LINE = "curl --proto '=https' --tlsv1.2 -fsSL https://hardwaredog.org/install | bash";

/** macOS: fetched with curl, nothing for Gatekeeper to hold back (a browser download is not notarized). */
export const DOGD_MAC_LINE = `curl -fsSL ${DOGD_RELEASES}/download/dogd-macos.tar.gz | tar xz && ./dogd-macos/dogd`;

/** Bluefy (PNN Soft, free): a browser for iPhone and iPad with Web Bluetooth, which Safari's engine lacks. */
export const BLUEFY = 'https://apps.apple.com/app/id1492822055';

/** dogd for a phone on the same Wi-Fi: it serves this interface there and shows the code to scan. */
export const DOGD_PHONE_CMD = 'dogd serve --listen-lan --source host';

export interface DogdPhoneStart {
  /** The system, as people write it. */
  name: 'Windows' | 'macOS' | 'Linux';
  /** What starts it, in a word, for a sentence that names every system. */
  short: string;
  /** What to do, in order. */
  how: { en: string; fr: string };
  /** The command, where one is typed. */
  cmd?: string;
  /** The download the launcher is in. */
  url?: string;
}

/**
 * How a computer starts dogd for a phone: the launcher to double-click in
 * the Windows and macOS downloads (packaging/portable), the command on
 * Linux. A dogd already running (a double-click) holds the port, and a
 * second start only shows it again: it is stopped first. An unknown system
 * (a phone asking, which cannot see the computer's): all three.
 */
export function dogdPhoneStart(os: string): DogdPhoneStart[] {
  const windows: DogdPhoneStart = {
    name: 'Windows',
    short: 'dogd-phone.cmd',
    how: {
      en: 'Close dogd’s window if it is open. Extract dogd-windows.zip (Extract All), then double-click dogd-phone.cmd in it; if Windows protected your PC: More info, then Run anyway. Windows asks once whether dogd may use the network: allow it on private networks.',
      fr: 'Fermez la fenêtre de dogd si elle est ouverte. Extrayez dogd-windows.zip (Extraire tout), puis double-cliquez sur dogd-phone.cmd dedans ; si « Windows a protégé votre ordinateur » : Informations complémentaires, puis Exécuter quand même. Windows demande une fois si dogd peut utiliser le réseau : autorisez-le sur les réseaux privés.',
    },
    url: `${DOGD_RELEASES}/download/dogd-windows.zip`,
  };
  const mac: DogdPhoneStart = {
    name: 'macOS',
    short: 'dogd-phone.command',
    how: {
      en: 'Stop dogd if it runs (Ctrl+C in its window). In the dogd-macos folder, double-click dogd-phone.command. macOS asks once whether dogd may accept incoming connections: allow it.',
      fr: 'Arrêtez dogd s’il tourne (Ctrl+C dans sa fenêtre). Dans le dossier dogd-macos, double-cliquez sur dogd-phone.command. macOS demande une fois si dogd peut accepter des connexions entrantes : autorisez-le.',
    },
  };
  const linux: DogdPhoneStart = {
    name: 'Linux',
    short: DOGD_PHONE_CMD,
    how: { en: 'Stop dogd if it runs, then in a terminal:', fr: 'Arrêtez dogd s’il tourne, puis dans un terminal :' },
    cmd: DOGD_PHONE_CMD,
  };
  return os === 'Windows' ? [windows] : os === 'macOS' ? [mac] : os === 'Linux' ? [linux] : [windows, mac, linux];
}

export interface DogdGet {
  /** The system, as the download button says it. */
  system: string;
  /** The file for this system, or the release page that lists them all. */
  url: string;
  /** What to do with it, in one sentence. */
  how: { en: string; fr: string };
}

export function dogdGet(os: string): DogdGet {
  switch (os) {
    case 'Windows':
      return {
        system: 'WINDOWS',
        url: `${DOGD_RELEASES}/download/dogd-windows.exe`,
        how: {
          en: 'Download dogd and double-click it (if Windows protected your PC: More info, then Run anyway): the interface opens from it and sees this computer.',
          fr: 'Téléchargez dogd et double-cliquez dessus (si « Windows a protégé votre ordinateur » : Informations complémentaires, puis Exécuter quand même) : l’interface s’ouvre depuis lui et voit cet ordinateur.',
        },
      };
    case 'macOS':
      return {
        system: 'MACOS',
        url: `${DOGD_RELEASES}/download/dogd-macos.tar.gz`,
        how: {
          en: `In Terminal: ${DOGD_MAC_LINE} (the interface opens from it). Downloaded with the browser: xattr -d com.apple.quarantine dogd in its folder, then ./dogd.`,
          fr: `Dans le Terminal : ${DOGD_MAC_LINE} (l’interface s’ouvre depuis lui). Téléchargé avec le navigateur : xattr -d com.apple.quarantine dogd dans son dossier, puis ./dogd.`,
        },
      };
    case 'Linux':
      return {
        system: 'LINUX',
        url: DOGD_RELEASES,
        how: {
          en: `Debian, Ubuntu, Kali: ${DOGD_INSTALL_LINE}, then dogd (the interface opens from it). Other Linux: the binary alone, on the release page.`,
          fr: `Debian, Ubuntu, Kali : ${DOGD_INSTALL_LINE}, puis dogd (l’interface s’ouvre depuis lui). Autres Linux : le binaire seul, sur la page de la version.`,
        },
      };
    default:
      return {
        system: 'WIN · MAC · LINUX',
        url: DOGD_RELEASES,
        how: {
          en: `dogd runs on a computer with Windows, macOS or Linux (this one runs ${os}): the release page lists its downloads.`,
          fr: `dogd tourne sur un ordinateur Windows, macOS ou Linux (celui-ci est sous ${os}) : la page de la version liste ses téléchargements.`,
        },
      };
  }
}
