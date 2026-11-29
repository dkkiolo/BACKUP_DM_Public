import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_4_2_1 = VersionInfo.of({
  version: '1.4.2:1',
  releaseNotes: {
    en_US:
      'LND-Wächter keeps running when LND is stopped and reports it. A new report time applies the same day; new action "Statusbericht jetzt senden". DMs that no relay accepted are queued and resent every minute (up to 3 days).',
    de_DE:
      'LND-Wächter läuft weiter, wenn LND gestoppt wird, und meldet das. Eine neue Uhrzeit für den Statusbericht gilt noch am selben Tag; neue Aktion „Statusbericht jetzt senden“. DMs, die kein Relay angenommen hat, werden zwischengespeichert und jede Minute neu gesendet (bis zu 3 Tage).',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
