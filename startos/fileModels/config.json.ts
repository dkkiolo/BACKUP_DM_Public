import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { defaultRelays } from '../utils'

const shape = z.looseObject({
  // Nostr
  recipientNpub: z.string().catch(''),
  relays: z.array(z.string()).catch(defaultRelays),

  // Channel checks
  intervalMinutes: z.number().int().min(1).max(1440).catch(15),
  offlineAfterChecks: z.number().int().min(1).max(20).catch(1),
  reminderHours: z.number().int().min(0).max(168).catch(6),
  notifyBackOnline: z.boolean().catch(true),
  notifyChannelClosed: z.boolean().catch(true),
  notifyLndDown: z.boolean().catch(true),
  notifyOnStart: z.boolean().catch(true),

  // Quiet window (e.g. while the nightly StartOS backup stops LND)
  quietEnabled: z.boolean().catch(true),
  quietStart: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .catch('04:00'),
  quietMinutes: z.number().int().min(0).max(720).catch(60),

  timezone: z.string().catch('Europe/Berlin'),
})

export type Config = z.infer<typeof shape>

export const configJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'config.json' },
  shape,
)
