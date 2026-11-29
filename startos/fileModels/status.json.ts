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
  scbSent: z.string().catch(''),
})

export type Status = z.infer<typeof shape>

export const statusJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'status.json' },
  shape,
)
