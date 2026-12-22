#!/usr/bin/env bash
# Build dogd on this Windows or macOS machine as a release publishes it,
# then package it (package.sh).
#   Windows  x86_64, the C runtime built in (dogd/.cargo/config.toml)
#   macOS    one binary for Apple silicon and Intel (lipo), signed ad hoc
#            (Apple silicon runs nothing unsigned)
# DOGD_UI: the interface to build in (web: npm run build && npm run build:dogd).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
: "${DOGD_UI:?DOGD_UI: the interface to build in (web: npm run build:dogd)}"
cd "$repo/dogd"

case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    cargo build --release --locked
    "$here/package.sh" target/release/dogd.exe windows
    ;;
  Darwin)
    rustup target add aarch64-apple-darwin x86_64-apple-darwin
    for t in aarch64-apple-darwin x86_64-apple-darwin; do
      cargo build --release --locked --target "$t"
    done
    lipo -create -output target/dogd-universal \
      target/aarch64-apple-darwin/release/dogd target/x86_64-apple-darwin/release/dogd
    codesign --force --sign - target/dogd-universal
    lipo -info target/dogd-universal
    "$here/package.sh" target/dogd-universal macos
    ;;
  *)
    echo "Windows or macOS here (Linux: packaging/deb)" >&2
    exit 2
    ;;
esac
