<p align="center">
  <img src="assets/brand/web/hd-official-full-art-840.webp" alt="Hardware Dog — hardware companion" width="420" height="420">
</p>

```text
██╗  ██╗██╗    ██╗    ██████╗  ██████╗  ██████╗
██║  ██║██║    ██║    ██╔══██╗██╔═══██╗██╔════╝
███████║██║ █╗ ██║    ██║  ██║██║   ██║██║  ███╗
██╔══██║██║███╗██║    ██║  ██║██║   ██║██║   ██║
██║  ██║╚███╔███╔╝    ██████╔╝╚██████╔╝╚██████╔╝
╚═╝  ╚═╝ ╚══╝╚══╝     ╚═════╝  ╚═════╝  ╚═════╝

           / \__
          (    @\___
          /         O================[ USB ]
         /   (_____/
        /_____/   \

hardware companion // SNIFF THE PROBLEM.
```

```text
ONE EVENT MODEL.
ONE CLOCK.
ONE TIMELINE.

EVERY REAL FAILURE SHOULD BE ABLE
TO BECOME A REPRODUCIBLE TEST.

LOCAL IS THE SOURCE OF TRUTH.
THE CLOUD IS NEVER REQUIRED.
```

Hardware Dog is my source-available hardware diagnostic companion.

I am building it to observe power, USB, serial, embedded buses and network
behavior on one synchronized timeline.

I want one instrument that can help answer a very simple question:

> **What actually happened?**

```text
┌──────────────────────────────────────────────────────┐
│               H A R D W A R E   D O G                │
│                  hardware companion                  │
├──────────────────────────────────────────────────────┤
│ Booting core systems...                              │
│ [ OK ] power monitor                                 │
│ [ OK ] usb interface                                 │
│ [ OK ] serial interface                              │
│ [ OK ] network probe                                 │
│ [ OK ] event pipeline                                │
│ [ OK ] trace engine                                  │
│ [ OK ] diagnostics rules                             │
│                                                      │
│ Device ID      : HD-001                              │
│ Firmware       : 0.1.0                               │
│ Mode           : LOCAL                               │
│ Session        : READY                               │
│                                                      │
│ Type HELP for commands                               │
└──────────────────────────────────────────────────────┘
```

---

## STATUS

```text
[ OK ] DESIGN SPEC       docs/DESIGN_SPEC.md
[ OK ] WEB INTERFACE     0.1.0, runs against the built-in simulator
[ OK ] WIRE PROTOCOL     v1, docs/PROTOCOL.md
[ OK ] SESSIONS          recorded locally, sealed (SHA-256), replayed exactly
[ OK ] CASES             recorded incidents as regression tests, cases/
[ OK ] DOGD              local daemon: device link, session store (docs/DOGD.md)
[ .. ] FLIPPER LAB       optional Flipper Zero tools + companion TV, tested on
                         the demo device, not yet on a real Flipper
                         (docs/FLIPPER_LAB.md)
[ .. ] BLUETOOTH LAB     our own BLE scanner, inspector, GATT; dogd scans on
                         Linux (BlueZ); tested in simulation (docs/BLUETOOTH_LAB.md)
[ .. ] CAMERA SNIFFER    clues of cameras: local network (dogd), Bluetooth, USB,
                         offline catalog, guided inspection, local report;
                         parsers and demo tested, no real camera yet
                         (docs/CAMERA_SNIFFER.md)
[ .. ] FIRMWARE          ESP32-S3 + INA226: core verified on PC + CI,
                         board bring-up pending (docs/FIRMWARE.md)
[ -- ] HARDWARE          NOT STARTED
```

---

## RUN THE INTERFACE

The web build contains three entry points: `index.html` is the bilingual project
landing page (official branding, project laws, light/dark theme),
`engineering.html` presents the architecture, development plan and roadmap, and
`diagnostic.html` opens the local diagnostic interface. It opens NOT CONNECTED
and measures nothing until you choose a source: the SERIAL CONSOLE of any
board (no probe needed: an Arduino, an ESP32, a USB-UART adapter;
docs/CONSOLE.md), this computer, its network and (on Linux) its USB devices
(`dogd --source host`, no probe needed; docs/DOGD.md; no dogd release is
published yet: build it, docs/INSTALL.md), a Hardware Dog probe over Web Serial or dogd, a recorded
`.hdlog`, or DEMO MODE (the simulator, only when you ask for it; a link can
ask with `?demo` or `?scenario=HD-T004`).
They use bundled assets and fonts; the landing page has no account,
subscription, telemetry or runtime network dependency. Without any source,
the DEVICES Lab says what a plugged device is, in the browser: a phone and
its mode (a phone in fastboot gives its model and lock state, read only), a
controller, a board.

```text
REQUIRES    Node.js 20+
```

```sh
cd web
npm ci
npm run dev        # http://localhost:5173
npm run check      # typecheck + tests + production build
npm run demo       # open the interface in DEMO MODE (simulator)
```

Optional, the local daemon (Rust): it holds the device link and stores
sessions on this machine. Never a cloud service: [`docs/DOGD.md`](docs/DOGD.md).

```sh
cd dogd
cargo run --release -- --source serial:/dev/ttyACM0   # then SETUP -> CONNECT DOGD
```

The simulator runs 11 physical **fault scenarios** (undervoltage, DHCP,
DNS, serial framing, intermittent USB, reset loop, unstable network,
upstream outage, overcurrent, USB not enumerated, healthy baseline). A
deterministic diagnostic engine must name each one exactly, with no false
positive on the healthy baseline: see [`docs/DIAGNOSTICS.md`](docs/DIAGNOSTICS.md).

