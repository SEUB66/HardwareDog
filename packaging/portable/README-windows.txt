HARDWARE DOG / dogd @VERSION@ for Windows 10 and 11

dogd lets the Hardware Dog interface see this computer: the USB devices
plugged in, Bluetooth LE devices around, the local network, serial ports
(COM), and this computer's own network (gateway, DNS, Internet).
Local first: no account, no cloud, no telemetry.

START
  Double-click dogd.exe. A window opens: keep it open, closing it stops
  dogd. Your browser opens the interface: http://127.0.0.1:4782/

  The first time, Windows may say "Windows protected your PC": dogd is
  not signed with a paid certificate. Click "More info", then "Run anyway".

FROM A PHONE ON THE SAME WI-FI
  Double-click dogd-phone.cmd instead. Windows asks whether dogd may use
  the network: allow it on private networks. Scan the code shown in the
  window with the phone's camera.

STOP
  Close the window, or press Ctrl+C in it.

CHECK THE DOWNLOAD (optional)
  In PowerShell, in the download folder:
    Get-FileHash dogd-windows.zip
  The hash is the one in SHA256SUMS, published with the download.

MORE
  https://github.com/SEUB66/HardwareDog/blob/main/docs/INSTALL.md
