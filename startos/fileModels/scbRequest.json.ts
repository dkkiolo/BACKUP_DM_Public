import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// Written by the "Kanal-Sicherung jetzt speichern" action, read by the server helper
const shape = z.looseObject({
  requestedAt: z.number().int().catch(0),
})

export const scbRequestJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'scbRequest.json' },
  shape,
)
