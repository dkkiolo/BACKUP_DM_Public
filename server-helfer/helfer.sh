#!/bin/bash
# =====================================================================
#  LND-Waechter Backup-Helfer
#  Laeuft jede Minute per Cron direkt auf dem StartOS-Server.
#  - meldet sich bei der App (host-status.txt) und listet die Backup-Ziele
#  - liest die Backup-Einstellungen aus der App (backup-host.conf)
#  - startet zur eingestellten Uhrzeit oder auf Knopfdruck ein StartOS-Backup
#  - schreibt das Ergebnis zurueck (backup-result.txt); die App schickt die DM
#
#  Sicherheit: Dateien aus der App werden NIE ausgefuehrt oder per "source"
#  geladen. Jeder Wert wird streng geprueft, bevor er benutzt wird.
#  Das StartOS-Passwort liegt nur hier auf dem Server (root-only), nie in der App.
# =====================================================================
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

DATA=/root/.lnd-waechter-helfer
PWFILE="$DATA/backup.password"
LOG=/var/log/lnd-waechter-helfer.log
CACHE=/run/lnd-waechter-helfer.volume
MISS=/run/lnd-waechter-helfer.notfound
MARKER=.lnd-waechter-volume
VERSION=2

# Nur eine Instanz gleichzeitig (ein Backup kann Stunden dauern)
exec 9>/run/lnd-waechter-helfer.lock
flock -n 9 || exit 0

log() {
    echo "$(date '+%F %T') $*" >> "$LOG"
    if [ "$(wc -l < "$LOG")" -gt 3000 ]; then
        tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
    fi
}

# ---------- Volume der App finden ------------------------------------
finde_volume() {
    local v
    v="$(cat "$CACHE" 2>/dev/null)"
    if [ -n "$v" ] && [ -f "$v/$MARKER" ]; then echo "$v"; return 0; fi
    # nach einem Fehlschlag nur alle 10 Minuten neu suchen
    if [ -f "$MISS" ] && [ $(( $(date +%s) - $(stat -c %Y "$MISS") )) -lt 600 ]; then return 1; fi
    v="$(find /media/startos /embassy-data /var/lib/startos -maxdepth 12 -type f -name "$MARKER" \
            -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -n1 | cut -d' ' -f2-)"
    if [ -z "$v" ]; then touch "$MISS"; return 1; fi
    rm -f "$MISS"
    v="${v%/*}"
    echo "$v" > "$CACHE"
    log "App-Volume gefunden: $v"
    echo "$v"
}

VOL="$(finde_volume)" || exit 0

# ---------- Hilfsfunktionen ------------------------------------------
wert() {  # wert <schluessel>  - aus backup-host.conf, ohne Ausfuehrung
    sed -n "s/^$1=//p" "$VOL/backup-host.conf" 2>/dev/null | head -n1 | tr -d '\r'
}
alt() {   # alt <schluessel>   - aus dem letzten Ergebnis
    sed -n "s/^$1=//p" "$VOL/backup-result.txt" 2>/dev/null | head -n1 | tr -d '\r'
}
schreibe() {  # schreibe <datei> <inhalt>  - atomar, fuer die App lesbar
    printf '%s\n' "$2" > "$VOL/.$1.tmp" && chmod 644 "$VOL/.$1.tmp" && mv -f "$VOL/.$1.tmp" "$VOL/$1"
}
einzeilig() { tr '\r\n\t' '   ' | tr -s ' ' | cut -c1-300; }

ziele_auflisten() {
    start-cli backup target list 2>/dev/null | grep -oE '(disk|cifs)-[^[:space:]",]+' | sort -u | tr '\n' ' '
}

