# HARDWARE DOG / DESIGN SPECIFICATION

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

**Design Specification — Public Draft**

Hardware Dog is my hardware companion. I want it to feel like a piece of
diagnostic equipment, not another modern SaaS dashboard wearing a dark theme.

Hardware Dog sits between old-school computer diagnostics, embedded
instrumentation and modern developer tooling.

The product can use modern technology underneath, but the interface should
feel direct, technical, local and trustworthy.

When Hardware Dog starts, I want the impression that a machine is booting.
Not that a website is loading.

---

## 01 — DESIGN PHILOSOPHY

My central design rule is:

> **Hardware Dog must look like a tool before it looks like software.**

I do not want:

- generic startup dashboards
- oversized rounded cards
- gradients everywhere
- glassmorphism
- floating pills
- excessive animation
- AI branding
- decorative charts with no technical value
- a UI that looks like every modern admin panel

I want:

- terminal structure
- instrument panels
- diagnostic states
- live signals
- clear borders
- dense but readable information
- keyboard navigation
- ASCII elements
- boot sequences
- precise timestamps
- engineering terminology
- visible system state

The interface should feel like something I would expect to find connected to
a diagnostic bench.

### Revision: the glass surface (after LVL 90)

Used on a bench, the pure terminal look turned out to be too much, and
too hard to read for someone new. The structure above stays: the boot
sequence, panels, visible state, mono numbers, keyboard first, no fake
certainty. What changed is the **surface**, now in the brand's own
language (the landing page):

```text
BACKGROUND   charcoal with soft cyan and pink light, a faint grid
SURFACES     frosted glass: translucent, blurred, a light top edge
SHAPES       rounded corners (14 px), no boxes drawn in ASCII
TYPE         words in IBM Plex Sans Condensed, numbers in IBM Plex Mono
LOGO         the official head in the header, the whole art at boot,
             the head alone as the browser icon; never "HW DOG" in ASCII
MENU         every section with an icon and what it is for
START        nothing connected: three steps and four sources, each said
```

Colors still carry meaning (section 06): glass is the surface, never a
signal. FIELD MODE stays opaque and high-contrast for sunlight.
Code: `web/src/styles/glass.css`, on top of `app.css`.

### Revision: opaque content and the brand banners

The frosted panels over cyan and pink light read grey-mauve and washed
out, and the home was a long notice before any tool. Now:

```text
BACKGROUND   #101112, plain: no color washes behind text
SURFACES     content opaque, #181A1B, a clear edge; glass only for the
             header and the menu, dark (#161819 at 84 %), opaque where
             blur is missing or less transparency is asked for
TEXT         #F2F0E9; no opacity on anything holding text or buttons:
             unavailable is said in words, the control stays readable
TYPE         Silkscreen (bundled) for short titles; Plex for the rest
HOME         header, the brand banners, one line (YOUR HARDWARE. YOUR
             TOOLS. YOUR RULES.), the tools with what this device can
             do, the start guide folded. Device, dogd and the browser's
             network said apart, never one "OFFLINE". A session running:
             STATUS shows it, no banner pushes it down
BANNERS      one carousel (web/src/ui/brand): the whole picture in its
             2.5:1 box, an HTML caption under it. It turns by itself,
             8 s a slide; a slide chosen by hand gets its full 8 s, then
             it carries on; a pointer over it does not hold it, keyboard
             focus, a hidden tab or the carousel off screen do; only
             pause stops it; still with reduced motion. On a phone one
             slim row: caption, 32 px controls, 24 px dots, and a swipe.
             Camera Sniffer has its own, still during a scan or an
             inspection
CONTRAST     WCAG AA checked: text 4.5:1 or more, control edges 3:1
```

Code: `web/src/styles/home.css`, `web/src/ui/home/Home.tsx`,
`web/src/ui/brand/BannerCarousel.tsx`, `web/src/core/carousel.ts`.

### Revision: the public home page as an instrument (hardwaredog.org)

The landing page (`web/index.html`) is dressed like the tool it sells:
an instrument panel on a bench, never a SaaS page.

