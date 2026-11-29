// Sending encrypted Nostr DMs (NIP-17 gift wrap)
import WebSocket from 'ws'
import { SimplePool, useWebSocketImplementation } from 'nostr-tools/pool'
import { getPublicKey } from 'nostr-tools/pure'
import * as nip17 from 'nostr-tools/nip17'
import * as nip19 from 'nostr-tools/nip19'

useWebSocketImplementation(WebSocket)

export function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16)
  return out
}

export function botNpub(secretHex) {
  return nip19.npubEncode(getPublicKey(hexToBytes(secretHex)))
}

export function decodeNpub(npub) {
  const { type, data } = nip19.decode(String(npub).trim())
  if (type !== 'npub') throw new Error(`Erwartet npub, bekommen ${type}`)
  return data
}

const withTimeout = (p, ms, label) =>
  Promise.race([
    p,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label}: Zeitüberschreitung`)), ms)),
  ])

/**
 * Sends `text` to `recipientNpub` via `relays`.
 * Returns { ok, relaysOk, relaysTotal, errors }
 */
export async function sendDm({ secretHex, recipientNpub, relays, text }) {
  const sk = hexToBytes(secretHex)
  const recipient = decodeNpub(recipientNpub)
  const wrap = nip17.wrapEvent(sk, { publicKey: recipient }, text)

  const pool = new SimplePool()
  try {
    const results = await Promise.allSettled(
      pool.publish(relays, wrap).map((p, i) => withTimeout(p, 15_000, relays[i])),
    )
    const errors = []
    results.forEach((r, i) => {
      if (r.status === 'rejected') errors.push(`${relays[i]}: ${r.reason?.message ?? r.reason}`)
    })
    const relaysOk = results.filter((r) => r.status === 'fulfilled').length
    return { ok: relaysOk > 0, relaysOk, relaysTotal: relays.length, errors }
  } finally {
    try {
      pool.close(relays)
    } catch {}
  }
}
