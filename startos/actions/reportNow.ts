import { T } from '@start9labs/start-sdk'
import { reportRequestJson } from '../fileModels/reportRequest.json'
import { sdk } from '../sdk'

export const reportNow = sdk.Action.withoutInput(
  // id
  'report-now',

  // metadata
  async ({ effects }) => ({
    name: 'Statusbericht jetzt senden',
    description:
      'Schickt sofort den Statusbericht (Lightning, Kanäle, Backups) per DM – unabhängig von der eingestellten Uhrzeit',
    warning: null,
    allowedStatuses: 'only-running',
    group: null,
    visibility: 'enabled',
  }),

  // run
  async ({ effects }): Promise<T.ActionResult & { version: '1' }> => {
    await reportRequestJson.merge(effects, { requestedAt: Date.now() })
    return {
      version: '1' as const,
      title: 'Statusbericht angefordert',
      message:
        'Der Statusbericht kommt innerhalb von einer Minute per Nostr-DM. Der tägliche Bericht zur eingestellten Uhrzeit kommt trotzdem wie gewohnt.',
      result: null,
    }
  },
)
