import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '2.0.0:1',
  releaseNotes: {
    en_US:
      'Everything inside the app, no server helper any more. The channel backup (channel.backup) now arrives as an encrypted Nostr DM: immediately when channels change, daily after the status report and on request. The daily report reminds you to make a full StartOS backup. The server helper is no longer needed and can stay uninstalled.',
    de_DE:
      'Alles in der App, kein Server-Helfer mehr. Die Kanal-Sicherung (channel.backup) kommt jetzt als verschlüsselte Nostr-DM: sofort bei Kanal-Änderungen, täglich nach dem Statusbericht und auf Knopfdruck. Der Tagesbericht erinnert dich an ein komplettes StartOS-Backup. Der Server-Helfer wird nicht mehr gebraucht.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
