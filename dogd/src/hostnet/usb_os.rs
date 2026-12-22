//! Windows and macOS: the USB devices as the system lists them, through
//! nusb (the device tree and the hub driver on Windows, the IOKit registry
//! on macOS). No device is opened, claimed or written to.
//!
//! On Windows, a device's configuration and its maker's name are asked of
//! the device itself, through its hub: a request on the bus, which wakes a
//! device that sleeps. So the list is read when dogd first asks, then again
//! only when the system says a device came or went, never on a timer; and
//! a device that stays keeps what was read when it came.

use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use futures_util::{FutureExt, StreamExt};
use nusb::MaybeFuture;

use super::{bus_names, clean, from_os, os_port, OsDevice, UsbDevice};

type List = Arc<Mutex<Option<Vec<UsbDevice>>>>;

static LIST: OnceLock<List> = OnceLock::new();

/// The list as last read. The first call reads it (blocking) and starts
/// following the system's arrivals and removals.
pub fn scan() -> Option<Vec<UsbDevice>> {
    let list = LIST.get_or_init(|| {
        let list: List = Arc::new(Mutex::new(read(&[])));
        let watched = list.clone();
        let _ = std::thread::Builder::new()
            .name("dogd-usb".into())
            .spawn(move || follow(&watched));
        list
    });
    list.lock().unwrap().clone()
}

/// Read again on each arrival or removal the system announces. A device
/// arrives function by function (a phone: its storage, then its debug
/// bridge...): the burst settles, then one read covers it.
fn follow(list: &Mutex<Option<Vec<UsbDevice>>>) {
    let Ok(events) = nusb::watch_devices() else {
        // No announcements from this system: read every 3 s instead.
        loop {
            std::thread::sleep(Duration::from_secs(3));
            refresh(list);
        }
    };
    let mut events = std::pin::pin!(events);
    while futures_executor::block_on(events.next()).is_some() {
        std::thread::sleep(Duration::from_millis(300));
        while let Some(Some(_)) = events.next().now_or_never() {}
        refresh(list);
    }
}

fn refresh(list: &Mutex<Option<Vec<UsbDevice>>>) {
    let before = list.lock().unwrap().clone().unwrap_or_default();
    if let Some(now) = read(&before) {
        *list.lock().unwrap() = Some(now);
    }
}

fn speed(s: Option<nusb::Speed>) -> Option<&'static str> {
    match s? {
        nusb::Speed::Low => Some("LOW"),
        nusb::Speed::Full => Some("FULL"),
        nusb::Speed::High => Some("HIGH"),
        nusb::Speed::Super | nusb::Speed::SuperPlus => Some("SUPER"),
        _ => None,
    }
}

/// One read of the system's list. A device already in `before` (same port,
/// ids and serial) keeps its maker's name: it is not asked again.
fn read(before: &[UsbDevice]) -> Option<Vec<UsbDevice>> {
    let devices: Vec<nusb::DeviceInfo> = nusb::list_devices().wait().ok()?.collect();
    let buses: Vec<String> = nusb::list_buses()
        .wait()
        .map(|b| b.map(|b| b.bus_id().to_string()).collect())
        .unwrap_or_default();
    let names = bus_names(
        buses
            .iter()
            .map(String::as_str)
            .chain(devices.iter().map(|d| d.bus_id())),
    );
    let raw = devices
        .iter()
        .map(|d| {
            let port = os_port(&names, d.bus_id(), d.port_chain());
            let serial = clean(d.serial_number());
            let manufacturer = clean(d.manufacturer_string()).or_else(|| {
                let known = before.iter().find(|b| {
                    b.port == port
                        && b.vid == d.vendor_id()
                        && b.pid == d.product_id()
                        && b.serial == serial
                });
                match known {
                    Some(b) => b.manufacturer.clone(),
                    // Windows keeps no maker's name: asked of the device,
                    // once, when it came.
                    None => d.get_manufacturer_string().wait().ok().flatten(),
                }
            });
            OsDevice {
                port,
                vid: d.vendor_id(),
                pid: d.product_id(),
                manufacturer,
                product: d.product_string().map(str::to_string),
                serial,
                class: d.class(),
                speed: speed(d.speed()),
                interfaces: d
                    .interfaces()
                    .map(|i| (i.interface_number(), i.class()))
                    .collect(),
            }
        })
        .collect();
    Some(from_os(raw))
}
