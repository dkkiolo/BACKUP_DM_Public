import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// Written by the "Statusbericht jetzt senden" action, read by the server helper
const shape = z.looseObject({
  requestedAt: z.number().int().catch(0),
})

export const reportRequestJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'reportRequest.json' },
  shape,
)
