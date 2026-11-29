import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_3_1_1 = VersionInfo.of({
  version: '1.3.1:1',
  releaseNotes: {
    en_US:
      'Fix: the channel backup was copied to the USB stick every minute, because LND encrypts each export differently. A new copy is now made only when the set of channels changes (plus the daily copy).',
    de_DE:
      'Fehlerbehebung: Die Kanal-Sicherung wurde jede Minute auf den USB-Stick kopiert, weil LND jede Abfrage anders verschlüsselt. Jetzt wird nur noch kopiert, wenn sich die Kanäle ändern (plus die tägliche Kopie).',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
