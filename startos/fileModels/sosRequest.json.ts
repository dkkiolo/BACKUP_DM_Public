import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// Written by the "StartOS-Backup jetzt starten" action, read by the server helper
const shape = z.looseObject({
  requestedAt: z.number().int().catch(0),
})

export const sosRequestJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'sosRequest.json' },
  shape,
)
