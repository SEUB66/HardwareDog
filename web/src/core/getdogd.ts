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
