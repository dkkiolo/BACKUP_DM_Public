# LND-Wächter

LND-Wächter prüft deinen LND-Node in festen Abständen und schickt dir eine verschlüsselte Nostr-Direktnachricht (NIP-17), wenn

- ein Kanal offline geht 🔴
- ein Kanal wieder online ist 🟢
- ein Kanal verschwindet (z. B. geschlossen wurde) ⚠️
- LND nicht mehr antwortet 🚨

Solange ein Kanal offline bleibt, kommt in einem einstellbaren Abstand eine Erinnerung ⏰.

## Einrichten

1. Öffne die Aktion **Einstellungen**, trag deine eigene **npub** ein und speichere.
2. Starte die App.
3. Öffne **Test-DM senden**. In deinem Nostr-Client sollte jetzt eine Nachricht ankommen.
4. Öffne **Status anzeigen** und kopiere die **npub des Bots**. Folge ihr in deinem Nostr-Client, damit die Nachrichten nicht in einem Filter landen.

Dein Nostr-Client muss NIP-17-Nachrichten anzeigen können (z. B. Amethyst oder 0xchat). Kommt nichts an, trag in den Einstellungen die DM-Relays ein, die in deinem Client eingestellt sind.

## Aktionen

- **Einstellungen**: npub, Relays, Prüfintervall, wann gemeldet wird, Erinnerungen und Ruhezeit. Nach dem Speichern startet die App neu und übernimmt alles.
- **Status anzeigen**: letzte Prüfung, Kanäle, die offline sind, letzte Meldungen und die npub des Bots.
- **Test-DM senden**: schickt sofort eine Test-Nachricht.

## Ruhezeit

Während eines StartOS-Backups wird LND kurz gestoppt. Damit du dann keinen Fehlalarm bekommst, prüft der Wächter in der Ruhezeit nicht (Standard: 04:00 Uhr für 60 Minuten). Stell sie so ein, dass sie zu deinem Backup passt.

## Datenschutz

Der Wächter liest von LND nur den **read-only**-Zugang. Er kann nichts an deinem Node verändern und kein Geld bewegen. Die Nachrichten sind Ende-zu-Ende verschlüsselt. Die Relays sehen nur, dass eine verschlüsselte Nachricht verschickt wurde.
