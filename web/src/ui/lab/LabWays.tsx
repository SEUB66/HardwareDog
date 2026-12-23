/**
 * HARDWARE DOG / HOW A LAB STARTS HERE
 *
 * The ways into a Lab, THIS DEVICE's way: a verdict (YES, PARTLY, NO), what
 * each way gives, why, what to use instead, and one button. What works here
 * comes first (core/labways.ts); the first way that works is the primary
 * button, the demo when nothing else does. Same rows as WHERE ... COMES FROM.
 */

import type { Way } from '../../core/labways';
import { TAG } from '../components/DeviceCheck';
import { Tag } from '../components/Tag';

/** A button that starts the way, or a link to what it needs (an app). */
export type WayAction = { label: string; run: () => void; disabled?: boolean } | { label: string; href: string };

interface Props<W extends Way> {
  ways: readonly W[];
  /** What starts each way; none: a row that informs. */
  act?: (w: W) => WayAction | null;
  label: string;
  class?: string;
}

export function LabWays<W extends Way>({ ways, act, label, class: cls }: Props<W>) {
  const first = ways.find((w) => w.state === 'YES' && act?.(w))?.id;
  return (
    <ol class={`source-rows lab-ways${cls ? ` ${cls}` : ''}`} aria-label={label}>
      {ways.map((w) => {
        const a = act?.(w) ?? null;
        return (
          <li key={w.id} class={`source-row is-${w.state.toLowerCase()}`}>
            <span class="source-here">
              <Tag status={TAG[w.state].status} label={TAG[w.state].label} />
            </span>
            <span class="source-main">
              <b class="source-name">{w.name}</b>
              <span class="source-gives">{w.gives}</span>
              <span class="source-why">
                {w.why}
                {w.instead && <span class="source-instead"> · instead: {w.instead}</span>}
              </span>
            </span>
            {a && (
              <span class="source-act">
                {'href' in a ? (
                  <a class="btn" href={a.href} target="_blank" rel="noopener noreferrer">
                    {a.label}
                  </a>
                ) : (
                  <button class={w.id === first ? 'btn primary' : 'btn'} disabled={a.disabled} onClick={a.run}>
                    {a.label}
                  </button>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
