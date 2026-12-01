import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestWaWebVersion, Browsers } from '@whiskeysockets/baileys'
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
  // Baileys rc14 puede devolver una versión WA Web obsoleta con fetchLatestBaileysVersion().
  // Esta función obtiene la versión real de WhatsApp Web para permitir vincular dispositivos nuevos.
  const { version } = await fetchLatestWaWebVersion()
  const sock = makeWASocket({ version, logger, auth: state, browser: Browsers.ubuntu('Chrome'), printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false })
  const bot = { id, tenantId, sock, dir, authState: state, startedAt: Date.now(), isSub: id !== tenantId, isPlatformOwner }
  bots.set(id, bot)

  sock.ev.on('creds.update', () => runWithTenant(tenantId, saveCreds))

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') console.log(`[${id}] conectado`)
    if (connection === 'close') {
      if (bot.stopped) { bots.delete(id); return }
      const code = lastDisconnect?.error?.output?.statusCode
      bots.delete(id)
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(dir, { recursive: true, force: true })
        console.log(`[${id}] sesión cerrada`)
      } else {
        // 515 / restartRequired es el reinicio normal que Baileys solicita tras vincular.
        const restartRequired = code === DisconnectReason.restartRequired || code === 515
        const waitMs = restartRequired ? 1200 : 3000
        if (restartRequired) console.log(`[${id}] WhatsApp solicitó reiniciar el stream (515); reconectando con las credenciales guardadas`)
        setTimeout(() => startBot({ id, dir, tenantId, isPlatformOwner }).catch(e => {
          console.error(`[${id}] no se pudo reconectar:`, e)
          setTimeout(() => startBot({ id, dir, tenantId, isPlatformOwner }).catch(console.error), 5000)
        }), waitMs)
      }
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
      bot.sock.waitForSocketOpen(),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('WhatsApp no abrió la conexión a tiempo. Espera unos segundos e inténtalo de nuevo.')), timeoutMs) })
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
