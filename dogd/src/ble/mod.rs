//! Bluetooth LE discovery for the Bluetooth Lab: what BlueZ reports about
//! the advertisers around this computer, kept in a bounded ring the
//! interface reads (`GET /v1/ble/observations?since=N`).
//!
//! A report is a BlueZ property update (RSSI, names, manufacturer and
//! service data), as BlueZ gives it: not a radio capture, not every packet.
//! Addresses are what BlueZ reports; dogd never merges two of them.
//!
//! Discovery runs only when the interface asks (`PUT /v1/ble/scan start`)
//! and stops when it asks, or when dogd stops. Nothing is sent to any
//! device: discovery listens; dogd connects to nothing.
//!
//! Linux: BlueZ over the system D-Bus, in pure Rust (bluez.rs). Windows
//! and macOS: the system's own stack, WinRT's advertisement watcher and
//! CoreBluetooth (btle.rs). Elsewhere the status says `unsupported`, and
//! the interface says why.

// The ring, the clock and the hex helpers feed a backend: on a system with
// none they exist (the API and its tests are the same everywhere) but go
// unused.
#![cfg_attr(
    not(any(target_os = "linux", target_os = "windows", target_os = "macos")),
    allow(dead_code)
)]

#[cfg(target_os = "linux")]
mod bluez;
#[cfg(target_os = "linux")]
use bluez as backend;
#[cfg(any(target_os = "windows", target_os = "macos"))]
mod btle;
#[cfg(any(target_os = "windows", target_os = "macos"))]
use btle as backend;

/// The systems dogd scans Bluetooth on.
const SUPPORTED: bool = cfg!(any(
    target_os = "linux",
    target_os = "windows",
    target_os = "macos"
));

