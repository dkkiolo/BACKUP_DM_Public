import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_1_4_1_1 = VersionInfo.of({
  version: '1.4.1:1',
  releaseNotes: {
    en_US:
      'Fix: LND-Wächter keeps running when LND is stopped, so it can report that LND is down. LND only has to be installed now, not running.',
    de_DE:
      'Fehlerbehebung: LND-Wächter läuft weiter, wenn LND gestoppt wird, und kann genau das melden. LND muss jetzt nur noch installiert sein, nicht laufen.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
