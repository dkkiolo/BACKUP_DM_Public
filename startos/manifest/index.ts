import { setupManifest } from '@start9labs/start-sdk'
import { long, short } from './i18n'

export const manifest = setupManifest({
  id: 'lnd-waechter',
  title: 'LND-Wächter',
  license: 'MIT',
  packageRepo: 'https://github.com/dkkiolo/BACKUP_DM_Public',
  upstreamRepo: 'https://github.com/dkkiolo/BACKUP_DM_Public',
  marketingUrl: 'https://github.com/dkkiolo/BACKUP_DM_Public',
  donationUrl: null,
  description: { short, long },
  volumes: ['main'],
  images: {
    'lnd-waechter': {
      // Built from ./Dockerfile: Node.js + the monitor in ./app
      source: { dockerBuild: {} },
      arch: ['x86_64', 'aarch64'],
      emulateMissing: false,
    },
  },
})
