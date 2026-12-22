//! Windows and macOS: Bluetooth LE discovery through the system's own
//! stack, WinRT's advertisement watcher or CoreBluetooth, via btleplug.
//! Each time an advertisement updates a device, its last known state is a
//! report, as BlueZ gives them on Linux. Listening only: dogd connects to
//! nothing.
//!
//! A device's events come in a burst (its data, its signal, its services):
//! they are gathered for 100 ms, then one report says the result.
//!
//! macOS decides Bluetooth for the app that started dogd (the Terminal),
//! and may stop a program outright when that app cannot be asked. So on
//! macOS the radio work runs in a helper process (`dogd ble-helper`, its
//! reports as JSON lines): stopped, it takes nothing else with it, and the
//! status says where to allow Bluetooth. Windows runs it in dogd itself.

use std::collections::HashSet;
use std::io::Write;
use std::sync::Arc;
use std::time::Duration;

use btleplug::api::{
    AddressType, Central, CentralEvent, CentralState, Manager as _, Peripheral as _, ScanFilter,
};
use btleplug::platform::{Adapter, Manager, PeripheralId};
use futures_util::StreamExt;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::{oneshot, OnceCell};

use super::{Advert, BleScanner, Observation, Status};

/// Who answers for Bluetooth here, in the status's words.
pub const STACK: &str = if cfg!(target_os = "windows") {
    "Windows Bluetooth"
} else {
    "macOS Bluetooth"
};

/// Where a person allows or turns on Bluetooth here.
const SETTINGS: &str = if cfg!(target_os = "windows") {
    "Settings > Bluetooth & devices"
} else {
    "System Settings > Privacy & Security > Bluetooth (allow the Terminal), and Control Center > Bluetooth"
};

/// One manager for dogd's life: macOS asks its question once, and the
/// system's Bluetooth service is not opened again at each status.
static MANAGER: OnceCell<Manager> = OnceCell::const_new();

fn explain(e: &btleplug::Error) -> Status {
    match e {
        btleplug::Error::PermissionDenied => Status::new(
            "permission",
            None,
            format!("{STACK} refused: allow it in {SETTINGS}"),
        ),
        btleplug::Error::NoAdapterAvailable => Status::new(
            "no_adapter",
            None,
            "this computer lists no Bluetooth adapter",
        ),
        other => Status::new("error", None, format!("{STACK}: {other}")),
    }
}

/// The system's first Bluetooth adapter, or the status that says why not.
async fn adapter() -> Result<Adapter, Status> {
    let manager = MANAGER
        .get_or_try_init(Manager::new)
        .await
        .map_err(|e| explain(&e))?;
    let adapters = manager.adapters().await.map_err(|e| explain(&e))?;
    let adapter = adapters.into_iter().next().ok_or_else(|| {
        Status::new(
            "no_adapter",
            None,
            "this computer lists no Bluetooth adapter",
        )
    })?;
    if let Ok(CentralState::PoweredOff) = adapter.adapter_state().await {
        return Err(Status::new(
            "no_adapter",
            Some(STACK.into()),
            format!("Bluetooth is off: turn it on ({SETTINGS})"),
        ));
    }
    Ok(adapter)
}

/// Is there an adapter, turned on? Used for the status while idle.
pub async fn probe() -> Status {
    if cfg!(target_os = "macos") {
        helper::probe().await
    } else {
        probe_here().await
    }
}

/// Discover until stopped: reports into `scanner`, the first status into
/// `ready`, the last one set on `scanner`.
pub async fn run(
    scanner: Arc<BleScanner>,
    stop: oneshot::Receiver<()>,
    ready: oneshot::Sender<Status>,
) {
    if cfg!(target_os = "macos") {
        helper::run(scanner, stop, ready).await
    } else {
        run_here(scanner, stop, ready).await
    }
}

async fn probe_here() -> Status {
    match adapter().await {
        Ok(_) => Status::new("ready", Some(STACK.into()), format!("adapter: {STACK}")),
        Err(s) => s,
    }
}

/// A device's last known state, as a report.
async fn report(central: &Adapter, id: &PeripheralId) -> Option<super::Observation> {
    let p = central.peripheral(id).await.ok()?;
    let props = p.properties().await.ok()??;
    let advert = Advert {
        address: id.to_string(),
        random: if cfg!(target_os = "macos") {
            None
        } else {
            props.address_type.map(|t| t == AddressType::Random)
        },
        name: props.local_name.or(props.advertisement_name),
        rssi: props.rssi,
        tx_power: props.tx_power_level,
        services: props.services.iter().map(|u| u.to_string()).collect(),
        manufacturer: props.manufacturer_data.into_iter().collect(),
        service_data: props
            .service_data
            .into_iter()
            .map(|(u, b)| (u.to_string(), b))
            .collect(),
    };
    Some(advert.report(STACK))
}

