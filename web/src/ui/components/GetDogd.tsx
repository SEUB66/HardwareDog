/**
 * HARDWARE DOG / GET DOGD
 *
 * dogd does not answer: the download for this computer's system, and what
 * to do with it, in one line (src/core/getdogd.ts). A link the person
 * follows: nothing is fetched.
 */

import { deviceInfo } from '../../core/device';
import { dogdGet } from '../../core/getdogd';
import type { Lang } from '../../core/lab/rules';

export function GetDogd({ lang }: { lang: Lang }) {
  const get = dogdGet(deviceInfo(navigator).os);
  return (
    <span class="get-dogd">
      <a class="btn" href={get.url} rel="noopener">
        {lang === 'fr' ? `TÉLÉCHARGER DOGD · ${get.system}` : `DOWNLOAD DOGD · ${get.system}`}
      </a>{' '}
      <span class="get-dogd-how">{get.how[lang]}</span>
    </span>
  );
}
