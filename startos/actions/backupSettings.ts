import { configJson } from '../fileModels/config.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

const { InputSpec, Value } = sdk

const knownPackages = ['lnd', 'ride-the-lightning', 'lnd-waechter'] as const
type KnownPackage = (typeof knownPackages)[number]
const isKnownPackage = (p: string): p is KnownPackage =>
  (knownPackages as readonly string[]).includes(p)

const targetSelect = Value.dynamicSelect(async ({ effects }) => {
  const targets = (await statusJson.read((s) => s.backupTargets).once()) ?? []
  const values: Record<string, string> = {
    auto: 'Automatisch (erster angesteckter USB-Datenträger)',
  }
  for (const t of targets) values[t] = t
  return {
    name: 'Backup-Ziel',
    description:
      'Wohin gesichert wird. Die Liste kommt vom Backup-Helfer auf dem Server. Ist dein USB-Stick nicht dabei, steck ihn an und öffne diese Einstellungen nach ein paar Minuten erneut.',
    values,
    default: 'auto',
  }
})

export const backupInputSpec = InputSpec.of({
  backupEnabled: Value.toggle({
    name: 'Tägliches Backup',
    description:
      'Startet jeden Tag zur eingestellten Uhrzeit ein StartOS-Backup. Dafür muss einmal der Backup-Helfer auf dem Server installiert sein (siehe Anleitung).',
    default: false,
  }),
  backupTime: Value.text({
    name: 'Uhrzeit',
    description:
      'Uhrzeit im Format HH:MM (deutsche Zeit). Während des Backups stoppt StartOS die gesicherten Dienste kurz, also am besten nachts.',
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
  backupAll: Value.toggle({
    name: 'Alle Dienste sichern',
    description:
      'An: alle installierten Dienste werden gesichert. Aus: nur die unten ausgewählten.',
    default: false,
  }),
  backupPackages: Value.multiselect({
    name: 'Diese Dienste sichern',
    description: 'Gilt nur, wenn „Alle Dienste sichern“ aus ist.',
    values: {
      lnd: 'LND',
      'ride-the-lightning': 'Ride The Lightning',
      'lnd-waechter': 'LND-Wächter (diese App)',
    },
    default: ['lnd', 'ride-the-lightning'],
  }),
  backupTarget: targetSelect,
  backupMaxWaitMinutes: Value.number({
    name: 'Höchstens warten',
    description:
      'So lange wird auf das Ergebnis von StartOS gewartet. Solange pausiert auch die Kanal-Prüfung.',
    required: true,
    default: 180,
    min: 10,
    max: 1440,
    step: 10,
    integer: true,
    units: 'Minuten',
    placeholder: null,
  }),
})

export const backupSettings = sdk.Action.withInput(
  // id
  'backup-settings',

  // metadata
  async ({ effects }) => ({
    name: 'Backup-Einstellungen',
    description:
      'Tägliches Backup von LND und Ride The Lightning auf den USB-Stick einstellen',
    warning: null,
    allowedStatuses: 'any',
    group: 'Backup',
    visibility: 'enabled',
  }),

  // form
  backupInputSpec,

  // prefill
  async ({ effects }) => {
    const c = await configJson.read().once()
    if (!c) return {}
    return {
      backupEnabled: c.backupEnabled,
      backupTime: c.backupTime,
      backupAll: c.backupAll,
      backupPackages: c.backupPackages.filter(isKnownPackage),
      backupTarget: c.backupTarget,
      backupMaxWaitMinutes: c.backupMaxWaitMinutes,
    }
  },

  // save
  async ({ effects, input }) => {
    if (!input.backupAll && input.backupPackages.length === 0) {
      throw new Error(
        'Bitte mindestens einen Dienst auswählen oder „Alle Dienste sichern“ einschalten.',
      )
    }
    await configJson.merge(effects, {
      backupEnabled: input.backupEnabled,
      backupTime: input.backupTime,
      backupAll: input.backupAll,
      backupPackages: input.backupPackages,
      backupTarget: input.backupTarget,
      backupMaxWaitMinutes: input.backupMaxWaitMinutes,
    })
  },
)
