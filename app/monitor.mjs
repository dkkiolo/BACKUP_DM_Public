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

// ---------- channel backup: LND -> volume -> server helper -> USB -------
// The app fetches LND's multi-channel backup (same content as channel.backup)
// over REST with the read-only macaroon and stores it in this volume.
// The helper (server-helfer/helfer.sh) runs on the StartOS host, finds this
// volume by the marker file, copies kanal-sicherung/channel.backup to the USB
// stick and reports back. Plain key=value files only, nothing is executed.
const MARKER = '.lnd-waechter-volume'
const HOST_CONF = 'backup-host.conf'
const HOST_STATUS = 'host-status.txt'
const BACKUP_RESULT = 'backup-result.txt'
const SOS_RESULT = 'startos-backup-result.txt'
const LOW_SPACE_MIN_B = 3 * 1024 ** 3 // warn below 3 GB free ...
const LOW_SPACE_PCT = 10 // ... or below 10 %

const gb = (b) => `${(b / 1024 ** 3).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB`

// "💽 USB-Stick SANDISK: 31,2 GB frei von 57,7 GB" - or null when unknown
function usbLine() {
  const free = Number(status.usbFree)
  const total = Number(status.usbTotal)
  if (!(total > 0) || !(free >= 0)) return null
  const pct = Math.round((free / total) * 100)
  const low = isLowSpace()
  return `${low ? '⚠️' : '💽'} USB-Stick${status.usbName ? ` ${status.usbName}` : ''}: ${gb(free)} frei von ${gb(total)} (${pct} %)${low ? ' – wird knapp!' : ''}`
}

function isLowSpace() {
  const free = Number(status.usbFree)
  const total = Number(status.usbTotal)
  if (!(total > 0) || !(free >= 0)) return false
  return free < Math.max(LOW_SPACE_MIN_B, (total * LOW_SPACE_PCT) / 100)
}
const AFTER_SOS_PAUSE_S = 10 * 60
const SCB_DIR = 'kanal-sicherung'
const HELPER_STALE_S = 15 * 60
const startedAt = Date.now() / 1000

function writeHostConf() {
  const lines = [
    '# Geschrieben von LND-Waechter - nicht von Hand aendern',
    `enabled=${cfg.scbEnabled === false ? 'false' : 'true'}`,
    `onchange=${cfg.scbOnChange === false ? 'false' : 'true'}`,
    `time=${/^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.scbTime || '') ? cfg.scbTime : '04:00'}`,
    `timezone=${/^[A-Za-z0-9_+/-]{1,40}$/.test(tz) ? tz : 'Europe/Berlin'}`,
    `target=${/^(auto|[A-Za-z0-9-]{1,64})$/.test(cfg.scbTarget || '') ? cfg.scbTarget : 'auto'}`,
    `keep=${Math.max(1, Math.min(365, Number(cfg.scbKeep) || 30))}`,
    `sos_enabled=${cfg.sosEnabled ? 'true' : 'false'}`,
    `sos_time=${/^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.sosTime || '') ? cfg.sosTime : '03:30'}`,
    `sos_packages=${cfg.sosAll ? '' : (cfg.sosPackages || ['lnd']).filter((p) => /^[a-z0-9-]+$/.test(p)).join(',')}`,
    `sos_target=${/^(auto|(disk|cifs)-[A-Za-z0-9/_.:-]{1,100})$/.test(cfg.sosTarget || '') ? cfg.sosTarget : 'auto'}`,
    `sos_maxwait=${Math.max(10, Math.min(1440, Number(cfg.sosMaxWaitMinutes) || 120))}`,
    '',
  ]
  try {
    const tmp = path(`.${HOST_CONF}.tmp`)
    writeFileSync(tmp, lines.join('\n'), { mode: 0o644 })
    renameSync(tmp, path(HOST_CONF))
    writeFileSync(path(MARKER), `lnd-waechter\n${new Date().toISOString()}\n`, { mode: 0o644 })
  } catch (e) {
    log(`Konnte Einstellungen fuer den Helfer nicht schreiben: ${e.message}`)
  }
}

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
let lastScbKey = readKv(`${SCB_DIR}/info.txt`)?.channelset || ''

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
    const channels = Array.isArray(multi?.chan_points) ? multi.chan_points.length : 0
    status.scbChannels = channels
    status.scbFetched = fmt()
    status.scbError = ''
    if (!b64) return // no channels yet -> nothing to back up
    const data = Buffer.from(b64, 'base64')
    if (data.length === 0) return
    const key = channelSetKey(multi?.chan_points)
    if (key === lastScbKey && existsSync(path(`${SCB_DIR}/channel.backup`))) return
    const hash = createHash('sha256').update(data).digest('hex')

    mkdirSync(path(SCB_DIR), { recursive: true, mode: 0o755 })
    const tmp = path(`${SCB_DIR}/.channel.backup.tmp`)
    writeFileSync(tmp, data, { mode: 0o644 })
    renameSync(tmp, path(`${SCB_DIR}/channel.backup`))
    const info = `sha256=${hash}\nchannelset=${key}\nchannels=${channels}\ncreated=${Math.floor(Date.now() / 1000)}\n`
    writeFileSync(path(`${SCB_DIR}/.info.txt.tmp`), info, { mode: 0o644 })
    renameSync(path(`${SCB_DIR}/.info.txt.tmp`), path(`${SCB_DIR}/info.txt`))
    if (lastScbKey) addEvent(`Kanäle haben sich geändert – neue Sicherung (${channels} Kanäle)`)
    lastScbKey = key
    log(`Neue Kanal-Sicherung von LND (${channels} Kanäle)`)
  } catch (e) {
    status.scbError = e.message
  }
}

