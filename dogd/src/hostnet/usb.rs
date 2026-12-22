//! The USB devices plugged into this computer, as the operating system
//! lists them. Reading only: no device is opened, claimed or written to.
//!
//! Linux, from sysfs (/sys/bus/usb/devices): every value the HDP frame
//! needs is there, the speed the device enumerated at included.
//!
//! Windows and macOS, from the system's own list (usb_os.rs, through
//! nusb): the same ids, names, speed, class and interfaces. Two values are
//! not listed there without opening the device, and dogd opens none: how
//! it is powered and what it may draw (None: not said).

#[cfg(any(target_os = "windows", target_os = "macos"))]
#[path = "usb_os.rs"]
mod os;

use std::path::Path;

use serde::Serialize;

/// One device, as plugged in now.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct UsbDevice {
    /// Where it is plugged in: bus-port path, e.g. "1-2.3". Stable while it
    /// stays in that port; it is how two identical devices are told apart.
    pub port: String,
    pub vid: u16,
    pub pid: u16,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub serial: Option<String>,
    /// The speed it enumerated at: LOW, FULL, HIGH, SUPER. None: not said.
    pub speed: Option<&'static str>,
    /// Device class, or the first interface's when the device leaves it to them.
    pub cls: String,
    /// BUS or SELF powered, from bmAttributes. None: not said.
    pub power: Option<&'static str>,
    /// What it may draw from the bus, as it declares it (bMaxPower), mA.
    pub max_ma: Option<u32>,
    /// Every interface of its active configuration, by class (VIDEO, MSC,
    /// CDC...), in interface order: what the device exposes, as declared.
    pub interfaces: Vec<String>,
}

impl UsbDevice {
    pub fn id(&self) -> String {
        format!("{:04X}:{:04X}", self.vid, self.pid)
    }

    /// "Logitech USB Receiver", or the id when it has no name.
    pub fn name(&self) -> String {
        match (&self.manufacturer, &self.product) {
            (Some(m), Some(p)) if p.starts_with(m.as_str()) => p.clone(),
            (Some(m), Some(p)) => format!("{m} {p}"),
            (None, Some(p)) => p.clone(),
            (Some(m), None) => m.clone(),
            (None, None) => self.id(),
        }
    }

    pub fn is_hub(&self) -> bool {
        self.cls == "HUB"
    }
}

/// The class names HDP uses (usb.attach cls).
pub fn class_name(code: u8) -> String {
    match code {
        0x01 => "AUDIO".into(),
        0x02 => "CDC".into(),
        0x03 => "HID".into(),
        0x05 => "PHYSICAL".into(),
        0x06 => "IMAGE".into(),
        0x07 => "PRINTER".into(),
        0x08 => "MSC".into(),
        0x09 => "HUB".into(),
        0x0a => "CDC-DATA".into(),
        0x0b => "SMART-CARD".into(),
        0x0e => "VIDEO".into(),
        0x0f => "HEALTH".into(),
        0x10 => "AV".into(),
        0x11 => "BILLBOARD".into(),
        0xdc => "DIAGNOSTIC".into(),
        0xe0 => "WIRELESS".into(),
        0xef => "MISC".into(),
        0xfe => "APPLICATION".into(),
        0xff => "VENDOR".into(),
        other => format!("0x{other:02X}"),
    }
}

/// sysfs speed (Mb/s) to the speed HDP names.
pub fn speed_name(mbps: &str) -> Option<&'static str> {
    match mbps.trim() {
        "1.5" => Some("LOW"),
        "12" => Some("FULL"),
        "480" => Some("HIGH"),
        "5000" | "10000" | "20000" | "40000" => Some("SUPER"),
        _ => None,
    }
}

/// A device directory name: "1-2" or "1-2.3", never a root hub ("usb1")
/// nor an interface ("1-2:1.0").
fn is_device_dir(name: &str) -> bool {
    name.contains('-')
        && !name.contains(':')
        && name.chars().next().is_some_and(|c| c.is_ascii_digit())
}

