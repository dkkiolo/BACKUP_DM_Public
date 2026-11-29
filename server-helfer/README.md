# Backup-Helfer für LND-Wächter

Eine StartOS-App darf selbst kein Server-Backup starten. Deshalb gibt es diesen kleinen Helfer. Du installierst ihn **einmal** direkt auf dem Server, danach stellst du alles in der App ein:

- **LND-Wächter → Backup-Einstellungen:** täglich ja/nein, Uhrzeit, welche Dienste (z. B. LND + Ride The Lightning), USB-Stick
- **LND-Wächter → Backup jetzt starten:** sofort ein Backup
- **Ergebnis:** kommt per Nostr-DM (NIP-17) und steht unter **Status anzeigen**

Der Helfer läuft jede Minute, schaut nach den Einstellungen der App und startet das StartOS-Backup, wenn es so weit ist. Dein StartOS-Passwort (für das verschlüsselte Backup) liegt nur auf dem Server und nie in der App.

## Installation (ca. 5 Minuten)

### 1. Vorbereitung
- Die App **LND-Wächter** ist installiert und läuft.
- Mach in StartOS unter **System → Backups** einmal von Hand ein Backup auf den USB-Stick. So weißt du, dass der Stick funktioniert.

### 2. Ordner auf den Server kopieren
Lade dir das Repository herunter (grüner Knopf **Code → Download ZIP**) und entpacke es. Dann in der Windows-PowerShell, im Ordner, in dem `server-helfer` liegt:
```
scp -r server-helfer start9@DEIN-SERVER.local:~/
ssh start9@DEIN-SERVER.local
```
`DEIN-SERVER.local` ist die lokale Adresse aus StartOS (z. B. `mutig-otter.local`).

### 3. Installieren
```
sudo cp -r ~/server-helfer /run/
sudo /usr/lib/startos/scripts/chroot-and-upgrade
bash /run/server-helfer/install.sh
exit
```
- **chroot-and-upgrade** ist der Persistenz-Modus: Ohne ihn ist der Helfer nach dem nächsten Neustart wieder weg.
- **install.sh** fragt einmal nach deinem **StartOS-Passwort**. Damit verschlüsselt StartOS das Backup.
- **exit** startet den Server neu.

Falls `/run/server-helfer` im Persistenz-Modus nicht zu sehen ist: `bash /home/start9/server-helfer/install.sh`

### 4. In der App einschalten
1. **LND-Wächter → Status anzeigen**: Nach 1–2 Minuten sollte dort **Backup-Helfer: ✅ aktiv** stehen und dein USB-Stick bei *Gefundene Backup-Ziele*.
2. **Backup-Einstellungen**: *Tägliches Backup* einschalten, Uhrzeit wählen, LND und Ride The Lightning anhaken, speichern.
3. **Backup jetzt starten** zum Testen. Innerhalb weniger Minuten kommt die DM mit dem Ergebnis.

## Gut zu wissen
- **Dienste stoppen kurz:** Während des Backups stoppt StartOS die gesicherten Dienste. Deine Kanäle sind dann ein paar Minuten nicht erreichbar.
- **Keine Fehlalarme:** Die Kanal-Prüfung der App pausiert automatisch während des Backups und noch 10 Minuten danach.
- **Nach einem StartOS-Update:** Ist der Helfer danach weg, schickt dir die App eine DM („Backup-Helfer meldet sich nicht“). Dann Schritt 3 einfach wiederholen.
- **Log auf dem Server:** `sudo tail -n 30 /var/log/lnd-waechter-helfer.log`
- **Passwort geändert:** `sudo rm /root/.lnd-waechter-helfer/backup.password`, dann Schritt 3 wiederholen.

## Deinstallieren (im Persistenz-Modus)
```
crontab -l | grep -v lnd-waechter-helfer | crontab -
rm -rf /usr/local/lib/lnd-waechter-helfer /root/.lnd-waechter-helfer
```
