import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_0_0_1 = VersionInfo.of({
  version: '1.0.0:1',
  releaseNotes: {
    en_US:
      'First release: channel monitoring with encrypted Nostr DMs, settings, status and test actions.',
    de_DE:
      'Erste Version: Kanal-Überwachung mit verschlüsselten Nostr-DMs, Einstellungen, Status- und Test-Aktion.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
