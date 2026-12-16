# HARDWARE DOG / SECURITY

```text
LOCAL FIRST. NO ACCOUNT. NO CLOUD. NO TELEMETRY.
```

What Hardware Dog protects, against whom, and what it does not protect.
Each line names the code that does it and the test that proves it.

---

## WHAT IS AT STAKE

```text
EVIDENCE      recordings (.hdlog): what happened on a bench, sealed
THE BENCH     a Hardware Dog can write to the target (uart.tx), scan its
              bus, run network probes: whoever drives it acts on real hardware
PRIVACY       a recording can hold addresses, host names, console lines,
              serial numbers: about a person, a network, a device
THE MACHINE   the browser and dogd run on the operator's computer
```

## WHO

```text
TRUSTED       the person at the computer, and what runs as them
NOT TRUSTED   any web page from elsewhere, any machine on the network,
              any .hdlog file from anyone, any frame from a device
```

A program running as the operator can read the files and talk to dogd on
127.0.0.1: like any local tool, dogd does not defend against its own user.

---

## WHAT IS DONE

```text
NO CALL HOME     the interface makes no request off this machine: no
                 fetch, no beacon, no remote asset (web/test/laws.test.ts);
                 the only other address is dogd at 127.0.0.1
HOSTED SITE      Content-Security-Policy: scripts, styles, fonts and images
                 from the site only (images also blob:, the inspection
                 photos taken here; camera for this site only); connections to the site and to dogd on
                 127.0.0.1 only; no frames, no forms, no plugins
                 (netlify.toml; checked in Chromium: no violation)
DOGD: LOCAL      listens on 127.0.0.1 only; refuses another address unless
                 --listen-lan is given (dogd/src/config.rs)
DOGD: REBINDING  every request must name a loopback host (with
                 --listen-lan, an IP address): a page that resolves its
                 name to 127.0.0.1 is refused, in LAN mode too
DOGD: PAGES      a browser request is served only for localhost pages
                 (with a port), https://hardwaredog.org (the interface dogd
                 is installed from; --no-site-origin refuses it) and the
                 origins given with --allow-origin; any other site on the
                 Internet cannot read sessions or drive the device. An
                 Origin header that cannot be read, or two of them, is
                 refused. --allow-origin takes scheme://host[:port] only:
                 "null" and "*" are refused, plain http only for this
                 machine; the start banner lists the allowed pages (PAGES)
DOGD: LIMITS     64 connections at a time; 10 s to send a request's
                 headers; a refused request closes its connection: a peer
                 cannot hold dogd's file descriptors before showing who it
                 is (dogd/src/api/listen.rs)
DOGD: NETWORK    with --listen-lan, a request from another machine must show
                 the token dogd prints at start (128 random bits;
                 Authorization: Bearer, or ?token= for a WebSocket),
                 compared in constant time; this machine needs none
                 (dogd/src/api: tests on host, origin, rebinding, LAN, token)
DOGD: PHONE      with --listen-lan, dogd serves the interface built into it
                 (static files, no token needed: nothing of this machine);
                 the API still needs the token. The phone gets the token in
                 a link's #fragment (never sent in a request) from a code
                 shown on this machine: /v1/pair answers loopback peers
                 only, and no other site's page (Origin, Sec-Fetch-Site).
                 The page dogd serves is allowed as an origin only as the
                 address the request names (http://ADDRESS:PORT)
DOGD: HOST       --source host reads the network state without sending
                 anything; pings, lookups and connections run only when the
                 interface asks (net.watch, probe), to host names only
DOGD: LAN SCAN   Camera Sniffer's discovery runs only when the interface
                 asks, on one interface the person picked, private (RFC
                 1918 / link-local) and at most a /16; no subnet sweep, no
                 port scan, no password, no stream (RTSP OPTIONS only);
                 deadlines, 16 connections at most, a stop aborts; answers
                 from outside the network are dropped; every parser is
                 bounded and tested on malformed input (dogd/src/lan)
CAMERA SNIFFER   photos and notes stay in the browser; the report export is
                 previewed and can mask addresses, MACs and names
                 (letters, digits, dots, dashes: never a shell); the ping
                 is the system's, run without a shell (dogd/src/hostnet).
                 Its USB list is read from sysfs: no device is opened,
                 claimed or written to
DOGD: STORAGE    a stored file is named by its recording id (32 hex), never
                 by anything a client chooses; size limited; a finalized
                 recording is never overwritten; recordings, the index and
                 the sessions folder are the user's own (0600 / 0700),
                 tightened at start if an older dogd made them otherwise
DOGD: SERVICE    the systemd user unit gains no privilege (setuid, file
                 capabilities), creates no setuid file, keeps native system
                 calls, no writable-and-executable memory, and only the
                 socket families it uses (packaging/deb/dogd.service)
FILES            a .hdlog from anyone is refused, with a reason and a line,
                 before it can exhaust the browser or reach the engine
                 malformed: 256 MiB, 512 KiB lines, bounded text, every
                 frame through the HDP decoder (PROTOCOL.md, limits)
EVIDENCE         every recording is sealed with a SHA-256 chain, and its
                 footer seals its own line: a changed byte anywhere in the
                 file reads MODIFIED, a report says so, a case refuses it
                 (dogd checks a stored file the same way)
REPORTS          every string from a device or a file is escaped in the HTML
                 report (core/reportFormats.ts); the interface never builds
                 HTML from text; a line break, a control character or a
                 direction override from a device is written out (\n,
                 \u{202E}) in the TXT, HTML and PDF reports alike, so it
                 cannot start a forged line (core/report.ts); in the Camera
                 Sniffer report, text from a device stays on one line, with
                 no HTML and no link (core/camera/report.ts)
SHARING          a recording is anonymized before it leaves the bench for
                 the library: chip id, addresses, MACs, e-mails, secrets
                 typed on a console... (LIBRARY.md, core/anonymize.ts)
DEVICE           the firmware core rejects malformed commands and commands
                 for what the board does not observe; an action is never
                 taken without the operator asking (ACTIVE is said first)
FLIPPER LAB      one RPC session for the whole interface; device paths
                 checked before anything is sent (/ext, /int, /any; no ..,
                 no control characters); reads always, writes only in WRITE
                 MODE, never over an existing file without a confirmation;
                 firmware update, reboot and reset are not even encoded;
                 every frame and file parsed with limits (FLIPPER_LAB.md)
BLUETOOTH LAB    dogd's BLE endpoints sit behind the same host, origin and
                 token guard; discovery listens and connects to nothing;
                 GATT writes are previewed, confirmed, sent once, never
                 replayed after a reconnect (BLUETOOTH_LAB.md)
BUILDS           the interface, the command line, dogd and the firmware image
                 are reproducible: built twice in CI, compared byte for byte
```