# ---------- Einstellungen aus der App (streng geprueft) --------------
ENABLED="$(wert enabled)"; [[ "$ENABLED" =~ ^(true|false)$ ]] || ENABLED=false
ZEIT="$(wert time)";       [[ "$ZEIT" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || ZEIT=04:00
TZNAME="$(wert timezone)"; [[ "$TZNAME" =~ ^[A-Za-z0-9_+/-]{1,40}$ ]] || TZNAME=Europe/Berlin
PAKETE="$(wert packages)"; [[ "$PAKETE" =~ ^[a-z0-9,-]{0,300}$ ]] || PAKETE=lnd
ZIEL="$(wert target)";     [[ "$ZIEL" =~ ^(auto|(disk|cifs)-[A-Za-z0-9/_.:-]{1,100})$ ]] || ZIEL=auto
MAXW="$(wert maxwait)";    [[ "$MAXW" =~ ^[0-9]{1,4}$ ]] || MAXW=180
REQ="$(grep -oE '"requestedAt" *: *[0-9]+' "$VOL/backupRequest.json" 2>/dev/null | grep -oE '[0-9]+$' | head -n1)"
[[ "$REQ" =~ ^[0-9]{1,16}$ ]] || REQ=0

# ---------- Lebenszeichen + Backup-Ziele -----------------------------
JETZT_S=$(date +%s)
ZIELE="$(sed -n 's/^targets=//p' "$VOL/host-status.txt" 2>/dev/null | head -n1)"
ZIELE_ZEIT="$(sed -n 's/^targets_at=//p' "$VOL/host-status.txt" 2>/dev/null | head -n1)"
[[ "$ZIELE_ZEIT" =~ ^[0-9]+$ ]] || ZIELE_ZEIT=0
if [ $(( JETZT_S - ZIELE_ZEIT )) -ge 600 ]; then
    ZIELE="$(ziele_auflisten)"
    ZIELE_ZEIT=$JETZT_S
fi
lebenszeichen() {
    schreibe host-status.txt "lastseen=$(date +%s)
version=$VERSION
targets=$ZIELE
targets_at=$ZIELE_ZEIT"
}
lebenszeichen

# ---------- Muss ein Backup laufen? ----------------------------------
HEUTE="$(TZ="$TZNAME" date +%F)"
UHR="$(TZ="$TZNAME" date +%H:%M)"
LETZTER_TAG="$(alt day)"
LETZTE_ANFRAGE="$(alt request)"; [[ "$LETZTE_ANFRAGE" =~ ^[0-9]+$ ]] || LETZTE_ANFRAGE=0

GRUND=""
# Anfrage per Knopf "Backup jetzt starten" (nur wenn juenger als 1 Tag)
if [ "$REQ" != "0" ] && [ "$REQ" != "$LETZTE_ANFRAGE" ] && [ $(( JETZT_S - REQ / 1000 )) -lt 86400 ]; then
    GRUND=manuell
elif [ "$ENABLED" = true ] && [ "$UHR" = "$ZEIT" ] && [ "$LETZTER_TAG" != "$HEUTE" ]; then
    GRUND=zeitplan
fi
[ -n "$GRUND" ] || exit 0

# ---------- Backup ---------------------------------------------------
ID=$(date +%s)
TAG="$LETZTER_TAG"; [ "$GRUND" = zeitplan ] && TAG="$HEUTE"
ANFRAGE="$LETZTE_ANFRAGE"; [ "$GRUND" = manuell ] && ANFRAGE="$REQ"
ZIEL_ID=""

ergebnis() {  # ergebnis <state> <nachricht>
    local fertig=""
    [ "$1" != running ] && fertig="$(date +%s)"
    schreibe backup-result.txt "id=$ID
state=$1
request=$ANFRAGE
day=$TAG
packages=$PAKETE
target=$ZIEL_ID
minutes=$(( ($(date +%s) - ID) / 60 ))
finished=$fertig
message=$(printf '%s' "$2" | einzeilig)"
    log "[$1] $2"
}
fehler() { ergebnis error "$1"; exit 1; }

log "Backup startet ($GRUND) - Dienste: ${PAKETE:-alle}, Ziel: $ZIEL"
ergebnis running "Backup laeuft"

[ -s "$PWFILE" ] || fehler "Backup-Passwort fehlt auf dem Server. Bitte install.sh erneut ausfuehren."

LISTE="$(start-cli backup target list 2>&1)"
if [ "$ZIEL" = auto ]; then
    ZIEL_ID="$(printf '%s\n' "$LISTE" | grep -oE 'disk-[^[:space:]",]+' | head -n1)"
    [ -n "$ZIEL_ID" ] || fehler "Kein USB-Datentraeger gefunden. Steckt der USB-Stick im Server?"
else
    ZIEL_ID="$ZIEL"
    printf '%s\n' "$LISTE" | grep -qF -- "$ZIEL_ID" || fehler "Backup-Ziel $ZIEL_ID nicht gefunden. Steckt der USB-Stick im Server?"
fi

zaehle() { start-cli notification list 2>/dev/null | grep -oiE "$1" | wc -l; }
VOR_BACKUP=$(zaehle 'backup')
VOR_FEHLER=$(zaehle 'fail|error|fehl')

ARGS=(backup create "$ZIEL_ID" "$(cat "$PWFILE")")
[ -n "$PAKETE" ] && ARGS+=(--package-ids "$PAKETE")

if ! OUT="$(start-cli "${ARGS[@]}" 2>&1)"; then
    fehler "StartOS hat das Backup abgelehnt: $(printf '%s' "$OUT" | tail -n 3)"
fi
log "start-cli: $(printf '%s' "$OUT" | einzeilig)"

# StartOS meldet das Ergebnis als Benachrichtigung - darauf warten
ZUSTAND=""
while [ $(( $(date +%s) - ID )) -lt $(( MAXW * 60 )) ]; do
    sleep 60
    lebenszeichen
    if [ "$(zaehle 'fail|error|fehl')" -gt "$VOR_FEHLER" ]; then ZUSTAND=error; break; fi
    if [ "$(zaehle 'backup')" -gt "$VOR_BACKUP" ];         then ZUSTAND=ok;    break; fi
done

case "$ZUSTAND" in
    ok)    ergebnis ok "Backup auf $ZIEL_ID abgeschlossen" ;;
    error) ergebnis error "StartOS meldet einen Fehler - Details unter StartOS > Benachrichtigungen" ;;
    *)     ergebnis unclear "Nach $MAXW Minuten keine Meldung von StartOS - bitte unter StartOS > Benachrichtigungen nachsehen" ;;
esac
lebenszeichen
