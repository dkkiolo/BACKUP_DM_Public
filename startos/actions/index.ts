import { sdk } from '../sdk'
import { scbNow } from './scbNow'
import { reportNow } from './reportNow'
import { settings } from './settings'
import { status } from './status'
import { testDm } from './testDm'

export const actions = sdk.Actions.of()
  .addAction(settings)
  .addAction(status)
  .addAction(testDm)
  .addAction(reportNow)
  .addAction(scbNow)

