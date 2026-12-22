# HARDWARE DOG / INSTALL

```text
THE INTERFACE   nothing to install: open it in Chrome or Edge
DOGD            the local daemon, one file:
  WINDOWS       dogd-windows.exe from the latest release, double-click it
  MACOS         curl -fsSL https://github.com/SEUB66/HardwareDog/releases/latest/download/dogd-macos.tar.gz | tar xz && ./dogd-macos/dogd
  LINUX         curl --proto '=https' --tlsv1.2 -fsSL https://hardwaredog.org/install | bash
```

The interface runs in the browser. dogd is what lets it see this
computer: the USB devices plugged in, the Bluetooth LE devices around, the
local network, serial ports, its own network (link, gateway, DNS,
Internet), and Hardware Dog probes on serial or TCP. Everything stays on
this machine: dogd listens on 127.0.0.1 only, unless you start it for a
phone (`--listen-lan`).

`dogd` alone, as a double-click starts it, is `dogd serve --source host
--open`: this computer as the source, and the interface dogd serves opened
in the browser, `http://127.0.0.1:4782/`. Started again while it runs, it
opens the one already running. To identify a phone or a controller plugged
into any computer, nothing to install: the DEVICES Lab, in Chrome, Edge or
Opera.

```text
                  WINDOWS 10/11        MACOS 11+             LINUX
USB devices       yes (no power draw)  yes (no power draw)   yes
Bluetooth LE      yes                  yes (allow Terminal)  yes (BlueZ)
local network     yes                  yes                   yes
serial ports      yes                  yes                   yes
its own network   yes; its link state  yes                   yes
                  and name server are
                  not said
```

---

## WINDOWS 10 AND 11

