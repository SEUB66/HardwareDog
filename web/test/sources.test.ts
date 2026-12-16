import { describe, expect, it } from 'vitest';
import type { DeviceCapability } from '../src/core/device';
import { isGuideScreen, sourcesFor } from '../src/core/sources';
import { NEEDS_SOURCE } from '../src/ui/nav';

const caps = (serial: DeviceCapability['state'], dogd: DeviceCapability['state']): DeviceCapability[] => [
  { id: 'serial', tool: 'SERIAL', state: serial, detail: serial === 'YES' ? 'Web Serial' : 'no Web Serial here', ...(serial === 'NO' ? { instead: 'Chrome or Edge on a computer' } : {}) },
  { id: 'dogd', tool: 'DOGD', state: dogd, detail: dogd === 'YES' ? 'dogd answers' : 'dogd does not answer', ...(dogd !== 'YES' ? { instead: 'start it: dogd serve --source host' } : {}) },
  { id: 'demo', tool: 'DEMO', state: 'YES', detail: 'anywhere' },
];

describe('where a screen comes from', () => {
  it('covers every screen that needs a source', () => {
    for (const s of NEEDS_SOURCE) expect(isGuideScreen(s)).toBe(true);
    expect(isGuideScreen('SETUP')).toBe(false);
  });

  it('always offers the demo, and only sources that fill the screen', () => {
    for (const s of NEEDS_SOURCE) {
      const rows = sourcesFor(s as never, caps('NO', 'NO'));
      expect(rows.some((r) => r.id === 'demo' && r.state === 'YES')).toBe(true);
    }
    // a board's console has no power, no I2C, no network to show
    for (const s of ['POWER', 'BUS', 'NET', 'USB'] as const) expect(sourcesFor(s, caps('YES', 'YES')).map((r) => r.id)).not.toContain('console');
    expect(sourcesFor('SERIAL', caps('YES', 'YES')).map((r) => r.id)).toContain('console');
  });

  it("uses THIS DEVICE's verdicts, those that work here first", () => {
    // a phone: no Web Serial, dogd on the computer
    const phone = sourcesFor('NET', caps('NO', 'PARTIAL'));
    expect(phone.map((r) => [r.id, r.state])).toEqual([
      ['demo', 'YES'],
      ['dogd', 'PARTIAL'],
      ['probe', 'NO'],
    ]);
    expect(phone.find((r) => r.id === 'probe')!.instead).toMatch(/Chrome or Edge/);
    // a computer with dogd running: the network comes from it first
    expect(sourcesFor('NET', caps('YES', 'YES'))[0]!.id).toBe('dogd');
    expect(sourcesFor('NET', caps('YES', 'YES')).every((r) => r.state === 'YES')).toBe(true);
  });
});
