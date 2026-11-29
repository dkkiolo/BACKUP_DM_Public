// LND-Wächter – checks LND's channels and sends Nostr DMs when something changes.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { botNpub, sendDm } from './nostr.mjs'

const DATA_DIR = process.env.DATA_DIR || '/data'
const LND_REST_URL = (process.env.LND_REST_URL || '').replace(/\/$/, '')
const LND_MACAROON = process.env.LND_MACAROON || '/mnt/lnd/readonly.macaroon'

process.on('SIGTERM', () => process.exit(0))
process.on('SIGINT', () => process.exit(0))

// ---------- files ----------------------------------------------------
const path = (f) => `${DATA_DIR}/${f}`

function readJson(f, fallback) {
  try {
    return JSON.parse(readFileSync(path(f), 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(f, value) {
  const tmp = path(`.${f}.tmp`)
  writeFileSync(tmp, JSON.stringify(value, null, 2))
  renameSync(tmp, path(f))
}

const cfg = readJson('config.json', {})
const store = readJson('store.json', {})
const tz = cfg.timezone || 'Europe/Berlin'
const minChecks = Math.max(1, Number(cfg.offlineAfterChecks) || 1)
const intervalMs = Math.max(1, Number(cfg.intervalMinutes) || 15) * 60_000

const state = Object.assign(
  { offline: {}, lndDown: 0, lndDownAlerted: false, channelCount: null, lastReminder: 0 },
  readJson('state.json', {}),
)

const status = Object.assign(
  {
    lastCheck: '',
    lndOk: false,
    alias: '',
    active: 0,
    inactive: 0,
    pending: 0,
    synced: false,
    offline: [],
    quiet: false,
    lastError: '',
    botNpub: '',
    lastDm: '',
    lastDmError: '',
    events: [],
  },
  readJson('status.json', {}),
)

// ---------- helpers ---------------------------------------------------
const fmt = (d = new Date()) =>
  d.toLocaleString('de-DE', {
    timeZone: tz,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const sats = (v) => `${Number(v || 0).toLocaleString('de-DE')} sats`

function log(text) {
  console.log(`[${fmt()}] ${text}`)
}

function addEvent(text) {
  status.events = [{ time: fmt(), text }, ...(status.events || [])].slice(0, 30)
}

function save() {
  try {
    writeJson('state.json', state)
    writeJson('status.json', status)
  } catch (e) {
    log(`Konnte Status nicht speichern: ${e.message}`)
  }
}

function minutesOfDay(d) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
  return h * 60 + m
}

function inQuietWindow(d) {
  if (!cfg.quietEnabled || !(Number(cfg.quietMinutes) > 0)) return false
  const [hh, mm] = String(cfg.quietStart || '04:00').split(':').map(Number)
  const start = hh * 60 + mm
  const end = (start + Number(cfg.quietMinutes)) % 1440
  const now = minutesOfDay(d)
  return start < end ? now >= start && now < end : now >= start || now < end
}

async function lnd(apiPath) {
  if (!LND_REST_URL) throw new Error('LND ist nicht installiert oder noch nicht erreichbar')
  if (!existsSync(LND_MACAROON)) {
    throw new Error('Kein Zugang zu LND (Macaroon fehlt – ist die LND-Wallet entsperrt?)')
  }
  const macaroon = readFileSync(LND_MACAROON).toString('hex')
  const res = await fetch(`${LND_REST_URL}${apiPath}`, {
    headers: { 'Grpc-Metadata-macaroon': macaroon },
    signal: AbortSignal.timeout(20_000),
  })
  const body = await res.text()
  if (!res.ok) throw new Error(`LND antwortet mit HTTP ${res.status}: ${body.slice(0, 200)}`)
  return JSON.parse(body)
}

// One line that says how Lightning is doing right now - first line of every DM
function lightningLine() {
  if (!status.lastCheck) return '⚪ Lightning: noch nicht geprüft'
  if (!status.lndOk) return '🔴 Lightning: LND antwortet nicht!'
  const total = (status.active || 0) + (status.inactive || 0)
  if (status.inactive > 0) {
    const names = (status.offline || []).map((c) => c.name).slice(0, 5).join(', ')
    return `🔴 Lightning: ${status.inactive} von ${total} Kanälen offline${names ? ` (${names})` : ''}`
  }
  if (!status.synced) return `🟠 Lightning: noch nicht synchron mit der Blockchain – ${total}/${total} Kanäle online`
  if (total === 0) return '🟢 Lightning: LND läuft (noch keine Kanäle)'
  return `🟢 Lightning: alles ok – ${total}/${total} Kanäle online`
}

// Sends one DM. Returns true when at least one relay accepted it.
async function trySend(fullText) {
  try {
    const r = await sendDm({
      secretHex: store.botSecret,
      recipientNpub: cfg.recipientNpub,
      relays: cfg.relays || [],
      text: fullText,
    })
    if (r.ok) {
      status.lastDm = `${fmt()} (${r.relaysOk}/${r.relaysTotal} Relays)`
      status.lastDmError = r.errors.join('; ')
      log(`DM gesendet an ${r.relaysOk}/${r.relaysTotal} Relays`)
      return true
    }
    status.lastDmError = `${fmt()}: ${r.errors.join('; ')}`
    log(`DM fehlgeschlagen: ${r.errors.join('; ')}`)
  } catch (e) {
    status.lastDmError = `${fmt()}: ${e.message}`
    log(`DM fehlgeschlagen: ${e.message}`)
  }
  return false
}

// If no relay accepted a message, it is queued (state.outbox, kept across
// restarts) and sent again until it gets through - for up to 3 days.
const OUTBOX_MAX = 50
const OUTBOX_MAX_AGE_MS = 3 * 24 * 3_600_000

async function notify(text) {
  if (!cfg.recipientNpub) {
    log('Keine npub eingetragen – Nachricht nicht gesendet')
    return
  }
  if (!store.botSecret) {
    log('Kein Bot-Schlüssel – Nachricht nicht gesendet')
    return
  }
  const full = `${text}\n🕒 ${fmt()}`
  // Keep the order: while older messages are still waiting, queue this one too
  if ((state.outbox || []).length === 0 && (await trySend(full))) return
  state.outbox = [...(state.outbox || []), { text: full, since: Date.now(), tries: 1 }].slice(-OUTBOX_MAX)
  status.outbox = state.outbox.length
  log(`Nachricht in die Warteschlange gelegt (${state.outbox.length} wartend)`)
  save()
}

async function retryOutbox() {
  const queue = state.outbox || []
  if (queue.length === 0 || !cfg.recipientNpub || !store.botSecret) return
  const now = Date.now()
  const fresh = queue.filter((m) => now - m.since < OUTBOX_MAX_AGE_MS)
  if (fresh.length < queue.length) addEvent(`${queue.length - fresh.length} Nachricht(en) nach 3 Tagen ohne Zustellung verworfen`)
  while (fresh.length) {
    const m = fresh[0]
    m.tries = (m.tries || 1) + 1
    const ok = await trySend(`📬 Nachgereicht (konnte vorher nicht zugestellt werden):\n\n${m.text}`)
    if (!ok) break // relays still unreachable - try again next minute
    fresh.shift()
  }
  state.outbox = fresh
  status.outbox = fresh.length
  save()
}

// ---------- channel backup via Nostr DM ----------------------------------
// The app fetches LND's multi-channel backup (same content as channel.backup)
// over REST with the read-only macaroon, keeps a copy in its own volume and
// sends it to the owner as an encrypted Nostr DM: when the set of channels
// changes, once a day and on request. In an emergency the base64 text goes
// straight into LND's "Restore Channels from File" action.
const SCB_DIR = 'kanal-sicherung'
const SCB_CHUNK = 60_000 // NIP-44 allows ~64 KB of text per message

function readKv(f) {
  try {
    const out = {}
    for (const line of readFileSync(path(f), 'utf8').split('\n')) {
      const i = line.indexOf('=')
      if (i > 0 && !line.startsWith('#')) out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
    }
    return out
  } catch {
    return null
  }
}

// LND encrypts every export with a fresh nonce, so the bytes differ on every
// call even when nothing changed. A "change" is a change of the channel set.
let scbKey = readKv(`${SCB_DIR}/info.txt`)?.channelset || ''
let scbB64 = ''
let scbChannels = 0

function channelSetKey(points) {
  const ids = (Array.isArray(points) ? points : [])
    .map((p) =>
      typeof p === 'string'
        ? p
        : `${p?.funding_txid_str || p?.funding_txid_bytes || ''}:${p?.output_index ?? ''}`,
    )
    .sort()
  return createHash('sha256').update(ids.join(',')).digest('hex')
}

async function fetchScb() {
  try {
    const res = await lnd('/v1/channels/backup')
    const multi = res?.multi_chan_backup
    const b64 = multi?.multi_chan_backup
    scbChannels = Array.isArray(multi?.chan_points) ? multi.chan_points.length : 0
    status.scbChannels = scbChannels
    status.scbFetched = fmt()
    status.scbError = ''
    if (!b64) return // no channels yet -> nothing to back up
    const data = Buffer.from(b64, 'base64')
    if (data.length === 0) return
    scbB64 = data.toString('base64')
    const key = channelSetKey(multi?.chan_points)
    if (key === scbKey && existsSync(path(`${SCB_DIR}/channel.backup`))) return

    mkdirSync(path(SCB_DIR), { recursive: true, mode: 0o755 })
    const tmp = path(`${SCB_DIR}/.channel.backup.tmp`)
    writeFileSync(tmp, data, { mode: 0o644 })
    renameSync(tmp, path(`${SCB_DIR}/channel.backup`))
    const hash = createHash('sha256').update(data).digest('hex')
    writeFileSync(
      path(`${SCB_DIR}/.info.txt.tmp`),
      `sha256=${hash}\nchannelset=${key}\nchannels=${scbChannels}\ncreated=${Math.floor(Date.now() / 1000)}\n`,
      { mode: 0o644 },
    )
    renameSync(path(`${SCB_DIR}/.info.txt.tmp`), path(`${SCB_DIR}/info.txt`))
    if (scbKey) addEvent(`Kanäle haben sich geändert – neue Sicherung (${scbChannels} Kanäle)`)
    scbKey = key
    log(`Neue Kanal-Sicherung von LND (${scbChannels} Kanäle)`)
  } catch (e) {
    status.scbError = e.message
  }
}

const reasonText = (r) =>
  r === 'aenderung' ? 'Kanäle haben sich geändert' : r === 'manuell' ? 'von Hand angefordert' : 'tägliche Sicherung'

async function sendScb(reason) {
  const lines = scbB64.match(/.{1,76}/g) || []
  const parts = []
  let cur = []
  let len = 0
  for (const l of lines) {
    if (len + l.length + 1 > SCB_CHUNK && cur.length) {
      parts.push(cur)
      cur = []
      len = 0
    }
    cur.push(l)
    len += l.length + 1
  }
  if (cur.length) parts.push(cur)

  for (let i = 0; i < parts.length; i++) {
    const partInfo = parts.length > 1 ? ` – Teil ${i + 1} von ${parts.length}` : ''
    const head = [
      `💾 Kanal-Sicherung (channel.backup)${partInfo}`,
      `${reasonText(reason)} · ${scbChannels} Kanäle`,
      '',
      'Nur mit deinem LND-Wallet (24 Wörter) nutzbar. Im Notfall den Zeichenblock unten komplett kopieren und in LND → Aktionen → „Kanäle aus Datei wiederherstellen“ einfügen. Immer die NEUESTE Nachricht verwenden.',
    ]
    if (parts.length > 1) head.push('Alle Teile der Reihe nach hintereinander einfügen.')
    await notify(`${head.join('\n')}\n\n${parts[i].join('\n')}\n`)
  }
  state.scbSentKey = scbKey
  state.scbSentDay = todayLocal()
  status.scbSent = `${fmt()} (${reasonText(reason)})`
  addEvent(`Kanal-Sicherung per DM gesendet (${reasonText(reason)})`)
  save()
}

async function maybeSendScb() {
  if (cfg.scbNostr === false || !scbB64) return

  // "Kanal-Sicherung jetzt senden" (action) -> scbRequest.json
  const req = Number(readJson('scbRequest.json', {})?.requestedAt) || 0
  if (req && req !== state.lastScbRequest) {
    state.lastScbRequest = req
    save()
    if (Date.now() - req < 24 * 3_600_000) return sendScb('manuell')
  }

  if (cfg.scbNostrOnChange !== false && scbKey && scbKey !== state.scbSentKey) {
    return sendScb('aenderung')
  }

  if (cfg.scbNostrDaily !== false && state.scbSentDay !== todayLocal()) {
    const t = /^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.dailyReportTime || '') ? cfg.dailyReportTime : '09:00'
    const [hh, mm] = t.split(':').map(Number)
    if (minutesOfDay(new Date()) >= hh * 60 + mm && state.lastReportDay === todayLocal()) {
      return sendScb('taeglich') // right after the daily report
    }
  }
}

// ---------- the check -------------------------------------------------
async function check() {
  const now = new Date()

  status.quiet = inQuietWindow(now)
  if (status.quiet) {
    log('Ruhezeit – keine Prüfung')
    save()
    save()
    return
  }

  status.lastCheck = fmt(now)
  const parts = []

  // 1. Does LND answer?
  let info, list
  try {
    info = await lnd('/v1/getinfo')
    list = await lnd('/v1/channels?inactive_only=true&peer_alias_lookup=true')
  } catch (e) {
    state.lndDown += 1
    status.lndOk = false
    status.lastError = e.message
    log(`LND nicht erreichbar (${state.lndDown}. Mal): ${e.message}`)
    if (state.lndDown >= minChecks && !state.lndDownAlerted) {
      state.lndDownAlerted = true
      addEvent('LND antwortet nicht')
      if (cfg.notifyLndDown !== false) {
        parts.push(`LND auf deinem Start9 antwortet nicht.\nGrund: ${e.message}\nBitte in StartOS nachsehen, ob der LND-Dienst läuft.`)
      }
    }
    save()
    if (parts.length) await notify(`${lightningLine()}\n\n${parts.join('\n\n')}`)
    save()
    return
  }

  if (state.lndDownAlerted) {
    addEvent('LND antwortet wieder')
    if (cfg.notifyLndDown !== false) parts.push('LND antwortet wieder.')
  }
  state.lndDown = 0
  state.lndDownAlerted = false

  const active = Number(info.num_active_channels) || 0
  const inactive = Number(info.num_inactive_channels) || 0
  const pending = Number(info.num_pending_channels) || 0
  const total = active + inactive

  // 2. Compare offline channels with the last check
  const current = new Map()
  for (const ch of list.channels || []) {
    if (!ch.channel_point) continue
    current.set(ch.channel_point, {
      name: ch.peer_alias || `${String(ch.remote_pubkey || '?').slice(0, 16)}…`,
      capacity: String(ch.capacity || '0'),
    })
  }

  const newly = []
  const stillOffline = []
  const back = []
  const nextOffline = {}

  for (const [cp, ch] of current) {
    const prev = state.offline[cp]
    const entry = {
      ...ch,
      count: (prev?.count || 0) + 1,
      since: prev?.since || fmt(now),
      alerted: prev?.alerted || false,
    }
    if (entry.count >= minChecks) {
      const line = `• ${entry.name} (${sats(entry.capacity)})`
      stillOffline.push(line)
      if (!entry.alerted) {
        entry.alerted = true
        newly.push(line)
        addEvent(`Kanal offline: ${entry.name}`)
      }
    }
    nextOffline[cp] = entry
  }

  for (const [cp, prev] of Object.entries(state.offline)) {
    if (!current.has(cp) && prev.alerted) {
      back.push(`• ${prev.name}`)
      addEvent(`Wieder online: ${prev.name}`)
    }
  }
  state.offline = nextOffline

  // 3. Did a channel disappear?
  if (state.channelCount !== null && total < state.channelCount) {
    addEvent(`Kanäle: ${state.channelCount} → ${total}`)
    if (cfg.notifyChannelClosed !== false) {
      parts.push(
        `⚠️ Anzahl der Kanäle ist gesunken: ${state.channelCount} → ${total}. Wurde ein Kanal geschlossen?`,
      )
    }
  }
  state.channelCount = total

  if (newly.length) parts.push(`Neu offline:\n${newly.join('\n')}`)
  if (back.length && (cfg.notifyBackOnline !== false)) parts.push(`Wieder online:\n${back.join('\n')}`)

  // 4. Reminder while something stays offline
  const reminderMs = (Number(cfg.reminderHours) || 0) * 3_600_000
  if (newly.length) {
    state.lastReminder = now.getTime()
  } else if (stillOffline.length && reminderMs > 0 && now.getTime() - (state.lastReminder || 0) >= reminderMs) {
    parts.push(`⏰ Erinnerung – immer noch offline:\n${stillOffline.join('\n')}`)
    state.lastReminder = now.getTime()
  }

  // 5. Status for the StartOS UI
  Object.assign(status, {
    lndOk: true,
    alias: info.alias || '',
    active,
    inactive,
    pending,
    synced: Boolean(info.synced_to_chain),
    lastError: '',
    offline: Object.values(nextOffline).map((c) => ({
      name: c.name,
      capacity: c.capacity,
      since: c.since,
    })),
  })
  log(`Kanäle: ${active} online, ${inactive} offline, ${pending} ausstehend`)

  save()
  if (parts.length) await notify(`${lightningLine()}\n\n${parts.join('\n\n')}`)
  save()
}

// ---------- start -------------------------------------------------------
if (store.botSecret) {
  try {
    status.botNpub = botNpub(store.botSecret)
  } catch (e) {
    log(`Bot-Schlüssel ungültig: ${e.message}`)
  }
}
log(`LND-Wächter startet – Prüfintervall ${intervalMs / 60_000} Minuten`)
if (!cfg.recipientNpub) log('Hinweis: Noch keine npub eingetragen (Aktion „Einstellungen“).')

async function loop() {
  try {
    await check()
  } catch (e) {
    log(`Unerwarteter Fehler: ${e.stack || e.message}`)
    status.lastError = e.message
    save()
  }
  setTimeout(loop, intervalMs)
}

// ---------- daily status report -----------------------------------------
function todayLocal(d = new Date()) {
  return d.toLocaleDateString('sv-SE', { timeZone: tz }) // YYYY-MM-DD
}

function dailyReportText() {
  const lines = ['📋 Täglicher Statusbericht', '', lightningLine()]
  if (status.lndOk) {
    lines.push(`⛓️ Synchron mit der Blockchain: ${status.synced ? 'ja' : 'NEIN'}`)
    if (status.pending > 0) lines.push(`⏳ Ausstehende Kanäle: ${status.pending}`)
    for (const c of status.offline || []) lines.push(`   • offline: ${c.name} (${sats(c.capacity)}, seit ${c.since})`)
  } else if (status.lastError) {
    lines.push(`Grund: ${status.lastError}`)
  }
  if (cfg.scbNostr !== false) {
    lines.push(
      status.scbSent
        ? `💾 Kanal-Sicherung per DM: zuletzt ${status.scbSent}`
        : '💾 Kanal-Sicherung per DM: noch keine gesendet',
    )
  }
  // Reminder for the full StartOS backup (the app cannot start it itself)
  const remindDays = Number(cfg.startosReminderDays ?? 7)
  if (remindDays > 0 && Date.now() - (state.lastStartosReminder || 0) >= remindDays * 86_400_000 - 3_600_000) {
    state.lastStartosReminder = Date.now()
    lines.push(
      '🗄️ Erinnerung: Mach ein StartOS-Backup (StartOS → System → Backups → Backup erstellen → USB-Stick). Es enthält LND komplett mit Wallet.',
    )
  }
  if (status.lastDmError) lines.push(`📨 Letzter DM-Fehler: ${status.lastDmError}`)
  lines.push('', `Letzte Prüfung: ${status.lastCheck || '–'}`)
  return lines.join('\n')
}

async function sendReport(why) {
  await notify(dailyReportText())
  addEvent(why)
  save()
}

async function maybeDailyReport() {
  // "Statusbericht jetzt senden" (action) -> reportRequest.json
  const req = Number(readJson('reportRequest.json', {})?.requestedAt) || 0
  if (req && req !== state.lastReportRequest) {
    state.lastReportRequest = req
    save()
    if (Date.now() - req < 24 * 3_600_000) await sendReport('Statusbericht auf Knopfdruck gesendet')
  }

  if (cfg.dailyReportEnabled === false) return
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.dailyReportTime || '') ? cfg.dailyReportTime : '09:00'
  const [hh, mm] = time.split(':').map(Number)
  const now = new Date()
  const today = todayLocal(now)

  // Time changed in the settings: the new time applies today already,
  // as long as it is still ahead; a time already past starts tomorrow.
  if (state.reportTime !== time) {
    if (state.reportTime !== undefined) {
      state.lastReportDay = minutesOfDay(now) < hh * 60 + mm ? '' : today
    }
    state.reportTime = time
    save()
  }

  if (state.lastReportDay === today) return
  if (minutesOfDay(now) < hh * 60 + mm) return
  if (!status.lastCheck && !status.quiet) return // wait for the first check after start
  state.lastReportDay = today
  save()
  await sendReport('Täglicher Statusbericht gesendet')
}

// Every minute: resend queued DMs, fetch the channel backup, reports
async function minuteLoop() {
  try {
    if (cfg.scbEnabled !== false) await fetchScb()
    await retryOutbox()
    await fetchScb()
    await maybeSendScb() // changed channels / request first, so the report counts it
    await maybeDailyReport()
    await maybeSendScb() // daily copy right after the report
  } catch (e) {
    log(`Fehler bei der Kanal-Sicherung: ${e.message}`)
  }
  setTimeout(minuteLoop, 60_000)
}

await loop() // first channel check, so the report never uses stale data
await minuteLoop()
