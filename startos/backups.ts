import { sdk } from './sdk'

// Settings, the bot key and the last known channel state
export const { createBackup, restoreInit } = sdk.setupBackups(
  async ({ effects }) => sdk.Backups.ofVolumes('main'),
)