## WHAT IS NOT DONE (said, not hidden)

```text
OLDER FOOTERS    a footer written before 2026-10 does not seal its own
                 line: in such a file, "closed" (NORMAL, RECOVERED,
                 SNAPSHOT) could be swapped unseen. Every other byte is
                 checked, its end time included. Cases pin their file's
                 SHA-256, so the library's are covered
SIGNATURES       a seal proves the bytes did not change since they were
                 sealed, not who wrote them: anyone can write a new file and
                 seal it. Signing with a key held by the device is planned
                 with the hardware (PROTOCOL.md, integrity)
LAN IN CLEAR     --listen-lan is plain HTTP: someone who can read the
                 network traffic can read the token and the sessions. Use it
                 on a network you trust, or through an SSH tunnel. A phone
                 keeps the token in its browser until dogd restarts (a new
                 token) or FORGET THIS COMPUTER
FIRMWARE         no secure boot, no flash encryption: someone with the board
                 in hand can read it or flash another image. A Hardware Dog
                 holds no secret but its Wi-Fi password, if one is set
WEB SERIAL       the browser asks the operator which port to open; the page
                 cannot open one by itself, but the operator can choose wrong
LAB SESSIONS     an .hdlab seal proves the bytes, not who wrote them (same
                 as .hdlog); lab sessions are not anonymized yet: BLE
                 addresses and device names stay in the file
FREE TEXT        anonymize cannot recognize a secret written in plain words
                 ("the code is 4471"): the console lines it changed are listed
                 for a person to read
```

---

## REPORT A VULNERABILITY

Privately, please, not in a public issue: use **Report a vulnerability**
in the GitHub repository's **Security** tab (private vulnerability
reporting). Say what is affected, how to reproduce it, and what it lets
someone do. It is read by the author; a fix comes with a test that fails
without it, and the report is credited if you wish.
