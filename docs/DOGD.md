# HARDWARE DOG / DOGD

```text
WHAT          the local Hardware Dog daemon
WHERE         dogd/ (Rust: Tokio, Axum, Serde, SQLite)
LISTENS       127.0.0.1:4782, this machine only, by default
STATUS        LVL 55: transport + storage, no diagnosis
```

dogd is **not** a cloud backend, not an account, not an Internet API, and
not a second diagnostic engine. It is a local daemon:

```text
DISCOVER    serial ports, Hardware Dogs by their HDP hello
CONNECT     one device link (serial port, or any HDP byte stream over TCP)
BRIDGE      device bytes to the interface, unchanged; commands back, unchanged
STORE       finished .hdlog files, byte for byte, indexed in SQLite
SERVE       a small local API
```

and never:

```text
INTERPRET DIFFERENTLY    INVENT EVENTS    REWRITE HDP    BECOME SAAS
```

---

## ONE ENGINE, FOUR TRANSPORTS

```text
                    ┌──────────────────────────┐
                    │        INTERFACE         │
                    └────────────┬─────────────┘
                           Transport API
       ┌──────────────┬──────────┴───┬──────────────┐
       ▼              ▼              ▼              ▼
   SIMULATOR      WEB SERIAL       REPLAY          DOGD
       └──────────────┴──────┬───────┴──────────────┘
                          HDP v1
                             ▼
                  SAME DECODER, SAME TRACE
                     SAME DIAGNOSTICS
```

dogd never short-circuits this. On the HDP socket it sends the device's
bytes exactly as they arrived (binary WebSocket messages, any chunking),
and the interface feeds them to the same line decoder as Web Serial. A
malformed line is rejected by that decoder, not by dogd. There is no Rust
event type, no conversion, no extra field.

The diagnostic rules live in one place, the interface
(`web/src/core/diagnostics.ts`). dogd has none. If headless diagnosis is
wanted later, it will come from one shared rule representation, never from
a manual TypeScript to Rust port.

**Proof** (`web/test/dogd.test.ts`, against the real binary, in CI):

```text
SIMULATOR ── direct ─────────────────────────────────> diagnosis
SIMULATOR ── TCP ──> dogd ── WebSocket ──> interface ──> diagnosis

same frames, same facts, same timeline, same diagnosis,
same confidence, SAME EVIDENCE REFERENCES (HDP frame #371 #375 ...)
```

---

## RUN

```sh
cd dogd
cargo build --release
./target/release/dogd                                   # this computer, the interface opened in the browser
./target/release/dogd serve                             # no device yet
./target/release/dogd --source serial:/dev/ttyACM0      # Linux / macOS
./target/release/dogd --source serial:COM4              # Windows
./target/release/dogd --source tcp:192.168.1.50:3333    # a device on Wi-Fi
./target/release/dogd --source host                     # this computer's network, no probe
```

Several sources are a **pack** ([`PACK.md`](PACK.md)): one Dog per
source, D1, D2... in the order given, up to 8. `--source-origin` applies
to the `--source` just before it.

```sh
./target/release/dogd --source serial:/dev/ttyACM0 \
                      --source serial:/dev/ttyACM1     # D1 on the supply, D2 on the network
```

dogd bridges each Dog's bytes on its own stream, unchanged: it never
merges two Dogs, never aligns their clocks, never decides which one is
right. The one timeline and the one clock are the engine's, the same in
the interface, in a replay and in a case. CONNECT DOGD opens one device
when dogd has one source, the pack when it has several; a pack starts
with every Dog online (a Dog missing from the start would be a hole
nobody sees).

```text
HW DOG / DOGD
VERSION        0.1.0
MODE           LOCAL
LISTEN         127.0.0.1:4782
HDP            v1
DEVICE         serial:/dev/ttyACM0
ORIGIN         PHYSICAL
DATA           /home/me/.local/share/hwdog
SESSIONS       12
STATE          READY
```

Then in the interface: **SETUP → CONNECT DOGD**.

