#!/bin/bash
# =====================================================================
#  Installiert das taegliche StartOS-Backup mit Nostr-DM.
#  MUSS im Persistenz-Modus laufen (sudo /usr/lib/startos/scripts/chroot-and-upgrade),
#  sonst ist nach dem naechsten Neustart alles wieder weg.
# =====================================================================
set -e

SRC="$(cd "$(dirname "$0")" && pwd)"
BASE=/usr/local/lib/lnd-wachdienst
DATA=/root/.lnd-wachdienst

[ "$(id -u)" = 0 ] || { echo "Bitte als root ausfuehren (im chroot-and-upgrade-Modus bist du root)."; exit 1; }

echo "==> Dateien kopieren nach $BASE"
mkdir -p "$BASE"
install -d -m 700 "$DATA"
for f in config.sh lib.sh backup.sh nostr-dm.sh; do
    sed 's/\r$//' "$SRC/$f" > "$BASE/$f"      # Windows-Zeilenenden entfernen
done
chmod 700 "$BASE"/*.sh

echo "==> nak (Nostr-Werkzeug) einrichten"
if [ -f "$SRC/nak" ]; then
    cp "$SRC/nak" "$BASE/nak"
elif ! command -v nak >/dev/null 2>&1; then
    curl -sSL https://raw.githubusercontent.com/fiatjaf/nak/master/install.sh | sh
fi
if [ ! -x "$BASE/nak" ]; then
    NAKBIN="$(command -v nak || true)"
    [ -z "$NAKBIN" ] && NAKBIN="$(ls /root/.local/bin/nak /root/go/bin/nak 2>/dev/null | head -n1 || true)"
    [ -n "$NAKBIN" ] || { echo "FEHLER: nak nicht gefunden. Lade die Linux-Datei von github.com/fiatjaf/nak/releases,"; \
                          echo "benenne sie in 'nak' um, leg sie in diesen Ordner und starte install.sh erneut."; exit 1; }
    cp "$NAKBIN" "$BASE/nak"
fi
chmod 755 "$BASE/nak"
"$BASE/nak" --version || true

. "$BASE/config.sh"

echo "==> Schluessel fuer den Bot"
if [ ! -s "$DATA/bot.key" ]; then
    "$BASE/nak" key generate > "$DATA/bot.key"
    chmod 600 "$DATA/bot.key"
    echo "    neuer Bot-Schluessel erzeugt"
fi
BOT_PK="$("$BASE/nak" key public "$(cat "$DATA/bot.key")" | grep -oE '[0-9a-f]{64}' | head -n1)"
BOT_NPUB="$("$BASE/nak" encode npub "$BOT_PK" 2>/dev/null || echo "$BOT_PK")"

echo "==> Empfaenger"
EMPF_HEX="$("$BASE/nak" decode "$EMPFAENGER_NPUB" 2>/dev/null | grep -oE '[0-9a-f]{64}' | head -n1 || true)"
[ -n "$EMPF_HEX" ] || { echo "FEHLER: EMPFAENGER_NPUB in config.sh ist ungueltig."; exit 1; }
echo "$EMPF_HEX" > "$DATA/empfaenger.hex"

echo "==> Backup-Passwort"
if [ ! -s "$DATA/backup.password" ]; then
    read -rsp "    StartOS-Masterpasswort eingeben (wird fuer das verschluesselte Backup gebraucht): " PW
    echo
    printf '%s' "$PW" > "$DATA/backup.password"
    unset PW
    chmod 600 "$DATA/backup.password"
else
    echo "    vorhanden (zum Aendern: rm $DATA/backup.password und install.sh erneut starten)"
fi

echo "==> Cron-Jobs eintragen"
( crontab -l 2>/dev/null | grep -v 'lnd-wachdienst' || true
  echo "* * * * * $BASE/backup.sh >/dev/null 2>&1  # lnd-wachdienst"
) | crontab -
crontab -l | grep lnd-wachdienst

echo
echo "================================================================"
echo " Fertig installiert."
echo " Bot-npub (Absender der DMs - am besten in deinem Client folgen):"
echo "   $BOT_NPUB"
echo
echo " Backup taeglich um $BACKUP_ZEIT auf: ${BACKUP_ZIEL_ID:-(NOCH NICHT GESETZT!)}"
echo " (Die Kanal-Ueberwachung macht die App LND-Waechter.)"
echo
echo " Jetzt 'exit' eingeben -> der Server startet neu."
echo " Danach testen (siehe README.md)."
echo "================================================================"
