// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { createLab } from '../../src/core/lab/context';
import { FlipperLab } from '../../src/ui/lab/FlipperLab';
import { LabWays } from '../../src/ui/lab/LabWays';
import { TvPlacement } from '../../src/ui/lab/TvHost';
import { button, mount, unmountAll, wait } from './dom';

afterEach(unmountAll);

describe('how a Lab starts here', () => {
  it('the first way that works is the primary button; a row with no action informs', () => {
    const ran: string[] = [];
    const root = mount(
      <LabWays
        label="ways"
        ways={[
          { id: 'a', name: 'A', gives: 'a', state: 'PARTIAL', why: 'partly' },
          { id: 'b', name: 'B', gives: 'b', state: 'YES', why: 'works' },
          { id: 'c', name: 'C', gives: 'c', state: 'YES', why: 'works too' },
          { id: 'd', name: 'D', gives: 'd', state: 'NO', why: 'no', instead: 'elsewhere' },
        ]}
        act={(w) => (w.id === 'd' ? null : { label: `GO ${w.id}`, run: () => ran.push(w.id), disabled: w.state === 'PARTIAL' })}
      />,
    );
    expect(button(root, 'GO b')!.className).toContain('primary');
    expect(button(root, 'GO c')!.className).not.toContain('primary');
    expect(button(root, 'GO a')!.disabled).toBe(true);
    expect(button(root, 'GO d')).toBeUndefined();
    expect(root.textContent).toContain('instead: elsewhere');
    expect([...root.querySelectorAll('.source-here')].map((t) => t.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('PARTLY'), expect.stringContaining('NO')]));
    button(root, 'GO b')!.click();
    expect(ran).toEqual(['b']);
  });

  it('Flipper Lab, no Web Serial here: the demo is the way in, USB says NO and why', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('no dogd in this test');
    };
    const lab = await createLab('test', () => true);
    const root = mount(<FlipperLab lab={lab} placement={new TvPlacement()} reducedMotion={true} tool="FILES" onTool={() => {}} />);
    await wait(50);
    const ways = root.querySelector('.lab-ways')!;
    expect(ways).not.toBeNull();
    // happy-dom has no Web Serial: USB comes second, disabled, with where it works
    const rows = [...ways.querySelectorAll('.source-row')];
    expect(rows.map((r) => r.querySelector('.source-name')!.textContent)).toEqual(['DEMO FLIPPER', 'FLIPPER ON USB']);
    expect(rows[1]!.textContent).toContain('NO');
    expect(rows[1]!.textContent).toContain('instead:');
    expect(button(root, 'DEMO FLIPPER')!.className).toContain('primary');
    expect(button(root, 'CONNECT FLIPPER (USB)')!.disabled).toBe(true);
    // the demo connects; then the ways give way to the link's own buttons
    button(root, 'DEMO FLIPPER')!.click();
    for (let n = 0; n < 40 && !button(root, 'DISCONNECT'); n++) await wait(50);
    expect(button(root, 'DISCONNECT')).toBeDefined();
    expect(root.querySelector('.lab-ways')).toBeNull();
    await lab.flipper.disconnect();
  });
});
