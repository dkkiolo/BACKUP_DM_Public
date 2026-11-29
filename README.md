# LND-Wächter für StartOS

Eine eigene StartOS-App, die deine LND-Kanäle überwacht und dir per **Nostr-DM (NIP-17)** Bescheid gibt, wenn etwas nicht passt. Außerdem steuert sie das **tägliche Backup von LND und Ride The Lightning auf einen USB-Stick** am Server, mit Ergebnis per DM.

| Teil | Was es macht | Wo es läuft |
|---|---|---|
| **App „LND-Wächter“** | Kanal-Prüfung (Standard alle 15 Min.), DMs, alle Einstellungen inkl. Backup, Knopf „Backup jetzt starten“ | als App in StartOS |
| **`server-helfer/`** | führt das Backup aus, wenn die App es sagt | einmal auf dem Server installiert (Cron) |

Warum der Helfer? Eine StartOS-App läuft abgeschottet in ihrem eigenen Container und darf kein Server-Backup starten. Der Helfer macht genau das und sonst nichts, eingestellt wird alles in der App.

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

## 2. Tägliches Backup auf den USB-Stick

1. Den Backup-Helfer einmal auf dem Server installieren: Anleitung in [`server-helfer/README.md`](server-helfer/README.md).
2. In der App **Backup-Einstellungen** öffnen: *Tägliches Backup* an, Uhrzeit, **LND** und **Ride The Lightning** anhaken, USB-Stick wählen.
3. Zum Testen **Backup jetzt starten**.

Während des Backups pausiert die Kanal-Prüfung automatisch, du bekommst also keine Fehlalarme.

**Tipp:** Die LND-App von Start9 kann zusätzlich die Kanal-Sicherung (`channel.backup`) laufend auf einen anderen Speicher legen (Google Drive, Dropbox, Nextcloud, SFTP oder E-Mail). Das findest du in LND unter der Aktion **Configure Continuous Backups**.

---

## Für Entwickler

Das Paket folgt dem StartOS-0.4-Format (`@start9labs/start-sdk`).

- `startos/`: Paketdefinition (Manifest, Start, Aktionen, Einstellungs-Dateien)
- `app/`: das Überwachungsprogramm (Node.js, `nostr-tools`)
- `Dockerfile`: Container-Image der App
- `server-helfer/`: Cron-Skript auf dem Host; Austausch mit der App nur über einfache `key=value`-Dateien im App-Volume (`backup-host.conf`, `backupRequest.json` → `host-status.txt`, `backup-result.txt`). Nichts davon wird ausgeführt oder per `source` geladen.
- `.github/workflows/build.yml`: baut `x86_64` und `aarch64` bei jedem Push auf `main`

Der Wächter nutzt LNDs **read-only**-Zugang (`public/readonly`: `readonly.macaroon`) und die REST-Schnittstelle über die interne StartOS-Bridge.
