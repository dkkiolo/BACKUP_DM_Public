# Backup-Helfer für LND-Wächter

Der Helfer läuft direkt auf dem Start9-Server und macht zwei Dinge, die eine App nicht darf:

1. **Tägliches StartOS-Backup** (z. B. von LND mit Wallet, Seed und Kanälen) auf den USB-Stick, zur eingestellten Uhrzeit oder per Knopf *StartOS-Backup jetzt starten*. Nur damit lässt sich LND auf StartOS komplett wiederherstellen. Dafür braucht er **einmal dein StartOS-Passwort**, das root-only auf dem Server liegt und nie in der App.
2. **Kanal-Sicherung** (`channel.backup`) auf den USB-Stick: sofort bei jeder Kanal-Änderung, täglich und per Knopf. LND läuft dabei weiter.

Eingestellt wird alles in der App unter **StartOS-Backup (täglich)** und **Kanal-Sicherung (USB)**. Jedes Ergebnis kommt per Nostr-DM.

## Installation / Aktualisierung (ca. 5 Minuten)

Im Heimnetz per SSH auf den Server: `ssh start9@DEIN-SERVER.local`. Dann diese drei Befehle nacheinander:

**1. Passwort vorab eingeben** (fragt erst nach dem `sudo`-Passwort, dann nach dem StartOS-Passwort, das für das Backup benutzt wird; die Eingabe ist unsichtbar):
```
sudo -v && read -rsp "StartOS-Passwort: " P && echo && printf '%s\n' "$P" | sudo tee /run/lwh-pw >/dev/null && sudo chmod 600 /run/lwh-pw; unset P
```

**2. Helfer dauerhaft installieren** (eine lange Zeile, komplett kopieren):
```
sudo sh -c 'exec 3</run/lwh-pw; rm -f /run/lwh-pw; setsid nohup /usr/lib/startos/scripts/chroot-and-upgrade "mkdir -p /root/server-helfer && cd /root/server-helfer && curl -fsSLO https://raw.githubusercontent.com/dkkiolo/BACKUP_DM_Public/main/server-helfer/helfer.sh && curl -fsSLO https://raw.githubusercontent.com/dkkiolo/BACKUP_DM_Public/main/server-helfer/install.sh && bash install.sh --neues-passwort" <&3 >/home/start9/upgrade.log 2>&1 &'
```
Das läuft im Hintergrund weiter, auch wenn die Verbindung abreißt. Am Ende **startet der Server von selbst neu** (nach ein paar Minuten).

**3. Nach dem Neustart prüfen** (wieder per SSH einloggen):
```
ls /usr/local/lib/lnd-waechter-helfer && sudo crontab -l && sudo ls -l /root/.lnd-waechter-helfer/
```
Es sollten `helfer.sh`, eine Zeile mit `lnd-waechter-helfer` und eine Datei `backup.password` erscheinen.

In der App unter **Status anzeigen** steht dann „Backup-Helfer: ✅ aktiv“, und beim StartOS-Backup gibt es keine Passwort-Warnung mehr.

**Nach einem StartOS-Update** kann der Helfer weg sein. Dann schickt dir die App eine DM, und du wiederholst Schritt 1–3.

## Speicherplatz

Der Helfer misst den freien Platz auf dem Stick (beim Kopieren und sonst stündlich). Die App zeigt ihn in jeder Backup-DM, im Tagesbericht und unter **Status anzeigen**. Fällt er unter 3 GB bzw. 10 %, bekommst du eine Warnung.

Wird der Stick voll, löscht der Helfer **nur seine eigenen** alten Kanal-Sicherungen (älteste zuerst, die neuesten 3 bleiben immer). Das StartOS-Backup gibt es auf dem Stick nur einmal, es wird bei jedem Lauf aktualisiert. Fremde Ordner, z. B. alte `EmbassyBackups` von StartOS 0.3, fasst der Helfer nie an. Die kannst du selbst löschen, wenn du Platz brauchst.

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
- **Stick fehlt:** Du bekommst eine Fehler-DM. Er wird nicht jede Minute neu versucht, sondern erst bei der nächsten Änderung, zur täglichen Zeit oder auf Knopfdruck.
- **Log auf dem Server:** `sudo tail -n 30 /var/log/lnd-waechter-helfer.log`
- **Sicherheit:** Der Helfer führt nichts aus, was die App schreibt. Jeder Wert wird streng geprüft. Eingehängt werden nur USB-Datenträger, auf denen sonst nichts eingehängt ist, also nie die StartOS-Systemplatte.

## Deinstallieren (im Persistenz-Modus)
```
crontab -l | grep -v lnd-waechter-helfer | crontab -
rm -rf /usr/local/lib/lnd-waechter-helfer /root/.lnd-waechter-helfer
```
