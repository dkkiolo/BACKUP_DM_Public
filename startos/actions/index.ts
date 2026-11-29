import { sdk } from '../sdk'
import { backupNow } from './backupNow'
import { backupSettings } from './backupSettings'
import { settings } from './settings'
import { status } from './status'
import { testDm } from './testDm'

export const actions = sdk.Actions.of()
  .addAction(settings)
  .addAction(status)
  .addAction(testDm)
  .addAction(backupSettings)
  .addAction(backupNow)
