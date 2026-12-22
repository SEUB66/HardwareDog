#!/usr/bin/env bash
# What a person gets, checked on the machine it is for: the download from
# dist/ (build.sh) unpacked in a new folder, then started with no argument,
# as a double-click starts it (smoke.sh).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
d="$(mktemp -d)"

# grep -q and test say nothing when they fail: name the check that did.
must() {
  local what="$1"
  shift
  if "$@"; then echo "ok: $what"; else echo "FAILED: $what" >&2; exit 1; fi
}
# Every line ends in CR LF, counted from the bytes (od): Git for Windows'
# grep drops the CR of a CRLF line before it matches anything.
crlf_lines() {
  local cr lf
  cr="$(od -An -v -c "$1" | tr -s ' ' '\n' | grep -c '^\\r$' || true)"
  lf="$(od -An -v -c "$1" | tr -s ' ' '\n' | grep -c '^\\n$' || true)"
  echo "$(basename "$1"): $lf lines, $cr CR"
  [ "$lf" -gt 0 ] && [ "$cr" = "$lf" ]
}

case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    zip="$repo/dist/dogd-windows.zip"
    if command -v unzip >/dev/null; then
      must "unzipped" unzip -q "$zip" -d "$d"
    else
      # 7-Zip is a Windows program: Windows paths.
      must "unzipped (7-Zip)" 7z x -bd -o"$(cygpath -w "$d")" "$(cygpath -w "$zip")"
    fi
    bin="$d/dogd.exe"
    must "the .exe offered alone is the one in the archive" cmp "$bin" "$repo/dist/dogd-windows.exe"
    # cmd.exe runs the phone script line by line: CRLF.
    must "dogd-phone.cmd in CRLF" crlf_lines "$d/dogd-phone.cmd"
    must "README.txt in CRLF" crlf_lines "$d/README.txt"
    ;;
  Darwin)
    tar -C "$d" -xzf "$repo/dist/dogd-macos.tar.gz"
    bin="$d/dogd-macos/dogd"
    lipo -info "$bin"
    must "Apple silicon inside" bash -c 'lipo -archs "$1" | grep -qw arm64' _ "$bin"
    must "Intel inside" bash -c 'lipo -archs "$1" | grep -qw x86_64' _ "$bin"
    must "signed" codesign --verify --verbose "$bin"
    must "dogd-phone.command can be run" test -x "$d/dogd-macos/dogd-phone.command"
    must "README.txt" test -s "$d/dogd-macos/README.txt"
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