```text
DIORAMA      plates are screwed onto the bench and stand out of it (a
             light top edge, a shadow under them); screens, the banner
             and readouts are cut into the plates and sit below their
             surface (shadow from the upper lip, a light lower lip)
HERO         one panel: the NO COOKIES banner behind a window, the boot
             terminal (the README's ASCII, green phosphor) as a second
             screen, the title and the launch key on the panel's face;
             under the pointer the banner moves, its window does not
COLOR        cyan live / scan, magenta fault / alert, orange waiting /
             Bluetooth, green pass; the cream and magenta drop shadow of
             the titles come from the banners' own lettering
TYPE         Silkscreen for titles, Plex Mono for labels and readings,
             the system sans for reading at length
COMPANION    the turquoise TV as a showroom: 13 channels (the owner's
             sheet 01-12, then POWER), radio buttons and CSS pick the
             picture and its description, no script needed; the script
             adds the dial, the power button, the static and a loop that
             stops at the first touch
PROOF        the timeline and the .hdlog shown are a real case file
             (cases/power/HD-C017), labeled SIMULATED, its real hashes
SPEED        one stylesheet, a 1 KB script after the first paint, the
             banner as the only early image, everything below loads late
```

Code: `web/index.html`, `web/src/styles/vitrine.css`, `web/src/vitrine.ts`,
`web/scripts/build-home-scenes.mjs`. `engineering.html` keeps
`landing.css` / `landing.ts`.

---

## 02 — PRODUCT PERSONALITY

Hardware Dog is not corporate. It is not playful in the usual startup sense
either. Its personality comes from being:

```text
CURIOUS
TECHNICAL
DIRECT
RELIABLE
A LITTLE WEIRD
```

The dog metaphor gives the product personality without turning it into a toy.

Hardware Dog:

```text
SNIFFS
PROBES
WATCHES
TRACES
REPORTS
```

I want those verbs to become part of the product vocabulary.

---

## 03 — BRAND

```text
NAME                     HARDWARE DOG
SHORT FORM               HW DOG
DESCRIPTOR               hardware companion
PRIMARY TAGLINE          SNIFF THE PROBLEM.
TECHNICAL DESCRIPTOR     LOCAL HARDWARE DIAGNOSTIC SYSTEM
```

---

## 04 — LOGO DIRECTION

The logo should represent a hardware companion rather than a generic
technology company.

The main symbol is a dog. The dog can be partially mechanical, but I do not
want a cliché chrome robot dog.

The preferred direction is:

```text
DOG
+
HARDWARE DETAILS
+
USB CABLE
```

The USB cable replaces the leash. That detail communicates the entire concept
immediately.

The dog should feel confident and useful rather than aggressive.

Visual references:

```text
service manual illustration
industrial equipment logo
1980s computer documentation
electronics workshop graphics
early workstation branding
```

The mark must also survive conversion into:

```text
1-bit monochrome
ASCII
favicon
PCB silkscreen
laser engraving
terminal boot screen
```

If the logo only works as a polished full-color illustration, it is not
finished.

---

## 05 — ASCII IDENTITY

