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

  // Channel backup (channel.backup) sent as encrypted Nostr DM
  scbNostr: z.boolean().catch(true),
  scbNostrOnChange: z.boolean().catch(true),
  scbNostrDaily: z.boolean().catch(true),

  // Reminder in the daily report to make a full StartOS backup (0 = off)
  startosReminderDays: z.number().int().min(0).max(90).catch(7),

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
