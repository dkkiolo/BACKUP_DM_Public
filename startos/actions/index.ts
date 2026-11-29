import { sdk } from '../sdk'
import { scbNow } from './scbNow'
import { scbSettings } from './scbSettings'
import { reportNow } from './reportNow'
import { settings } from './settings'
import { sosNow } from './sosNow'
import { sosSettings } from './sosSettings'
import { status } from './status'
import { testDm } from './testDm'

export const actions = sdk.Actions.of()
  .addAction(settings)
  .addAction(status)
  .addAction(testDm)
  .addAction(reportNow)
  .addAction(scbSettings)
  .addAction(scbNow)
  .addAction(sosSettings)
  .addAction(sosNow)
