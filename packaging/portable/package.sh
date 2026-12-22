#!/usr/bin/env bash
# Package dogd for Windows and macOS: what a person downloads, unpacks and
# double-clicks. Linux has its .deb (packaging/deb).
#
#   packaging/portable/package.sh BIN OS
#     BIN  the built binary (dogd.exe on Windows), its interface built in
#     OS   windows | macos
#
# Writes, under dist/, names that stay the same from one release to the
# next, so releases/latest/download/NAME is always the newest:
#   dogd-windows.exe   dogd.exe alone: download, double-click
#   dogd-windows.zip   dogd.exe, dogd-phone.cmd (a phone on the same
#                      Wi-Fi), README.txt; no folder inside, Explorer's
#                      "Extract all" makes one
#   dogd-macos.tar.gz  dogd-macos/: dogd (Apple silicon and Intel),
#                      dogd-phone.command, README.txt
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
bin="${1:?BIN}"
os="${2:?OS: windows or macos}"
version="$(sed -n 's/^version = "\(.*\)"/\1/p' "$repo/dogd/Cargo.toml" | head -1)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$repo/dist"

readme() { sed "s/@VERSION@/$version/g" "$here/README-$os.txt"; }
# Notepad reads either; cmd.exe wants its scripts in CRLF.
crlf() { awk '{ sub(/\r$/, ""); printf "%s\r\n", $0 }' "$@"; }

case "$os" in
  windows)
    cp "$bin" "$work/dogd.exe"
    readme | crlf > "$work/README.txt"
    crlf "$here/dogd-phone.cmd" > "$work/dogd-phone.cmd"
    out="$repo/dist/dogd-windows.zip"
    rm -f "$out"
    if command -v zip >/dev/null; then
      (cd "$work" && zip -q -X "$out" dogd.exe dogd-phone.cmd README.txt)
    else
      # GitHub's Windows machines have 7-Zip, not zip.
      (cd "$work" && 7z a -tzip -bd "$out" dogd.exe dogd-phone.cmd README.txt >/dev/null)
    fi
    cp "$bin" "$repo/dist/dogd-windows.exe"
    echo "$out"
    echo "$repo/dist/dogd-windows.exe"
    ;;
  macos)
    dir="$work/dogd-macos"
    mkdir "$dir"
    cp "$bin" "$dir/dogd"
    cp "$here/dogd-phone.command" "$dir/dogd-phone.command"
    chmod 0755 "$dir/dogd" "$dir/dogd-phone.command"
    readme > "$dir/README.txt"
    out="$repo/dist/dogd-macos.tar.gz"
    # No ._ files beside each one (macOS's own tar adds them for attributes).
    COPYFILE_DISABLE=1 tar -C "$work" -czf "$out" dogd-macos
    echo "$out"
    ;;
  *)
    echo "OS: windows or macos (Linux: packaging/deb)" >&2
    exit 2
    ;;
esac
