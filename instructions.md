# LND-Wächter

LND-Wächter prüft deinen LND-Node in festen Abständen und schickt dir eine verschlüsselte Nostr-Direktnachricht (NIP-17), wenn
- ein Kanal offline geht 🔴 oder wieder online ist 🟢
- ein Kanal verschwindet (z. B. geschlossen wurde) ⚠️
- LND nicht mehr antwortet 🚨

Jede Nachricht beginnt mit dem Zustand von Lightning, z. B. **🟢 Lightning: alles ok – 3/3 Kanäle online**. Kommt keine Nachricht, ist alles in Ordnung. Dazu kommt jeden Tag ein **📋 Statusbericht** zu deiner Wunsch-Uhrzeit.

Außerdem schickt dir die App die **Kanal-Sicherung (`channel.backup`)** als verschlüsselte DM: sofort bei jeder Kanal-Änderung und täglich. So liegt sie automatisch außer Haus.

## Einrichten

1. Öffne die Aktion **Einstellungen**, trag deine eigene **npub** ein und speichere.
2. Starte die App.
3. Öffne **Test-DM senden**. In deinem Nostr-Client sollte jetzt eine Nachricht ankommen.
4. Öffne **Status anzeigen** und kopiere die **npub des Bots**. Folge ihr in deinem Nostr-Client, damit die Nachrichten nicht in einem Filter landen.

Dein Nostr-Client muss NIP-17-Nachrichten anzeigen können (z. B. Amethyst oder 0xchat). Kommt nichts an, trag in den Einstellungen die DM-Relays ein, die in deinem Client eingestellt sind.

## Aktionen

- **Einstellungen**: npub, Relays, Prüfintervall, Benachrichtigungen, Statusbericht, Kanal-Sicherung per DM, Erinnerung an das StartOS-Backup, Ruhezeit.
- **Status anzeigen**: letzte Prüfung, Kanäle, die offline sind, Kanal-Sicherung, letzte Meldungen und die npub des Bots.
- **Test-DM senden**: schickt sofort eine Test-Nachricht.
- **Statusbericht jetzt senden**: schickt sofort den Statusbericht.
- **Kanal-Sicherung jetzt senden**: schickt sofort die aktuelle Kanal-Sicherung.

## Kanal-Sicherung im Ernstfall

Die DM enthält einen Zeichenblock. Er ist mit deinem LND-Wallet verschlüsselt und nur zusammen mit deinen **24 Wörtern** nutzbar. Im Ernstfall kopierst du den Block aus der **neuesten** DM in LND → Aktionen → **Kanäle aus Datei wiederherstellen**. Deine Kanal-Partner schließen dann die Kanäle, und dein Guthaben kommt on-chain zurück.

## StartOS-Backup

Ein komplettes Backup von LND (mit Wallet) machst du in StartOS unter **System → Backups → Backup erstellen**, z. B. auf einen USB-Stick. Eine App kann das nicht selbst starten. Der Tagesbericht erinnert dich daran (Abstand in den Einstellungen).

## Wenn Nachrichten nicht ankommen

Nimmt kein einziges Relay eine Nachricht an (z. B. Internet weg), wird sie zwischengespeichert und jede Minute neu gesendet, bis zu 3 Tage lang. Sie kommt dann mit dem Hinweis „📬 Nachgereicht“. Unter **Status anzeigen** siehst du, ob gerade Nachrichten warten.

## Datenschutz

Der Wächter liest von LND nur den **read-only**-Zugang. Er kann nichts an deinem Node verändern und kein Geld bewegen. Die Nachrichten sind Ende-zu-Ende verschlüsselt. Die Relays sehen nur, dass eine verschlüsselte Nachricht verschickt wurde.
