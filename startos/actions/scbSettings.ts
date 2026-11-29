import { configJson } from '../fileModels/config.json'
import { statusJson } from '../fileModels/status.json'
import { sdk } from '../sdk'

const { InputSpec, Value } = sdk

const targetSelect = Value.dynamicSelect(async ({ effects }) => {
  const devices = (await statusJson.read((s) => s.usbDevices).once()) ?? []
  const values: Record<string, string> = {
    auto: 'Automatisch (erster angesteckter USB-Stick)',
  }
  for (const d of devices) {
    if (d.uuid) values[d.uuid] = `${d.label || 'ohne Namen'} · ${d.size} · ${d.fstype}`
  }
  return {
    name: 'USB-Stick',
    description:
      'Auf welchen USB-Stick gesichert wird. Die Liste kommt vom Backup-Helfer auf dem Server. Ist dein Stick nicht dabei, steck ihn an und öffne diese Einstellungen nach ein paar Minuten erneut.',
    values,
    default: 'auto',
  }
})

export const scbInputSpec = InputSpec.of({
  scbEnabled: Value.toggle({
    name: 'Kanal-Sicherung auf USB-Stick',
    description:
      'Kopiert die Kanal-Sicherung von LND (channel.backup) auf den USB-Stick am Server. LND läuft dabei ganz normal weiter. Dafür muss einmal der Backup-Helfer auf dem Server installiert sein (siehe Anleitung).',
    default: true,
  }),
  scbOnChange: Value.toggle({
    name: 'Sofort sichern, wenn sich die Kanäle ändern',
    description:
      'Empfohlen: Wird ein Kanal geöffnet oder geschlossen, landet die neue Sicherung innerhalb weniger Minuten auf dem Stick.',
    default: true,
  }),
  scbTime: Value.text({
    name: 'Zusätzlich täglich um',
    description:
      'Einmal am Tag wird die Sicherung auf jeden Fall kopiert, auch ohne Änderung. So merkst du schnell, wenn der Stick fehlt oder defekt ist. Format HH:MM (deutsche Zeit).',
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
  scbTarget: targetSelect,
  scbKeep: Value.number({
    name: 'Ältere Kopien behalten',
    description:
      'So viele datierte Kopien bleiben auf dem Stick. Die neueste liegt immer zusätzlich als „channel.backup“ dort.',
    required: true,
    default: 30,
    min: 1,
    max: 365,
    step: 1,
    integer: true,
    units: 'Kopien',
    placeholder: null,
  }),
})

export const scbSettings = sdk.Action.withInput(
  // id
  'scb-settings',

  // metadata
  async ({ effects }) => ({
    name: 'Kanal-Sicherung (USB)',
    description:
      'Automatische Sicherung deiner Kanäle (channel.backup) auf den USB-Stick einstellen',
    warning: null,
    allowedStatuses: 'any',
    group: 'Kanal-Sicherung',
    visibility: 'enabled',
  }),

  // form
  scbInputSpec,

  // prefill
  async ({ effects }) => {
    const c = await configJson.read().once()
    if (!c) return {}
    return {
      scbEnabled: c.scbEnabled,
      scbOnChange: c.scbOnChange,
      scbTime: c.scbTime,
      scbTarget: c.scbTarget,
      scbKeep: c.scbKeep,
    }
  },

  // save
  async ({ effects, input }) => {
    await configJson.merge(effects, {
      scbEnabled: input.scbEnabled,
      scbOnChange: input.scbOnChange,
      scbTime: input.scbTime,
      scbTarget: input.scbTarget,
      scbKeep: input.scbKeep,
    })
  },
)