```text
dogd status              ask a running dogd how it is
dogd devices             what is plugged in, and who it is (never writes to a port)
dogd devices --identify  send one HDP hello per port: HARDWARE DOG or UNKNOWN DEVICE
dogd devices --known     every device identity dogd remembers
dogd alias HW-ID NAME    a label for people; tells no look-alikes apart
dogd bind PORT HW-ID     the device on PORT is HW-ID (settles an ambiguity,
                         confirms a hint; refused if chip id, MAC or
                         serial differ)
dogd sessions            list stored sessions (works with dogd stopped)
```

`--identify` writes exactly one HDP `hello` and reads the answer. dogd
never writes anything else to a port it was not told to use, and never
flashes anything. Note: opening a serial port can reset some boards (DTR).

---

## PHONE: THE SAME DOGD, FROM THE SOFA

A phone cannot reach a dogd at `127.0.0.1` (that is the phone itself), and
a page from `https://hardwaredog.org` cannot call a plain-HTTP address on
the network (browsers block mixed content). So dogd serves the interface
itself, built into the binary, and the phone opens it from dogd:

```sh
dogd serve --listen-lan --source host      # on the computer
```

```text
TOKEN          6f0c...                   (new at every start)
PHONE          http://192.168.1.20:4782/#pair=6f0c...  (wlan0)
               same Wi-Fi as this computer; scan this code with the phone's camera:
               ▄▄▄▄▄▄▄ ▄ ▄▄ ▄▄▄▄▄▄▄
               ...
               the code changes each time dogd starts: scan it again then
```

The phone opens the link: the interface, from dogd, already paired. The
token travels after `#`, so it is never sent in a request, never in a log;
the page keeps it in the phone's browser and removes it from the address.
NETWORK, USB and CAMERA SNIFFER then watch the computer, from the phone.

```text
dogd phone               the link and code again (dogd running as a service,
                         or its start scrolled away); asked on this machine
SETUP → PHONE            the same code, on the computer's own screen, in the
                         interface dogd serves (http://127.0.0.1:4782)
```

As a service: `systemctl --user edit dogd`, then

```ini
[Service]
ExecStart=
ExecStart=/usr/bin/dogd serve --source host --listen-lan
```

and `dogd phone` shows the code. A phone not paired (a new start, a new
token) says so on the home and in THIS DEVICE: scan the code again.

The interface dogd serves is the hosted one's tool, `diagnostic.html` and
what it loads (`web/scripts/dogd-ui.mjs`), not the landing pages and not
the service worker. A dogd built without it (`cargo build` alone) says so
and works the same otherwise; release builds carry it:

```sh
(cd web && npm ci && npm run build && npm run build:dogd)
DOGD_UI=$PWD/web/dist-dogd cargo build --release --manifest-path dogd/Cargo.toml
```

---

## NO PROBE: THIS COMPUTER'S NETWORK

```sh
./target/release/dogd --source host
```

Then in the interface: **TOOLS → NETWORK · USB → WATCH THIS COMPUTER** (on the home, nothing connected).

`host` is a device that lives in dogd and speaks HDP v1 like a probe,
with the capabilities it really has: `net`, `probe`, and `usb` where the
system's USB list is read (Linux, Windows, macOS). Its hello says `device HOST, rev
HOST`. Power, serial and I2C are not observed, and STATUS says NOT
MONITORED. The timeline, the network rules
(NO_LINK, DHCP_FAILURE, GATEWAY_UNREACHABLE, DNS_FAILURE,
UPSTREAM_FAILURE, NETWORK_UNSTABLE), the recording, the replay and the
report are the same as with a probe.

```text
PASSIVE (always)     reads what the system knows, sends nothing, every 5 s:
                     link    Linux: operstate, carrier, speed, duplex of the
                             interface of the default route
                             macOS: ifconfig status of that interface
                             Windows: not said: UNKNOWN
                     address the address the system would use to go out (a
                             connected UDP socket, never written to)
                     DHCP    PASS: an address that is not 169.254.x.x
                             FAIL: link up and no address, or 169.254.x.x
                             (dogd cannot tell DHCP from a static address)
                     routes  the default gateway (/proc/net/route, route -n
                             get default, route print); the name server from
                             /etc/resolv.conf (Windows: not said)
