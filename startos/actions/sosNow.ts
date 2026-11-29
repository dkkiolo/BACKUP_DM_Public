import { T } from '@start9labs/start-sdk'
import { configJson } from '../fileModels/config.json'
import { sosRequestJson } from '../fileModels/sosRequest.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

export const sosNow = sdk.Action.withoutInput(
  // id
  'sos-now',

  // metadata
  async ({ effects }) => ({
    name: 'StartOS-Backup jetzt starten',
    description:
      'Startet sofort ein vollständiges StartOS-Backup mit den Einstellungen von „StartOS-Backup (täglich)“. Das Ergebnis kommt per DM.',
    warning:
      'Während des Backups stoppt StartOS die gesicherten Dienste (z. B. LND) für ein paar Minuten. Deine Kanäle sind in der Zeit nicht erreichbar.',
    allowedStatuses: 'any',
    group: 'StartOS-Backup',
    visibility: 'enabled',
  }),

  // run
  async ({ effects }): Promise<T.ActionResult & { version: '1' }> => {
    const s = await statusJson.read().once()
    const c = await configJson.read().once()

    if (s?.sosRunning) {
      return {
        version: '1' as const,
        title: 'StartOS-Backup läuft bereits',
        message: 'Es läuft gerade schon ein StartOS-Backup. Das Ergebnis kommt per DM.',
        result: null,
      }
    }

    await sosRequestJson.merge(effects, { requestedAt: Date.now() })

    const what = c?.sosAll ? 'alle Dienste' : (c?.sosPackages ?? ['lnd']).join(', ')
    const lines: string[] = []
    if (!s?.helperOk) {
      lines.push(
        '⚠️ **Der Backup-Helfer auf dem Server hat sich noch nicht gemeldet.** Ohne ihn passiert nichts.',
      )
    } else if (!s.helperHasPassword) {
      lines.push(
        '⚠️ **Im Backup-Helfer ist noch kein StartOS-Passwort hinterlegt.** Ohne Passwort kann StartOS das Backup nicht verschlüsseln. Installiere den Helfer neu, wie in der Anleitung beschrieben.',
      )
    } else {
      lines.push('✅ Der Backup-Helfer startet das StartOS-Backup innerhalb von einer Minute.')
    }
    lines.push(
      '',
      `**Gesichert wird:** ${what}`,
      `**Ziel:** ${!c || c.sosTarget === 'auto' ? 'automatisch (USB)' : c.sosTarget}`,
      '',
      'Das Ergebnis bekommst du per Nostr-DM und unter **Status anzeigen**.',
    )

    return {
      version: '1' as const,
      title: 'StartOS-Backup angefordert',
      message: lines.join('\n'),
      result: null,
    }
  },
)
