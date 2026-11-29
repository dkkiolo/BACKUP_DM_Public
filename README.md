# LND-Wächter für StartOS

Eine eigene StartOS-App, die deine LND-Kanäle überwacht und dir per **Nostr-DM** Bescheid gibt, wenn etwas nicht passt. Dazu gibt es ein Skript für das **tägliche StartOS-Backup auf einen USB-Stick** mit Rückmeldung per Nostr-DM.

| Teil | Was es macht | Wo es läuft |
|---|---|---|
| **App „LND-Wächter“** | prüft die Kanäle (Standard: alle 15 Min.), DM bei offline / wieder online / Kanal weg / LND antwortet nicht, Einstellungen direkt in StartOS | als App in StartOS |
| **`startos-backup-skript/`** | tägliches StartOS-Backup auf den USB-Stick + DM mit dem Ergebnis | direkt auf dem Server (Cron) |

Warum zwei Teile? Eine StartOS-App läuft abgeschottet in ihrem eigenen Container und darf kein Server-Backup starten. Das kann nur das System selbst.

---

## 1. App installieren

### Datei herunterladen
1. Oben im Repository auf **Actions** klicken.
2. Den obersten grünen Lauf **„App bauen“** öffnen.
3. Unten bei **Artifacts** die passende Datei herunterladen:
   - `lnd-waechter_x86_64.s9pk` für Server One / normale PCs (Intel/AMD)
   - `lnd-waechter_aarch64.s9pk` für Raspberry Pi
   - Welche du brauchst, steht in StartOS unter **System → Über diesen Server**.

### In StartOS installieren
1. StartOS im Browser öffnen.
2. Oben auf **Sideload** klicken.
3. Die `.s9pk`-Datei auswählen und installieren.

### Einrichten
1. In der App **LND-Wächter** die Aktion **Einstellungen** öffnen, deine **npub** eintragen und speichern.
2. Die App **starten**.
3. **Test-DM senden** ausführen. Die Nachricht sollte in deinem Nostr-Client ankommen.
4. **Status anzeigen** öffnen und der **npub des Bots** folgen.

### Neue Version
Bei jeder Änderung am Code baut GitHub automatisch eine neue Datei. Die installierst du genauso per Sideload, deine Einstellungen bleiben erhalten.

---

## 2. Tägliches Backup auf den USB-Stick (optional)

Die Anleitung steht in [`startos-backup-skript/README.md`](startos-backup-skript/README.md).

**Wichtig:** Stell die **Ruhezeit** der App (Aktion *Einstellungen*) auf dieselbe Uhrzeit wie das Backup. Standard bei beiden ist 04:00 Uhr. Dann gibt es keinen Fehlalarm, während StartOS LND für das Backup kurz stoppt. Dauert dein Backup länger als 60 Minuten, mach die Ruhezeit länger oder sichere nur LND (`BACKUP_PAKETE="lnd"`).

**Tipp:** Die LND-App von Start9 kann zusätzlich die Kanal-Sicherung (`channel.backup`) laufend auf einen anderen Speicher legen (Google Drive, Dropbox, Nextcloud, SFTP oder E-Mail). Das findest du in LND unter der Aktion **Configure Continuous Backups**.

---

## Für Entwickler

Das Paket folgt dem StartOS-0.4-Format (`@start9labs/start-sdk`).

- `startos/`: Paketdefinition (Manifest, Start, Aktionen, Einstellungs-Dateien)
- `app/`: das Überwachungsprogramm (Node.js, `nostr-tools`)
- `Dockerfile`: Container-Image der App
- `.github/workflows/build.yml`: baut `x86_64` und `aarch64` bei jedem Push auf `main`

Der Wächter nutzt LNDs **read-only**-Zugang (`public/readonly`: `readonly.macaroon`) und die REST-Schnittstelle über die interne StartOS-Bridge.
