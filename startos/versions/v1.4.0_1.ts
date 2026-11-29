import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_4_0_1 = VersionInfo.of({
  version: '1.4.0:1',
  releaseNotes: {
    en_US:
      'Daily full StartOS backup (e.g. LND with wallet, seed and channels) to the USB stick, in addition to the channel backup. New actions "StartOS-Backup (täglich)" and "StartOS-Backup jetzt starten", result as DM, channel checks pause during the backup. Requires the updated server helper with the StartOS password.',
    de_DE:
      'Tägliches vollständiges StartOS-Backup (z. B. LND mit Wallet, Seed und Kanälen) auf den USB-Stick, zusätzlich zur Kanal-Sicherung. Neue Aktionen „StartOS-Backup (täglich)“ und „StartOS-Backup jetzt starten“, Ergebnis per DM, die Kanal-Prüfung pausiert während des Backups. Benötigt den aktualisierten Server-Helfer mit StartOS-Passwort.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
