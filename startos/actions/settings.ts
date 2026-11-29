import { configJson } from '../fileModels/config.json'
import { sdk } from '../sdk'
import { defaultRelays } from '../utils'

const { InputSpec, Value, List } = sdk

export const inputSpec = InputSpec.of({
  recipientNpub: Value.text({
    name: 'Deine npub (Empfänger)',
    description:
      'An diese Nostr-Adresse gehen die Nachrichten. Trag hier deine EIGENE npub ein (beginnt mit npub1…).',
    required: true,
    default: null,
    placeholder: 'npub1…',
    patterns: [
      {
        regex: '^npub1[02-9ac-hj-np-z]{58}$',
        description: 'Eine gültige npub beginnt mit npub1 und ist 63 Zeichen lang.',
      },
    ],
  }),
  relays: Value.list(
    List.text(
      {
        name: 'Relays',
        description:
          'Über diese Relays wird die DM verschickt. Tipp: Trag auch die DM-Relays ein, die in deinem Nostr-Client eingestellt sind.',
        default: defaultRelays,
        minLength: 1,
      },
      {
        placeholder: 'wss://relay.example.com',
        patterns: [
          {
            regex: '^wss?://[^\\s]+$',
            description: 'Ein Relay beginnt mit wss://',
          },
        ],
      },
    ),
  ),
  intervalMinutes: Value.number({
    name: 'Prüfen alle … Minuten',
    description: 'Wie oft die Kanäle geprüft werden.',
    required: true,
    default: 15,
    min: 1,
    max: 1440,
    step: 1,
    integer: true,
    units: 'Minuten',
    placeholder: null,
  }),
  offlineAfterChecks: Value.number({
    name: 'Melden nach … Prüfungen',
    description:
      '1 = sofort melden, sobald ein Kanal offline ist. 2 = erst melden, wenn er bei zwei Prüfungen hintereinander offline ist (filtert kurze Verbindungsabbrüche heraus).',
    required: true,
    default: 1,
    min: 1,
    max: 20,
    step: 1,
    integer: true,
    units: null,
    placeholder: null,
  }),
  dailyReportEnabled: Value.toggle({
    name: 'Täglicher Statusbericht',
    description:
      'Einmal am Tag eine DM mit dem Zustand von Lightning (Kanäle, Synchronisierung) und der Kanal-Sicherung.',
    default: true,
  }),
  dailyReportTime: Value.text({
    name: 'Statusbericht um',
    description:
      'Uhrzeit im Format HH:MM (deutsche Zeit). Eine neue Uhrzeit gilt schon heute, wenn sie noch nicht vorbei ist. Zum sofortigen Testen: Aktion „Statusbericht jetzt senden“.',
    required: true,
    default: '09:00',
    placeholder: '09:00',
    patterns: [
      {
        regex: '^([01][0-9]|2[0-3]):[0-5][0-9]$',
        description: 'Format HH:MM, z. B. 09:00',
      },
    ],
  }),
  scbNostr: Value.toggle({
    name: 'Kanal-Sicherung per Nostr-DM',
    description:
      'Schickt dir die Kanal-Sicherung (channel.backup) als verschlüsselte DM. So liegt sie automatisch außer Haus. Nur mit deinem LND-Wallet (24 Wörter) nutzbar.',
    default: true,
  }),
  scbNostrOnChange: Value.toggle({
    name: 'Sofort senden, wenn sich die Kanäle ändern',
    description: 'Empfohlen: Wird ein Kanal geöffnet oder geschlossen, kommt die neue Sicherung innerhalb weniger Minuten.',
    default: true,
  }),
  scbNostrDaily: Value.toggle({
    name: 'Zusätzlich täglich senden',
    description: 'Einmal am Tag, direkt nach dem Statusbericht.',
    default: true,
  }),
  startosReminderDays: Value.number({
    name: 'Erinnerung an StartOS-Backup alle … Tage',
    description:
      'Der Tagesbericht erinnert dich in diesem Abstand daran, in StartOS ein komplettes Backup (mit Wallet) zu machen. 0 = keine Erinnerung.',
    required: true,
    default: 7,
    min: 0,
    max: 90,
    step: 1,
    integer: true,
    units: 'Tage',
    placeholder: null,
  }),
  reminderHours: Value.number({
    name: 'Erinnerung alle … Stunden',
    description:
      'Solange noch Kanäle offline sind, kommt in diesem Abstand eine Erinnerung. 0 = keine Erinnerung.',
    required: true,
    default: 6,
    min: 0,
    max: 168,
    step: 1,
    integer: true,
    units: 'Stunden',
    placeholder: null,
  }),
  notifyBackOnline: Value.toggle({
    name: 'Melden, wenn ein Kanal wieder online ist',
    description: null,
    default: true,
  }),
  notifyChannelClosed: Value.toggle({
    name: 'Melden, wenn ein Kanal verschwindet',
    description: 'Zum Beispiel, wenn ein Kanal geschlossen wurde.',
    default: true,
  }),
  notifyLndDown: Value.toggle({
    name: 'Melden, wenn LND nicht antwortet',
    description: null,
    default: true,
  }),
  quietEnabled: Value.toggle({
    name: 'Ruhezeit verwenden',
    description:
      'In der Ruhezeit wird nicht geprüft – z. B. während du ein StartOS-Backup machst, bei dem LND kurz gestoppt wird.',
    default: false,
  }),
  quietStart: Value.text({
    name: 'Ruhezeit beginnt um',
    description: 'Uhrzeit im Format HH:MM (deutsche Zeit).',
    required: true,
    default: '04:00',
    placeholder: '04:00',
    patterns: [
      {
        regex: '^([01][0-9]|2[0-3]):[0-5][0-9]$',
        description: 'Format HH:MM, z. B. 04:00',
      },
    ],
  }),
  quietMinutes: Value.number({
    name: 'Ruhezeit dauert',
    description: 'Wie lange die Ruhezeit dauert.',
    required: true,
    default: 60,
    min: 0,
    max: 720,
    step: 5,
    integer: true,
    units: 'Minuten',
    placeholder: null,
  }),
})

