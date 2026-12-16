import type { ComponentChildren } from 'preact';
import type { Screen } from '../../core/commands';
import { clock, duration, hex, milliamps, ms, percent, volts } from '../../core/format';
import { NO_HARDWARE_DOG, type System } from '../../core/system';
import { Empty } from '../components/Empty';
import { ErrorBlock } from '../components/ErrorBlock';
import { KV } from '../components/KV';
import { Panel } from '../components/Panel';
import { PackPanel } from '../components/PackPanel';
import { Hint } from '../components/Hint';
import { Tag } from '../components/Tag';
import { explain, explainSource } from '../../core/glossary';
import { useClock } from '../hooks';

/** A card's verdict and the way to its screen, in its title: the cards read as a list of answers. */
function Head({ verdict, screen, onGo }: { verdict: ComponentChildren; screen: Screen; onGo: ((s: Screen) => void) | undefined }) {
  return (
    <>
      {verdict}
      {onGo && (
        <button class="link panel-open" onClick={() => onGo(screen)} title={`Open ${screen}`}>
          {screen} →
        </button>
      )}
    </>
  );
}

/** What is happening right now? (spec 12): the answer first, then one card per signal, each with its verdict. */
export function Status({ system, onGo }: { system: System; onGo?: (s: Screen) => void }) {
  const now = useClock(system);
  const { device, power, usb, net, serial, bus } = system;
  const recent = system.trace.all().slice(-8).reverse();
  const unwatched = <Tag status="UNKNOWN" label="NOT MONITORED" />;
  const powerWarn = system.observes('power') && power.condition !== 'STABLE' && power.condition !== 'NO SIGNAL';
  const powerTag = !system.observes('power')
    ? unwatched
    : power.condition === 'STABLE' ? <Tag status="PASS" label="STABLE" /> : power.condition === 'NO SIGNAL' ? <Tag status="UNKNOWN" label="NO SIGNAL" /> : <Tag status="WARN" label={power.condition} />;
  const deviceTag = system.replayOf ? (
    <Tag status="UNKNOWN" label={system.link === 'LOST' ? 'RECORDED, LINK LOST' : 'RECORDED'} />
  ) : system.link === 'ONLINE' && device.id === '--' ? (
    // The port is open; a Hardware Dog has not said who it is.
    system.lastError?.what === NO_HARDWARE_DOG ? (
      <Tag status="FAIL" label="NOT A HARDWARE DOG" />
    ) : (
      <Tag status="UNKNOWN" label="WAITING FOR HELLO" />
    )
  ) : (
    <Tag status={system.link === 'ONLINE' ? 'PASS' : system.link === 'LOST' ? 'FAIL' : 'UNKNOWN'} label={system.link} />
  );
  const usbWarn = system.observes('usb') && !usb.connected && usb.connections > 0;
  const usbTag = system.observes('usb') ? (
    <Tag status={usb.connected ? 'PASS' : usb.connections ? 'WARN' : 'UNKNOWN'} label={usb.connected ? 'CONNECTED' : 'DISCONNECTED'} />
  ) : (
    unwatched
  );
  const netDown = system.observes('net') && net.link !== null && !net.link.up;
  const linkTag = !system.observes('net') ? unwatched : net.link ? <Tag status={net.link.up ? 'PASS' : 'FAIL'} label={net.link.up ? 'UP' : 'DOWN'} /> : <Tag status="UNKNOWN" />;
  const serialTag = !serial.active ? <Tag status="UNKNOWN" label="IDLE" /> : serial.errors ? <Tag status="WARN" label="ERRORS" /> : <Tag status="PASS" label="NO ERRORS" />;
  const findings = system.diagnoses.length;

  return (
    <>
      <h1 class="screen-title">
        STATUS <span class="sub">what is happening right now</span>
      </h1>
      {system.lastError && (system.link !== 'ONLINE' || system.lastError.what === NO_HARDWARE_DOG) && <ErrorBlock error={system.lastError} />}
      {/* The answer to "what is happening?" comes first: what the rules found, how sure, what to check next. */}
      <Panel
        title="DIAGNOSIS"
        tone={findings ? 'alert' : undefined}
        class="verdict"
        aside={
          <>
            {findings ? `${findings} active` : 'deterministic rules'}
            {onGo && findings > 0 && (
              <button class="link panel-open" onClick={() => onGo('REPORT')} title="Open REPORT (F4)">
                REPORT →
              </button>
            )}
          </>
        }
      >
        {findings === 0 ? (
          <Empty title="NO FINDINGS" hint="No diagnostic rule matches the evidence so far." />
        ) : (
          <div class="diagnoses">
            {system.diagnoses.map((d) => (
              <div class="diagnosis" key={d.id}>
                <div class="diagnosis-head">
                  <span class="diagnosis-title">{d.title}</span>
                  <Hint text={explain('CONFIDENCE', 'DIAGNOSIS')} class="dim">
                    CONFIDENCE
                  </Hint>{' '}
                  <Tag status="INFO" label={d.confidence} />
                  <span class="dim">{d.basis}</span>
                </div>
                <div class="diagnosis-cause">{d.cause}</div>
                <div class="diagnosis-next">
                  <Hint text={explain('NEXT CHECK', 'DIAGNOSIS')} term="NEXT CHECK">
                    NEXT CHECK
                  </Hint>
                  <span>{d.next}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {/* A pack: every Dog in place of the one device. */}
      {system.pack && <PackPanel system={system} />}
      <div class="grid even">
        {!system.pack && (
        <Panel title="DEVICE" aside={<Head verdict={deviceTag} screen="SETUP" onGo={onGo} />}>
          <KV
            rows={[
              ['ID', device.id],
              ['REV', device.rev],
              ['FIRMWARE', device.firmware],
              ['UPTIME', device.bootedAt === null ? '--' : duration(now - device.bootedAt)],
              ['STATE', deviceTag],
            ]}
          />
        </Panel>
        )}

        <Panel title="POWER" tone={powerWarn ? 'alert' : undefined} aside={<Head verdict={powerTag} screen="POWER" onGo={onGo} />}>
          <KV
            rows={[
              ['VOLTAGE', volts(power.voltage), true],
              ['CURRENT', milliamps(power.current), true],
              ['PEAK', milliamps(power.peakCurrent)],
              ['MIN V', volts(power.minVoltage)],
              ['STATE', powerTag],
            ]}
          />
        </Panel>

        <Panel title="USB" tone={usbWarn ? 'alert' : undefined} aside={<Head verdict={usbTag} screen="USB" onGo={onGo} />}>
          <KV
            rows={[
              ['DEVICE', usbTag],
              ['SPEED', usb.descriptor ? `${usb.descriptor.speed} SPEED` : '--'],
              ['VID', hex(usb.descriptor?.vid ?? null)],
              ['PID', hex(usb.descriptor?.pid ?? null)],
              ['DISCONNECTS', String(usb.disconnects)],
            ]}
          />
        </Panel>

        <Panel title="NETWORK" tone={netDown ? 'fault' : undefined} aside={<Head verdict={linkTag} screen="NET" onGo={onGo} />}>
          <KV
            rows={[
              ['LINK', linkTag],
              ['DHCP', <Tag status={net.dhcp} />],
              ['DNS', <Tag status={net.dns.status} />],
              ['LATENCY', ms(net.latencyMs), true],
              ['LOSS', percent(net.packetLoss)],
            ]}
          />
        </Panel>

        <Panel title="SERIAL" tone={serial.errors ? 'alert' : undefined} aside={<Head verdict={serialTag} screen="SERIAL" onGo={onGo} />}>
          <KV
            rows={[
              ['PORT', serial.active ? serial.port : '--'],
              ['CONFIG', serial.active ? `${serial.baud} ${serial.dataBits}${serial.parity[0]}${serial.stopBits}` : '--'],
              ['RX LINES', String(serial.lines.filter((l) => l.dir === 'RX').length)],
              ['ERRORS', serial.errors ? <Tag status="WARN" label={String(serial.errors)} /> : '0'],
            ]}
          />
        </Panel>

        <Panel title="LOCAL" aside={<Head verdict={null} screen="SETUP" onGo={onGo} />}>
          <KV
            rows={[
              ['MODE', 'LOCAL'],
              ['CLOUD', 'DISABLED'],
              ['DEVICE DATA', 'LOCAL ONLY'],
              [
                'SOURCE',
                system.replayOf ? (
                  <Tag status={system.replayOf.origin === 'SIMULATED' ? 'WARN' : 'INFO'} label={`REPLAY OF ${system.replayOf.origin}`} />
                ) : system.origin === 'SIMULATED' ? (
                  <Tag
                    status="WARN"
                    label={system.transportKind === 'DOGD' ? 'DOGD / SIMULATED' : system.transportKind === 'PACK' ? 'PACK / SIMULATED' : 'SIMULATOR'}
                  />
                ) : (
                  (system.transportKind ?? 'NONE')
                ),
              ],
              ['ENDPOINT', system.transportLabel || '--'],
              ['I2C', bus.lastScanAt ? `${bus.devices.length} device(s)` : 'not scanned'],
            ]}
          />
        </Panel>
      </div>

      <Panel
        title="LATEST EVENTS"
        aside={
          onGo ? (
            <button class="link panel-open" onClick={() => onGo('TRACE')} title="Open the full trace (F2)">
              FULL TRACE →
            </button>
          ) : (
            'F2 full trace'
          )
        }
      >
        {recent.length === 0 ? (
          <Empty title="NO EVENTS RECORDED" hint="Start a trace or connect a device." />
        ) : (
          <div class="trace" style={{ border: 0 }}>
            <table>
              <tbody>
                {recent.map((e) => (
                  <tr key={e.id} class={`${e.severity} src-${e.source}`}>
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
