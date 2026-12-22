#!/bin/sh
# Hardware Dog: this computer, and its interface for a phone on the same
# Wi-Fi. macOS asks once whether dogd may accept connections: allow it.
# Scan the code shown in this window with the phone.
cd "$(dirname "$0")" && exec ./dogd serve --source host --listen-lan --open