ASCII is part of the real product identity. It is not just a joke for the
README.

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
```

This identity can appear in:

- startup screens
- CLI
- README
- serial console
- logs
- documentation
- recovery mode
- diagnostic exports

---

## 06 — COLOR SYSTEM

The palette is intentionally small. I want colors to communicate system
meaning, not decoration.

### Base

```text
BACKGROUND      #101112
PANEL           #181A1B
PANEL ALT       #202325
BORDER          #33383B   (control edges #666D72: 3:1 on the panel)
TEXT            #F2F0E9
TEXT DIM        #A9AFB4
```

### Signal colors

```text
CYAN            #00E5FF
PINK            #FF4FA3
AMBER           #E4B04A
GREEN           #79D98A
RED             #FF5F56
```

**Cyan** — used for:

```text
LIVE DATA
LINKS
ACTIVE SIGNALS
SELECTION
DEVICE COMMUNICATION
```

**Pink** — pink is part of Hardware Dog's identity. I want a noticeable amount
of pink on the hardware and software, but never enough to make the instrument
look decorative. Used for:

```text
BRAND DETAILS
SECONDARY SIGNAL
HARDWARE ACCENTS
SELECTED MODULES
DOG IDENTITY
```

**Amber** — used for:

```text
WARNING
DEGRADED
ATTENTION REQUIRED
```

**Green** — used strictly for:

```text
OK
PASS
STABLE
CONNECTED
```

**Red** — reserved for actual failure:

```text
FAIL
FAULT
CRITICAL
UNSAFE
```

If everything is green or red, those colors stop meaning anything.

---

## 07 — TYPOGRAPHY

Typography is extremely important because most of the product is
information.

```text
PRIMARY INTERFACE FONT      IBM Plex Mono
SECONDARY / TITLE FONT      IBM Plex Sans Condensed
```

I do not want five font weights and ten display sizes. The interface should
feel like documentation.

Suggested scale:

```text
11px    metadata
12px    logs
13px    normal technical text
14px    values / controls
16px    panel titles
20px    important metrics
28px    major state
```

Text should generally be:

```text
LEFT ALIGNED
MONOSPACED WHERE DATA MATTERS
UPPERCASE FOR SYSTEM STATES
```

---

## 08 — BOOT EXPERIENCE

Hardware Dog should boot. It should not display a spinner. I want an actual
initialization sequence.

**Revision (owner's request): two phases, and time to look at them.**
Phase one, when the interface opens (not for each new source): the
terminal intro, about nine seconds. Bits rain in the signal colors; the
HW DOG banner decodes out of 0 and 1 and locks letter by letter; the dog
arrives on its USB leash; the laws are typed as colored code (every value
true of the build: protocol version, rules loaded); SNIFF THE PROBLEM.
settles. It claims no check. Any key or tap skips it after 1.5 s; reduced
motion skips it. Phase two: the real checks below, a line every 260 ms,
then the result held 2.6 s (any key continues). Code: `web/src/ui/intro.ts`,
`web/src/ui/BootIntro.tsx`, `web/src/ui/Boot.tsx`.

```text
HARDWARE DOG DIAGNOSTIC SYSTEM
BUILD 0.1.0

INITIALIZING...

[ OK ] EVENT BUS
[ OK ] LOCAL STORAGE
[ OK ] HARDWARE INTERFACE
[ OK ] POWER MONITOR
[ OK ] USB SERVICE
[ OK ] SERIAL SERVICE
[ OK ] NETWORK SERVICE
[ OK ] TRACE ENGINE
[ OK ] DIAGNOSTIC RULES

DEVICE       HD-001
MODE         LOCAL
SESSION      READY

SYSTEM READY
```

The sequence can take approximately **800 ms – 2.0 s**.

I do not want a fake ten-second movie every time the application launches.
The purpose is atmosphere and immediate system feedback.

---

## 09 — STARTUP SOUND

Optional. Default can be disabled.

If enabled: one short low electronic beep.

No sci-fi orchestra. No fake modem noise. No startup jingle. It should sound
like equipment.

---

## 10 — SCREEN STRUCTURE

The application uses an instrument-panel layout.

```text
┌──────────────────────────────────────────────────────────────┐
│ HW DOG 0.1.0    DEVICE HD-001    SESSION 00:14:22     ONLINE │
├───────────────┬──────────────────────────────────────────────┤
│               │                                              │
│ STATUS        │                                              │
│ TRACE         │             ACTIVE WORKSPACE                 │
│ POWER         │                                              │
│ USB           │                                              │
│ SERIAL        │                                              │
│ BUS           │                                              │
│ NET           │                                              │
│ PROBE         │                                              │
│ REPORT        │                                              │
│ SETUP         │                                              │
│               │                                              │
├───────────────┴──────────────────────────────────────────────┤
│ F1 HELP   F2 TRACE   F3 PROBE   F4 REPORT        CTRL+K CMD  │
└──────────────────────────────────────────────────────────────┘
```

I want the structure to remain visually stable while the content changes.
The user should always know where they are.

---

## 11 — NAVIGATION

Main sections:

```text
STATUS  TRACE  POWER  USB  SERIAL  BUS  NET  PROBE  REPORT  SETUP
```

No hamburger menu on desktop. Hardware tools should expose their controls.

Keyboard navigation is a first-class feature. Possible shortcuts:

```text
F1          HELP
F2          TRACE
F3          PROBE
F4          REPORT

