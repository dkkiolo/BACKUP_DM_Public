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

echo "==> StartOS-Passwort fuer das verschluesselte Backup"
if [ ! -s "$DATA/backup.password" ]; then
    read -rsp "    StartOS-Passwort eingeben: " PW
    echo
    [ -n "$PW" ] || { echo "Kein Passwort eingegeben - Abbruch."; exit 1; }
    printf '%s' "$PW" > "$DATA/backup.password"
    unset PW
    chmod 600 "$DATA/backup.password"
else
    echo "    vorhanden (zum Aendern: rm $DATA/backup.password und install.sh erneut starten)"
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
echo "   1. Backup-Einstellungen oeffnen, 'Taegliches Backup' einschalten"
echo "   2. Status anzeigen -> 'Backup-Helfer: aktiv' sollte erscheinen"
echo "      (kann nach dem Neustart 1-2 Minuten dauern)"
echo "================================================================"
