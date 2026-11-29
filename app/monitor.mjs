// LND-Wächter – checks LND's channels and sends Nostr DMs when something changes.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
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

async function notify(text) {
  if (!cfg.recipientNpub) {
    log('Keine npub eingetragen – Nachricht nicht gesendet')
    return
  }
  if (!store.botSecret) {
    log('Kein Bot-Schlüssel – Nachricht nicht gesendet')
    return
  }
  try {
    const r = await sendDm({
      secretHex: store.botSecret,
      recipientNpub: cfg.recipientNpub,
      relays: cfg.relays || [],
      text: `${text}\n🕒 ${fmt()}`,
    })
    if (r.ok) {
      status.lastDm = `${fmt()} (${r.relaysOk}/${r.relaysTotal} Relays)`
      status.lastDmError = r.errors.join('; ')
      log(`DM gesendet an ${r.relaysOk}/${r.relaysTotal} Relays`)
    } else {
      status.lastDmError = `${fmt()}: ${r.errors.join('; ')}`
      log(`DM fehlgeschlagen: ${r.errors.join('; ')}`)
    }
  } catch (e) {
    status.lastDmError = `${fmt()}: ${e.message}`
    log(`DM fehlgeschlagen: ${e.message}`)
  }
}

// ---------- backup: exchange with the server helper ---------------------
// The helper (server-helfer/helfer.sh) runs on the StartOS host, finds this
// volume by the marker file, reads backup-host.conf + backupRequest.json and
// writes host-status.txt + backup-result.txt. Plain key=value files only.
const MARKER = '.lnd-waechter-volume'
const HOST_CONF = 'backup-host.conf'
const HOST_STATUS = 'host-status.txt'
const BACKUP_RESULT = 'backup-result.txt'
const HELPER_STALE_S = 15 * 60
const AFTER_BACKUP_PAUSE_S = 10 * 60
const startedAt = Date.now() / 1000

const validPkg = (p) => /^[a-z0-9-]+$/.test(p)

