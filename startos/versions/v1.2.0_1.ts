import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_2_0_1 = VersionInfo.of({
  version: '1.2.0:1',
  releaseNotes: {
    en_US:
      'Instead of a full StartOS backup, the app now saves LND\'s channel backup (channel.backup) to a USB stick on the server: immediately when channels change and once a day. LND keeps running. The server helper no longer needs the StartOS password. Every DM now starts with the current Lightning status; the start-up message is gone.',
    de_DE:
      'Statt eines kompletten StartOS-Backups sichert die App jetzt LNDs Kanal-Sicherung (channel.backup) auf den USB-Stick am Server: sofort bei jeder Änderung und einmal täglich. LND läuft dabei weiter. Der Server-Helfer braucht kein StartOS-Passwort mehr. Jede DM beginnt jetzt mit dem Zustand von Lightning, die Start-Nachricht entfällt.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
