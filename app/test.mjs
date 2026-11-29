// Sends one test DM and prints the result as JSON (last line of stdout).
// Run by the "Test-DM senden" action in a temporary container.
import { readFileSync } from 'node:fs'
import { botNpub, sendDm } from './nostr.mjs'

const DATA_DIR = process.env.DATA_DIR || '/data'
const readJson = (f) => JSON.parse(readFileSync(`${DATA_DIR}/${f}`, 'utf8'))

const result = { ok: false, relaysOk: 0, relaysTotal: 0, errors: [], botNpub: '' }
try {
  const config = readJson('config.json')
  const { botSecret } = readJson('store.json')
  result.botNpub = botNpub(botSecret)
  const zeit = new Date().toLocaleString('de-DE', { timeZone: config.timezone || 'Europe/Berlin' })
  const r = await sendDm({
    secretHex: botSecret,
    recipientNpub: config.recipientNpub,
    relays: config.relays,
    text: `🧪 Test vom LND-Wächter auf deinem Start9.\nWenn du das liest, funktionieren die Nachrichten. 👍\n🕒 ${zeit}`,
  })
  Object.assign(result, r)
} catch (e) {
  result.errors.push(String(e?.message ?? e))
}
console.log(JSON.stringify(result))
process.exit(0)
