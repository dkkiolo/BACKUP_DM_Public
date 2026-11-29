import { depLndDescription } from './manifest/i18n'
import { sdk } from './sdk'

export const dependencies = sdk.Dependencies.of().addDependency(
  sdk.Dependency.required('lnd', {
    description: depLndDescription,
    metadata: {
      title: 'LND',
      icon: 'https://raw.githubusercontent.com/Start9Labs/lnd-startos/6a24e93761aa9046d427d0e62021defcaf9b47f3/icon.svg',
    },
    // First LND release that publishes the read-only credential tier
    versionRange: '>=0.21.6-beta:3',
    // 'exists', not 'running': the watcher must keep running when LND stops,
    // otherwise it could not report exactly that.
    kind: 'exists',
  }),
)
