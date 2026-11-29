import { sdk } from './sdk'

// LND-Wächter has no web interface: it is configured through its actions
// and reports through Nostr DMs and the "Status anzeigen" action.
export const setInterfaces = sdk.setupInterfaces(async ({ effects }) => [])
