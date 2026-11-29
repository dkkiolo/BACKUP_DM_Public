#!/bin/bash
# =====================================================================
#  LND-Waechter Backup-Helfer
#  Laeuft jede Minute per Cron direkt auf dem StartOS-Server.
#  - meldet sich bei der App (host-status.txt), listet USB-Sticks und
#    StartOS-Backup-Ziele
#  - startet taeglich (oder auf Knopfdruck) ein StartOS-Backup, z. B. von LND
#    -> startos-backup-result.txt
#  - kopiert die Kanal-Sicherung (channel.backup), die die App von LND holt,
#    auf den USB-Stick: sofort bei jeder Aenderung, taeglich und auf Knopfdruck
#    -> backup-result.txt
#  Die App liest die Ergebnisse und schickt die DMs.
#
#  Das StartOS-Passwort (nur fuer das StartOS-Backup) liegt root-only hier auf
#  dem Server, nie in der App. Die Kanal-Sicherung braucht kein Passwort.
#  Sicherheit: Dateien aus der App werden NIE ausgefuehrt oder per "source"
#  geladen. Jeder Wert wird streng geprueft, bevor er benutzt wird.
# =====================================================================
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

LOG=/var/log/lnd-waechter-helfer.log
CACHE=/run/lnd-waechter-helfer.volume
MISS=/run/lnd-waechter-helfer.notfound
MNT=/mnt/lnd-waechter-usb
PWFILE=/root/.lnd-waechter-helfer/backup.password
ORDNER=LND-Kanal-Sicherung
MARKER=.lnd-waechter-volume
VERSION=4
FS_OK='^(ext4|ext3|ext2|vfat|exfat|ntfs|ntfs3|btrfs|xfs)$'

# Nur eine Instanz gleichzeitig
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
            -not -path "$MNT/*" -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -n1 | cut -d' ' -f2-)"
    if [ -z "$v" ]; then touch "$MISS"; return 1; fi
    rm -f "$MISS"
    v="${v%/*}"
    echo "$v" > "$CACHE"
    log "App-Volume gefunden: $v"
    echo "$v"
}

VOL="$(finde_volume)" || exit 0
SRC="$VOL/kanal-sicherung/channel.backup"
INFO="$VOL/kanal-sicherung/info.txt"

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
sauber() { tr -cd 'A-Za-z0-9 ._-' | cut -c1-40; }
kv() {  # kv <SCHLUESSEL> <lsblk -P Zeile>  - genau dieses Feld (TYPE != FSTYPE)
    printf '%s' "$2" | grep -oE "(^| )$1=\"[^\"]*\"" | head -n1 | sed -E "s/^ ?$1=\"(.*)\"$/\1/"
}

# Alle Partitionen auf USB-Datentraegern, die nicht vom System benutzt werden.
# Ausgabe je Zeile: DEVICE|UUID|LABEL|SIZE|FSTYPE
usb_partitionen() {
    local disk tran line name type fstype uuid label size mnt belegt
    while read -r disk tran; do
        [ "$tran" = usb ] || continue
        # Datentraeger ueberspringen, wenn irgendwas darauf eingehaengt ist
        # (z. B. das StartOS-System auf einer USB-SSD oder ein laufendes Backup)
        belegt=0
        while IFS= read -r line; do
            mnt="$(kv MOUNTPOINT "$line")"
            fstype="$(kv FSTYPE "$line")"
            if [ -n "$mnt" ] && [ "$mnt" != "$MNT" ]; then belegt=1; fi
            case "$fstype" in crypto_LUKS|LVM2_member|linux_raid_member) belegt=1 ;; esac
        done < <(lsblk -Pnpo NAME,FSTYPE,MOUNTPOINT "$disk" 2>/dev/null)
        [ "$belegt" = 0 ] || continue
        while IFS= read -r line; do
            name="$(kv NAME "$line")"
            type="$(kv TYPE "$line")"
            fstype="$(kv FSTYPE "$line")"
            uuid="$(kv UUID "$line")"
            label="$(kv LABEL "$line" | sauber)"
            size="$(kv SIZE "$line" | sauber)"
            [[ "$type" =~ ^(part|disk)$ ]] || continue
            [[ "$fstype" =~ $FS_OK ]] || continue
            [[ "$uuid" =~ ^[A-Za-z0-9-]{1,64}$ ]] || continue
            echo "$name|$uuid|$label|$size|$fstype"
        done < <(lsblk -Pnpo NAME,TYPE,FSTYPE,UUID,LABEL,SIZE "$disk" 2>/dev/null)
    done < <(lsblk -dnpo NAME,TRAN 2>/dev/null)
}

