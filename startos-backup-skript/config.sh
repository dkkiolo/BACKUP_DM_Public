# =====================================================================
#  StartOS-Backup-Skript (Teil von LND-Waechter) - EINSTELLUNGEN
#  Vor der Installation anpassen. Bei Aenderungen spaeter: install.sh
#  erneut im Persistenz-Modus ausfuehren.
# =====================================================================

# ---------- Nostr ----------------------------------------------------
# Deine EIGENE npub - an diese Adresse gehen die DMs
EMPFAENGER_NPUB="npub1...HIER_DEINE_NPUB"

# Relays, auf die die DM geschickt wird (Leerzeichen-getrennt).
# Tipp: Trag hier auch die DM-Relays ein, die in deinem Nostr-Client
# eingestellt sind (z.B. Amethyst > Einstellungen > Relays > DM-Inbox).
RELAYS="wss://relay.damus.io wss://nos.lol wss://relay.primal.net"

# ---------- Taegliches Backup ----------------------------------------
# Uhrzeit (deutsche Zeit, HH:MM). Waehrend des Backups stoppt StartOS
# die gesicherten Dienste kurz - also am besten nachts.
BACKUP_ZEIT="04:00"

# ID des USB-Sticks - herausfinden mit:  start-cli backup target list
# Sieht z.B. so aus: disk-/dev/sda1
BACKUP_ZIEL_ID=""

# Welche Dienste? Leer = alle Dienste.
# Nur LND (kuerzeste Ausfallzeit):  BACKUP_PAKETE="lnd"
BACKUP_PAKETE=""

# So lange (Minuten) wird hoechstens auf das Backup-Ergebnis gewartet
BACKUP_MAX_WARTEN_MIN=180

# ---------- Sonstiges ------------------------------------------------
ZEITZONE="Europe/Berlin"
