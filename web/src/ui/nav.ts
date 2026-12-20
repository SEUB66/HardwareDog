import type { Screen } from '../core/commands';

/**
 * The menu, in groups, so it reads as a map and not a list of thirteen
 * words: the home, what the instrument measures (it needs a source), the
 * labs (they work on their own), the tools. Every screen once, always in
 * the same place (docs/DESIGN_SPEC.md, 10: the structure stays still).
 */
export interface NavGroup {
  id: 'home' | 'instrument' | 'labs' | 'tools';
  /** null: the home, first, needs no heading. */
  label: string | null;
  screens: readonly Screen[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: 'home', label: null, screens: ['STATUS'] },
  { id: 'instrument', label: 'INSTRUMENT', screens: ['TRACE', 'POWER', 'USB', 'SERIAL', 'BUS', 'NET'] },
  { id: 'labs', label: 'LABS', screens: ['DEVICES', 'BLE', 'CAMERA', 'FLIPPER'] },
  { id: 'tools', label: 'TOOLS', screens: ['PROBE', 'REPORT', 'SETUP'] },
];

/** What the instrument's screens need before they show anything. */
export const NEEDS_SOURCE: readonly Screen[] = NAV_GROUPS.find((g) => g.id === 'instrument')!.screens;

/**
 * The four buttons of a phone's bar (MORE holds the rest). With a source,
 * what the spec puts first on a phone (32: status, trace, power, quick
 * probes), the network in place of power for a source that has none (this
 * computer through dogd). Without one, the instrument's screens would be
 * empty: the home, and what works with no source at all on any phone
 * (controllers and photos work on an iPhone too; SETUP holds the pairing).
 */
export function phoneBar(live: boolean, power: boolean): readonly Screen[] {
  if (!live) return ['STATUS', 'DEVICES', 'CAMERA', 'SETUP'];
  return ['STATUS', 'TRACE', power ? 'POWER' : 'NET', 'PROBE'];
}

/** STATUS with nothing connected is the home: it says so. */
export const screenName = (s: Screen, live: boolean): string => (s === 'STATUS' && !live ? 'HOME' : s);
