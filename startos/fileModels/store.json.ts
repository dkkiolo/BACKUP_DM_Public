import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// StartOS-side state that is never shown in a form
const shape = z.looseObject({
  // Secret key (hex) of the bot that sends the DMs. Generated at install.
  botSecret: z.string().catch(''),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'store.json' },
  shape,
)
