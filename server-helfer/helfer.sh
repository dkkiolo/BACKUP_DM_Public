#!/bin/bash
# =====================================================================
#  LND-Waechter Backup-Helfer
#  Laeuft jede Minute per Cron direkt auf dem StartOS-Server.
#  - meldet sich bei der App (host-status.txt) und listet die USB-Sticks
#  - kopiert die Kanal-Sicherung (channel.backup), die die App von LND holt,
#    auf den USB-Stick: sofort bei jeder Aenderung, taeglich zur eingestellten
#    Uhrzeit und auf Knopfdruck
#  - schreibt das Ergebnis zurueck (backup-result.txt); die App schickt die DM
#
#  LND wird dabei NICHT gestoppt. Der Helfer braucht kein Passwort.
#  Sicherheit: Dateien aus der App werden NIE ausgefuehrt oder per "source"
#  geladen. Jeder Wert wird streng geprueft, bevor er benutzt wird.
# =====================================================================
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

LOG=/var/log/lnd-waechter-helfer.log
CACHE=/run/lnd-waechter-helfer.volume
MISS=/run/lnd-waechter-helfer.notfound
MNT=/mnt/lnd-waechter-usb
ORDNER=LND-Kanal-Sicherung
MARKER=.lnd-waechter-volume
VERSION=3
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

# ---------- Lebenszeichen + USB-Sticks -------------------------------
PARTS="$(usb_partitionen)"
USB="$(printf '%s\n' "$PARTS" | awk -F'|' 'NF==5 { printf "%s|%s|%s|%s;", $2, $3, $4, $5 }')"
schreibe host-status.txt "lastseen=$(date +%s)
version=$VERSION
usb=$USB"

[ "$ENABLED" = true ] || exit 0

# ---------- Muss kopiert werden? -------------------------------------
JETZT_S=$(date +%s)
HEUTE="$(TZ="$TZNAME" date +%F)"
UHR="$(TZ="$TZNAME" date +%H:%M)"
LETZTER_TAG="$(alt day)"
LETZTE_ANFRAGE="$(alt request)"; [[ "$LETZTE_ANFRAGE" =~ ^[0-9]+$ ]] || LETZTE_ANFRAGE=0
LETZTER_HASH="$(alt hash)"
FEHL_HASH="$(alt failhash)"

HASH=""
[ -s "$SRC" ] && HASH="$(sha256sum "$SRC" | cut -d' ' -f1)"

GRUND=""
if [ "$REQ" != "0" ] && [ "$REQ" != "$LETZTE_ANFRAGE" ] && [ $(( JETZT_S - REQ / 1000 )) -lt 86400 ]; then
    GRUND=manuell
elif [ "$LETZTER_TAG" != "$HEUTE" ] && [[ "$UHR" > "$ZEIT" || "$UHR" == "$ZEIT" ]]; then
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