From the [latest release](https://github.com/SEUB66/HardwareDog/releases/latest),
take **dogd-windows.exe** and double-click it.

- Windows may say *Windows protected your PC*: dogd is not signed with a
  paid certificate. **More info**, then **Run anyway**.
- A window opens, and the browser opens the interface. Keep the window
  open: closing it stops dogd.
- A phone on the same Wi-Fi: take **dogd-windows.zip**, extract it, and
  double-click **dogd-phone.cmd** in it. Windows asks whether dogd may use
  the network: allow it on **private** networks. Scan the code it shows
  with the phone.
- Bluetooth: turn it on (Settings → Bluetooth & devices).

Check the download (optional), in PowerShell:

```powershell
Get-FileHash dogd-windows.exe          # the same as in SHA256SUMS
```

The C runtime is built in: nothing else to install.

## MACOS 11 AND LATER (Apple silicon and Intel)

In Terminal:

```sh
curl -fsSL https://github.com/SEUB66/HardwareDog/releases/latest/download/dogd-macos.tar.gz | tar xz && ./dogd-macos/dogd
```

The browser opens the interface. Keep the Terminal window open: closing it
stops dogd. Next time: `./dogd-macos/dogd`.

- Downloaded with a browser instead (`dogd-macos.tar.gz`): dogd is not
  notarized, so macOS refuses it the first time. In its folder, once:
  `xattr -d com.apple.quarantine dogd dogd-phone.command` (or System
  Settings → Privacy & Security → Open Anyway).
- Bluetooth: macOS asks whether Terminal may use Bluetooth: allow it.
  Refused before: System Settings → Privacy & Security → Bluetooth, allow
  Terminal (or the terminal app you use). dogd scans in a helper process,
  so a refusal stops the helper, never dogd: the BLE Lab says where to
  allow it.
- A phone on the same Wi-Fi: `./dogd-macos/dogd serve --source host
  --listen-lan --open` (or double-click `dogd-phone.command`), allow
  incoming connections, and scan the code it shows.

```sh
shasum -a 256 dogd-macos.tar.gz        # the same as in SHA256SUMS
```

---

## LINUX: ONE COMMAND (Kali, Debian, Ubuntu, other Linux; amd64, arm64)

```sh
curl --proto '=https' --tlsv1.2 -fsSL https://hardwaredog.org/install | bash
```

It reads the system and the processor, takes the latest `dogd-v*` release
from github.com/SEUB66/HardwareDog, checks the package against that
release's `SHA256SUMS` (any difference: nothing is installed), and installs
it with apt. Without apt, or with `--user`, it puts the binary in
`~/.local/bin` and needs no sudo. It contacts github.com and nothing else,
and it does not start dogd. Read it first if you like: it is one file,
`web/public/install`.

```sh
curl --proto '=https' --tlsv1.2 -fsSL https://hardwaredog.org/install | bash -s -- --user        # no sudo
bash install --deb ./hwdog-dogd_0.1.0_amd64.deb                 # a package you have
```

## LINUX: KALI, DEBIAN, UBUNTU, BY HAND

From the project's **Releases** page, take `hwdog-dogd_VERSION_ARCH.deb`
and `SHA256SUMS`, then:

```sh
sha256sum --check --ignore-missing SHA256SUMS      # must say: OK
sudo apt install ./hwdog-dogd_*_amd64.deb          # arm64 on a Pi or an ARM laptop
dogd                                               # this computer; the interface opens
```

The sum says the file is the one published. Who built it, from which
commit, is said by its signed build provenance (GitHub CLI, optional):

```sh
gh attestation verify hwdog-dogd_*_amd64.deb --repo SEUB66/HardwareDog
```

In the interface: **TOOLS → NETWORK · USB → WATCH THIS COMPUTER** (on the home, nothing connected).

Another Linux: `dogd-linux-amd64.tar.gz` or `dogd-linux-arm64.tar.gz`, the
binary alone, from the same release.

To start it with your session instead of by hand:

```sh
systemctl --user enable --now dogd                 # dogd serve --source host
systemctl --user status dogd
journalctl --user -u dogd -f                       # what it prints
```

A probe on a serial port: your user needs the port (log out and in after):

```sh
sudo usermod -aG dialout "$USER"
dogd serve --source serial:/dev/ttyACM0
```

Remove: `sudo apt remove hwdog-dogd`. Your sessions stay in
`~/.local/share/hwdog` until you delete them.

```text
INSTALLED   /usr/bin/dogd
            /usr/lib/systemd/user/dogd.service   (not enabled until you say so)
            /usr/share/doc/hwdog-dogd/           this page, DOGD.md, the license
NEEDS       glibc (the package says which version), nothing else
SENDS       nothing on its own. --source host reads the network and the USB
            list; the checks that send packets (ping the gateway, resolve
            a name, connect to 443) run only when the interface asks
            (docs/DOGD.md, docs/SECURITY.md)
```

---

## BUILD IT YOURSELF (any system)

```sh
git clone https://github.com/SEUB66/HardwareDog && cd HardwareDog/dogd
cargo build --release                              # Rust: https://rustup.rs
./target/release/dogd                              # Windows: target\release\dogd.exe
```

With its interface built in (what a release does; `dogd --listen-lan`
serves it to a phone):

```sh
(cd ../web && npm ci && npm run build && npm run build:dogd)
DOGD_UI=../web/dist-dogd cargo build --release
```

The same package, from your build:

```sh
packaging/deb/build-deb.sh                         # dist/hwdog-dogd_VERSION_ARCH.deb
```

The build is reproducible (CI builds dogd twice and compares the bytes);
the package dates every file from the last commit, so two builds of one
commit give the same `.deb`.

---

## A RELEASE (maintainers)

A tag `dogd-vX.Y.Z` matching `dogd/Cargo.toml`, on a commit already on
`main` (pushed with git, or made on github.com: Releases, Draft a new
release, a new tag `dogd-vX.Y.Z` on `main`, Publish), runs dogd's format, lint and tests (`--locked`) on Linux, Windows
and macOS, then builds the packages for amd64 and arm64 on Ubuntu 22.04
(glibc 2.35: runs on current Kali, Debian 12 and Ubuntu 22.04 and later),
installs each one and checks it starts; builds the Windows and macOS
downloads (`packaging/portable`), unpacks each one on its system and starts
it as a double-click does; then publishes them all with `SHA256SUMS` and a
signed build provenance for each file on the Releases page
(`.github/workflows/release.yml`), in the release made on github.com when
there is one. The Windows, macOS and bare Linux files
keep their names from one release to the next, so
`releases/latest/download/NAME` is always the newest. A tag
on any other commit, or a red test, publishes nothing. The workflows' actions
are pinned by commit; Dependabot proposes their updates
(`.github/dependabot.yml`).
