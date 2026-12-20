import { describe, expect, it } from 'vitest';
import { SCREENS } from '../src/core/commands';
import { NAV_GROUPS, NEEDS_SOURCE, phoneBar, screenName } from '../src/ui/nav';

describe('the menu', () => {
  it('holds every screen once, in its groups', () => {
    const listed = NAV_GROUPS.flatMap((g) => g.screens);
    expect([...listed].sort()).toEqual([...SCREENS].sort());
    expect(new Set(listed).size).toBe(listed.length);
    expect(NAV_GROUPS[0]!.screens).toEqual(['STATUS']);
  });

  it('dims only what needs a source', () => {
    expect(NEEDS_SOURCE).toEqual(['TRACE', 'POWER', 'USB', 'SERIAL', 'BUS', 'NET']);
    for (const s of ['STATUS', 'BLE', 'CAMERA', 'FLIPPER', 'SETUP'] as const) expect(NEEDS_SOURCE).not.toContain(s);
  });

  it('gives a phone four buttons that show something', () => {
    // nothing connected: no empty instrument screen in the bar
    const idle = phoneBar(false, false);
    expect(idle).toEqual(['STATUS', 'DEVICES', 'CAMERA', 'SETUP']);
    for (const s of idle) expect(NEEDS_SOURCE).not.toContain(s);
    // a probe: the spec's phone set (DESIGN_SPEC 32)
    expect(phoneBar(true, true)).toEqual(['STATUS', 'TRACE', 'POWER', 'PROBE']);
    // this computer through dogd: no power to show, the network instead
    expect(phoneBar(true, false)).toEqual(['STATUS', 'TRACE', 'NET', 'PROBE']);
    for (const bar of [idle, phoneBar(true, true), phoneBar(true, false)]) expect(bar[0]).toBe('STATUS');
  });

  it('calls STATUS the home while nothing is connected', () => {
    expect(screenName('STATUS', false)).toBe('HOME');
    expect(screenName('STATUS', true)).toBe('STATUS');
    expect(screenName('TRACE', false)).toBe('TRACE');
  });
});
