#!/bin/bash
# Gemeinsame Funktionen fuer den LND-Wachdienst

export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

BASE=/usr/local/lib/lnd-wachdienst
DATA=/root/.lnd-wachdienst
LOGDIR=/var/log/lnd-wachdienst
LOCK=/run/lnd-wachdienst-backup.lock
DONE=/run/lnd-wachdienst-backup.done

. "$BASE/config.sh"

mkdir -p "$LOGDIR" "$DATA"

NAK="$BASE/nak"
[ -x "$NAK" ] || NAK="$(command -v nak)"

ts() { TZ="$ZEITZONE" date '+%d.%m.%Y %H:%M'; }

log() {  # log <datei> <text>
    echo "$(ts) $2" >> "$LOGDIR/$1.log"
    # Log klein halten
    if [ "$(wc -l < "$LOGDIR/$1.log")" -gt 3000 ]; then
        tail -n 2000 "$LOGDIR/$1.log" > "$LOGDIR/$1.log.tmp" && mv "$LOGDIR/$1.log.tmp" "$LOGDIR/$1.log"
    fi
}

# lncli im LND-Container ausfuehren - funktioniert mit StartOS 0.3.5 und 0.4.x
lncli_run() {
    if command -v podman >/dev/null 2>&1 && podman container exists lnd.embassy 2>/dev/null; then
        podman exec lnd.embassy lncli --rpcserver=lnd.embassy:10009 "$@" </dev/null
    else
        start-cli package attach lnd -- lncli --rpcserver=127.0.0.1:10009 "$@" </dev/null
    fi
}

# Verschluesselte Nostr-DM (NIP-17 Gift Wrap) senden
send_dm() {
    local msg sk pk wrap out
    msg="$1"$'\n'"🕒 $(ts)"
    sk="$(cat "$DATA/bot.key")"
    pk="$(cat "$DATA/empfaenger.hex")"

    wrap="$("$NAK" event -k 14 -p "$pk" -c "$msg" --sec "$sk" </dev/null 2>>"$LOGDIR/nostr.log" \
            | "$NAK" gift wrap --sec "$sk" -p "$pk" 2>>"$LOGDIR/nostr.log")"

    if [ -z "$wrap" ]; then
        log nostr "FEHLER: DM konnte nicht erstellt werden. Text war: $1"
        return 1
    fi

    # shellcheck disable=SC2086  (RELAYS absichtlich ohne Anfuehrungszeichen)
    out="$(printf '%s\n' "$wrap" | "$NAK" event $RELAYS 2>&1)"
    log nostr "gesendet: $(echo "$1" | head -n1) | $(echo "$out" | tr '\n' ' ')"
}