1           STATUS
2           TRACE
3           POWER
4           USB
5           SERIAL
6           BUS
7           NET

CTRL+K      COMMAND
CTRL+E      EXPORT
CTRL+L      CLEAR TRACE
SPACE       PAUSE TRACE
ESC         CLOSE / BACK
```

**Revision (owner's request: "I get lost").** The menu reads as a map, in
groups, every section always in the same place (`web/src/ui/nav.ts`):

```text
STATUS                         HOME while nothing is connected
INSTRUMENT  needs a source     TRACE POWER USB SERIAL BUS NET (dimmed until one is on)
LABS                           DEVICES BLE CAMERA FLIPPER (they work on their own)
TOOLS                          PROBE REPORT SETUP
```

The header shows a session's fields once there is one, not a row of `--`.

---

## 12 — STATUS SCREEN

The status screen answers one question: **What is happening right now?**

```text
┌ DEVICE ───────────────────┐
│ HD-001                    │
│ REV           A           │
│ FIRMWARE      0.1.2       │
│ UPTIME        00:42:18    │
│ STATE         ONLINE      │
└───────────────────────────┘

┌ POWER ────────────────────┐
│ VOLTAGE       5.04 V      │
│ CURRENT       312 mA      │
│ PEAK          742 mA      │
│ STATE         STABLE      │
└───────────────────────────┘

┌ USB ──────────────────────┐
│ DEVICE        CONNECTED   │
│ SPEED         480 Mbps    │
│ VID           303A        │
│ PID           1001        │
└───────────────────────────┘

┌ NETWORK ──────────────────┐
│ LINK          UP          │
│ DHCP          OK          │
│ DNS           OK          │
│ LATENCY       12 ms       │
└───────────────────────────┘
```

No giant pie charts. No arbitrary health percentage like
`SYSTEM HEALTH: 83%` unless that percentage has a defensible technical
definition.

**Revision (owner's request: a design level-up).** The answer comes first:
DIAGNOSIS opens the screen (what the rules found, how sure, and NEXT CHECK
set apart), then the cards. Each card carries its verdict in its title
(POWER STABLE, USB CONNECTED, NETWORK UP, SERIAL NO ERRORS) and the way to
its screen (POWER →), so the titles alone read as the state of the bench; a
card out of the ordinary has an amber edge (red: link down). LATEST EVENTS
ends with FULL TRACE →. No score, no percentage: the same words as before.

---

## 13 — TRACE

Trace is the visual center of Hardware Dog. I want all system events on one
chronological timeline.

```text
12:42:01.002  SYS     session started
12:42:01.214  USB     device connected
12:42:01.228  POWER   5.07 V / 112 mA
12:42:01.781  USB     descriptor received
12:42:01.792  USB     VID 303A / PID 1001
12:42:02.006  POWER   current 691 mA
12:42:02.009  WARN    voltage drop
12:42:02.011  POWER   4.62 V
12:42:02.088  USB     device disconnected
```

This lets me correlate POWER, USB, NETWORK, SERIAL, BUS and FIRMWARE on the
same clock. That correlation is one of Hardware Dog's most important
features.

---

## 14 — TRACE VISUAL LANGUAGE

Each event uses:

```text
TIMESTAMP
SOURCE
SEVERITY
MESSAGE
OPTIONAL VALUE
```

Example categories:

```text
SYS  POWER  USB  UART  I2C  NET  GPIO  RULE  USER
```

Severity:

```text
INFO  PASS  WARN  FAIL
```

The source column should be visually aligned. Logs must remain readable even
when color is removed.

**Revision.** The sources are chips with their event count (one turned off
is dashed and struck through: readable without color). PROBLEMS ONLY keeps
WARN and FAIL from every source shown, with their count. On a phone each
event takes two lines: time, source and level, then the message across the
whole width. Rows are still never painted: the level word carries severity.

---

## 15 — POWER SCREEN

The power interface should feel like test equipment.

```text
POWER MONITOR

