import { T } from '@start9labs/start-sdk'
import { scbRequestJson } from '../fileModels/scbRequest.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

export const scbNow = sdk.Action.withoutInput(
  // id
  'scb-now',

  // metadata
  async ({ effects }) => ({
    name: 'Kanal-Sicherung jetzt speichern',
    description:
      'Kopiert die aktuelle Kanal-Sicherung sofort auf den USB-Stick. Das Ergebnis kommt per DM.',
    warning: null,
    allowedStatuses: 'any',
    group: 'Kanal-Sicherung',
    visibility: 'enabled',
  }),

  // run
  async ({ effects }): Promise<T.ActionResult & { version: '1' }> => {
    const s = await statusJson.read().once()
    await scbRequestJson.merge(effects, { requestedAt: Date.now() })

    const lines: string[] = []
    lines.push(
      s?.helperOk
        ? '✅ Der Backup-Helfer auf dem Server kopiert die Sicherung innerhalb von einer Minute auf den USB-Stick.'
        : '⚠️ **Der Backup-Helfer auf dem Server hat sich noch nicht gemeldet.** Ohne ihn wird nichts auf den Stick kopiert. Installiere ihn einmal wie in der Anleitung beschrieben – danach passiert das automatisch.',
    )
    if (!s?.scbFetched) {
      lines.push(
        '',
        '⚠️ Die App hat von LND noch keine Kanal-Sicherung bekommen. Läuft LND, und ist die App gestartet?',
      )
    } else {
      lines.push('', `**Aktuelle Sicherung:** ${s.scbChannels} Kanäle, von LND geholt ${s.scbFetched}`)
    }
    lines.push('', 'Das Ergebnis bekommst du per Nostr-DM und unter **Status anzeigen**.')

    return {
      version: '1' as const,
      title: 'Kanal-Sicherung angefordert',
      message: lines.join('\n'),
      result: null,
    }
  },
)