const reasonText = (r) =>
  r === 'aenderung' ? 'Kanäle haben sich geändert' : r === 'manuell' ? 'von Hand gestartet' : 'tägliche Sicherung'

let backupPaused = false

async function pollHelper() {
  const nowS = Date.now() / 1000
  const host = readKv(HOST_STATUS)
  const res = readKv(BACKUP_RESULT)

  // Is the helper alive?
  const seen = Number(host?.lastseen) || 0
  status.helperLastSeen = seen ? fmt(new Date(seen * 1000)) : ''
  status.usbDevices = String(host?.usb || '')
    .split(';')
    .filter(Boolean)
    .map((e) => {
      const [uuid = '', label = '', size = '', fstype = ''] = e.split('|')
      return { uuid, label, size, fstype }
    })
    .filter((d) => /^[A-Za-z0-9-]{1,64}$/.test(d.uuid))

  status.helperHasPassword = host?.password === 'yes'
  if (/^[0-9]+$/.test(host?.usb_total || '') && /^[0-9]+$/.test(host?.usb_free || '')) {
    status.usbTotal = Number(host.usb_total)
    status.usbFree = Number(host.usb_free)
    status.usbName = String(host.usb_name || '').slice(0, 40)
    status.usbAt = Number(host.usb_at) ? fmt(new Date(Number(host.usb_at) * 1000)) : ''
  }

  // Warn once when the stick runs low, again after it had recovered
  if (isLowSpace() && !state.lowSpaceAlerted) {
    state.lowSpaceAlerted = true
    addEvent('USB-Stick wird voll')
    await notify(
      `${lightningLine()}\n${usbLine()}\nAlte Kanal-Sicherungen räumt der Helfer selbst auf. Mehr Platz schaffst du z. B. durch Löschen des alten Ordners „EmbassyBackups“ (Backups von StartOS 0.3, die 0.4 nicht mehr einspielen kann).`,
    )
  } else if (!isLowSpace() && state.lowSpaceAlerted && Number(status.usbTotal) > 0) {
    state.lowSpaceAlerted = false
  }
  status.sosTargets = String(host?.targets || '')
    .split(/\s+/)
    .filter((t) => /^(disk|cifs)-/.test(t))

  // StartOS backup: running? just finished? new result?
  const sos = readKv(SOS_RESULT)
  const sosId = Number(sos?.id) || 0
  const sosMaxS = (Math.max(10, Number(cfg.sosMaxWaitMinutes) || 120) + 60) * 60
  const sosRunning = sos?.state === 'running' && nowS - sosId < sosMaxS
  const sosFinished = Number(sos?.finished) || 0
  status.sosRunning = sosRunning
  backupPaused = sosRunning || (sosFinished > 0 && nowS - sosFinished < AFTER_SOS_PAUSE_S)

  const helperOk = seen > 0 && (nowS - seen <= HELPER_STALE_S || sosRunning)
  status.helperOk = helperOk

  if (sos && sosId && ['ok', 'error', 'unclear'].includes(sos.state) && String(sosId) !== String(state.lastSosNotified || '')) {
    state.lastSosNotified = String(sosId)
    const what = sos.packages ? sos.packages.replace(/,/g, ', ') : 'alle Dienste'
    status.lastSos = {
      state: sos.state,
      time: fmt(new Date(sosId * 1000)),
      minutes: sos.minutes || '',
      message: sos.message || '',
    }
    addEvent(`StartOS-Backup: ${sos.state} – ${sos.message || ''}`)
    const why = sos.reason === 'manuell' ? 'von Hand gestartet' : 'tägliches Backup'
    const text =
      sos.state === 'ok'
        ? `🗄️ StartOS-Backup: ok (${what}, ${why}${sos.minutes ? `, ${sos.minutes} min` : ''})\nZiel: ${sos.target || 'USB'}`
        : sos.state === 'error'
          ? `❌ StartOS-Backup FEHLGESCHLAGEN (${what}, ${why})\n${sos.message || 'Details: StartOS > Benachrichtigungen'}`
          : `⚠️ StartOS-Backup: Ergebnis unklar (${what}, ${why})\n${sos.message || 'Bitte unter StartOS > Benachrichtigungen nachsehen.'}`
    const usb = usbLine()
    await notify(`${lightningLine()}\n${text}${usb ? `\n${usb}` : ''}\nDie Kanal-Prüfung läuft in ca. 10 Minuten wieder an.`)
  } else if (sosRunning && String(sosId) !== String(state.lastSosStartSeen || '')) {
    state.lastSosStartSeen = String(sosId)
    addEvent('StartOS-Backup gestartet')
    log('StartOS-Backup läuft – Kanal-Prüfung pausiert')
  }

  if ((cfg.scbEnabled !== false || cfg.sosEnabled) && !helperOk && nowS - startedAt > HELPER_STALE_S && !state.helperAlerted) {
    state.helperAlerted = true
    addEvent('Backup-Helfer meldet sich nicht')
    await notify(
      `${lightningLine()}\n⚠️ Der Backup-Helfer auf deinem Start9 meldet sich nicht – die Kanal-Sicherung kommt so nicht auf den USB-Stick.\nNach einem StartOS-Update muss er neu installiert werden (siehe Anleitung „Backup-Helfer“).`,
    )
  } else if (helperOk && state.helperAlerted) {
    state.helperAlerted = false
    addEvent('Backup-Helfer ist wieder aktiv')
  }

  // A new result?
  const resId = String(res?.id || '')
  if (res && /^[0-9]+$/.test(resId) && ['ok', 'error'].includes(res.state) && resId !== String(state.lastBackupNotified || '')) {
    state.lastBackupNotified = resId
    status.lastBackup = {
      state: res.state,
      time: fmt(new Date(Number(resId) * 1000)),
      reason: res.reason || '',
      file: res.file || '',
      message: res.message || '',
    }
    addEvent(`USB-Sicherung: ${res.state === 'ok' ? 'ok' : 'Fehler'} – ${res.message || ''}`)
    const channels = /^[0-9]+$/.test(res.channels || '') ? `, ${res.channels} Kanäle` : ''
    const text =
      res.state === 'ok'
        ? `💾 Kanal-Sicherung auf USB-Stick: ok (${reasonText(res.reason)}${channels})\nDatei: ${res.file || 'LND-Kanal-Sicherung/channel.backup'}`
        : `❌ Kanal-Sicherung auf USB-Stick FEHLGESCHLAGEN (${reasonText(res.reason)})\n${res.message || 'Details im Log des Backup-Helfers'}`
    const usb = usbLine()
    await notify(`${lightningLine()}\n${text}${usb ? `\n${usb}` : ''}`)
  }

  save()
}