VOLTAGE
5.041 V

CURRENT
0.312 A

POWER
1.573 W

PEAK CURRENT
0.742 A

MIN VOLTAGE
4.618 V
```

Below it:

```text
5.20 ┤
5.10 ┤───────────────
5.00 ┤              ╲
4.90 ┤               ╲
4.80 ┤                ╲
4.70 ┤                 ╲__
4.60 ┤                    ╲_
     └────────────────────────────
```

Graphs should have:

- meaningful units
- timestamps
- clear scale
- no unnecessary smoothing
- no fake visual drama

---

## 16 — USB SCREEN

```text
USB DEVICE

STATE          CONNECTED
SPEED          HIGH SPEED
VID            303A
PID            1001
CLASS          CDC
POWER          BUS
CURRENT        312 mA

DESCRIPTORS

MANUFACTURER   Espressif
PRODUCT        USB JTAG/Serial
SERIAL         48:27:E2:...
```

Possible actions:

```text
[ ENUMERATE ]   [ WATCH ]   [ TRACE EVENTS ]   [ EXPORT DESCRIPTORS ]
```

---

## 17 — SERIAL SCREEN

Serial needs to feel like a real serial monitor.

```text
SERIAL / UART

PORT       UART0
BAUD       115200
DATA       8
PARITY     NONE
STOP       1

RX         182.2 KB
TX         42.8 KB
ERRORS     0
```

Live console:

```text
> bootloader 0.9
> loading config
> sensor init
> network ready
> _
```

Controls remain minimal.

---

## 18 — BUS SCREEN

Initially: **I2C**. Later: SPI, CAN, other bus modules.

```text
I2C BUS

SPEED       400 kHz
STATE       ACTIVE

FOUND DEVICES

0x3C        OLED DISPLAY
0x40        INA226
0x76        ENV SENSOR
```

Unknown devices remain:

```text
0x52        UNKNOWN
```

I do not want Hardware Dog confidently inventing identities.

---

## 19 — NETWORK SCREEN

Network should expose layers.

```text
NETWORK

LINK            1000 Mbps / FULL
ADDRESS         192.168.1.84
DHCP            PASS
GATEWAY         192.168.1.1     PASS
DNS             1.1.1.1         PASS
INTERNET        PASS
LATENCY         12 ms
PACKET LOSS     0.0%
```

This makes troubleshooting logical. Instead of `INTERNET BROKEN`, Hardware
Dog can show exactly how far communication works.

---

## 20 — PROBE

Probe contains active tests. The difference is important:

```text
SNIFF = PASSIVE
PROBE = ACTIVE
```

Before an active operation, the interface should clearly display what
Hardware Dog will do.

```text
PROBE / NETWORK

TARGET
192.168.1.1

TESTS

[X] PING
[X] DNS
[X] TCP CONNECT
[ ] HTTP REQUEST

[ RUN PROBE ]
```

No dangerous operations hidden behind generic buttons.

---

## 21 — REPORT

A report should look like engineering documentation.

```text
HARDWARE DOG
DIAGNOSTIC REPORT

SESSION         HD-20260930-1421
DEVICE          HD-001
DURATION        00:18:42

--------------------------------

POWER

AVG VOLTAGE       5.04 V
MIN VOLTAGE       4.61 V
AVG CURRENT       312 mA
PEAK CURRENT      742 mA

RESULT            WARNING

Voltage instability detected.

--------------------------------

USB

CONNECTIONS       6
DISCONNECTS       5

CORRELATION

4 / 5 disconnects occurred within
100 ms of a voltage drop below 4.75 V.

