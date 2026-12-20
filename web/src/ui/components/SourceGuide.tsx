/**
 * HARDWARE DOG / WHERE THIS SCREEN COMES FROM
 *
 * An instrument screen with nothing connected: in place of empty fields and
 * "waiting for samples", the sources that fill it, whether each works on
 * this device (THIS DEVICE's verdicts), what it shows here, and one button
 * each (core/sources.ts).
 */

import { sourcesFor, type GuideScreen, type SourceId } from '../../core/sources';
import { TAG, useDeviceCheck } from './DeviceCheck';
import { Panel } from './Panel';
import { Tag } from './Tag';

const ACTION: Record<SourceId, string> = {
  browser: 'IDENTIFY A DEVICE',
  console: 'OPEN THE CONSOLE',
  probe: 'CONNECT THE PROBE',
  dogd: 'CONNECT DOGD',
  demo: 'START THE DEMO',
};

interface Props {
  screen: GuideScreen;
  /** Start that source. */
  onSource: (id: SourceId) => void;
  /** dogd is on another computer (a phone): how to reach it, in SETUP. */
  onPhone: () => void;
}

export function SourceGuide({ screen, onSource, onPhone }: Props) {
  const { caps } = useDeviceCheck();
  const rows = sourcesFor(screen, caps);
  // The way in: the first source that works here (the demo when nothing else does).
  const first = rows.find((r) => r.state === 'YES')?.id;
  return (
    <Panel
      title={`WHERE ${screen} COMES FROM`}
      aside="NOTHING CONNECTED"
      class="source-guide"
      info="The sources that fill this screen, and whether each works on this device: the same verdicts as THIS DEVICE, in SETUP."
    >
      <p class="source-lead">Nothing is connected: this screen has nothing to show yet. Any of these fills it; what works on this device comes first.</p>
      <ol class="source-rows">
        {rows.map((r) => {
          // dogd on another computer: not a button that fails, the way to it. dogd said NO
          // here: it may have started since; trying again says why it did not.
          const elsewhere = r.id === 'dogd' && r.state === 'PARTIAL';
          return (
            <li key={r.id} class={`source-row is-${r.state.toLowerCase()}`}>
              <span class="source-here">
                <Tag status={TAG[r.state].status} label={TAG[r.state].label} />
              </span>
              <span class="source-main">
                <b class="source-name">{r.source}</b>
                <span class="source-gives">{r.gives}</span>
                <span class="source-why">
                  {r.why}
                  {r.instead && <span class="source-instead"> · instead: {r.instead}</span>}
                </span>
              </span>
              <span class="source-act">
                {elsewhere ? (
                  <button class="btn" onClick={onPhone}>
                    PHONE SETUP
                  </button>
                ) : (
                  <button class={r.id === 'demo' ? 'btn demo-btn' : r.id === first ? 'btn primary' : 'btn'} disabled={r.state === 'NO' && r.id !== 'dogd'} onClick={() => onSource(r.id)}>
                    {r.id === 'dogd' && screen === 'NET' ? 'WATCH THE COMPUTER' : ACTION[r.id]}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