/// Every device under a sysfs tree (`/sys/bus/usb/devices`), sorted by port.
pub fn scan_sysfs(root: &Path) -> Vec<UsbDevice> {
    let Ok(dir) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for e in dir.flatten() {
        let port = e.file_name().to_string_lossy().into_owned();
        if !is_device_dir(&port) {
            continue;
        }
        let path = root.join(&port);
        let read = |f: &str| {
            std::fs::read_to_string(path.join(f))
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        };
        let hex = |f: &str| read(f).and_then(|s| u16::from_str_radix(&s, 16).ok());
        let (Some(vid), Some(pid)) = (hex("idVendor"), hex("idProduct")) else {
            continue;
        };
        let class = read("bDeviceClass")
            .and_then(|s| u8::from_str_radix(&s, 16).ok())
            .unwrap_or(0);
        // 00: the class is the interfaces' (most HID, MSC, CDC devices).
        let class = if class == 0 {
            std::fs::read_to_string(path.join(format!("{port}:1.0/bInterfaceClass")))
                .ok()
                .and_then(|s| u8::from_str_radix(s.trim(), 16).ok())
                .unwrap_or(0)
        } else {
            class
        };
        let power = read("bmAttributes")
            .and_then(|s| u8::from_str_radix(&s, 16).ok())
            .map(|a| if a & 0x40 != 0 { "SELF" } else { "BUS" });
        let max_ma = read("bMaxPower").and_then(|s| s.trim_end_matches("mA").trim().parse().ok());
        // Interfaces: "1-2:1.0", "1-2:1.1"... each with its class.
        let mut ifaces: Vec<(String, String)> = std::fs::read_dir(&path)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|i| {
                let name = i.file_name().to_string_lossy().into_owned();
                let rest = name.strip_prefix(&format!("{port}:"))?;
                let code = std::fs::read_to_string(i.path().join("bInterfaceClass")).ok()?;
                let code = u8::from_str_radix(code.trim(), 16).ok()?;
                Some((rest.to_string(), class_name(code)))
            })
            .collect();
        ifaces.sort();
        out.push(UsbDevice {
            port,
            vid,
            pid,
            manufacturer: read("manufacturer"),
            product: read("product"),
            serial: read("serial"),
            speed: read("speed").as_deref().and_then(speed_name),
            cls: class_name(class),
            power,
            max_ma,
            interfaces: ifaces.into_iter().map(|(_, c)| c).collect(),
        });
    }
    out.sort_by(|a, b| a.port.cmp(&b.port));
    out
}

/// What Windows or macOS says about one device (usb_os.rs): the facts
/// sysfs gives on Linux, read through the system instead.
// Linux reads sysfs: the Windows and macOS path is built and tested there too.
#[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
#[derive(Clone, Debug, Default, PartialEq)]
pub struct OsDevice {
    /// Where it is plugged in, named as on Linux (`os_port`).
    pub port: String,
    pub vid: u16,
    pub pid: u16,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub serial: Option<String>,
    /// bDeviceClass: 00 leaves the class to the interfaces.
    pub class: u8,
    pub speed: Option<&'static str>,
    /// (bInterfaceNumber, bInterfaceClass) of the active configuration.
    pub interfaces: Vec<(u8, u8)>,
}

/// The buses as dogd numbers them: every bus the system names (its host
/// controllers, the empty ones included, so that a bus gaining its first
/// device renumbers no other), sorted. Bus N is the Nth, from 1.
#[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
pub fn bus_names<'a>(buses: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    let mut names: Vec<String> = buses.into_iter().map(str::to_string).collect();
    names.sort_unstable();
    names.dedup();
    names
}

/// A port written as Linux writes it: "BUS-P.P", the port numbers from
/// the root hub down ("2-3.1": port 1 of the hub in port 3, bus 2).
#[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
pub fn os_port(names: &[String], bus: &str, chain: &[u8]) -> String {
    let n = names.iter().position(|b| b == bus).map_or(0, |i| i + 1);
    if chain.is_empty() {
        return format!("{n}-0");
    }
    let chain: Vec<String> = chain.iter().map(u8::to_string).collect();
    format!("{n}-{}", chain.join("."))
}

