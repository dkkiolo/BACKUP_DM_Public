import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// Written by the monitor (app/monitor.mjs), only read by the package
const channel = z.looseObject({
  name: z.string().catch('?'),
  capacity: z.string().catch('0'),
  since: z.string().catch(''),
})

const event = z.looseObject({
  time: z.string().catch(''),
  text: z.string().catch(''),
})

const shape = z.looseObject({
  lastCheck: z.string().catch(''),
  lndOk: z.boolean().catch(false),
  alias: z.string().catch(''),
  active: z.number().catch(0),
  inactive: z.number().catch(0),
  pending: z.number().catch(0),
  synced: z.boolean().catch(false),
  offline: z.array(channel).catch([]),
  quiet: z.boolean().catch(false),
  lastError: z.string().catch(''),
  botNpub: z.string().catch(''),
  lastDm: z.string().catch(''),
  lastDmError: z.string().catch(''),
  outbox: z.number().catch(0),
  events: z.array(event).catch([]),

  // Channel backup
  scbChannels: z.number().catch(0),
  scbFetched: z.string().catch(''),
  scbError: z.string().catch(''),
  helperOk: z.boolean().catch(false),
  helperLastSeen: z.string().catch(''),
  usbDevices: z
    .array(
      z.looseObject({
        uuid: z.string().catch(''),
        label: z.string().catch(''),
        size: z.string().catch(''),
        fstype: z.string().catch(''),
      }),
    )
    .catch([]),
  helperHasPassword: z.boolean().catch(false),
  usbFree: z.number().catch(-1),
  usbTotal: z.number().catch(0),
  usbName: z.string().catch(''),
  usbAt: z.string().catch(''),
  sosTargets: z.array(z.string()).catch([]),
  sosRunning: z.boolean().catch(false),
  lastSos: z
    .looseObject({
      state: z.string().catch(''),
      time: z.string().catch(''),
      minutes: z.string().catch(''),
      message: z.string().catch(''),
    })
    .nullable()
    .catch(null),
  lastBackup: z
    .looseObject({
      state: z.string().catch(''),
      time: z.string().catch(''),
      reason: z.string().catch(''),
      file: z.string().catch(''),
      message: z.string().catch(''),
    })
    .nullable()
    .catch(null),
})

export type Status = z.infer<typeof shape>

export const statusJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'status.json' },
  shape,
)
