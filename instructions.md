# LND-Wächter

LND-Wächter prüft deinen LND-Node in festen Abständen und schickt dir eine verschlüsselte Nostr-Direktnachricht (NIP-17), wenn

- ein Kanal offline geht 🔴
- ein Kanal wieder online ist 🟢
- ein Kanal verschwindet (z. B. geschlossen wurde) ⚠️
- LND nicht mehr antwortet 🚨

Solange ein Kanal offline bleibt, kommt in einem einstellbaren Abstand eine Erinnerung ⏰.

Außerdem legt die App die **Kanal-Sicherung von LND (`channel.backup`)** automatisch auf den USB-Stick am Server: sofort bei jeder Kanal-Änderung und einmal täglich. LND läuft dabei weiter.

Jede Nachricht beginnt mit dem Zustand von Lightning, z. B. **🟢 Lightning: alles ok – 3/3 Kanäle online** oder **🔴 Lightning: 1 von 3 Kanälen offline**. Kommt keine Nachricht, ist alles in Ordnung. Zusätzlich bekommst du jeden Tag zu deiner Wunsch-Uhrzeit einen **📋 Statusbericht** (Standard 09:00 Uhr, einstellbar unter **Einstellungen**).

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
- **Statusbericht jetzt senden**: schickt sofort den Statusbericht.
- **StartOS-Backup (täglich)**: vollständiges StartOS-Backup (z. B. LND mit Wallet und Kanälen) zur eingestellten Uhrzeit.
- **StartOS-Backup jetzt starten**: startet es sofort.
- **Kanal-Sicherung (USB)**: an/aus, sofort bei Änderung, tägliche Uhrzeit, welcher USB-Stick, wie viele alte Kopien.
- **Kanal-Sicherung jetzt speichern**: kopiert sofort auf den Stick.

## Kanal-Sicherung auf USB

Eine App kommt nicht an USB-Sticks. Dafür installierst du **einmal** den kleinen **Backup-Helfer** auf dem Server (Anleitung im Repository im Ordner `server-helfer`). Danach stellst du alles hier in der App ein. Unter **Status anzeigen** siehst du, ob der Helfer aktiv ist und welche USB-Sticks er gefunden hat.

Auf dem Stick liegt im Ordner `LND-Kanal-Sicherung` immer die neueste `channel.backup` plus ältere Stände. Zusammen mit deinen 24 Wörtern kannst du damit dein Guthaben wiederherstellen.

## Wenn Nachrichten nicht ankommen

Nimmt kein einziges Relay eine Nachricht an (z. B. Internet weg), wird sie zwischengespeichert und jede Minute neu gesendet, bis zu 3 Tage lang. Sie kommt dann mit dem Hinweis „📬 Nachgereicht“. Unter **Status anzeigen** siehst du, ob gerade Nachrichten warten.

## Datenschutz

Der Wächter liest von LND nur den **read-only**-Zugang. Er kann nichts an deinem Node verändern und kein Geld bewegen. Die Nachrichten sind Ende-zu-Ende verschlüsselt. Die Relays sehen nur, dass eine verschlüsselte Nachricht verschickt wurde.