POSSIBLE CAUSE

POWER INSTABILITY
```

This is much more useful than an arbitrary AI summary.

---

## 22 — COMMAND PALETTE

Even though Hardware Dog has a graphical interface, I want a command layer.

```text
> sniff usb
> watch power
> probe net 192.168.1.1
> serial 115200
> trace pause
> report export
> session mark "device reboot"
```

This makes the application faster for experienced users. The graphical
interface and commands should control the same underlying system.

---

## 23 — GRAPHICS

Charts should borrow from:

```text
OSCILLOSCOPES
LOGIC ANALYZERS
TELEMETRY DISPLAYS
SERVICE SOFTWARE
```

Not financial dashboards.

Use: thin grids, sharp lines, ticks, unit labels, signal markers, event
annotations.

Avoid: giant filled areas, decorative gradients, rounded blobs, random
animated particles.

---

## 24 — ANIMATION

Animation must communicate a real state.

Allowed:

```text
cursor blink
live trace insertion
signal sweep
status pulse while scanning
boot initialization
graph movement
```

Not allowed:

```text
cards floating on hover
background particles
spring animations everywhere
decorative page transitions
```

Hardware Dog can move because the hardware is doing something.

---

## 25 — HARDWARE INDUSTRIAL DESIGN

The physical Hardware Dog should use the same language as the software.

```text
MATTE DARK ENCLOSURE
OFF-WHITE LABELS
CYAN SIGNAL DETAILS
PINK HARDWARE ACCENTS
VISIBLE FASTENERS
REAL PORT LABELS
```

Not a shiny consumer gadget.

Approximate form: **120 mm × 75 mm × 25 mm**.

The enclosure should feel comfortable sitting on a workbench, on a toolbox,
beside a laptop, inside a service bag.

---

## 26 — PHYSICAL FACE

```text
┌────────────────────────────┐
│        HARDWARE DOG        │
│                            │
│      ┌──────────────┐      │
│      │   DISPLAY    │      │
│      └──────────────┘      │
│                            │
│ USB ●    NET ●    BUS ●    │
│                            │
│ [A]       [B]       [OK]   │
└────────────────────────────┘
```

I would rather have three useful physical buttons than a miniature
touchscreen interface trying to reproduce the whole desktop UI.

---

## 27 — DISPLAY

The onboard display is not a tiny copy of the web application. Its purpose
is immediate field information.

```text
HW DOG
──────────────

USB    ONLINE
POWER  STABLE
NET    ONLINE
UART   ACTIVE

5.04V  312mA

TRACE  0142
```

Warnings replace the lower section when required:

```text
! POWER DROP

4.61 V
USB RESET

12:42:02
```

---

## 28 — HARDWARE COLOR PLACEMENT

I specifically want more pink on the physical unit than a typical engineering
product would use. Not because pink is decorative. Because Hardware Dog
should be identifiable from across the bench.

Possible pink elements:

```text
USB port surround
vent detail
button marker
silkscreen reference marks
internal PCB
rubber foot
small enclosure stripe
```

Cyan remains the live signal color. That combination gives Hardware Dog its
own visual identity.

---

## 29 — PCB DESIGN LANGUAGE

If the PCB is visible or photographed, it should also belong to the product.

```text
BOARD             BLACK PCB
SILKSCREEN        OFF-WHITE
ACCENT MARKINGS   PINK / CYAN
```

Labels should be clear:

```text
HD-REV-A
POWER SENSE
UART
I2C
USB HOST
USB DEVICE
```

The board itself becomes part of the portfolio.

---

## 30 — DOCUMENTATION STYLE

Public documentation must continue the same design language.

```text
HARDWARE DOG / POWER MONITOR

STATUS
------

[ OK ] INA226 detected
[ OK ] calibration loaded
[ OK ] sample stream active

DEFAULT RATE
------------

