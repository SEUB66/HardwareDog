// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { Screen } from '../../src/core/commands';
import { System, memoryStore } from '../../src/core/system';
import { Status } from '../../src/ui/screens/Status';
import { Trace } from '../../src/ui/screens/Trace';
import { button, mount, unmountAll, wait } from './dom';

afterEach(unmountAll);

describe('STATUS: the answer first', () => {
  it('opens on DIAGNOSIS, then the cards, each with the way to its screen', async () => {
    const system = new System(memoryStore());
    const went: Screen[] = [];
    const root = mount(<Status system={system} onGo={(s) => went.push(s)} />);
    await wait(20);
    const diagnosis = root.querySelector('[aria-labelledby="panel-diagnosis"]')!;
    const grid = root.querySelector('.grid')!;
    expect(diagnosis).not.toBeNull();
    // DIAGNOSIS comes before the cards in the page
    expect(diagnosis.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(diagnosis.textContent).toContain('NO FINDINGS');
    button(root, 'POWER →')!.click();
    button(root, 'NET →')!.click();
    button(root, 'FULL TRACE →')!.click();
    expect(went).toEqual(['POWER', 'NET', 'TRACE']);
  });

  it('without a way to go, the cards still read, with no dead link', async () => {
    const root = mount(<Status system={new System(memoryStore())} />);
    await wait(20);
    expect(button(root, '→')).toBeUndefined();
    expect(root.textContent).toContain('F2 full trace');
  });
});

describe('TRACE: PROBLEMS ONLY', () => {
  it('keeps WARN and FAIL from every source, and says so when there are none', async () => {
    const system = new System(memoryStore());
    system.mark('a marker');
    system.trace.append(1, 'POWER', 'WARN', 'voltage drop', '4.58 V < 4.75 V');
    system.trace.append(2, 'USB', 'INFO', 'device connected');
    system.trace.append(3, 'USB', 'FAIL', 'enumeration failed');
    const root = mount(<Trace system={system} />);
    await wait(20);
    const all = root.querySelectorAll('tbody tr').length;
    expect(all).toBeGreaterThanOrEqual(4);
    const problems = button(root, 'PROBLEMS ONLY')!;
    expect(problems.textContent).toContain('2');
    problems.click();
    await wait(20);
    const levels = [...root.querySelectorAll('tbody td.col-sev .tag')].map((t) => t.textContent?.trim());
    expect(levels).toEqual(['WARN', 'FAIL']);
    expect(problems.getAttribute('aria-pressed')).toBe('true');
    // a source turned off: its problems go too; none left is said
    for (const s of ['POWER', 'USB']) (root.querySelector(`.chip.src-${s} input`) as HTMLInputElement).click();
    await wait(20);
    expect(root.querySelectorAll('tbody tr').length).toBe(0);
    expect(root.textContent).toContain('NO WARN OR FAIL');
  });
});
