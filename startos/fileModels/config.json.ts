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

  // Daily StartOS backup, carried out by the server helper (server-helfer/)
  backupEnabled: z.boolean().catch(false),
  backupTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .catch('04:00'),
  backupAll: z.boolean().catch(false),
  backupPackages: z
    .array(z.string().regex(/^[a-z0-9-]+$/))
    .catch(['lnd', 'ride-the-lightning']),
  backupTarget: z
    .string()
    .regex(/^(auto|(disk|cifs)-[A-Za-z0-9/_.:-]{1,100})$/)
    .catch('auto'),
  backupMaxWaitMinutes: z.number().int().min(10).max(1440).catch(180),

  // Manual quiet window. Checks also pause automatically while a backup runs.
  quietEnabled: z.boolean().catch(false),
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
