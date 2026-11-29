// Shared constants

/** Where the service's own volume is mounted inside the container */
export const dataDir = '/data'

/** Where LND's read-only credentials (readonly.macaroon, tls.cert) are mounted */
export const lndMountpoint = '/mnt/lnd'

/** StartOS root CA, written into the container on every start */
export const rootCaPath = '/app/startos-root-ca.crt'

export const defaultRelays = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
]