// ---------- the check -------------------------------------------------
async function check() {
  const now = new Date()

  status.quiet = backupPaused || inQuietWindow(now)
  if (status.quiet) {
    log(backupPaused ? 'StartOS-Backup läuft – keine Prüfung' : 'Ruhezeit – keine Prüfung')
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
  if (cfg.sosEnabled) {
    const o = status.lastSos
    if (o && o.state === 'ok') lines.push(`🗄️ StartOS-Backup: ok – zuletzt ${o.time}`)
    else if (o) lines.push(`🗄️ StartOS-Backup: ${o.state === 'error' ? '❌' : '⚠️'} ${o.time} – ${o.message}`)
    else lines.push('🗄️ StartOS-Backup: noch keins')
    if (status.helperOk && !status.helperHasPassword) lines.push('⚠️ Im Backup-Helfer fehlt das StartOS-Passwort')
  }
  if (cfg.scbEnabled !== false) {
    const b = status.lastBackup
    if (b && b.state === 'ok') lines.push(`💾 Kanal-Sicherung auf USB: ok – zuletzt ${b.time}`)
    else if (b) lines.push(`💾 Kanal-Sicherung auf USB: ❌ letzter Versuch ${b.time} fehlgeschlagen – ${b.message}`)
    else lines.push('💾 Kanal-Sicherung auf USB: noch keine')
    if (!status.helperOk) lines.push('⚠️ Backup-Helfer auf dem Server meldet sich nicht')
  }
  const usb = usbLine()
  if (usb) lines.push(usb)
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

// Every minute: fetch the channel backup from LND and read the helper's reports
async function scbLoop() {
  try {
    if (cfg.scbEnabled !== false) await fetchScb()
    await retryOutbox()
    await pollHelper()
    await maybeDailyReport()
  } catch (e) {
    log(`Fehler bei der Kanal-Sicherung: ${e.message}`)
  }
  setTimeout(scbLoop, 60_000)
}

writeHostConf()
await loop() // first channel check, so the report never uses stale data
await scbLoop()
