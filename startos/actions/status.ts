import { T } from '@start9labs/start-sdk'
import { configJson } from '../fileModels/config.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

export const status = sdk.Action.withoutInput(
  // id
  'status',

  // metadata
  async ({ effects }) => ({
    name: 'Status anzeigen',
    description:
      'Zeigt die letzte Prüfung, die Kanäle, die offline sind, und die letzten Meldungen',
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  // run
  async ({ effects }): Promise<T.ActionResult & { version: '1' }> => {
    const s = await statusJson.read().once()
    const c = await configJson.read().once()

    if (!s || !s.lastCheck) {
      return {
        version: '1' as const,
        title: 'Status',
        message:
          'Es gibt noch keine Prüfung. Starte die App und warte etwa eine Minute.',
        result: null,
      }
    }

    const lines: string[] = []
    lines.push(`**Letzte Prüfung:** ${s.lastCheck}`)
    if (s.quiet) lines.push('*Gerade ist Ruhezeit – es wird nicht geprüft.*')
    lines.push('')

    if (s.lndOk) {
      lines.push(
        `**LND${s.alias ? ` (${s.alias})` : ''}:** läuft${s.synced ? '' : ' – aber noch nicht synchron mit der Blockchain'}`,
      )
      lines.push(
        `**Kanäle:** ${s.active} online · ${s.inactive} offline · ${s.pending} ausstehend`,
      )
    } else {
      lines.push(`**LND:** ❌ nicht erreichbar`)
      if (s.lastError) lines.push(`Fehler: \`${s.lastError}\``)
    }

    if (s.offline.length) {
      lines.push('', '### Offline', '', '| Kanal | Kapazität | offline seit |', '|---|---|---|')
      for (const ch of s.offline) {
        lines.push(
          `| ${ch.name} | ${Number(ch.capacity).toLocaleString('de-DE')} sats | ${ch.since} |`,
        )
      }
    }

    if (s.usbTotal > 0 && s.usbFree >= 0) {
      const gb = (b: number) => `${(b / 1024 ** 3).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB`
      lines.push(
        '',
        `💽 **USB-Stick${s.usbName ? ` ${s.usbName}` : ''}:** ${gb(s.usbFree)} frei von ${gb(s.usbTotal)} (${Math.round((s.usbFree / s.usbTotal) * 100)} %)${s.usbAt ? ` · gemessen ${s.usbAt}` : ''}`,
      )
    }
    lines.push('', '### StartOS-Backup (täglich)', '')
    if (c?.sosEnabled) {
      lines.push(
        `**An** · täglich um ${c.sosTime} · **Dienste:** ${c.sosAll ? 'alle' : c.sosPackages.join(', ')} · **Ziel:** ${c.sosTarget === 'auto' ? 'automatisch (USB)' : c.sosTarget}`,
      )
    } else {
      lines.push('Tägliches StartOS-Backup ist **aus** (Aktion *StartOS-Backup (täglich)*).')
    }
    if (s.sosRunning) lines.push('⏳ **Gerade läuft ein StartOS-Backup** – die Kanal-Prüfung pausiert.')
    if (s.lastSos) {
      const icon = s.lastSos.state === 'ok' ? '✅' : s.lastSos.state === 'error' ? '❌' : '⚠️'
      lines.push(
        `**Letztes StartOS-Backup:** ${icon} ${s.lastSos.time}${s.lastSos.minutes ? ` (${s.lastSos.minutes} min)` : ''} – ${s.lastSos.message}`,
      )
    }
    if (s.helperOk && !s.helperHasPassword) {
      lines.push('⚠️ Im Backup-Helfer ist **kein StartOS-Passwort** hinterlegt – ohne das klappt das StartOS-Backup nicht.')
    }
    if (s.sosTargets.length) lines.push(`**Gefundene Backup-Ziele:** ${s.sosTargets.join(', ')}`)

    lines.push('', '### Kanal-Sicherung (USB)', '')
    if (c?.scbEnabled) {
      lines.push(
        `**An** · ${c.scbOnChange ? 'sofort bei jeder Änderung und ' : ''}täglich um ${c.scbTime} · **Stick:** ${c.scbTarget === 'auto' ? 'automatisch' : c.scbTarget}`,
      )
    } else {
      lines.push('Kanal-Sicherung ist **aus** (Aktion *Kanal-Sicherung (USB)*).')
    }
    if (s.scbFetched) {
      lines.push(`**Von LND geholt:** ${s.scbFetched} (${s.scbChannels} Kanäle)`)
    }
    if (s.scbError) lines.push(`**Fehler beim Holen:** \`${s.scbError}\``)
    if (s.lastBackup) {
      const icon = s.lastBackup.state === 'ok' ? '✅' : '❌'
      lines.push(
        `**Zuletzt auf USB:** ${icon} ${s.lastBackup.time} – ${s.lastBackup.message}${s.lastBackup.file ? ` (\`${s.lastBackup.file}\`)` : ''}`,
      )
    }
    lines.push(
      s.helperOk
        ? `**Backup-Helfer auf dem Server:** ✅ aktiv (zuletzt ${s.helperLastSeen})`
        : `**Backup-Helfer auf dem Server:** ❌ ${s.helperLastSeen ? `zuletzt gesehen ${s.helperLastSeen}` : 'noch nie gemeldet – bitte installieren (siehe Anleitung)'}`,
    )
    if (s.usbDevices.length) {
      lines.push(
        `**Gefundene USB-Sticks:** ${s.usbDevices.map((d) => `${d.label || 'ohne Namen'} (${d.size}, ${d.fstype})`).join(', ')}`,
      )
    } else if (s.helperOk) {
      lines.push('**Gefundene USB-Sticks:** keiner – steckt der Stick im Server?')
    }

    lines.push('', '### Nostr', '')
    lines.push(
      c?.dailyReportEnabled
        ? `**Täglicher Statusbericht:** um ${c.dailyReportTime}`
        : '**Täglicher Statusbericht:** aus',
    )
    lines.push(`**Empfänger:** ${c?.recipientNpub ? c.recipientNpub : '⚠️ noch nicht eingetragen'}`)
    if (s.lastDm) lines.push(`**Letzte DM:** ${s.lastDm}`)
    if (s.lastDmError) lines.push(`**Letzter DM-Fehler:** \`${s.lastDmError}\``)
    if (s.outbox > 0) {
      lines.push(
        `📬 **${s.outbox} Nachricht(en) warten auf Zustellung** – kein Relay hat sie angenommen. Sie werden jede Minute neu gesendet.`,
      )
    }

    if (s.events.length) {
      lines.push('', '### Letzte Meldungen', '')
      for (const e of s.events.slice(0, 15)) lines.push(`- ${e.time} – ${e.text}`)
    }

    return {
      version: '1' as const,
      title: 'Status',
      message: lines.join('\n'),
      result: s.botNpub
        ? {
            type: 'group' as const,
            value: [
              {
                type: 'single' as const,
                name: 'npub des Bots (Absender der DMs)',
                description:
                  'Von dieser Adresse kommen die Nachrichten. Folge ihr in deinem Nostr-Client, damit die DMs nicht im Spam landen.',
                value: s.botNpub,
                copyable: true,
                qr: true,
                masked: false,
                launchable: false,
              },
            ],
          }
        : null,
    }
  },
)
