#!/bin/bash
# Test: schickt eine beliebige Nostr-DM
#   sudo /usr/local/lib/lnd-wachdienst/nostr-dm.sh "Hallo vom Start9"

. /usr/local/lib/lnd-wachdienst/lib.sh
send_dm "${*:-Test vom LND-Wachdienst}" && echo "DM gesendet - Details: $LOGDIR/nostr.log"