use std::collections::{BTreeMap, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

/// Reports kept for the interface to read. Older ones fall off, and a
/// reader that was too slow is told how many it missed.
pub const RING: usize = 4096;
/// Reports returned by one read.
pub const PAGE: usize = 1000;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Observation {
    pub seq: u64,
    /// dogd's monotonic clock, ms since it started.
    pub mono_ms: u64,
    /// This computer's wall clock, ms since 1970.
    pub wall_ms: u64,
    pub adapter: String,
    /// The Bluetooth address. macOS shows programs no address: there, the
    /// identifier macOS gives the device (a UUID, stable on that computer).
    pub address: String,
    /// "public" or "random", as the system reports it (not on macOS).
    pub address_type: Option<String>,
    /// Name from the advertisement (BlueZ `Name`).
    pub name: Option<String>,
    /// The name BlueZ keeps for people (`Alias`): may be a cache or the
    /// address. Linux only.
    pub alias: Option<String>,
    pub rssi: Option<i16>,
    pub tx_power: Option<i16>,
    pub uuids: Vec<String>,
    /// Company id (decimal) -> bytes, hex.
    pub manufacturer: BTreeMap<String, String>,
    /// Service UUID -> bytes, hex.
    pub service_data: BTreeMap<String, String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Status {
    pub supported: bool,
    /// unsupported, no_adapter, permission, ready, scanning, error
    pub state: &'static str,
    pub adapter: Option<String>,
    pub detail: String,
}

impl Status {
    pub fn new(state: &'static str, adapter: Option<String>, detail: impl Into<String>) -> Self {
        Status {
            supported: state != "unsupported",
            state,
            adapter,
            detail: detail.into(),
        }
    }
}

#[derive(Default)]
pub struct Ring {
    buf: VecDeque<Observation>,
    next: u64,
}

pub struct Page {
    pub observations: Vec<Observation>,
    /// The `since` to ask next.
    pub next: u64,
    /// Reports after `since` that fell off the ring before this read.
    pub lost: u64,
}

impl Ring {
    pub fn push(&mut self, mut o: Observation) {
        self.next += 1;
        o.seq = self.next;
        if self.buf.len() == RING {
            self.buf.pop_front();
        }
        self.buf.push_back(o);
    }

    /// Reports after `since`, oldest first. `since` past the end (a new
    /// reader) gets nothing, and the point to read from.
    pub fn since(&self, since: u64) -> Page {
        if since >= self.next {
            return Page {
                observations: vec![],
                next: self.next,
                lost: 0,
            };
        }
        let first = self.buf.front().map_or(self.next + 1, |o| o.seq);
        let lost = first.saturating_sub(since + 1);
        let observations: Vec<Observation> = self
            .buf
            .iter()
            .filter(|o| o.seq > since)
            .take(PAGE)
            .cloned()
            .collect();
        let next = observations.last().map_or(self.next, |o| o.seq);
        Page {
            observations,
            next,
            lost,
        }
    }
}

pub struct BleScanner {
    ring: Mutex<Ring>,
    status: Mutex<Status>,
    probed: Mutex<Option<Instant>>,
    epoch: Instant,
    stop: Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
    /// The discovery task, kept so that a new start waits for the last one
    /// to have called StopDiscovery and said so.
    task: Mutex<Option<tokio::task::JoinHandle<()>>>,
}

pub fn wall_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

impl BleScanner {
    pub fn new() -> Arc<Self> {
        let initial = if SUPPORTED {
            Status::new("ready", None, "not checked yet")
        } else {
            Status::new(
                "unsupported",
                None,
                "dogd scans Bluetooth on Linux, Windows and macOS",
            )
        };
        Arc::new(BleScanner {
            ring: Mutex::new(Ring::default()),
            status: Mutex::new(initial),
            probed: Mutex::new(None),
            epoch: Instant::now(),
            stop: Mutex::new(None),
            task: Mutex::new(None),
        })
    }

    pub fn mono_ms(&self) -> u64 {
        self.epoch.elapsed().as_millis() as u64
    }

    pub fn set_status(&self, s: Status) {
        *self.status.lock().unwrap() = s;
    }

    /// The status as last set, without asking the system again.
    #[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
    pub fn last_status(&self) -> Status {
        self.status.lock().unwrap().clone()
    }

    pub fn push(&self, mut o: Observation) {
        o.mono_ms = self.mono_ms();
        o.wall_ms = wall_ms();
        self.ring.lock().unwrap().push(o);
    }

    pub fn since(&self, since: u64) -> Page {
        self.ring.lock().unwrap().since(since)
    }

    fn scanning(&self) -> bool {
        self.stop.lock().unwrap().is_some()
    }

    /// The status, checked against the system when idle (at most every 5 s).
    pub async fn status(&self) -> Status {
        #[cfg(any(target_os = "linux", target_os = "windows", target_os = "macos"))]
        if !self.scanning() {
            let stale = self
                .probed
                .lock()
                .unwrap()
                .is_none_or(|t| t.elapsed() > Duration::from_secs(5));
            if stale {
                let s = tokio::time::timeout(Duration::from_secs(3), backend::probe())
                    .await
                    .unwrap_or_else(|_| {
                        Status::new(
                            "error",
                            None,
                            format!("{} did not answer in 3 s", backend::STACK),
                        )
                    });
                *self.probed.lock().unwrap() = Some(Instant::now());
                self.set_status(s);
            }
        }
        self.status.lock().unwrap().clone()
    }

    /// Start discovery. A start while scanning starts nothing new.
    pub async fn start(self: &Arc<Self>) -> Status {
        #[cfg(any(target_os = "linux", target_os = "windows", target_os = "macos"))]
        {
            if self.scanning() {
                return self.status.lock().unwrap().clone();
            }
            // A stop that gave up waiting leaves the last task finishing:
            // let it end first, or its last word ("ready") and its clean-up
            // would land on this scan.
            let last = self.task.lock().unwrap().take();
            if let Some(last) = last {
                let _ = tokio::time::timeout(Duration::from_secs(5), last).await;
            }
            if self.scanning() {
                return self.status.lock().unwrap().clone();
            }
            let (stop_tx, stop_rx) = tokio::sync::oneshot::channel();
            let (ready_tx, ready_rx) = tokio::sync::oneshot::channel();
            *self.stop.lock().unwrap() = Some(stop_tx);
            let me = self.clone();
            let task = tokio::spawn(async move {
                backend::run(me.clone(), stop_rx, ready_tx).await;
                me.stop.lock().unwrap().take();
            });
            *self.task.lock().unwrap() = Some(task);
            let s = match tokio::time::timeout(Duration::from_secs(5), ready_rx).await {
                Ok(Ok(s)) => s,
                _ => Status::new(
                    "error",
                    None,
                    format!("{} did not start discovery in 5 s", backend::STACK),
                ),
            };
            if s.state != "scanning" {
                self.stop.lock().unwrap().take();
            }
            self.set_status(s.clone());
            *self.probed.lock().unwrap() = Some(Instant::now());
            s
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
        {
            self.status.lock().unwrap().clone()
        }
    }

    /// Stop discovery. Reports already read stay readable.
    pub async fn stop(&self) -> Status {
        let tx = self.stop.lock().unwrap().take();
        if let Some(tx) = tx {
            let _ = tx.send(());
            // Let the backend call StopDiscovery and say so.
            for _ in 0..20 {
                tokio::time::sleep(Duration::from_millis(50)).await;
                if self.status.lock().unwrap().state != "scanning" {
                    break;
                }
            }
        }
        self.status.lock().unwrap().clone()
    }
}

/// `dogd ble-helper probe|scan`: the macOS Bluetooth helper (btle.rs).
/// Not for people; elsewhere it does nothing.
pub async fn helper_main(args: &[String]) -> i32 {
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        btle::helper_main(args).await
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = args;
        2
    }
}

/// Bytes as lower-case hex, the wire form of payloads.
pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// One advertiser as a system other than Linux reports it (btle.rs): its
/// last known state, in the same words BlueZ uses.
#[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
#[derive(Debug, Default)]
pub struct Advert {
    pub address: String,
    pub random: Option<bool>,
    pub name: Option<String>,
    pub rssi: Option<i16>,
    pub tx_power: Option<i16>,
    pub services: Vec<String>,
    pub manufacturer: Vec<(u16, Vec<u8>)>,
    pub service_data: Vec<(String, Vec<u8>)>,
}

impl Advert {
    /// The report, as the Bluetooth Lab reads BlueZ's: company ids in
    /// decimal, UUIDs in lower case, payloads in hex.
    #[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
    pub fn report(self, adapter: &str) -> Observation {
        let mut uuids: Vec<String> = self.services.iter().map(|u| u.to_lowercase()).collect();
        uuids.sort();
        uuids.dedup();
        Observation {
            adapter: adapter.to_string(),
            address: self.address,
            address_type: self
                .random
                .map(|r| if r { "random" } else { "public" }.to_string()),
            name: self.name.filter(|n| !n.trim().is_empty()),
            rssi: self.rssi,
            tx_power: self.tx_power,
            uuids,
            manufacturer: self
                .manufacturer
                .iter()
                .map(|(id, b)| (id.to_string(), hex(b)))
                .collect(),
            service_data: self
                .service_data
                .iter()
                .map(|(u, b)| (u.to_lowercase(), hex(b)))
                .collect(),
            ..Default::default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn obs(addr: &str) -> Observation {
        Observation {
            address: addr.into(),
            ..Default::default()
        }
    }

    #[test]
    fn ring_reads_in_order_and_says_what_fell_off() {
        let mut r = Ring::default();
        for i in 0..10 {
            r.push(obs(&format!("A{i}")));
        }
        let p = r.since(0);
        assert_eq!(p.observations.len(), 10);
        assert_eq!(p.next, 10);
        assert_eq!(p.lost, 0);
        assert!(r.since(10).observations.is_empty());
        // A new reader starts at the end, without the past.
        let fresh = r.since(u64::MAX);
        assert!(fresh.observations.is_empty());
        assert_eq!(fresh.next, 10);

        for i in 0..RING {
            r.push(obs(&format!("B{i}")));
        }
        let late = r.since(5);
        assert_eq!(late.lost, (10 + RING as u64) - RING as u64 - 5);
        assert_eq!(late.observations.len(), PAGE);
        assert_eq!(late.observations[0].seq, 11);
    }

    #[test]
    fn status_is_supported_on_linux_windows_and_macos() {
        let s = BleScanner::new();
        let st = s.status.lock().unwrap().clone();
        assert_eq!(st.supported, SUPPORTED);
        if cfg!(any(
            target_os = "linux",
            target_os = "windows",
            target_os = "macos"
        )) {
            assert!(st.supported);
            assert_eq!(st.state, "ready");
        } else {
            assert_eq!(st.state, "unsupported");
        }
    }

    #[test]
    fn a_windows_or_macos_advert_reads_like_a_bluez_report() {
        let o = Advert {
            address: "C0:FF:EE:00:00:01".into(),
            random: Some(true),
            name: Some("Sensor".into()),
            rssi: Some(-61),
            tx_power: Some(4),
            services: vec![
                "0000180F-0000-1000-8000-00805F9B34FB".into(),
                "0000180f-0000-1000-8000-00805f9b34fb".into(),
            ],
            manufacturer: vec![(0x004c, vec![0x02, 0x15])],
            service_data: vec![("0000FEAA-0000-1000-8000-00805F9B34FB".into(), vec![0x10])],
        }
        .report("Windows Bluetooth");
        assert_eq!(o.adapter, "Windows Bluetooth");
        assert_eq!(o.address_type.as_deref(), Some("random"));
        assert_eq!(o.rssi, Some(-61));
        assert_eq!(o.tx_power, Some(4));
        assert_eq!(o.uuids, ["0000180f-0000-1000-8000-00805f9b34fb"]);
        assert_eq!(o.manufacturer.get("76").map(String::as_str), Some("0215"));
        assert_eq!(
            o.service_data
                .get("0000feaa-0000-1000-8000-00805f9b34fb")
                .map(String::as_str),
            Some("10")
        );
        // macOS: no address type, a blank name is no name.
        let mac = Advert {
            address: "1E8C7D2A-6F3B-4C1D-9E2F-5A6B7C8D9E0F".into(),
            name: Some(" ".into()),
            ..Default::default()
        }
        .report("macOS Bluetooth");
        assert_eq!((mac.address_type, mac.name), (None, None));
    }

    #[test]
    fn hex_is_lower_case_pairs() {
        assert_eq!(hex(&[0x02, 0x15, 0xff]), "0215ff");
    }
}
