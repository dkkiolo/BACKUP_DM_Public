import { T } from '@start9labs/start-sdk'
import { backupRequestJson } from '../fileModels/backupRequest.json'
import { configJson } from '../fileModels/config.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

export const backupNow = sdk.Action.withoutInput(
  // id
  'backup-now',

  // metadata
  async ({ effects }) => ({
    name: 'Backup jetzt starten',
    description:
      'Startet sofort ein StartOS-Backup mit den Backup-Einstellungen. Das Ergebnis kommt per DM.',
    warning:
      'Während des Backups stoppt StartOS die gesicherten Dienste (z. B. LND) für ein paar Minuten. Deine Kanäle sind in der Zeit nicht erreichbar.',
    allowedStatuses: 'any',
    group: 'Backup',
    visibility: 'enabled',
  }),

  // run
  async ({ effects }): Promise<T.ActionResult & { version: '1' }> => {
    const s = await statusJson.read().once()
    const c = await configJson.read().once()

    if (s?.backupRunning) {
      return {
        version: '1' as const,
        title: 'Backup läuft bereits',
        message: 'Es läuft gerade schon ein Backup. Das Ergebnis kommt per DM.',
        result: null,
      }
    }

    await backupRequestJson.merge(effects, { requestedAt: Date.now() })

    const what = c?.backupAll
      ? 'alle Dienste'
      : (c?.backupPackages ?? []).join(', ') || '–'

    const helperHint = s?.helperOk
      ? 'Der Backup-Helfer auf dem Server startet es innerhalb von einer Minute.'
      : '⚠️ **Der Backup-Helfer auf dem Server hat sich noch nicht gemeldet.** Ohne ihn passiert nichts. Installiere ihn einmal wie in der Anleitung beschrieben – danach startet das Backup automatisch.'

    return {
      version: '1' as const,
      title: 'Backup angefordert',
      message: `${helperHint}\n\n**Gesichert wird:** ${what}\n**Ziel:** ${c?.backupTarget === 'auto' || !c ? 'automatisch (USB)' : c.backupTarget}\n\nDas Ergebnis bekommst du per Nostr-DM und unter **Status anzeigen**.`,
      result: null,
    }
  },
)
