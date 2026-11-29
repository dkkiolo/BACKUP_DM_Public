#!/bin/bash
# Taegliches StartOS-Backup auf den USB-Stick + Nostr-DM mit dem Ergebnis.
# Cron ruft das Skript jede Minute auf; es startet nur zur BACKUP_ZEIT.
#   --jetzt   Backup sofort starten (zum Testen)

. /usr/local/lib/lnd-wachdienst/lib.sh

HEUTE="$(TZ="$ZEITZONE" date +%F)"
if [ "$1" != "--jetzt" ]; then
    [ "$(TZ="$ZEITZONE" date +%H:%M)" = "$BACKUP_ZEIT" ] || exit 0
    [ "$(cat "$DATA/backup-letzter-tag" 2>/dev/null)" = "$HEUTE" ] && exit 0
fi
echo "$HEUTE" > "$DATA/backup-letzter-tag"

touch "$LOCK"
trap 'rm -f "$LOCK"; touch "$DONE"' EXIT
START=$(date +%s)
log backup "Backup startet (Ziel: $BACKUP_ZIEL_ID, Dienste: ${BACKUP_PAKETE:-alle})"

fehler() {
    log backup "FEHLER: $1"
    send_dm "❌ Backup FEHLGESCHLAGEN
$1"
    exit 1
}

[ -n "$BACKUP_ZIEL_ID" ]        || fehler "BACKUP_ZIEL_ID ist in config.sh nicht gesetzt."
[ -s "$DATA/backup.password" ]  || fehler "Backup-Passwortdatei fehlt."

# USB-Stick angesteckt?
if ! start-cli backup target list 2>&1 | grep -qF -- "$BACKUP_ZIEL_ID"; then
    fehler "USB-Stick ($BACKUP_ZIEL_ID) nicht gefunden. Steckt er noch im Server?"
fi

zaehle() { start-cli notification list 2>/dev/null | grep -oiE "$1" | wc -l; }
VOR_BACKUP=$(zaehle 'backup')
VOR_FEHLER=$(zaehle 'fail|error|fehl')

ARGS=(backup create "$BACKUP_ZIEL_ID" "$(cat "$DATA/backup.password")")
[ -n "$BACKUP_PAKETE" ] && ARGS+=(--package-ids "$BACKUP_PAKETE")

if ! OUT="$(start-cli "${ARGS[@]}" 2>&1)"; then
    fehler "StartOS hat das Backup abgelehnt: $(echo "$OUT" | tail -n 3)"
fi
log backup "start-cli: $(echo "$OUT" | tr '\n' ' ')"

# StartOS meldet das Ergebnis als Benachrichtigung -> darauf warten
ERGEBNIS=""
while [ $(( $(date +%s) - START )) -lt $(( BACKUP_MAX_WARTEN_MIN * 60 )) ]; do
    if [ "$(zaehle 'fail|error|fehl')" -gt "$VOR_FEHLER" ]; then ERGEBNIS="fehler"; break; fi
    if [ "$(zaehle 'backup')" -gt "$VOR_BACKUP" ];         then ERGEBNIS="ok";     break; fi
    sleep 60
done

# Ist LND danach wieder hochgekommen? (max. 15 Minuten warten)
LND_OK=0
for _ in $(seq 1 30); do
    if lncli_run getinfo 2>/dev/null | grep -q '"identity_pubkey"'; then LND_OK=1; break; fi
    sleep 30
done

DAUER=$(( ($(date +%s) - START) / 60 ))
LND_TEXT="⚡ LND laeuft wieder."
[ $LND_OK -eq 1 ] || LND_TEXT="🚨 ACHTUNG: LND laeuft nach dem Backup NICHT wieder - bitte in StartOS pruefen!"

case "$ERGEBNIS" in
    ok)
        log backup "OK ($DAUER min), LND_OK=$LND_OK"
        send_dm "✅ Backup erfolgreich auf USB-Stick (${BACKUP_PAKETE:-alle Dienste}, $DAUER min)
$LND_TEXT" ;;
    fehler)
        log backup "FEHLER laut StartOS-Benachrichtigung, LND_OK=$LND_OK"
        send_dm "❌ Backup FEHLGESCHLAGEN - StartOS meldet einen Fehler.
Details: StartOS > Benachrichtigungen
$LND_TEXT" ;;
    *)
        log backup "Kein Ergebnis nach $BACKUP_MAX_WARTEN_MIN min, LND_OK=$LND_OK"
        send_dm "⚠️ Backup-Ergebnis unklar: nach $BACKUP_MAX_WARTEN_MIN min keine Meldung von StartOS.
Bitte in StartOS > Benachrichtigungen pruefen.
$LND_TEXT" ;;
esac