async fn run_here(
    scanner: Arc<BleScanner>,
    mut stop: oneshot::Receiver<()>,
    ready: oneshot::Sender<Status>,
) {
    let central = match adapter().await {
        Ok(a) => a,
        Err(s) => {
            let _ = ready.send(s);
            return;
        }
    };
    let mut events = match central.events().await {
        Ok(e) => e,
        Err(e) => {
            let _ = ready.send(explain(&e));
            return;
        }
    };
    if let Err(e) = central.start_scan(ScanFilter::default()).await {
        let _ = ready.send(explain(&e));
        return;
    }
    let _ = ready.send(Status::new(
        "scanning",
        Some(STACK.into()),
        format!("discovering with {STACK} (LE, every advertisement)"),
    ));
    let mut pending: HashSet<PeripheralId> = HashSet::new();
    let mut tick = tokio::time::interval(Duration::from_millis(100));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    // How the scan ended when it was not asked to (Bluetooth turned off).
    let mut ended: Option<Status> = None;
    loop {
        tokio::select! {
            _ = &mut stop => break,
            ev = events.next() => {
                let id = match ev {
                    None => {
                        ended = Some(Status::new("error", Some(STACK.into()), format!("{STACK} ended discovery")));
                        break;
                    }
                    Some(CentralEvent::StateUpdate(CentralState::PoweredOff)) => {
                        ended = Some(Status::new("no_adapter", Some(STACK.into()), "Bluetooth was turned off: discovery ended"));
                        break;
                    }
                    Some(
                        CentralEvent::DeviceDiscovered(id)
                        | CentralEvent::DeviceUpdated(id)
                        | CentralEvent::RssiUpdate { id, .. }
                        | CentralEvent::ManufacturerDataAdvertisement { id, .. }
                        | CentralEvent::ServiceDataAdvertisement { id, .. }
                        | CentralEvent::ServicesAdvertisement { id, .. },
                    ) => id,
                    Some(_) => continue,
                };
                pending.insert(id);
            }
            _ = tick.tick(), if !pending.is_empty() => {
                for id in std::mem::take(&mut pending) {
                    if let Some(o) = report(&central, &id).await {
                        scanner.push(o);
                    }
                }
            }
        }
    }
    let _ = central.stop_scan().await;
    scanner.set_status(ended.unwrap_or_else(|| {
        Status::new(
            "ready",
            Some(STACK.into()),
            format!("adapter: {STACK}, discovery stopped"),
        )
    }));
}

/// One JSON line on stdout, the helper's only way to speak.
fn say(v: Value) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{v}");
    let _ = out.flush();
}

/// `dogd ble-helper probe`: one status line. `dogd ble-helper scan`: a
/// status line, then `{"obs": ...}` lines until stdin says `stop` or
/// closes (dogd stopped or gone), then the last status line.
pub async fn helper_main(args: &[String]) -> i32 {
    match args.first().map(String::as_str) {
        Some("probe") => {
            say(json!({ "status": probe_here().await }));
            0
        }
        Some("scan") => {
            let scanner = BleScanner::new();
            let (stop_tx, stop_rx) = oneshot::channel();
            let (ready_tx, ready_rx) = oneshot::channel();
            let task = tokio::spawn(run_here(scanner.clone(), stop_rx, ready_tx));
            let first = ready_rx.await.unwrap_or_else(|_| {
                Status::new("error", Some(STACK.into()), "discovery did not start")
            });
            say(json!({ "status": first }));
            if first.state != "scanning" {
                let _ = task.await;
                return 0;
            }
            let mut stdin = BufReader::new(tokio::io::stdin()).lines();
            let mut tick = tokio::time::interval(Duration::from_millis(100));
            let mut since = 0;
            let flush = |since: &mut u64| {
                let page = scanner.since(*since);
                *since = page.next;
                for o in page.observations {
                    say(json!({ "obs": o }));
                }
            };
            loop {
                tokio::select! {
                    line = stdin.next_line() => match line {
                        Ok(Some(l)) if l.trim() != "stop" => continue,
                        _ => break,
                    },
                    _ = tick.tick() => flush(&mut since),
                }
            }
            let _ = stop_tx.send(());
            let _ = task.await;
            flush(&mut since);
            say(json!({ "status": scanner.last_status() }));
            0
        }
        _ => 2,
    }
}

#[cfg(test)]
fn helper_status(line: &str) -> Option<Status> {
    helper::status_of(line)
}

#[cfg(test)]
fn helper_report(line: &str) -> Option<Observation> {
    helper::report_of(line)
}

#[cfg(test)]
fn helper_stopped(exit: Option<std::process::ExitStatus>) -> Status {
    helper::stopped(exit)
}

/// macOS: the parent side of the helper.
#[cfg_attr(target_os = "windows", allow(dead_code))]
mod helper {
    use std::process::Stdio;

    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
    use tokio::process::{Child, ChildStdout, Command};

    use super::*;

    /// What a helper that died without a word means: macOS stopped it.
    pub(super) fn stopped(exit: Option<std::process::ExitStatus>) -> Status {
        let how = exit.map_or_else(String::new, |e| format!(" ({e})"));
        Status::new(
            "permission",
            Some(STACK.into()),
            format!(
                "macOS stopped dogd's Bluetooth helper{how}: allow Bluetooth for the app \
                 that starts dogd ({SETTINGS}), then try again"
            ),
        )
    }