function writeHostConf() {
  const pkgs = cfg.backupAll ? '' : (cfg.backupPackages || []).filter(validPkg).join(',')
  const lines = [
    '# Geschrieben von LND-Waechter - nicht von Hand aendern',
    `enabled=${cfg.backupEnabled ? 'true' : 'false'}`,
    `time=${/^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.backupTime || '') ? cfg.backupTime : '04:00'}`,
    `timezone=${/^[A-Za-z0-9_+/-]{1,40}$/.test(tz) ? tz : 'Europe/Berlin'}`,
    `packages=${pkgs}`,
    `target=${/^(auto|(disk|cifs)-[A-Za-z0-9/_.:-]{1,100})$/.test(cfg.backupTarget || '') ? cfg.backupTarget : 'auto'}`,
    `maxwait=${Math.max(10, Math.min(1440, Number(cfg.backupMaxWaitMinutes) || 180))}`,
    '',
  ]
  try {
    const tmp = path(`.${HOST_CONF}.tmp`)
    writeFileSync(tmp, lines.join('\n'), { mode: 0o644 })
    renameSync(tmp, path(HOST_CONF))
    writeFileSync(path(MARKER), `lnd-waechter\n${new Date().toISOString()}\n`, { mode: 0o644 })
  } catch (e) {
    log(`Konnte Backup-Einstellungen nicht schreiben: ${e.message}`)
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

let backupPaused = false

async function pollBackup() {
  const nowS = Date.now() / 1000
  const host = readKv(HOST_STATUS)
  const res = readKv(BACKUP_RESULT)

  // Is the helper alive?
  const seen = Number(host?.lastseen) || 0
  status.helperLastSeen = seen ? fmt(new Date(seen * 1000)) : ''
  status.backupTargets = String(host?.targets || '')
    .split(/\s+/)
    .filter((t) => /^(disk|cifs)-/.test(t))

  // Is a backup running right now (or did one just finish)?
  const resId = Number(res?.id) || 0
  const maxWaitS = (Math.max(10, Number(cfg.backupMaxWaitMinutes) || 180) + 60) * 60
  const running = res?.state === 'running' && nowS - resId < maxWaitS
  const finished = Number(res?.finished) || 0
  status.backupRunning = running
  backupPaused = running || (finished > 0 && nowS - finished < AFTER_BACKUP_PAUSE_S)

  const helperOk = seen > 0 && (nowS - seen <= HELPER_STALE_S || running)
  status.helperOk = helperOk

  if (cfg.backupEnabled && !helperOk && nowS - startedAt > HELPER_STALE_S && !state.helperAlerted) {
    state.helperAlerted = true
    addEvent('Backup-Helfer meldet sich nicht')
    await notify(
      '⚠️ Der Backup-Helfer auf deinem Start9 meldet sich nicht – das tägliche Backup läuft so nicht.\nNach einem StartOS-Update muss er neu installiert werden (siehe Anleitung, Abschnitt „Backup-Helfer“).',
    )
  } else if (helperOk && state.helperAlerted) {
    state.helperAlerted = false
    addEvent('Backup-Helfer ist wieder aktiv')
  }

  // A new final result?
  if (res && resId && ['ok', 'error', 'unclear'].includes(res.state) && String(resId) !== String(state.lastBackupNotified || '')) {
    state.lastBackupNotified = String(resId)
    const what = res.packages ? res.packages.replace(/,/g, ', ') : 'alle Dienste'
    const mins = res.minutes ? `, ${res.minutes} min` : ''
    status.lastBackup = {
      state: res.state,
      time: fmt(new Date(resId * 1000)),
      minutes: res.minutes || '',
      message: res.message || '',
    }
    addEvent(`Backup: ${res.state} – ${res.message || ''}`)
    const text =
      res.state === 'ok'
        ? `✅ Backup erfolgreich (${what}${mins})\nZiel: ${res.target || 'USB'}`
        : res.state === 'error'
          ? `❌ Backup FEHLGESCHLAGEN (${what})\n${res.message || 'Details: StartOS > Benachrichtigungen'}`
          : `⚠️ Backup-Ergebnis unklar (${what})\n${res.message || 'Bitte in StartOS > Benachrichtigungen nachsehen.'}`
    await notify(`${text}\nDie Kanal-Prüfung startet in ca. 10 Minuten wieder.`)
  } else if (running && String(resId) !== String(state.lastBackupStartSeen || '')) {
    state.lastBackupStartSeen = String(resId)
    addEvent('Backup gestartet')
    log('Backup läuft – Kanal-Prüfung pausiert')
  }

  save()
}

// ---------- the check -------------------------------------------------
let firstRun = true

async function check() {
  const now = new Date()
  const startLine = firstRun && cfg.notifyOnStart ? '✅ LND-Wächter läuft' : null
  firstRun = false

  status.quiet = backupPaused || inQuietWindow(now)
  if (status.quiet) {
    log(backupPaused ? 'Backup läuft – keine Prüfung' : 'Ruhezeit – keine Prüfung')
    save()
    if (startLine) {
      await notify(`${startLine} (${backupPaused ? 'gerade läuft ein Backup' : 'gerade Ruhezeit'}, Prüfung danach).`)
    }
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
      if (cfg.notifyLndDown) {
        parts.push(`🚨 LND auf deinem Start9 antwortet nicht!\n${e.message}`)
      }
    }
    if (startLine) parts.unshift(startLine)
    save()
    if (parts.length) await notify(parts.join('\n\n'))
    save()
    return
  }

  if (state.lndDownAlerted) {
    addEvent('LND antwortet wieder')
    if (cfg.notifyLndDown) parts.push('✅ LND antwortet wieder.')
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
    if (cfg.notifyChannelClosed) {
      parts.push(
        `⚠️ Anzahl der Kanäle ist gesunken: ${state.channelCount} → ${total}.\nWurde ein Kanal geschlossen?`,
      )
    }
  }
  state.channelCount = total

  if (newly.length) parts.push(`🔴 Kanal offline:\n${newly.join('\n')}`)
  if (back.length && cfg.notifyBackOnline) parts.push(`🟢 Wieder online:\n${back.join('\n')}`)

  // 4. Reminder while something stays offline
  const reminderMs = (Number(cfg.reminderHours) || 0) * 3_600_000
  if (newly.length) {
    state.lastReminder = now.getTime()
  } else if (stillOffline.length && reminderMs > 0 && now.getTime() - (state.lastReminder || 0) >= reminderMs) {
    parts.push(`⏰ Immer noch offline:\n${stillOffline.join('\n')}`)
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

  if (startLine) {
    parts.unshift(
      `${startLine}\nPrüfe alle ${Math.round(intervalMs / 60_000)} Minuten. ${active} Kanäle online, ${inactive} offline.`,
    )
  } else if (parts.length) {
    parts.push(`Stand: ${active} online, ${inactive} offline`)
  }

  save()
  if (parts.length) await notify(parts.join('\n\n'))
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

async function backupLoop() {
  try {
    await pollBackup()
  } catch (e) {
    log(`Fehler beim Backup-Abgleich: ${e.message}`)
  }
  setTimeout(backupLoop, 30_000)
}

writeHostConf()
await pollBackup().catch((e) => log(`Fehler beim Backup-Abgleich: ${e.message}`))
setTimeout(backupLoop, 30_000)
loop()