# ---------- Einstellungen aus der App (streng geprueft) --------------
ENABLED="$(wert enabled)";   [[ "$ENABLED" =~ ^(true|false)$ ]] || ENABLED=true
ONCHANGE="$(wert onchange)"; [[ "$ONCHANGE" =~ ^(true|false)$ ]] || ONCHANGE=true
ZEIT="$(wert time)";         [[ "$ZEIT" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || ZEIT=04:00
TZNAME="$(wert timezone)";   [[ "$TZNAME" =~ ^[A-Za-z0-9_+/-]{1,40}$ ]] || TZNAME=Europe/Berlin
ZIEL="$(wert target)";       [[ "$ZIEL" =~ ^(auto|[A-Za-z0-9-]{1,64})$ ]] || ZIEL=auto
KEEP="$(wert keep)";         [[ "$KEEP" =~ ^[0-9]{1,3}$ ]] && [ "$KEEP" -ge 1 ] || KEEP=30
REQ="$(grep -oE '"requestedAt" *: *[0-9]+' "$VOL/scbRequest.json" 2>/dev/null | grep -oE '[0-9]+$' | head -n1)"
[[ "$REQ" =~ ^[0-9]{1,16}$ ]] || REQ=0

S_ENABLED="$(wert sos_enabled)";  [[ "$S_ENABLED" =~ ^(true|false)$ ]] || S_ENABLED=false
S_ZEIT="$(wert sos_time)";        [[ "$S_ZEIT" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || S_ZEIT=03:30
S_PAKETE="$(wert sos_packages)";  [[ "$S_PAKETE" =~ ^[a-z0-9,-]{0,300}$ ]] || S_PAKETE=lnd
S_ZIEL="$(wert sos_target)";      [[ "$S_ZIEL" =~ ^(auto|(disk|cifs)-[A-Za-z0-9/_.:-]{1,100})$ ]] || S_ZIEL=auto
S_MAXW="$(wert sos_maxwait)";     [[ "$S_MAXW" =~ ^[0-9]{1,4}$ ]] || S_MAXW=120
S_REQ="$(grep -oE '"requestedAt" *: *[0-9]+' "$VOL/sosRequest.json" 2>/dev/null | grep -oE '[0-9]+$' | head -n1)"
[[ "$S_REQ" =~ ^[0-9]{1,16}$ ]] || S_REQ=0

# ---------- Lebenszeichen + USB-Sticks -------------------------------
PARTS="$(usb_partitionen)"
USB="$(printf '%s\n' "$PARTS" | awk -F'|' 'NF==5 { printf "%s|%s|%s|%s;", $2, $3, $4, $5 }')"
ZIELE="$(sed -n 's/^targets=//p' "$VOL/host-status.txt" 2>/dev/null | head -n1)"
ZIELE_ZEIT="$(sed -n 's/^targets_at=//p' "$VOL/host-status.txt" 2>/dev/null | head -n1)"
[[ "$ZIELE_ZEIT" =~ ^[0-9]+$ ]] || ZIELE_ZEIT=0
if [ $(( $(date +%s) - ZIELE_ZEIT )) -ge 600 ]; then
    ZIELE="$(start-cli backup target list 2>/dev/null | grep -oE '(disk|cifs)-[^[:space:]",]+' | sort -u | tr '\n' ' ')"
    ZIELE_ZEIT=$(date +%s)
fi
PW_DA=no; [ -s "$PWFILE" ] && PW_DA=yes
lebenszeichen() {
    schreibe host-status.txt "lastseen=$(date +%s)
version=$VERSION
usb=$USB
targets=$ZIELE
targets_at=$ZIELE_ZEIT
password=$PW_DA"
}
lebenszeichen

JETZT_S=$(date +%s)
HEUTE="$(TZ="$TZNAME" date +%F)"
UHR="$(TZ="$TZNAME" date +%H:%M)"
minuten_seit() {  # minuten_seit <HH:MM>  - wie lange die Uhrzeit heute her ist
    local h m
    h=$((10#${1%:*})); m=$((10#${1#*:}))
    echo $(( (10#${UHR%:*} * 60 + 10#${UHR#*:}) - (h * 60 + m) ))
}
ist_zeit() { [ "$1" != "$HEUTE" ] && [[ "$UHR" > "$2" || "$UHR" == "$2" ]]; }  # ist_zeit <letzter_tag> <HH:MM>

# =====================================================================
#  Teil 1: StartOS-Backup (taeglich / auf Knopfdruck)
# =====================================================================
startos_backup() {
    local LETZTER_TAG LETZTE_ANFRAGE GRUND ID TAG ANFRAGE ZIEL_ID LISTE OUT ZUSTAND VOR_BACKUP VOR_FEHLER
    salt() { sed -n "s/^$1=//p" "$VOL/startos-backup-result.txt" 2>/dev/null | head -n1 | tr -d '\r'; }
    LETZTER_TAG="$(salt day)"
    LETZTE_ANFRAGE="$(salt request)"; [[ "$LETZTE_ANFRAGE" =~ ^[0-9]+$ ]] || LETZTE_ANFRAGE=0

    GRUND=""
    if [ "$S_REQ" != "0" ] && [ "$S_REQ" != "$LETZTE_ANFRAGE" ] && [ $(( JETZT_S - S_REQ / 1000 )) -lt 86400 ]; then
        GRUND=manuell
    elif [ "$S_ENABLED" = true ] && ist_zeit "$LETZTER_TAG" "$S_ZEIT" && [ "$(minuten_seit "$S_ZEIT")" -lt 180 ]; then
        # nachgeholt nur in den 3 Stunden danach, damit LND nicht tagsueber stoppt
        GRUND=zeitplan
    fi
    [ -n "$GRUND" ] || return 1

    ID=$(date +%s)
    TAG="$LETZTER_TAG";        [ "$GRUND" = zeitplan ] && TAG="$HEUTE"
    ANFRAGE="$LETZTE_ANFRAGE"; [ "$GRUND" = manuell ] && ANFRAGE="$S_REQ"
    ZIEL_ID=""

    sergebnis() {  # sergebnis <running|ok|error|unclear> <nachricht>
        local fertig=""
        [ "$1" != running ] && fertig="$(date +%s)"
        schreibe startos-backup-result.txt "id=$ID
state=$1
reason=$GRUND
request=$ANFRAGE
day=$TAG
packages=$S_PAKETE
target=$ZIEL_ID
minutes=$(( ($(date +%s) - ID) / 60 ))
finished=$fertig
message=$(printf '%s' "$2" | einzeilig)"
        log "[StartOS-Backup $1] ($GRUND) $2"
    }

    log "StartOS-Backup startet ($GRUND) - Dienste: ${S_PAKETE:-alle}, Ziel: $S_ZIEL"
    sergebnis running "StartOS-Backup laeuft"

    if [ ! -s "$PWFILE" ]; then
        sergebnis error "Das StartOS-Passwort ist auf dem Server nicht hinterlegt. Bitte den Helfer neu installieren (siehe Anleitung)."
        return 0
    fi

    LISTE="$(start-cli backup target list 2>&1)"
    if [ "$S_ZIEL" = auto ]; then
        ZIEL_ID="$(printf '%s\n' "$LISTE" | grep -oE 'disk-[^[:space:]",]+' | head -n1)"
    else
        ZIEL_ID="$S_ZIEL"
        printf '%s\n' "$LISTE" | grep -qF -- "$ZIEL_ID" || ZIEL_ID=""
    fi
    if [ -z "$ZIEL_ID" ]; then
        sergebnis error "Kein Backup-Ziel gefunden. Steckt der USB-Stick im Server?"
        return 0
    fi

    zaehle() { start-cli notification list 2>/dev/null | grep -oiE "$1" | wc -l; }
    VOR_BACKUP=$(zaehle 'backup')
    VOR_FEHLER=$(zaehle 'fail|error|fehl')

    local ARGS=(backup create "$ZIEL_ID" "$(cat "$PWFILE")")
    [ -n "$S_PAKETE" ] && ARGS+=(--package-ids "$S_PAKETE")
    if ! OUT="$(start-cli "${ARGS[@]}" 2>&1)"; then
        sergebnis error "StartOS hat das Backup abgelehnt: $(printf '%s' "$OUT" | tail -n 3)"
        return 0
    fi
    log "start-cli: $(printf '%s' "$OUT" | einzeilig)"

    # StartOS meldet das Ergebnis als Benachrichtigung - darauf warten
    ZUSTAND=""
    while [ $(( $(date +%s) - ID )) -lt $(( S_MAXW * 60 )) ]; do
        sleep 60
        lebenszeichen
        if [ "$(zaehle 'fail|error|fehl')" -gt "$VOR_FEHLER" ]; then ZUSTAND=error; break; fi
        if [ "$(zaehle 'backup')" -gt "$VOR_BACKUP" ];         then ZUSTAND=ok;    break; fi
    done
    case "$ZUSTAND" in
        ok)    sergebnis ok "StartOS-Backup auf $ZIEL_ID abgeschlossen" ;;
        error) sergebnis error "StartOS meldet einen Fehler - Details unter StartOS > Benachrichtigungen" ;;
        *)     sergebnis unclear "Nach $S_MAXW Minuten keine Meldung von StartOS - bitte unter StartOS > Benachrichtigungen nachsehen" ;;
    esac
    lebenszeichen
    return 0
}

# Ein StartOS-Backup hat Vorrang; danach ist dieser Lauf fertig
if startos_backup; then exit 0; fi

# =====================================================================
#  Teil 2: Kanal-Sicherung (channel.backup) auf den USB-Stick
# =====================================================================
[ "$ENABLED" = true ] || exit 0

# ---------- Muss kopiert werden? -------------------------------------
LETZTER_TAG="$(alt day)"
LETZTE_ANFRAGE="$(alt request)"; [[ "$LETZTE_ANFRAGE" =~ ^[0-9]+$ ]] || LETZTE_ANFRAGE=0
LETZTER_HASH="$(alt hash)"
FEHL_HASH="$(alt failhash)"

HASH=""
[ -s "$SRC" ] && HASH="$(sha256sum "$SRC" | cut -d' ' -f1)"

GRUND=""
if [ "$REQ" != "0" ] && [ "$REQ" != "$LETZTE_ANFRAGE" ] && [ $(( JETZT_S - REQ / 1000 )) -lt 86400 ]; then
    GRUND=manuell
elif ist_zeit "$LETZTER_TAG" "$ZEIT"; then
    # taeglich - auch nachgeholt, falls der Server zur Uhrzeit aus war
    GRUND=zeitplan
elif [ "$ONCHANGE" = true ] && [ -n "$HASH" ] && [ "$HASH" != "$LETZTER_HASH" ] && [ "$HASH" != "$FEHL_HASH" ]; then
    GRUND=aenderung
fi
[ -n "$GRUND" ] || exit 0

# ---------- Kopieren -------------------------------------------------
ID=$(date +%s)
TAG="$LETZTER_TAG";       [ "$GRUND" = zeitplan ] && TAG="$HEUTE"
ANFRAGE="$LETZTE_ANFRAGE"; [ "$GRUND" = manuell ] && ANFRAGE="$REQ"
KANAELE="$(sed -n 's/^channels=//p' "$INFO" 2>/dev/null | head -n1)"; [[ "$KANAELE" =~ ^[0-9]{1,5}$ ]] || KANAELE=""
DATEI=""
EINGEHAENGT=0

ergebnis() {  # ergebnis <ok|error> <nachricht>
    local h="$LETZTER_HASH" fh="$FEHL_HASH"
    if [ "$1" = ok ]; then h="$HASH"; fh=""; else fh="$HASH"; fi
    schreibe backup-result.txt "id=$ID
state=$1
reason=$GRUND
request=$ANFRAGE
day=$TAG
hash=$h
failhash=$fh
channels=$KANAELE
file=$DATEI
message=$(printf '%s' "$2" | einzeilig)"
    log "[$1] ($GRUND) $2"
}
aushaengen() {
    if [ "$EINGEHAENGT" = 1 ]; then
        sync
        umount "$MNT" 2>/dev/null || umount -l "$MNT" 2>/dev/null
        EINGEHAENGT=0
    fi
}
fehler() { aushaengen; ergebnis error "$1"; exit 1; }
trap aushaengen EXIT

[ -n "$HASH" ] || fehler "Noch keine Kanal-Sicherung von LND vorhanden. Laeuft LND, und ist die App gestartet?"

# USB-Partition waehlen
if [ "$ZIEL" = auto ]; then
    WAHL="$(printf '%s\n' "$PARTS" | grep -m1 '|')"
else
    WAHL="$(printf '%s\n' "$PARTS" | awk -F'|' -v u="$ZIEL" '$2 == u' | head -n1)"
fi
if [ -z "$WAHL" ]; then
    if [ "$ZIEL" = auto ]; then
        fehler "Kein freier USB-Stick gefunden. Steckt er im Server? (Unterstuetzt: ext4, FAT32, exFAT, NTFS)"
    else
        fehler "Der ausgewaehlte USB-Stick ($ZIEL) wurde nicht gefunden. Steckt er im Server?"
    fi
fi
GERAET="$(printf '%s' "$WAHL" | cut -d'|' -f1)"
FSTYPE="$(printf '%s' "$WAHL" | cut -d'|' -f5)"
NAME="$(printf '%s' "$WAHL" | cut -d'|' -f3)"; [ -n "$NAME" ] || NAME="$GERAET"

# Einhaengen
mkdir -p "$MNT"
if mountpoint -q "$MNT"; then umount "$MNT" 2>/dev/null || umount -l "$MNT" 2>/dev/null; fi
if ! mount -o noatime "$GERAET" "$MNT" 2>/dev/null; then
    if [ "$FSTYPE" = ntfs ] && mount -t ntfs3 -o noatime "$GERAET" "$MNT" 2>/dev/null; then :; else
        fehler "USB-Stick $NAME konnte nicht eingehaengt werden ($FSTYPE)."
    fi
fi
EINGEHAENGT=1

# Kopieren und pruefen
STEMPEL="$(TZ="$TZNAME" date +%Y-%m-%d_%H%M)"
mkdir -p "$MNT/$ORDNER" || fehler "Ordner auf dem USB-Stick konnte nicht angelegt werden (schreibgeschuetzt oder voll?)."
cp "$SRC" "$MNT/$ORDNER/.neu.tmp" 2>/dev/null || fehler "Kopieren auf den USB-Stick fehlgeschlagen (voll oder defekt?)."
sync
if [ "$(sha256sum "$MNT/$ORDNER/.neu.tmp" | cut -d' ' -f1)" != "$HASH" ]; then
    rm -f "$MNT/$ORDNER/.neu.tmp"
    fehler "Die Kopie auf dem USB-Stick ist fehlerhaft (Pruefsumme stimmt nicht). Stick defekt?"
fi
cp -f "$MNT/$ORDNER/.neu.tmp" "$MNT/$ORDNER/channel-$STEMPEL.backup"
mv -f "$MNT/$ORDNER/.neu.tmp" "$MNT/$ORDNER/channel.backup"

# Alte datierte Kopien aufraeumen
ls -1 "$MNT/$ORDNER"/channel-*.backup 2>/dev/null | sort -r | tail -n +$(( KEEP + 1 )) | while IFS= read -r f; do rm -f "$f"; done

if [ ! -f "$MNT/$ORDNER/LIESMICH.txt" ]; then
    cat > "$MNT/$ORDNER/LIESMICH.txt" <<'TXT'
LND Kanal-Sicherung (Static Channel Backup), erstellt von LND-Waechter
=====================================================================
channel.backup                    = die neueste Sicherung
channel-JJJJ-MM-TT_HHMM.backup    = aeltere Staende

Die Datei ist mit deinem LND-Wallet-Schluessel verschluesselt und nur
zusammen mit deinen 24 Woertern (Seed) nutzbar.

Wiederherstellung auf StartOS: zuerst das letzte StartOS-Backup
wiederherstellen (es enthaelt LND samt Seed). Danach in LND die Aktion
"Kanaele aus Datei wiederherstellen" mit der NEUESTEN channel.backup von
hier ausfuehren - so kommen auch Kanaele zurueck, die nach dem
StartOS-Backup geoeffnet wurden. Deren Partner schliessen sie dann, das
Guthaben kommt on-chain zurueck.
TXT
fi
sync
DATEI="$ORDNER/channel-$STEMPEL.backup"
aushaengen
ergebnis ok "Auf USB-Stick $NAME gespeichert"