    fn spawn(mode: &str) -> Result<(Child, Lines<BufReader<ChildStdout>>), Status> {
        let fail = |e: std::io::Error| {
            Status::new(
                "error",
                Some(STACK.into()),
                format!("the Bluetooth helper did not start: {e}"),
            )
        };
        let exe = std::env::current_exe().map_err(fail)?;
        let mut child = Command::new(exe)
            .args(["ble-helper", mode])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(fail)?;
        let out = child.stdout.take().expect("piped");
        Ok((child, BufReader::new(out).lines()))
    }

    /// A helper's status line, back into a status.
    pub(super) fn status_of(line: &str) -> Option<Status> {
        let v: Value = serde_json::from_str(line).ok()?;
        let s = v.get("status")?;
        let state = match s.get("state")?.as_str()? {
            "unsupported" => "unsupported",
            "no_adapter" => "no_adapter",
            "permission" => "permission",
            "ready" => "ready",
            "scanning" => "scanning",
            _ => "error",
        };
        Some(Status::new(
            state,
            s.get("adapter").and_then(Value::as_str).map(String::from),
            s.get("detail").and_then(Value::as_str).unwrap_or_default(),
        ))
    }

    pub(super) fn report_of(line: &str) -> Option<Observation> {
        let v: Value = serde_json::from_str(line).ok()?;
        serde_json::from_value(v.get("obs")?.clone()).ok()
    }

    pub async fn probe() -> Status {
        let (mut child, mut lines) = match spawn("probe") {
            Ok(c) => c,
            Err(s) => return s,
        };
        let line = lines.next_line().await.ok().flatten();
        let exit = child.wait().await.ok();
        line.as_deref()
            .and_then(status_of)
            .unwrap_or_else(|| stopped(exit))
    }

    pub async fn run(
        scanner: Arc<BleScanner>,
        mut stop: oneshot::Receiver<()>,
        ready: oneshot::Sender<Status>,
    ) {
        let (mut child, mut lines) = match spawn("scan") {
            Ok(c) => c,
            Err(s) => {
                let _ = ready.send(s);
                return;
            }
        };
        let mut stdin = child.stdin.take();
        let first = match lines
            .next_line()
            .await
            .ok()
            .flatten()
            .as_deref()
            .and_then(status_of)
        {
            Some(s) => s,
            None => stopped(child.wait().await.ok()),
        };
        let scanning = first.state == "scanning";
        let _ = ready.send(first);
        if !scanning {
            let _ = child.wait().await;
            return;
        }
        let mut last: Option<Status> = None;
        loop {
            tokio::select! {
                _ = &mut stop => break,
                line = lines.next_line() => match line {
                    Ok(Some(l)) => {
                        if let Some(o) = report_of(&l) {
                            scanner.push(o);
                        } else if let Some(s) = status_of(&l) {
                            last = Some(s);
                        }
                    }
                    // The helper ended on its own: its last word, or macOS stopped it.
                    _ => {
                        let exit = child.wait().await.ok();
                        scanner.set_status(last.unwrap_or_else(|| stopped(exit)));
                        return;
                    }
                },
            }
        }
        // Asked to stop: the helper stops discovery and says so (3 s at most).
        if let Some(mut i) = stdin.take() {
            let _ = i.write_all(b"stop\n").await;
        }
        let _ = tokio::time::timeout(Duration::from_secs(3), async {
            while let Ok(Some(l)) = lines.next_line().await {
                if let Some(o) = report_of(&l) {
                    scanner.push(o);
                } else if let Some(s) = status_of(&l) {
                    last = Some(s);
                }
            }
        })
        .await;
        let _ = child.kill().await;
        scanner.set_status(last.unwrap_or_else(|| {
            Status::new(
                "ready",
                Some(STACK.into()),
                format!("adapter: {STACK}, discovery stopped"),
            )
        }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_helpers_lines_come_back_as_they_left() {
        let s = Status::new("scanning", Some(STACK.into()), "discovering");
        let line = json!({ "status": s }).to_string();
        assert_eq!(helper_status(&line), Some(s));
        let o = Advert {
            address: "1E8C7D2A-6F3B-4C1D-9E2F-5A6B7C8D9E0F".into(),
            name: Some("Sensor".into()),
            rssi: Some(-70),
            manufacturer: vec![(76, vec![2, 21])],
            ..Default::default()
        }
        .report(STACK);
        let line = json!({ "obs": o }).to_string();
        assert_eq!(helper_report(&line), Some(o));
        // An unknown state is an error, never a state the interface does not know.
        let odd = r#"{"status":{"state":"weird","adapter":null,"detail":"x"}}"#;
        assert_eq!(helper_status(odd).map(|s| s.state), Some("error"));
        assert_eq!(helper_status("not json"), None);
    }

    #[test]
    fn a_helper_that_died_without_a_word_says_where_to_allow_bluetooth() {
        let s = helper_stopped(None);
        assert_eq!(s.state, "permission");
        assert!(s.detail.contains(SETTINGS));
    }
}
