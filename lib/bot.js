import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from '@whiskeysockets/baileys'
import pino from 'pino'
import fs from 'fs'
import { handle, onParticipants, onGroupUpdate } from './handler.js'
import { db, runWithTenant } from './db.js'

export const bots = new Map()
const logger = pino({ level: 'silent' })

export async function startBot({ id, dir, phone, onCode, tenantId = id, isPlatformOwner = false }) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(String(id)) || !/^[A-Za-z0-9_-]{1,128}$/.test(String(tenantId))) {
    throw new Error('Identificador de sesión no válido')
  }
  if (bots.has(id)) return bots.get(id)
  fs.mkdirSync(dir, { recursive: true })
  const { state, saveCreds } = await useMultiFileAuthState(dir)
  const { version } = await fetchLatestBaileysVersion()
  const sock = makeWASocket({ version, logger, auth: state, browser: Browsers.ubuntu('Chrome'), printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false })
  let resolvePairingReady, rejectPairingReady
  const pairingReady = new Promise((resolve, reject) => { resolvePairingReady = resolve; rejectPairingReady = reject })
  pairingReady.catch(() => {})
  const bot = { id, tenantId, sock, dir, authState: state, startedAt: Date.now(), isSub: id !== tenantId, isPlatformOwner, pairingReady }
  bots.set(id, bot)

  sock.ev.on('creds.update', () => runWithTenant(tenantId, saveCreds))
  if (!state.creds.registered && phone) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(phone)
        onCode?.(code)
      } catch (e) {
        onCode?.(null, e)
      }
    }, 3000)
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') console.log(`[${id}] conectado`)
    if (connection === 'close') {
      if (bot.stopped) { bots.delete(id); return }
      const code = lastDisconnect?.error?.output?.statusCode
      bots.delete(id)
      if (code === DisconnectReason.loggedOut) { fs.rmSync(dir, { recursive: true, force: true }); console.log(`[${id}] sesión cerrada`) }
      else setTimeout(() => startBot({ id, dir, phone, onCode, tenantId, isPlatformOwner }).catch(e => {
        console.error(`[${id}] no se pudo reconectar:`, e)
        setTimeout(() => startBot({ id, dir, phone, onCode, tenantId, isPlatformOwner }).catch(console.error), 5000)
      }), 3000)
    }
  })
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) await runWithTenant(tenantId, () => handle(bot, m)).catch(e => console.error(e))
  })
  sock.ev.on('group-participants.update', u => runWithTenant(tenantId, () => onParticipants(bot, u)).catch(console.error))
  sock.ev.on('groups.update', u => runWithTenant(tenantId, () => onGroupUpdate(bot, u)).catch(console.error))
  sock.ev.on('call', async calls => runWithTenant(tenantId, async () => {
    if (!db.settings.anticall) return
    for (const c of calls) if (c.status === 'offer') await sock.rejectCall(c.id, c.from).catch(() => {})
  }).catch(console.error))
  return bot
}

export async function waitForPairingReady(id, timeoutMs = 15000) {
  const bot = bots.get(id)
  if (!bot) throw new Error('El proceso del bot no está iniciado')
  if (bot.authState?.creds?.registered) throw new Error('Este número ya tiene una sesión vinculada')
  let timeout
  try {
    await Promise.race([
      bot.pairingReady,
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('WhatsApp todavía no está listo para emparejar. Espera unos segundos e inténtalo de nuevo.')), timeoutMs) })
    ])
  } finally { clearTimeout(timeout) }
  if (bots.get(id) !== bot) throw new Error('La conexión de WhatsApp cambió. Vuelve a solicitar el código.')
  return bot
}

export async function requestPairingCode(id, phone) {
  const bot = bots.get(id)
  if (!bot) throw new Error('El proceso del bot no está iniciado')
  if (bot.authState?.creds?.registered) throw new Error('Este número ya tiene una sesión vinculada')
  return bot.sock.requestPairingCode(String(phone).replace(/\D/g, ''))
}

export async function stopBot(id) {
  const bot = bots.get(id)
  if (!bot) return false
  bot.stopped = true
  bots.delete(id)
  try { bot.sock.end(new Error('Sesión detenida por el Owner')) } catch {}
  return true
}