With no hardware attached, Hardware Dog boots against a **simulated device**
with a marginal power supply, so every screen has something real to show.
The simulator is labeled as such everywhere, including exported reports.
With firmware available, **SETUP → CONNECT WEB SERIAL** talks to the real
device (Chromium-based browsers).

```text
DON'T SEND A SCREENSHOT. SEND THE .HDLOG.
```

Every session is **recorded in your browser** as it happens, and can be
saved as an `.hdlog` file. Anyone can open that file in **SETUP → SESSIONS**
and replay the fault exactly, through the same decoder and rules, without
the device: a repair shop can send a customer's failure to someone who
knows the board. Every file is sealed with SHA-256 hashes: Hardware Dog
says whether it is the session as recorded (`VERIFIED`) or whether bytes
changed since (`MODIFIED`), and whether it comes from real hardware or the
simulator. An interesting fault becomes a **case**, a regression test the
engine must keep explaining: [`cases/`](cases).

```text
F1 HELP   F2 TRACE   F3 PROBE   F4 REPORT   1-7 SCREENS   CTRL+K COMMAND
```

```text
LAWS               docs/LAWS.md
DOGD               docs/DOGD.md
FIRMWARE           docs/FIRMWARE.md
POSITIONING        docs/MARKET_POSITIONING.md
ENGINEERING PLAN   docs/ENGINEERING_PLAN.md
ARCHITECTURE       docs/ARCHITECTURE.md
PROTOCOL           docs/PROTOCOL.md, protocol/hdp_v1.json
DIAGNOSTICS        docs/DIAGNOSTICS.md
DESIGN / BRAND     docs/DESIGN_SPEC.md, docs/BRAND.md
LIBRARY            docs/LIBRARY.md, cases/INDEX.md
FLIPPER LAB        docs/FLIPPER_LAB.md
BLUETOOTH LAB      docs/BLUETOOTH_LAB.md
CAMERA SNIFFER     docs/CAMERA_SNIFFER.md
SECURITY           docs/SECURITY.md
1.0                docs/RELEASE.md
EVERY DOCUMENT     docs/README.md
```

---

## WHAT IT IS

A small field diagnostic box you can actually keep in your bag.
Plug it in, and it tells you what is really going on:

```text
POWER     voltage, current, peaks, drops, USB power negotiation
USB       enumeration, descriptors, VID/PID, speed, connect/disconnect
SERIAL    UART monitor, baud detection, RX/TX counters
BUS       I2C scan (SPI / CAN later)
NET       link, DHCP, gateway, DNS, internet, latency, packet loss
TRACE     every event from every source on one clock
REPORT    exportable diagnostic report, engineering-doc style
```

Hardware Dog **sniffs** (passive), **probes** (active), **watches**,
**traces** and **reports**.

> **Specialized tools investigate a layer.
> Hardware Dog investigates the incident.**

It does not replace a power profiler, a logic analyzer or a USB analyzer:
they go deeper, Hardware Dog goes wider. See
[`docs/MARKET_POSITIONING.md`](docs/MARKET_POSITIONING.md).

---

## PRINCIPLES

```text
LOCAL FIRST       no account, no subscription, no telemetry, works 100 %
                  offline; the cloud is never required (docs/LAWS.md)
NO FAKE CERTAINTY observation / correlation / hypothesis are kept apart
TOOL FIRST        looks like an instrument before it looks like software
DENSE, NOT NOISY  maximum relevant information, minimum confusion
```

Example of what a report says — and what it refuses to say:

```text
OBSERVED        USB disconnected at 12:42:02.088
OBSERVED        Voltage dropped to 4.61 V at 12:42:02.011
CORRELATION     4 of 5 USB disconnects followed voltage drops.
POSSIBLE CAUSE  Power instability.
```

---

## STACK

```text
HARDWARE   ESP32-S3 or RP2040, small display, USB-C, optional Ethernet,
           protected UART / I2C inputs, INA226 power sense
FIRMWARE   C (ESP-IDF), a portable core tested on a PC, real-time acquisition
WEB        local dashboard served by the device, WebUSB / WebSerial
ENCLOSURE  3D-printable, ~120 x 75 x 25 mm, matte dark with pink accents
```

Everything is public: PCB, firmware, enclosure, frontend and documentation.

---

## LICENSE

Hardware Dog is **source-available under a dual-license model**. It is not
open source in the OSI sense: the code is public, and personal /
non-commercial use, study and modification are free.

```text
PERSONAL / HOBBY / GARAGE HACKERS      FREE
  Clone it, build it, flash it, print the enclosure,
  repair your own equipment.
  -> PolyForm Noncommercial License 1.0.0 (see LICENSE)

COMPANIES / RESELLERS / SERVICES       COMMERCIAL LICENSE
  Manufacturing, selling, distributing, or integrating
  Hardware Dog into a product or service requires a
  commercial license from the author.
  -> see COMMERCIAL.md
```

Copyright (c) 2026 Sebastien Germain (Seub G.). All rights not expressly
granted by the license are reserved. The Hardware Dog name, logo and
official mascot are brand assets: they are not licensed for third-party
branding or resale. What you may do with them without asking:
[`TRADEMARK.md`](TRADEMARK.md).

---

<p align="center"><sub>HARDWARE DOG // hardware companion // SNIFF THE PROBLEM.</sub></p>

```text
   ____  ___           _       ___
  / / / / __| ___ _  _| |__   / __|
 / / /  \__ \/ -_) || | '_ \ | (_ |_
/_/_/   |___/\___|\_,_|_.__/  \___(_)
```
