#!/usr/bin/env bash
# What a person does after a download: start dogd as a double-click does
# (no argument), then see what it answers. Then start it again, as a second
# double-click would: it shows the one already running and leaves.
#
#   packaging/portable/smoke.sh BIN
#
# EXPECT_USB=1: the USB list must be readable (Windows, macOS: always; a
# Linux machine without a USB bus has none to read).
set -euo pipefail

bin="${1:?BIN}"
port=4782
api="http://127.0.0.1:$port"
d="$(mktemp -d)"
# Its own data folder, and no browser on a machine nobody looks at.
export HWDOG_NO_BROWSER=1 XDG_DATA_HOME="$d/data"

"$bin" > "$d/first.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for _ in $(seq 1 150); do
  curl -fs "$api/v1/health" >/dev/null && break
  sleep 0.2
done
show() { echo "-- $1"; cat "$d/first.log"; }
check() { # name, path, what the answer must hold
  local got
  got="$(curl -fs "$api$2")" || { show "$1: no answer"; exit 1; }
  echo "$1: $(printf '%s' "$got" | tr -s '\n' ' ' | head -c 300)"
  printf '%s' "$got" | grep -q -- "$3" || { show "$1: expected $3"; exit 1; }
}

check health /v1/health '"status":"ok"'
check interface / 'name="hwdog-dogd"'
# The bare start is the host source: this computer, as the device.
grep -q 'DEVICE  *host' "$d/first.log" || { show "not the host source"; exit 1; }
grep -q 'OPEN  *http://127.0.0.1:4782/' "$d/first.log" || { show "no OPEN line"; exit 1; }
if [ "${EXPECT_USB:-0}" = 1 ]; then
  check usb /v1/usb '"supported":true'
else
  check usb /v1/usb '"devices"'
fi
# Bluetooth and the local network are read on Linux, Windows and macOS: a
# machine without an adapter says so, it is not "unsupported".
check bluetooth /v1/ble/status '"supported":true'
check lan /v1/lan/status '"state":"idle"'
check interfaces /v1/lan/interfaces '"address"'
# After a Bluetooth status (macOS: a helper process), dogd is still there.
check "still there" /v1/health '"status":"ok"'

"$bin" > "$d/second.log" 2>&1
grep -q 'ALREADY RUNNING' "$d/second.log" || { echo "-- second"; cat "$d/second.log"; exit 1; }
echo "second start: $(grep OPEN "$d/second.log")"
show "dogd said"
