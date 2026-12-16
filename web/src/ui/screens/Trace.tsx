import { Component } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clock } from '../../core/format';
import type { System } from '../../core/system';
import type { Source, TraceEvent } from '../../core/types';
import { SOURCES } from '../../core/types';
import { Empty } from '../components/Empty';
import { Hint } from '../components/Hint';
import { Tag } from '../components/Tag';
import { explain, explainSource } from '../../core/glossary';

const MAX_ROWS = 800;

/** What went wrong, whatever its source. */
const isProblem = (e: TraceEvent) => e.severity === 'WARN' || e.severity === 'FAIL';

/**
 * One row, redrawn only when its event or its freshness changes: events are
 * never modified once in the trace, so a frame of new events redraws the
 * new rows, not all 800.
 */
class Row extends Component<{ e: TraceEvent; fresh: boolean }> {
  override shouldComponentUpdate(next: { e: TraceEvent; fresh: boolean }): boolean {
    return next.e !== this.props.e || next.fresh !== this.props.fresh;
  }
  override render() {
    const { e, fresh } = this.props;
    return (
      <tr class={`${e.severity} src-${e.source}${fresh ? ' fresh' : ''}`}>
        <td class="time">{clock(e.t)}</td>
        <td class="src">
          <Hint text={explainSource(e.source)} focusable={false}>
            {e.source}
          </Hint>
        </td>
        <td class="col-sev">
          <Tag status={e.severity} />
        </td>
        <td class="msg">
          {e.message}
          {e.value ? <span class="val">{e.value}</span> : null}
        </td>
      </tr>
    );
  }
}

/** One chronological timeline for every source (spec 13, 14). */
export function Trace({ system, only }: { system: System; only?: Source[] | null }) {
  const [hidden, setHidden] = useState<Set<Source>>(() => new Set(only ? SOURCES.filter((s) => !only.includes(s)) : []));
  const [follow, setFollow] = useState(true);
  /** Only what went wrong: WARN and FAIL, every source. */
  const [problems, setProblems] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const lastSeen = useRef(0);

  const all = system.trace.visible();
  const counts = new Map<Source, number>();
  let nProblems = 0;
  for (const e of all) {
    counts.set(e.source, (counts.get(e.source) ?? 0) + 1);
    if (isProblem(e)) nProblems++;
  }
  const events = all.filter((e) => !hidden.has(e.source) && (!problems || isProblem(e))).slice(-MAX_ROWS);
  const newest = events.at(-1)?.id ?? 0;
  const freshFrom = lastSeen.current;

  useEffect(() => {
    lastSeen.current = newest;
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  });

  // From the latest state: two quick taps both count.
  const toggle = (s: Source) =>
    setHidden((was) => {
      const next = new Set(was);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  const onScroll = () => {
    const el = box.current;
    if (el) setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };

  return (
    <>
      <h1 class="screen-title">
        TRACE <span class="sub">every source, one clock</span>
      </h1>
      <div class="trace-controls" role="group" aria-label="Trace sources">
        {SOURCES.map((s) => (
          <label class={`chip src-${s}${hidden.has(s) ? ' off' : ''}${counts.get(s) ? '' : ' none'}`} key={s}>
            <input class="sr-only" type="checkbox" checked={!hidden.has(s)} onChange={() => toggle(s)} />
            <Hint text={explainSource(s)} focusable={false}>
              {s}
            </Hint>
            <span class="chip-n">{counts.get(s) ?? 0}</span>
          </label>
        ))}
        <span class="trace-state">
          {system.trace.paused ? (
            <Tag status="WARN" label={`PAUSED / ${system.trace.buffered} BUFFERED`} />
          ) : (
            <Tag status="LIVE" label={system.replayOf ? 'RECORDED' : 'LIVE'} />
          )}
          <span class="dim">{`  ${system.trace.size} EVENTS`}</span>
        </span>
      </div>
      <div class="actions" style={{ marginTop: 0, marginBottom: 8 }}>
        <button class={`btn ${system.trace.paused ? 'active' : ''}`} onClick={() => system.toggleTrace()}>
          {system.trace.paused ? 'RESUME' : 'PAUSE'} <span class="dim key-hint">SPACE</span>
        </button>
        <button class="btn" onClick={() => system.clearTrace()}>
          CLEAR <span class="dim key-hint">CTRL+L</span>
        </button>
        <button class={`btn problems-btn${problems ? ' active' : ''}`} aria-pressed={problems} onClick={() => setProblems(!problems)} title="Only WARN and FAIL events, from every source shown">
          PROBLEMS ONLY <span class="dim">{nProblems}</span>
        </button>
      </div>
      {events.length === 0 ? (
        problems && all.length > 0 ? (
          <Empty title="NO WARN OR FAIL" hint="Nothing out of the ordinary in the sources shown. PROBLEMS ONLY again shows every event." />
        ) : (
          <Empty title="NO EVENTS RECORDED" hint="Start a trace or connect a device." />
        )
      ) : (
        <div class="trace trace-log" ref={box} onScroll={onScroll} style={{ maxHeight: 'calc(100vh - 230px)', minHeight: 240 }}>
          <table>
            <thead>
              <tr>
                <th scope="col">
                  <Hint text={explain('TIME', 'TRACE')}>TIME</Hint>
                </th>
                <th scope="col">
                  <Hint text={explain('SOURCE', 'TRACE')}>SOURCE</Hint>
                </th>
                <th scope="col" class="col-sev">
                  <Hint text={explain('LEVEL', 'TRACE')}>LEVEL</Hint>
                </th>
                <th scope="col">
                  <Hint text={explain('MESSAGE', 'TRACE')}>MESSAGE</Hint>
                </th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <Row key={e.id} e={e} fresh={e.id > freshFrom && freshFrom > 0} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {all.length > MAX_ROWS && <p class="note">Showing the latest {MAX_ROWS} events. Full timeline is kept and included in exports.</p>}
    </>
  );
}
