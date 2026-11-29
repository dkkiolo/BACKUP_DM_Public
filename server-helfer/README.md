# Backup-Helfer für LND-Wächter

Der Helfer kopiert die **Kanal-Sicherung deines LND** (`channel.backup`) auf den **USB-Stick**, der im Start9-Server steckt:

- **sofort**, wenn sich deine Kanäle ändern (Kanal geöffnet oder geschlossen)
- **einmal täglich** zur eingestellten Uhrzeit (wird nachgeholt, falls der Server da aus war)
- **auf Knopfdruck** in der App: *Kanal-Sicherung jetzt speichern*

LND läuft dabei ganz normal weiter. Eingestellt wird alles in der App unter **Kanal-Sicherung (USB)**. Das Ergebnis kommt per Nostr-DM, und darin steht auch immer, wie es Lightning gerade geht.

**Warum ein Helfer?** Eine StartOS-App läuft abgeschottet und kommt nicht an USB-Sticks. Die App holt die Sicherung von LND, der Helfer legt sie auf den Stick. Er braucht dafür **kein Passwort**.

## Installation (ca. 5 Minuten, nur einmal)

### 1. Vorbereitung
- Die App **LND-Wächter** ist installiert und läuft.
- **USB-Stick:** Er steckt im Server und ist mit **exFAT, FAT32, NTFS oder ext4** formatiert (so wie die meisten Sticks ab Werk).

### 2. Ordner auf den Server kopieren
Repository herunterladen (grüner Knopf **Code → Download ZIP**) und entpacken. Dann in der Windows-PowerShell, im Ordner, in dem `server-helfer` liegt:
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
- **exit** startet den Server neu.

Falls `/run/server-helfer` im Persistenz-Modus nicht zu sehen ist: `bash /home/start9/server-helfer/install.sh`

### 4. Prüfen
1. **LND-Wächter → Status anzeigen**: Nach 1–2 Minuten steht dort **Backup-Helfer: ✅ aktiv** und dein Stick bei *Gefundene USB-Sticks*.
2. **Kanal-Sicherung jetzt speichern**: Kurz danach kommt die DM, z. B.:
   ```
   🟢 Lightning: alles ok – 3/3 Kanäle online
   💾 Kanal-Sicherung auf USB-Stick: ok (von Hand gestartet, 3 Kanäle)
   Datei: LND-Kanal-Sicherung/channel-2026-11-29_1547.backup
   ```

## Was liegt auf dem Stick?
Im Ordner `LND-Kanal-Sicherung`:
- `channel.backup`: immer die neueste Sicherung
- `channel-JJJJ-MM-TT_HHMM.backup`: ältere Stände (Anzahl einstellbar, Standard 30)
- `LIESMICH.txt`: kurze Erklärung zur Wiederherstellung

Die Datei ist mit deinem LND-Wallet-Schlüssel verschlüsselt und nur mit **demselben LND-Wallet** nutzbar.

**Wichtig:** Die LND-App von StartOS kann ein Wallet **nicht** aus den 24 Wörtern neu anlegen. Der Weg zurück auf StartOS ist ein **StartOS-Backup** (System → Backups), das LND samt Seed enthält. Deshalb:
1. Mach regelmäßig ein **StartOS-Backup** (z. B. monatlich und nach größeren Änderungen) auf den Stick.
2. Die automatische `channel.backup` hier hält die **Kanäle dazwischen** aktuell.

**Im Ernstfall:** StartOS-Backup wiederherstellen → in LND **Kanäle aus Datei wiederherstellen** mit der **neuesten** `channel.backup` von diesem Stick. So kommen auch Kanäle zurück, die nach dem StartOS-Backup geöffnet wurden. Deren Partner schließen sie, das Guthaben kommt on-chain zurück.

## Gut zu wissen
- **Nach einem StartOS-Update:** Ist der Helfer danach weg, schickt dir die App eine DM („Backup-Helfer meldet sich nicht“). Dann Schritt 3 wiederholen.
- **Stick fehlt:** Du bekommst eine Fehler-DM. Er wird nicht jede Minute neu versucht, sondern erst bei der nächsten Änderung, zur täglichen Zeit oder auf Knopfdruck.
- **Log auf dem Server:** `sudo tail -n 30 /var/log/lnd-waechter-helfer.log`
- **Sicherheit:** Der Helfer führt nichts aus, was die App schreibt. Jeder Wert wird streng geprüft. Eingehängt werden nur USB-Datenträger, auf denen sonst nichts eingehängt ist, also nie die StartOS-Systemplatte.

## Deinstallieren (im Persistenz-Modus)
```
crontab -l | grep -v lnd-waechter-helfer | crontab -
rm -rf /usr/local/lib/lnd-waechter-helfer /root/.lnd-waechter-helfer
```