100 Hz
```

Architecture diagrams can deliberately use monospace where appropriate.

I want someone reading the repository to recognize Hardware Dog even without
seeing the logo.

---

## 31 — README OPENING

The public repository should open approximately like this:

```text
██╗  ██╗██╗    ██╗    ██████╗  ██████╗  ██████╗
██║  ██║██║    ██║    ██╔══██╗██╔═══██╗██╔════╝
███████║██║ █╗ ██║    ██║  ██║██║   ██║██║  ███╗
██╔══██║██║███╗██║    ██║  ██║██║   ██║██║   ██║
██║  ██║╚███╔███╔╝    ██████╔╝╚██████╔╝╚██████╔╝
╚═╝  ╚═╝ ╚══╝╚══╝     ╚═════╝  ╚═════╝  ╚═════╝

hardware companion
```

Then:

> Hardware Dog is my source-available hardware diagnostic companion.
> I am building it to observe power, USB, serial, embedded buses and network
> behavior on one synchronized timeline.
> I want one instrument that can help answer a very simple question:
> **What actually happened?**

That sets the tone immediately.

---

## 32 — RESPONSIVE DESIGN

Desktop is the primary interface.

Mobile exists because being able to inspect Hardware Dog from a phone at a
workbench is genuinely useful.

Mobile should prioritize:

```text
STATUS
TRACE
POWER
QUICK PROBES
```

It should not attempt to squeeze the entire desktop instrument panel into
390 pixels.

**Revision.** The phone bar follows what is on: with a source, STATUS,
TRACE, POWER (NET for a source with no power: this computer through dogd),
PROBE; with none, HOME, DEVICES, CAMERA, SETUP, the screens that show
something without one on any phone (controllers and photos work on an
iPhone too; SETUP holds the pairing). MORE opens the rest, in the menu's groups. The home puts what
can be done first: the words, the tools (those that work on this phone
before the others), then the states, the banners and the TV. A phone uses
the computer's dogd over the Wi-Fi ([`DOGD.md`](DOGD.md), PHONE).

**Revision (the Labs).** On a phone a Lab shows its tool first, then the TV
and the session strip (a tablet keeps the TV on top). The Bluetooth scan
reads one advertiser per block (name and RSSI, presence, id, first and last
seen, data) instead of a ten-column table scrolled sideways; the Camera
Sniffer's tools are rows, not a squeezed table.

**Revision (owner: "four phones, PS5 controllers, nothing detected").** A
plugged device must say what it is without dogd and without a probe. The
DEVICES Lab does it in the browser (`web/src/core/usbid/`): WebUSB lists the
USB devices (Chrome, Edge, Opera, on computers and Android), each one a card
(what it is, from its ids and the functions it offers; HOW WE KNOW, one clue
per line; what to do next), a phone in fastboot answers `getvar` questions
and nothing else (read only: no flash, no erase, no reboot); the Gamepad API
shows controllers in every browser, buttons and sticks live. The home's
first card is IDENTIFY A DEVICE; the USB screen's guide offers THIS BROWSER.
The home's state row says INSTRUMENT, no source connected: not "device:
none", which read as "your phone was not detected".

---

## 33 — ACCESSIBILITY

Old-school aesthetics do not justify bad usability. Therefore:

- color never carries meaning alone
- PASS / WARN / FAIL always include text
- focus states remain obvious
- keyboard navigation works
- contrast remains high
- charts include numerical values
- reduced-motion mode is supported

---

## 34 — DARK MODE

There is no conventional light/dark toggle in the initial design. Hardware
Dog is an instrument interface. The default environment is dark.

A high-contrast light theme may eventually exist for field use in direct
sunlight, but it should be treated as **FIELD MODE** rather than cosmetic
personalization.

**Revision (owner's request).** Dark stays the default. A **LIGHT** theme,
pale grey, sits beside it: the sun / moon button in the header, SETUP, or
`theme <dark|light>`; remembered on this machine. The signal colors keep
their meaning, darker to read on light. FIELD MODE, for direct sunlight,
overrides both. The start (section 08) stays the dark terminal in every
theme: it is the character of the instrument.

---

## 35 — EMPTY STATES

Even empty states should sound like Hardware Dog.

Instead of `No data available.` use:

```text
NO SIGNAL
Waiting for device activity.
```

Instead of `Nothing here yet.` use:

```text
NO EVENTS RECORDED
Start a trace or connect a device.
```

The wording should be technical without pretending something dramatic
happened.

**Revision.** An instrument screen with nothing connected does not wait for
samples that cannot come: it says WHERE ITS DATA COMES FROM, in THIS
DEVICE's table (works here: YES, PARTLY, NO; why; instead), one button per
source, what works here first; the screen, faded, under it shows what a
source will fill (`web/src/core/sources.ts`). The home's tool cards carry
the same verdict (HERE YES / PARTLY / NO).

**Revision (the Labs).** A Lab with nothing started says how it starts on
this device, in the same rows: Bluetooth Lab, THIS BROWSER, DOGD, DEMO
(from its own live check); Flipper Lab, FLIPPER ON USB, DEMO FLIPPER; the
Camera Sniffer, WHAT WORKS HERE for each of its tools. What works here
comes first, and the first way that works is the primary button: the demo
when nothing else does, never a button that can only fail
(`web/src/core/labways.ts`).

---

## 36 — ERROR LANGUAGE

Errors should tell me:

```text
WHAT FAILED
WHERE
WHEN
WHAT HARDWARE DOG KNOWS
```

Example:

```text
USB DEVICE LOST

