# LND-Wächter für StartOS

Eine StartOS-App, die deinen LND-Node überwacht und dir per **verschlüsselter Nostr-DM (NIP-17)** Bescheid gibt. **Alles läuft in der App**, ohne Zusatzprogramme auf dem Server, ohne SSH und ohne Eingriffe ins System.

**Was die App macht:**
- 🔴 / 🟢 **Kanal-Überwachung:** DM, wenn ein Kanal offline geht oder wieder online ist, ein Kanal verschwindet oder LND nicht antwortet. Jede DM beginnt mit dem Zustand von Lightning.
- 📋 **Täglicher Statusbericht** zu deiner Wunsch-Uhrzeit, plus Knopf „Statusbericht jetzt senden“.
- 💾 **Kanal-Sicherung (`channel.backup`) per DM:** sofort bei jeder Kanal-Änderung, täglich und auf Knopfdruck. So liegt sie automatisch außer Haus. Im Notfall den Text in LND → *Kanäle aus Datei wiederherstellen* einfügen.
- 🗄️ **Erinnerung an das StartOS-Backup:** Der Tagesbericht erinnert dich in einstellbarem Abstand an ein komplettes StartOS-Backup (System → Backups). Eine App kann es nicht selbst starten, und StartOS kann es noch nicht planen.
- 📬 **Zustellung garantiert:** Nimmt kein Relay eine DM an, wird sie gespeichert und jede Minute neu gesendet (bis zu 3 Tage).

## Installieren

1. Oben im Repository auf **Actions** → obersten grünen Lauf **„App bauen“** → unten bei **Artifacts** die passende Datei herunterladen:
   - `lnd-waechter_x86_64.s9pk` für Server One / normale PCs (Intel/AMD)
   - `lnd-waechter_aarch64.s9pk` für ARM-Geräte
2. StartOS **im Heimnetz** öffnen (nicht über Tor, sonst bricht der Upload ab) → **Sideload** → Datei wählen.
3. **Einstellungen**: deine **npub** eintragen, speichern, App starten.
4. **Test-DM senden** und **Status anzeigen** → der **npub des Bots** folgen.

Neue Versionen installierst du genauso per Sideload, deine Einstellungen bleiben erhalten.

## Absicherung im Ernstfall

| Was | Wofür |
|---|---|
| **24 Wörter** (Papier, LND → Aktionen → Cold Storage → *Zugangsdaten anzeigen*) | On-Chain-Geld, überall wiederherstellbar |
| **Kanal-Sicherung** (Nostr-DM) | Geld aus den Kanälen zurückholen, auch nach Totalverlust |
| **StartOS-Backup** (USB-Stick, von Hand) | Node komplett zurück auf StartOS |
| **Watchtower** (LND → *Watchtower Client Settings*) | Schutz, falls ein Partner betrügt, während dein Node weg ist |

## Für Entwickler

StartOS-0.4-Paket (`@start9labs/start-sdk`).
- `startos/`: Manifest, Start, Aktionen, Einstellungs-Dateien
- `app/`: Überwachungsprogramm (Node.js, `nostr-tools`)
- `.github/workflows/build.yml`: baut `x86_64` und `aarch64` bei jedem Push

Der Wächter nutzt nur LNDs **read-only**-Zugang (`public/readonly`) über die interne StartOS-Bridge. Die Kanal-Sicherung kommt per REST (`/v1/channels/backup`).
