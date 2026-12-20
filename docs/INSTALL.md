# HARDWARE DOG / INSTALL

```text
THE INTERFACE   nothing to install: open it in Chrome or Edge
DOGD            the local daemon: curl --proto '=https' --tlsv1.2 -fsSL https://hardwaredog.org/install | bash
```

The interface runs in the browser. dogd is what lets it see this
computer (its network, its USB devices) and Hardware Dog probes on serial
or TCP. Everything stays on this machine: dogd listens on 127.0.0.1 only.

> **No dogd release is published yet.** Until the first `dogd-v*` tag,
> the one-command installer and the Releases page have nothing to give:
> build it yourself ([BUILD IT YOURSELF](#build-it-yourself-any-system), one
> `cargo build`). dogd reads the network on Linux, macOS and Windows; this
> computer's USB devices and Bluetooth on Linux only. To identify a phone or
> a controller plugged into any computer, nothing to install: the DEVICES
> Lab, in Chrome, Edge or Opera.

---

## ONE COMMAND (Kali, Debian, Ubuntu, other Linux; amd64, arm64)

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

## KALI, DEBIAN, UBUNTU, BY HAND

From the project's **Releases** page, take `hwdog-dogd_VERSION_ARCH.deb`
and `SHA256SUMS`, then:

```sh
sha256sum --check --ignore-missing SHA256SUMS      # must say: OK
sudo apt install ./hwdog-dogd_*_amd64.deb          # arm64 on a Pi or an ARM laptop
dogd serve --source host                           # this computer: network and USB
```

The sum says the file is the one published. Who built it, from which
commit, is said by its signed build provenance (GitHub CLI, optional):

```sh
gh attestation verify hwdog-dogd_*_amd64.deb --repo SEUB66/HardwareDog
```

Then in the interface: **TOOLS → NETWORK · USB → WATCH THIS COMPUTER** (on the home, nothing connected).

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
./target/release/dogd serve --source host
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
`main`, runs dogd's format, lint and tests (`--locked`), then builds the
packages for amd64 and arm64 on Ubuntu 22.04 (glibc 2.35: runs on current
Kali, Debian 12 and Ubuntu 22.04 and later), installs each one, checks it
starts, and publishes them with `SHA256SUMS` and a signed build provenance
for each file on the Releases page (`.github/workflows/release.yml`). A tag
on any other commit, or a red test, publishes nothing. The workflows' actions
are pinned by commit; Dependabot proposes their updates
(`.github/dependabot.yml`).
