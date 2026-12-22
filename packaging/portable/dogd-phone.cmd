@echo off
rem Hardware Dog: this computer, and its interface for a phone on the same
rem Wi-Fi. Windows asks once whether dogd may use the network: allow it on
rem private networks. Scan the code shown below with the phone.
"%~dp0dogd.exe" serve --source host --listen-lan --open
pause
