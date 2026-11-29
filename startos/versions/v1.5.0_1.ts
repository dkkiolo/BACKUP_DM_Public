import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_5_0_1 = VersionInfo.of({
  version: '1.5.0:1',
  releaseNotes: {
    en_US:
      'Free space on the USB stick in every backup DM, in the daily report and under Status, with a warning when it runs low. With server helper v5: the StartOS backup result is read from the notification level (no more false "failed"), and the oldest channel backups are deleted automatically when the stick is full.',
    de_DE:
      'Freier Platz auf dem USB-Stick in jeder Backup-DM, im Tagesbericht und unter Status, mit Warnung wenn er knapp wird. Mit Server-Helfer v5: Das Ergebnis des StartOS-Backups wird aus der Meldung von StartOS gelesen (kein falsches „fehlgeschlagen“ mehr), und bei vollem Stick werden die ältesten Kanal-Sicherungen automatisch gelöscht.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