/// A string as a device gives it: trimmed, None when empty.
#[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
pub fn clean(s: Option<&str>) -> Option<String> {
    s.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

/// The devices as the HDP frames carry them, in port order. The class is
/// the device's, or its first interface's when it leaves it to them.
#[cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]
pub fn from_os(devices: Vec<OsDevice>) -> Vec<UsbDevice> {
    let mut out: Vec<UsbDevice> = devices
        .into_iter()
        .map(|d| {
            let mut ifaces = d.interfaces;
            ifaces.sort_unstable();
            ifaces.dedup_by_key(|(n, _)| *n);
            let class = if d.class == 0 {
                ifaces.first().map_or(0, |(_, c)| *c)
            } else {
                d.class
            };
            UsbDevice {
                port: d.port,
                vid: d.vid,
                pid: d.pid,
                manufacturer: clean(d.manufacturer.as_deref()),
                product: clean(d.product.as_deref()),
                serial: clean(d.serial.as_deref()),
                speed: d.speed,
                cls: class_name(class),
                power: None,
                max_ma: None,
                interfaces: ifaces.into_iter().map(|(_, c)| class_name(c)).collect(),
            }
        })
        .collect();
    out.sort_by(|a, b| a.port.cmp(&b.port));
    out
}

/// This computer's USB devices. None: this system cannot be read, or it
/// has no USB bus (a container, a virtual machine without one).
///
/// HWDOG_USB_SYSFS points at another sysfs tree, on any system: for tests
/// and demos, a tree of files that looks like /sys/bus/usb/devices.
pub fn scan() -> Option<Vec<UsbDevice>> {
    if let Some(root) = std::env::var_os("HWDOG_USB_SYSFS") {
        let root = std::path::PathBuf::from(root);
        return root.is_dir().then(|| scan_sysfs(&root));
    }
    #[cfg(target_os = "linux")]
    {
        let root = Path::new("/sys/bus/usb/devices");
        root.is_dir().then(|| scan_sysfs(root))
    }
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        os::scan()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
    {
        None
    }
}

/// Which device is followed: the first one matching, by id and, when
/// given, serial number or port.
#[derive(Clone, Debug, PartialEq)]
pub struct Follow {
    pub vid: u16,
    pub pid: u16,
    pub serial: Option<String>,
    pub port: Option<String>,
}

impl Follow {
    pub fn matches(&self, d: &UsbDevice) -> bool {
        d.vid == self.vid
            && d.pid == self.pid
            && self
                .serial
                .as_ref()
                .is_none_or(|s| d.serial.as_ref() == Some(s))
            && self.port.as_ref().is_none_or(|p| &d.port == p)
    }
}

/// What changed between two scans: devices that came, devices that went.
pub fn diff<'a>(
    before: &'a [UsbDevice],
    now: &'a [UsbDevice],
) -> (Vec<&'a UsbDevice>, Vec<&'a UsbDevice>) {
    let same = |a: &UsbDevice, b: &UsbDevice| {
        a.port == b.port && a.vid == b.vid && a.pid == b.pid && a.serial == b.serial
    };
    let came = now
        .iter()
        .filter(|d| !before.iter().any(|b| same(b, d)))
        .collect();
    let went = before
        .iter()
        .filter(|b| !now.iter().any(|d| same(b, d)))
        .collect();
    (came, went)
}

#[cfg(test)]
mod tests {
    use super::*;
    // sysfs is Linux's: its trees name interfaces "1-2:1.0", a name
    // Windows refuses. They are built and read on Unix only.
    #[cfg(unix)]
    use std::fs;

