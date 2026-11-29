import { configJson } from '../fileModels/config.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

const { InputSpec, Value } = sdk

const knownPackages = ['lnd', 'ride-the-lightning', 'lnd-waechter'] as const
type KnownPackage = (typeof knownPackages)[number]
const isKnownPackage = (p: string): p is KnownPackage =>
  (knownPackages as readonly string[]).includes(p)

const targetSelect = Value.dynamicSelect(async ({ effects }) => {
  const targets = (await statusJson.read((s) => s.sosTargets).once()) ?? []
  const values: Record<string, string> = {
    auto: 'Automatisch (erster angesteckter USB-Datenträger)',
  }
  for (const t of targets) values[t] = t
  return {
    name: 'Backup-Ziel',
    description:
      'Wohin StartOS das Backup schreibt. Die Liste kommt vom Backup-Helfer auf dem Server. Ist dein USB-Stick nicht dabei, steck ihn an und öffne diese Einstellungen nach ein paar Minuten erneut.',
    values,
    default: 'auto',
  }
})

export const sosInputSpec = InputSpec.of({
  sosEnabled: Value.toggle({
    name: 'Tägliches StartOS-Backup',
    description:
      'Jeden Tag ein vollständiges StartOS-Backup (z. B. von LND mit Wallet, Seed und Kanälen) auf den USB-Stick. Nur damit lässt sich LND auf StartOS komplett wiederherstellen. Der Backup-Helfer braucht dafür einmal dein StartOS-Passwort (siehe Anleitung).',
    default: false,
  }),
  sosTime: Value.text({
    name: 'Uhrzeit',
    description:
      'Uhrzeit im Format HH:MM (deutsche Zeit). Während des Backups stoppt StartOS die gesicherten Dienste für ein paar Minuten, also am besten nachts. War der Server da aus, wird es bis zu 3 Stunden später nachgeholt.',
    required: true,
    default: '03:30',
    placeholder: '03:30',
    patterns: [
      {
        regex: '^([01][0-9]|2[0-3]):[0-5][0-9]$',
        description: 'Format HH:MM, z. B. 03:30',
      },
    ],
  }),
  sosAll: Value.toggle({
    name: 'Alle Dienste sichern',
    description:
      'An: alle installierten Dienste werden gesichert. Aus: nur die unten ausgewählten.',
    default: false,
  }),
  sosPackages: Value.multiselect({
    name: 'Diese Dienste sichern',
    description:
      'Gilt nur, wenn „Alle Dienste sichern“ aus ist. LND ist das Wichtigste – es enthält dein Wallet.',
    values: {
      lnd: 'LND',
      'ride-the-lightning': 'Ride The Lightning',
      'lnd-waechter': 'LND-Wächter (diese App)',
    },
    default: ['lnd'],
  }),
  sosTarget: targetSelect,
  sosMaxWaitMinutes: Value.number({
    name: 'Höchstens warten',
    description:
      'So lange wird auf das Ergebnis von StartOS gewartet. Solange pausiert auch die Kanal-Prüfung, damit du keinen Fehlalarm bekommst.',
    required: true,
    default: 120,
    min: 10,
    max: 1440,
    step: 10,
    integer: true,
    units: 'Minuten',
    placeholder: null,
  }),
})

export const sosSettings = sdk.Action.withInput(
  // id
  'sos-settings',

  // metadata
  async ({ effects }) => ({
    name: 'StartOS-Backup (täglich)',
    description:
      'Tägliches vollständiges StartOS-Backup von LND (und optional RTL) auf den USB-Stick einstellen',
    warning: null,
    allowedStatuses: 'any',
    group: 'StartOS-Backup',
    visibility: 'enabled',
  }),

  // form
  sosInputSpec,

  // prefill
  async ({ effects }) => {
    const c = await configJson.read().once()
    if (!c) return {}
    return {
      sosEnabled: c.sosEnabled,
      sosTime: c.sosTime,
      sosAll: c.sosAll,
      sosPackages: c.sosPackages.filter(isKnownPackage),
      sosTarget: c.sosTarget,
      sosMaxWaitMinutes: c.sosMaxWaitMinutes,
    }
  },

  // save
  async ({ effects, input }) => {
    if (!input.sosAll && input.sosPackages.length === 0) {
      throw new Error(
        'Bitte mindestens einen Dienst auswählen oder „Alle Dienste sichern“ einschalten.',
      )
    }
    await configJson.merge(effects, {
      sosEnabled: input.sosEnabled,
      sosTime: input.sosTime,
      sosAll: input.sosAll,
      sosPackages: input.sosPackages,
      sosTarget: input.sosTarget,
      sosMaxWaitMinutes: input.sosMaxWaitMinutes,
    })
  },
)
