import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_1_0_1 = VersionInfo.of({
  version: '1.1.0:1',
  releaseNotes: {
    en_US:
      'Daily StartOS backup (e.g. LND and Ride The Lightning to a USB stick) controlled from the app, "Backup now" action, result as Nostr DM. Channel checks pause automatically while a backup runs. Requires the server helper (server-helfer/).',
    de_DE:
      'Tägliches StartOS-Backup (z. B. LND und Ride The Lightning auf den USB-Stick) direkt aus der App steuern, Aktion „Backup jetzt starten“, Ergebnis als Nostr-DM. Die Kanal-Prüfung pausiert während eines Backups automatisch. Benötigt den Server-Helfer (server-helfer/).',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
