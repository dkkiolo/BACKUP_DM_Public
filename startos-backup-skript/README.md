# Tägliches StartOS-Backup auf den USB-Stick mit Nostr-DM

Dieses Skript startet jeden Tag zur eingestellten Uhrzeit ein StartOS-Backup auf den USB-Stick. Danach schickt es dir eine Nostr-DM: ✅ erfolgreich, ❌ fehlgeschlagen oder ⚠️ Ergebnis unklar. Außerdem prüft es, ob LND danach wieder läuft.

Es läuft direkt auf dem Server, weil eine App kein Server-Backup starten darf.

## Vorbereitung
1. **Erstes Backup von Hand:** In StartOS unter **System → Backups** einmal ein Backup auf den USB-Stick machen. So weißt du, dass der Stick funktioniert.
2. **npub eintragen:** `config.sh` mit einem Editor öffnen und bei `EMPFAENGER_NPUB` deine npub eintragen.
3. **Uhrzeit festlegen:** `BACKUP_ZEIT` nach Wunsch anpassen (Standard 04:00).

## Auf den Server kopieren
In der Windows-PowerShell, im Ordner über `startos-backup-skript`:
```
scp -r startos-backup-skript start9@DEIN-SERVER.local:~/
ssh start9@DEIN-SERVER.local
```

## USB-Stick-ID eintragen
```
start-cli backup target list
```
Falls „Unauthorized“ erscheint, vorher `start-cli auth login` ausführen.

Die ID sieht so aus: `disk-/dev/sda1`. Trag sie in `config.sh` bei `BACKUP_ZIEL_ID` ein:
```
nano ~/startos-backup-skript/config.sh
```
(Speichern: Strg+O, Enter, Strg+X)

## Installieren
```
sudo cp -r ~/startos-backup-skript /run/
sudo /usr/lib/startos/scripts/chroot-and-upgrade
bash /run/startos-backup-skript/install.sh
exit
```
- **chroot-and-upgrade** ist der Persistenz-Modus: Ohne ihn ist nach einem Neustart alles wieder weg.
- **install.sh** fragt einmal nach dem StartOS-Passwort. Das braucht das verschlüsselte Backup.
- **exit** startet den Server neu.

Falls `/run/startos-backup-skript` im Persistenz-Modus nicht zu sehen ist: `bash /home/start9/startos-backup-skript/install.sh`

## Testen (nach dem Neustart)
```
sudo /usr/local/lib/lnd-wachdienst/nostr-dm.sh "Hallo vom Start9"
sudo /usr/local/lib/lnd-wachdienst/backup.sh --jetzt
```
Achtung: Der zweite Befehl startet sofort ein echtes Backup. Dabei werden die Dienste kurz gestoppt.

## Logs
```
sudo tail -n 30 /var/log/lnd-wachdienst/backup.log
sudo tail -n 30 /var/log/lnd-wachdienst/nostr.log
```

## Nach einem StartOS-Update
Kommt nach einem Update kein Backup-Feedback mehr, sind die Skripte bei der Aktualisierung verloren gegangen. Dann den Abschnitt „Installieren“ einfach wiederholen.
