import { T } from '@start9labs/start-sdk'
import { scbRequestJson } from '../fileModels/scbRequest.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

export const scbNow = sdk.Action.withoutInput(
  // id
  'scb-now',

  // metadata
  async ({ effects }) => ({
    name: 'Kanal-Sicherung jetzt senden',
    description:
      'Schickt dir sofort die aktuelle Kanal-Sicherung (channel.backup) als verschlüsselte Nostr-DM',
    warning: null,
    allowedStatuses: 'only-running',
    group: 'Kanal-Sicherung',
    visibility: 'enabled',
  }),

  // run
  async ({ effects }): Promise<T.ActionResult & { version: '1' }> => {
    const s = await statusJson.read().once()
    await scbRequestJson.merge(effects, { requestedAt: Date.now() })
    const lines: string[] = []
    if (!s?.scbFetched) {
      lines.push(
        '⚠️ Die App hat von LND noch keine Kanal-Sicherung bekommen. Läuft LND? Sobald LND antwortet, wird sie gesendet.',
      )
    } else {
      lines.push(
        `Die Kanal-Sicherung (${s.scbChannels} Kanäle) kommt innerhalb von einer Minute per Nostr-DM.`,
      )
    }
    lines.push(
      '',
      'Im Notfall: den Zeichenblock aus der **neuesten** DM in LND → Aktionen → **Kanäle aus Datei wiederherstellen** einfügen. Die Datei ist nur mit deinem LND-Wallet (24 Wörter) nutzbar.',
    )
    return {
      version: '1' as const,
      title: 'Kanal-Sicherung angefordert',
      message: lines.join('\n'),
      result: null,
    }
  },
)
