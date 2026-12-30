#!/bin/sh
# Opens the station to your phone over Tailscale, or stops that. Stays set across restarts of the Mac.
#   sh phone.sh        print the address to open on the phone
#   sh phone.sh off
# Plain http on purpose: the tailnet already encrypts it, and a certificate would put this Mac's name in a public log.
ts() { TAILSCALE_BE_CLI=1 /Applications/Tailscale.app/Contents/MacOS/Tailscale "$@"; }
if [ "$1" = off ]; then ts serve --http=8795 off; exit; fi
ts serve --bg --http=8795 http://127.0.0.1:8795 && ts serve status
