#!/bin/bash
# =====================================================================
#  Installiert den Backup-Helfer fuer LND-Waechter auf StartOS.
#  MUSS im Persistenz-Modus laufen:
#     sudo /usr/lib/startos/scripts/chroot-and-upgrade
#  sonst ist nach dem naechsten Neustart alles wieder weg.
# =====================================================================
set -e

SRC="$(cd "$(dirname "$0")" && pwd)"
BASE=/usr/local/lib/lnd-waechter-helfer
DATA=/root/.lnd-waechter-helfer

[ "$(id -u)" = 0 ] || { echo "Bitte als root ausfuehren (im chroot-and-upgrade-Modus bist du root)."; exit 1; }
command -v flock >/dev/null || { echo "FEHLER: 'flock' fehlt auf diesem System."; exit 1; }

echo "==> Helfer kopieren nach $BASE"
mkdir -p "$BASE"
install -d -m 700 "$DATA"
sed 's/\r$//' "$SRC/helfer.sh" > "$BASE/helfer.sh"   # Windows-Zeilenenden entfernen
chmod 700 "$BASE/helfer.sh"

for cmd in lsblk mount umount mountpoint sha256sum; do
    command -v "$cmd" >/dev/null || { echo "FEHLER: '$cmd' fehlt auf diesem System."; exit 1; }
done

echo "==> StartOS-Passwort (nur fuer das taegliche StartOS-Backup)"
if [ -s "$DATA/backup.password" ] && [ "${1:-}" != "--neues-passwort" ]; then
    echo "    vorhanden (zum Aendern: install.sh --neues-passwort)"
else
    PW=""
    if [ -t 0 ]; then
        read -rsp "    StartOS-Passwort eingeben (leer lassen = kein StartOS-Backup): " PW
        echo
    else
        IFS= read -r PW || true   # nicht interaktiv: aus der Standardeingabe
    fi
    if [ -n "$PW" ]; then
        printf '%s' "$PW" > "$DATA/backup.password"
        chmod 600 "$DATA/backup.password"
        echo "    gespeichert"
    else
        echo "    kein Passwort - nur die Kanal-Sicherung ist moeglich"
    fi
    unset PW
fi

echo "==> Cron-Job eintragen (jede Minute)"
( crontab -l 2>/dev/null | grep -v -e 'lnd-waechter-helfer' -e 'lnd-wachdienst' || true
  echo "* * * * * $BASE/helfer.sh >/dev/null 2>&1  # lnd-waechter-helfer"
) | crontab -
crontab -l | grep lnd-waechter-helfer

# Reste der alten Skript-Version entfernen
rm -rf /usr/local/lib/lnd-wachdienst /root/.lnd-wachdienst 2>/dev/null || true

echo
echo "================================================================"
echo " Backup-Helfer installiert."
echo " Jetzt 'exit' eingeben -> der Server startet neu."
echo
echo " Danach in der App LND-Waechter:"
echo "   1. Status anzeigen -> 'Backup-Helfer: aktiv' und dein USB-Stick"
echo "      sollten erscheinen (kann nach dem Neustart 1-2 Minuten dauern)"
echo "   2. 'Kanal-Sicherung jetzt speichern' zum Testen"
echo "================================================================"