export const settings = sdk.Action.withInput(
  // id
  'settings',

  // metadata
  async ({ effects }) => ({
    name: 'Einstellungen',
    description:
      'Empfänger-npub, Relays, Prüfintervall, Benachrichtigungen und Ruhezeit festlegen',
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  // form
  inputSpec,

  // prefill with the current settings
  async ({ effects }) => {
    const c = await configJson.read().once()
    if (!c) return {}
    return {
      recipientNpub: c.recipientNpub || undefined,
      relays: c.relays,
      intervalMinutes: c.intervalMinutes,
      offlineAfterChecks: c.offlineAfterChecks,
      reminderHours: c.reminderHours,
      scbNostr: c.scbNostr,
      scbNostrOnChange: c.scbNostrOnChange,
      scbNostrDaily: c.scbNostrDaily,
      startosReminderDays: c.startosReminderDays,
      dailyReportEnabled: c.dailyReportEnabled,
      dailyReportTime: c.dailyReportTime,
      notifyBackOnline: c.notifyBackOnline,
      notifyChannelClosed: c.notifyChannelClosed,
      notifyLndDown: c.notifyLndDown,
      quietEnabled: c.quietEnabled,
      quietStart: c.quietStart,
      quietMinutes: c.quietMinutes,
    }
  },

  // save
  async ({ effects, input }) => {
    await configJson.merge(effects, {
      recipientNpub: input.recipientNpub.trim(),
      relays: input.relays.map((r) => r.trim()).filter((r) => r.length > 0),
      intervalMinutes: input.intervalMinutes,
      offlineAfterChecks: input.offlineAfterChecks,
      reminderHours: input.reminderHours,
      scbNostr: input.scbNostr,
      scbNostrOnChange: input.scbNostrOnChange,
      scbNostrDaily: input.scbNostrDaily,
      startosReminderDays: input.startosReminderDays,
      dailyReportEnabled: input.dailyReportEnabled,
      dailyReportTime: input.dailyReportTime,
      notifyBackOnline: input.notifyBackOnline,
      notifyChannelClosed: input.notifyChannelClosed,
      notifyLndDown: input.notifyLndDown,
      quietEnabled: input.quietEnabled,
      quietStart: input.quietStart,
      quietMinutes: input.quietMinutes,
    })
  },
)