ACTIVE (when asked)  the interface asks with net.watch: THIS COMPUTER'S
                     NETWORK starts it (every 10 s), NET -> WATCH changes it
                     gateway four pings (the system's ping); none answered:
                             FAIL; ping missing or not allowed: UNKNOWN
                     DNS     the name given resolves
                     Internet a TCP connection to the host given, port 443
                             (a name that does not resolve: UNKNOWN, it is DNS)
                     latency, loss: of the four pings
PROBE                PING, DNS, TCP (port 80), HTTP (GET /, the status line):
                     what the PROBE screen asks, from this computer
USB                  the devices plugged into this computer: nothing is
                     opened, claimed or written. Linux: read every 1 s from
                     /sys/bus/usb/devices. Windows and macOS: the system's
                     list (nusb: the device tree, the IOKit registry), read
                     again when the system says a device came or went,
                     never on a timer (on Windows a read asks each device
                     through its hub, which wakes a sleeping one); power
                     draw is not said there. Every device plugged in or out
                     is a line on the timeline (id, name, class, speed,
                     port). USB -> FOLLOW makes one the target
                     (usb.follow): its usb.attach / usb.detach go to the
                     USB rules, which say the supply was not observed. GET
                     /v1/usb is the list.
```

Nothing ACTIVE runs before the interface asks, and the timeline says
when it did. A computer is not a probe: it sees its own network and its
own USB ports, not the board's; it measures no power. A probe adds that.

HWDOG_USB_SYSFS points the USB reading at another tree that looks like
/sys/bus/usb/devices: for tests and demos (web/test/dogd.test.ts).

---

## BLUETOOTH LE (THE BLUETOOTH LAB SCANNER)

```text
GET  /v1/ble/status                 supported, state, adapter, detail
PUT  /v1/ble/scan                   body "start" or "stop"
GET  /v1/ble/observations?since=N   reports after N, the next N, and how
                                    many fell off before this read (lost)
```

Linux: BlueZ over the system D-Bus, in pure Rust (zbus), no system
library. Windows and macOS: the system's own stack (WinRT's advertisement
watcher, CoreBluetooth) through btleplug, each advertisement's update one
report, gathered for 100 ms; on macOS an address is the system's UUID for
the device, not its MAC. macOS decides Bluetooth for the app that started
dogd (the Terminal), and may stop a program outright when that app cannot
be asked: there the radio work runs in a helper process (`dogd
ble-helper`), so a refusal stops the helper, never dogd, and the status
says where to allow it. On Linux, dogd finds the first adapter, sets an LE discovery filter with
duplicate reports, starts discovery when the interface asks, and stops it
when asked or when dogd stops. Every Device1 property update carrying RSSI
or advertisement data is one report: address, address type, advertised
name, alias, RSSI, TX power, UUIDs, manufacturer and service data (hex).
Reports wait in a ring of 4096; a reader that was too slow is told how
many it missed. States: `unsupported` (not Linux, Windows or macOS), `no_adapter`,
`permission`, `ready`, `scanning`, `error` (no system D-Bus, bluetoothd not
running), with BlueZ's own error names in the detail. A scan the system
ends (the adapter powered off, unplugged, bluetoothd gone) is not left
showing `scanning`: the status says what happened, and the interface,
which checks it every 2 s, stops and says so.

Discovery listens: dogd connects to no Bluetooth device and sends nothing
to one. Nothing starts before the interface asks. What a report is, and is
not: [`BLUETOOTH_LAB.md`](BLUETOOTH_LAB.md).

---

## LOCAL NETWORK (THE CAMERA SNIFFER SCANNER)

```text
GET  /v1/lan/interfaces             IPv4 networks of this computer, each with
                                    why a scan would be refused (null: allowed)
GET  /v1/lan/status                 state, step, checks done / total, OUI file
PUT  /v1/lan/scan                   {"action":"start","iface":"wlan0",
                                     "methods":["neighbors","mdns","ssdp","wsd","services"]}
                                    or {"action":"stop"}; 409 with the reason
                                    when refused
GET  /v1/lan/observations?since=N   what devices said about themselves after N,
                                    the next N, and how many fell off (lost)
```

Linux, Windows and macOS. One scan at a time, on one interface the person
picked, private (RFC 1918 or link-local) and never wider than a /16; it
never sweeps the subnet nor scans ports: neighbor table, one mDNS/DNS-SD
question, one SSDP M-SEARCH (and the descriptions it points at), one ONVIF
WS-Discovery Probe, then a short list of ports (554, 8554, 80, 8080, 8000,
443) on hosts that showed themselves, with one RTSP OPTIONS where RTSP
answers. No password, no stream. Every step has a deadline, 16 connections
at most, a stop aborts at once. Records keep their method and raw answer
(2 KB). Manufacturers come from the system's OUI file when installed
(`HWDOG_OUI` names another). `HWDOG_LAN_IP_JSON` (an `ip -j -4 addr` file)
and `HWDOG_LAN_ARP` (a /proc/net/arp file, or what `arp -a` prints on
Windows and macOS) point the readings elsewhere
for tests. What it means: [`CAMERA_SNIFFER.md`](CAMERA_SNIFFER.md).

`GET /v1/usb` also lists every interface of a device by class
(`interfaces`: VIDEO, MSC, CDC...), read from sysfs.

---

## PROVENANCE

A serial port is real hardware: `PHYSICAL`. dogd cannot tell a simulator on
a TCP port from a device on Wi-Fi, so the operator says it:

```sh
dogd --source tcp:127.0.0.1:5055 --source-origin simulated
```

The interface records sessions through dogd with `source: "DOGD"` and the
origin dogd reports (`GET /v1/link`), fixed before the first frame. A
simulated source stays labeled SIMULATED everywhere, and never enters the
identity index of real hardware (`dogd devices --known`): its chip id is
invented.

A TCP source that does not answer within 5 s is said to be unreachable. A
connected one is probed after 10 s of silence (every 5 s, 3 probes): a
Wi-Fi Hardware Dog that loses power sends no FIN, and its link goes LOST
instead of reading ONLINE forever.

---

## LOCAL API

```text
GET  /v1/health                {"status":"ok","dogd":"0.1.0","hdp":1}
GET  /v1/link                  state, source, origin, label, device, epoch (D1)
GET  /v1/links                 {"links":[...]}: every Dog, D1 first, with its id
GET  /v1/devices               attached devices and who they are, known identities
GET  /v1/devices/events        ATTACHED / DETACHED / IDENTIFIED (?since=N)
PUT  /v1/devices/{id}/alias    a label for people (text body)
PUT  /v1/devices/{id}/bind     the device on the port in the body is {id}
GET  /v1/sessions              the session index
GET  /v1/sessions/{id}         one session
GET  /v1/sessions/{id}/hdlog   the file, byte for byte
PUT  /v1/sessions/{id}/hdlog   store a file the interface wrote
WS   /v1/hdp                   raw HDP: device bytes out, command lines in (D1)
WS   /v1/hdp/{dog}             the same for one Dog of a pack: /v1/hdp/D2
GET  /v1/pair                  the phone links and codes (this machine only)
GET  /, /assets/...            the interface, when dogd was built with it
```

HDP commands (probe, i2c scan, baud...) are **not** repeated as REST
endpoints: they go through `/v1/hdp`, like on every transport. One
protocol, not two.

WebSocket close codes the interface shows as the reason:

```text
4404   no device connected
4001   device link lost (the session ends: no session spans two links)
4008   client too slow: bytes would be lost, so the session ends instead
```

---

## STORAGE

```text
<data>/index.sqlite                 the index
<data>/sessions/<recording>.hdlog   the evidence, byte for byte
```

**The file is the evidence. The database is the index.** Events are not
copied into tables: the .hdlog is already the canonical artifact.

```text
sessions   id, recording_id, session_label, origin, source, device_id,
           started_at, ended_at, integrity, closure, sha256, bytes,
           hdlog_path, stored_at
devices    device_id, hardware_revision, firmware_version, hdp_version,
           port, first_seen, last_seen
hw_devices / hw_events / hw_shared_serials   identities, plug events,
           serials proven shared (index v2):
           IDENTITY.md
```

Device identity (what is plugged in, is it the same as last time) has its
own page: [`IDENTITY.md`](IDENTITY.md). A port name is never an identity.

- dogd stores hdlog v2 files, under their own recording id only.
- It checks each file with the same integrity algorithm as the interface
  (seals, footer hashes, counts, end time) and records the status. Cross-checked by
  tests on both sides with the same files.
- Files are written to a temporary name, flushed to disk, then renamed: a
  crash never leaves half a recording under the real name.
- The same bytes again: accepted, nothing changes. Other bytes for a
  finalized recording: refused (409). Evidence is never overwritten.
- The interface hands a session to dogd when it ends, if it was recorded
  through dogd. The browser keeps its own copy too.

---

## TRUST BOUNDARY: THIS MACHINE

```text
DEFAULT BIND      127.0.0.1                  never 0.0.0.0 by default
NO LOGIN          the boundary is the machine, not an account
NO CLOUD          no HTTP client in dogd; the only outbound connection
                  is to the device you name (--source tcp:...)
NO TELEMETRY
```

"No login" is not "no security":

- **DNS rebinding**: every request must name a loopback host
  (`127.0.0.1`, `localhost`, `[::1]`), or, with `--listen-lan`, an IP
  address. A page that resolves its own name to 127.0.0.1 is refused, in
  LAN mode too (a LAN client names dogd by its address, not by a name).
- **Other web pages**: a browser request carrying an `Origin` is served
  only for `http://localhost:PORT`, `http://127.0.0.1:PORT`,
  `http://[::1]:PORT`, `https://hardwaredog.org` (the interface dogd is
  installed from: `--no-site-origin` refuses it) and the origins given with
  `--allow-origin`. A site on the Internet cannot read sessions or drive
  the device on your desk. `--allow-origin` takes an origin as a browser
  sends it, `scheme://host[:port]`: `null` and `*` are refused (any site
  can send them), and plain `http://` only for this machine. dogd prints
  the allowed pages at start (`PAGES`).
- **Connections**: 64 at a time, 10 s for a request's headers; a refused
  request closes its connection.
- **Private Network Access**: an allowed site served over HTTPS (for
  example a hosted copy of the interface, `--allow-origin
  https://your.site`) gets the preflight answer browsers require to reach
  127.0.0.1.
- **LAN** is an explicit decision: `dogd --listen-lan`. dogd then prints a
  `TOKEN` (128 random bits, new at every start): a request from another
  machine must show it (`Authorization: Bearer <token>`, or `?token=` for a
  WebSocket), or it is refused; this machine needs none. Browser origins
  are still checked, plus the page dogd serves itself (`http://ADDRESS:PORT`,
  the address the request names). The interface's files are served without
  the token (they are the public interface, nothing of this machine); the
  API is not. `/v1/pair`, which shows the token, answers this machine only,
  and never another site's page. It is plain HTTP: use it on a network you
  trust ([`SECURITY.md`](SECURITY.md)).

```text
TESTS   dogd/src/api (host, origin, preflight, rebinding, LAN, token,
        the interface on the network, the phone code)
```

---

## LVL 55 GATE

```text
[ OK ] dogd starts completely offline           no outbound code at all
[ OK ] binds localhost only by default          refuses a non-loopback --listen
[ OK ] DogdTransport implements the transport contract
[ OK ] raw HDP v1 goes through the existing decoder
[ OK ] simulator direct == simulator through dogd
[ OK ] replay results unchanged                 a dogd recording replays the same
[ OK ] diagnostics unchanged, evidence references unchanged
[ OK ] commands round-trip through dogd         i2c scan, in CI
[ OK ] disconnect / reconnect clean             LINK LOST, then a new epoch
[ OK ] malformed HDP rejected by the SAME decoder
[ OK ] session persisted locally, byte-exact
[ OK ] restart dogd -> the session index survives
[ OK ] no cloud / network dependency, no account
[ OK ] serial source                            checked on a Linux pty device
[ OK ] several sources, one stream per Dog      two firmware processes through
                                                one dogd are one pack: same
                                                diagnosis as one board (LVL 90.3)
[ -- ] real ESP32-S3 on a serial port           LVL 60
```