Last seen:            12:42:02.088
Previous event:       POWER DROP / 4.61 V
Reconnect attempts:   3
```

Not `Oops! Something went wrong.`

There will never be an Oops screen in Hardware Dog.

---

## 37 — DESIGN PRINCIPLE: NO FAKE CERTAINTY

This is important. Hardware Dog must distinguish:

```text
OBSERVATION
CORRELATION
DIAGNOSIS
HYPOTHESIS
```

Example:

```text
OBSERVED
USB disconnected at 12:42:02.088

OBSERVED
Voltage dropped to 4.61 V at 12:42:02.011

CORRELATION
4 of 5 USB disconnects followed voltage drops.

POSSIBLE CAUSE
Power instability.
```

That is much more trustworthy than `AI FOUND THE PROBLEM!`

---

## 38 — DESIGN PRINCIPLE: LOCAL FIRST

Hardware Dog should visibly reinforce that the tool belongs to the user.

```text
MODE          LOCAL
CLOUD         DISABLED
DEVICE DATA   LOCAL ONLY
```

No login screen should stand between me and my own hardware. No account is
required for the core product.

---

## 39 — DESIGN PRINCIPLE: DENSITY IS NOT THE ENEMY

Modern UI often treats information density like a defect. For diagnostic
software, it can be useful.

I want dense screens when the information belongs together.

The goal is not minimal information. The goal is:

> **maximum relevant information with minimum confusion.**

Density only works if every number can be read. **No stat on screen without
its meaning:** every label, panel title and status word has an entry in the
glossary (`web/src/core/glossary.ts`): what it is, its unit, why it matters.
A label that explains itself is drawn with a dotted underline; its bubble
opens on hover, on keyboard focus (Tab) and on tap, so it works on a phone.
One bubble, flat panel, cyan edge, monospace text: a margin note in a
manual, not a floating card. `web/test/glossary.test.ts` fails when a new
label appears without its explanation.

---

## 40 — FINAL VISUAL TARGET

If Hardware Dog is shown without branding, I want someone to think:

> This looks like a real diagnostic instrument.

If the branding is visible, I want the second thought to be:

> And whoever built this clearly had fun doing it.

That balance is the identity.

```text
OLD-SCHOOL
BUT NOT RETRO FOR THE SAKE OF RETRO

TECHNICAL
BUT NOT HOSTILE

DENSE
BUT NOT CHAOTIC

PLAYFUL
BUT NOT A TOY

MODERN INTERNALLY
INDUSTRIAL EXTERNALLY
```

```text
HARDWARE DOG
hardware companion
SNIFF THE PROBLEM.
```
