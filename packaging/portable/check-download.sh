#!/usr/bin/env bash
# What a person gets, checked on the machine it is for: the download from
# dist/ (build.sh) unpacked in a new folder, then started with no argument,
# as a double-click starts it (smoke.sh).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
d="$(mktemp -d)"

case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    zip="$repo/dist/dogd-windows.zip"
    if command -v unzip >/dev/null; then
      unzip -q "$zip" -d "$d"
    else
      7z x -bd -o"$d" "$zip" >/dev/null
    fi
    bin="$d/dogd.exe"
    # The .exe offered alone is the one in the archive.
    cmp "$bin" "$repo/dist/dogd-windows.exe"
    # cmd.exe runs the phone script line by line: CRLF.
    grep -q $'\r$' "$d/dogd-phone.cmd"
    test -s "$d/README.txt"
    ;;
  Darwin)
    tar -C "$d" -xzf "$repo/dist/dogd-macos.tar.gz"
    bin="$d/dogd-macos/dogd"
    lipo -info "$bin"
    lipo -archs "$bin" | grep -q arm64
    lipo -archs "$bin" | grep -q x86_64
    codesign --verify --verbose "$bin"
    test -x "$d/dogd-macos/dogd-phone.command"
    test -s "$d/dogd-macos/README.txt"
    # The Intel half, where this Mac can run it (Rosetta).
    if arch -x86_64 /usr/bin/true 2>/dev/null; then
      arch -x86_64 "$bin" --version
    else
      echo "no Rosetta here: the Intel half is not run"
    fi
    ;;
  *)
    echo "Windows or macOS here (Linux: packaging/deb)" >&2
    exit 2
    ;;
esac
"$bin" --version
EXPECT_USB=1 "$here/smoke.sh" "$bin"
