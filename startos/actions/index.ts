import { sdk } from '../sdk'
import { scbNow } from './scbNow'
import { scbSettings } from './scbSettings'
import { settings } from './settings'
import { status } from './status'
import { testDm } from './testDm'

export const actions = sdk.Actions.of()
  .addAction(settings)
  .addAction(status)
  .addAction(testDm)
  .addAction(scbSettings)
  .addAction(scbNow)
