import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_3_0_1 = VersionInfo.of({
  version: '1.3.0:1',
  releaseNotes: {
    en_US:
      'Daily status report as a Nostr DM (Lightning, channels, sync, channel backup) at a time you choose in Settings.',
    de_DE:
      'Täglicher Statusbericht per Nostr-DM (Lightning, Kanäle, Synchronisierung, Kanal-Sicherung) zu einer Uhrzeit, die du in den Einstellungen wählst.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
