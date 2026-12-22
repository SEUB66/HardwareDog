HARDWARE DOG / dogd @VERSION@ for macOS 11 and later (Apple silicon and Intel)

dogd lets the Hardware Dog interface see this computer: the USB devices
plugged in, Bluetooth LE devices around, the local network, serial ports,
and this computer's own network (gateway, DNS, Internet).
Local first: no account, no cloud, no telemetry.

START
  In Terminal, in this folder:
    ./dogd
  Your browser opens the interface: http://127.0.0.1:4782/
  Keep the Terminal window open: closing it stops dogd.

  Downloaded with a browser, macOS refuses it the first time ("Apple could
  not verify..."): dogd is not notarized. In this folder, run once:
    xattr -d com.apple.quarantine dogd dogd-phone.command
  or open System Settings > Privacy & Security and click "Open Anyway".
  Fetched with curl, there is nothing to do:
    curl -fsSL https://github.com/SEUB66/HardwareDog/releases/latest/download/dogd-macos.tar.gz | tar xz && ./dogd-macos/dogd

BLUETOOTH
  macOS asks whether Terminal may use Bluetooth: allow it. If the BLE Lab
  says macOS stopped the helper: System Settings > Privacy & Security >
  Bluetooth, allow Terminal (or the terminal app you use), then try again.

FROM A PHONE ON THE SAME WI-FI
  Double-click dogd-phone.command. macOS asks whether dogd may accept
  incoming connections: allow it. Scan the code shown with the phone's
  camera.

STOP
  Close the window, or press Ctrl+C in it.

CHECK THE DOWNLOAD (optional)
  shasum -a 256 dogd-macos.tar.gz
  The hash is the one in SHA256SUMS, published with the download.

MORE
  https://github.com/SEUB66/HardwareDog/blob/main/docs/INSTALL.md