    #[cfg(unix)]
    fn dev(root: &Path, port: &str, files: &[(&str, &str)]) {
        let d = root.join(port);
        fs::create_dir_all(&d).unwrap();
        for (f, v) in files {
            let p = d.join(f);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, format!("{v}\n")).unwrap();
        }
    }

    #[cfg(unix)]
    fn tree() -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!(
            "hwdog-usb-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        // A root hub and an interface: not devices.
        dev(
            &root,
            "usb1",
            &[("idVendor", "1d6b"), ("idProduct", "0002")],
        );
        dev(&root, "1-2:1.0", &[("bInterfaceClass", "03")]);
        // A wireless mouse receiver: class in its interface, bus powered.
        dev(
            &root,
            "1-2",
            &[
                ("idVendor", "046d"),
                ("idProduct", "c52b"),
                ("manufacturer", "Logitech"),
                ("product", "USB Receiver"),
                ("speed", "12"),
                ("bDeviceClass", "00"),
                ("bmAttributes", "a0"),
                ("bMaxPower", "98mA"),
                ("1-2:1.0/bInterfaceClass", "03"),
            ],
        );
        // A phone behind a hub: high speed, self powered, a serial.
        dev(
            &root,
            "1-4.1",
            &[
                ("idVendor", "18d1"),
                ("idProduct", "4ee7"),
                ("manufacturer", "Google"),
                ("product", "Pixel 7"),
                ("serial", "28131FDH2000A9"),
                ("speed", "480"),
                ("bDeviceClass", "00"),
                ("bmAttributes", "c0"),
                ("bMaxPower", "500mA"),
                ("1-4.1:1.0/bInterfaceClass", "ff"),
                ("1-4.1:1.1/bInterfaceClass", "08"),
            ],
        );
        dev(
            &root,
            "1-4",
            &[
                ("idVendor", "05e3"),
                ("idProduct", "0610"),
                ("speed", "480"),
                ("bDeviceClass", "09"),
                ("bmAttributes", "e0"),
            ],
        );
        root
    }

    #[cfg(unix)]
    #[test]
    fn reads_every_device_and_only_devices() {
        let root = tree();
        let got = scan_sysfs(&root);
        let ports: Vec<&str> = got.iter().map(|d| d.port.as_str()).collect();
        assert_eq!(ports, ["1-2", "1-4", "1-4.1"]);
        let mouse = &got[0];
        assert_eq!(
            (mouse.vid, mouse.pid, mouse.id()),
            (0x046d, 0xc52b, "046D:C52B".to_string())
        );
        assert_eq!(
            (mouse.speed, mouse.cls.as_str(), mouse.power, mouse.max_ma),
            (Some("FULL"), "HID", Some("BUS"), Some(98))
        );
        assert_eq!(mouse.name(), "Logitech USB Receiver");
        assert_eq!(mouse.interfaces, ["HID"]);
        // every interface, in order, by class: a vendor one and a storage one
        assert_eq!(got[2].interfaces, ["VENDOR", "MSC"]);
        assert!(got[1].interfaces.is_empty());
        let phone = &got[2];
        assert_eq!(
            (phone.speed, phone.cls.as_str(), phone.power),
            (Some("HIGH"), "VENDOR", Some("SELF"))
        );
        assert_eq!(phone.serial.as_deref(), Some("28131FDH2000A9"));
        assert!(got[1].is_hub());
        // Nothing to read: nothing listed, no error.
        assert!(scan_sysfs(&root.join("absent")).is_empty());
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn follows_the_right_one_and_sees_it_come_and_go() {
        let root = tree();
        let all = scan_sysfs(&root);
        let f = Follow {
            vid: 0x18d1,
            pid: 0x4ee7,
            serial: Some("28131FDH2000A9".into()),
            port: None,
        };
        assert_eq!(all.iter().filter(|d| f.matches(d)).count(), 1);
        let other = Follow {
            serial: Some("XXX".into()),
            ..f.clone()
        };
        assert!(!all.iter().any(|d| other.matches(d)));

        let without_phone: Vec<UsbDevice> =
            all.iter().filter(|d| d.port != "1-4.1").cloned().collect();
        let (came, went) = diff(&all, &without_phone);
        assert!(came.is_empty());
        assert_eq!(
            went.iter().map(|d| d.port.as_str()).collect::<Vec<_>>(),
            ["1-4.1"]
        );
        let (came, went) = diff(&without_phone, &all);
        assert_eq!((came.len(), went.len()), (1, 0));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn names_and_classes() {
        assert_eq!(speed_name("5000"), Some("SUPER"));
        assert_eq!(speed_name("?"), None);
        assert_eq!(class_name(0x08), "MSC");
        assert_eq!(class_name(0x42), "0x42");
    }

    fn os_dev(names: &[String], bus: &str, chain: &[u8], vid: u16, pid: u16) -> OsDevice {
        OsDevice {
            port: os_port(names, bus, chain),
            vid,
            pid,
            ..Default::default()
        }
    }

    #[test]
    fn windows_and_macos_devices_read_like_linux_ones() {
        // Two controllers, as Windows names them; the second has no device.
        let a = "PCIROOT(0)#PCI(1400)#USBROOT(0)";
        let b = "PCIROOT(0)#PCI(0D00)#USBROOT(0)";
        let names = bus_names([a, b, a]);
        // "PCI(0D00)" sorts before "PCI(1400)": bus 1 is the empty one.
        assert_eq!(names, [b, a]);
        let mut phone = os_dev(&names, a, &[2], 0x22b8, 0x2e81);
        phone.manufacturer = Some(" motorola ".into());
        phone.product = Some("moto g".into());
        phone.serial = Some("ZY22".into());
        phone.speed = Some("HIGH");
        // Interfaces arrive in any order; the class is the interfaces'.
        phone.interfaces = vec![(1, 0xff), (0, 0x06)];
        let mut pad = os_dev(&names, a, &[3, 1], 0x054c, 0x0ce6);
        pad.interfaces = vec![(3, 0x03), (0, 0x01), (1, 0x01), (2, 0x01)];
        pad.manufacturer = Some("".into());
        let hub = OsDevice {
            class: 0x09,
            ..os_dev(&names, a, &[3], 0x05e3, 0x0610)
        };
        let list = from_os(vec![pad, phone, hub]);
        let ports: Vec<&str> = list.iter().map(|d| d.port.as_str()).collect();
        assert_eq!(ports, ["2-2", "2-3", "2-3.1"]);
        let phone = &list[0];
        assert_eq!(phone.id(), "22B8:2E81");
        assert_eq!(phone.name(), "motorola moto g");
        assert_eq!(phone.serial.as_deref(), Some("ZY22"));
        assert_eq!(phone.speed, Some("HIGH"));
        assert_eq!(phone.cls, "IMAGE");
        assert_eq!(phone.interfaces, ["IMAGE", "VENDOR"]);
        // Not listed without opening the device: said as not said.
        assert_eq!((phone.power, phone.max_ma), (None, None));
        assert!(list[1].is_hub());
        let pad = &list[2];
        assert_eq!(pad.cls, "AUDIO");
        assert_eq!(pad.interfaces, ["AUDIO", "AUDIO", "AUDIO", "HID"]);
        assert_eq!(pad.manufacturer, None);
        assert_eq!(pad.name(), "054C:0CE6");
        assert_eq!(os_port(&names, a, &[]), "2-0");
        assert_eq!(os_port(&names, "elsewhere", &[1]), "0-1");
    }

    #[test]
    fn a_bus_gaining_its_first_device_renumbers_no_other() {
        // macOS names buses by the top byte of the location id.
        let names = bus_names(["02", "01"]);
        let before = from_os(vec![os_dev(&names, "02", &[1], 1, 1)]);
        let after = from_os(vec![
            os_dev(&names, "02", &[1], 1, 1),
            os_dev(&names, "01", &[4], 2, 2),
        ]);
        assert_eq!(before[0].port, "2-1");
        let ports: Vec<&str> = after.iter().map(|d| d.port.as_str()).collect();
        assert_eq!(ports, ["1-4", "2-1"]);
        // Same device, same port: no unplug and plug back on the timeline.
        let (came, went) = diff(&before, &after);
        assert_eq!((came.len(), went.len()), (1, 0));
    }
}
