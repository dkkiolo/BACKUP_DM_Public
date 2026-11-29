import { utils } from '@start9labs/start-sdk'
import { settings } from '../actions/settings'
import { configJson } from '../fileModels/config.json'
import { storeJson } from '../fileModels/store.json'
import { sdk } from '../sdk'

export const seedFiles = sdk.setupOnInit(async (effects) => {
  // Fill every missing setting with its default
  await configJson.merge(effects, {})

  // The bot's own Nostr key – generated once per install
  const secret = await storeJson.read((s) => s.botSecret).once()
  if (!secret || !/^[0-9a-f]{64}$/.test(secret)) {
    await storeJson.merge(effects, {
      botSecret: utils.getDefaultString({ charset: 'a-f,0-9', len: 64 }),
    })
  }
})

export const taskSettings = sdk.setupOnInit(async (effects) => {
  const npub = await configJson.read((c) => c.recipientNpub).const(effects)
  if (!npub) {
    await sdk.action.createOwnTask(effects, settings, 'critical', {
      reason: 'Trag deine npub ein, damit der Wächter dir Nachrichten schicken kann',
    })
  }
})
