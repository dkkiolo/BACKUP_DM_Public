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

  // Daily status report
  dailyReportEnabled: z.boolean().catch(true),
  dailyReportTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .catch('09:00'),
  notifyBackOnline: z.boolean().catch(true),
  notifyChannelClosed: z.boolean().catch(true),
  notifyLndDown: z.boolean().catch(true),

  // Channel backup (channel.backup) to a USB stick, copied by server-helfer/
  scbEnabled: z.boolean().catch(true),
  scbOnChange: z.boolean().catch(true),
  scbTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .catch('04:00'),
  scbTarget: z
    .string()
    .regex(/^(auto|[A-Za-z0-9-]{1,64})$/)
    .catch('auto'),
  scbKeep: z.number().int().min(1).max(365).catch(30),

  // Daily full StartOS backup (e.g. LND), started by server-helfer/
  sosEnabled: z.boolean().catch(false),
  sosTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .catch('03:30'),
  sosAll: z.boolean().catch(false),
  sosPackages: z
    .array(z.string().regex(/^[a-z0-9-]+$/))
    .catch(['lnd']),
  sosTarget: z
    .string()
    .regex(/^(auto|(disk|cifs)-[A-Za-z0-9/_.:-]{1,100})$/)
    .catch('auto'),
  sosMaxWaitMinutes: z.number().int().min(10).max(1440).catch(120),

  // Manual quiet window (e.g. while a StartOS backup stops LND)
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
