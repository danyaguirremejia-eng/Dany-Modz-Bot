import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from '@whiskeysockets/baileys'
import pino from 'pino'
import fs from 'fs'
import { handle, onParticipants, onGroupUpdate } from './handler.js'
import { db } from './db.js'

export const bots = new Map()
const logger = pino({ level: 'silent' })

export async function startBot({ id, dir, phone, onCode }) {
  fs.mkdirSync(dir, { recursive: true })
  const { state, saveCreds } = await useMultiFileAuthState(dir)
  const { version } = await fetchLatestBaileysVersion()
  const sock = makeWASocket({ version, logger, auth: state, browser: Browsers.ubuntu('Chrome'), printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false })
  const bot = { id, sock, dir, authState: state, startedAt: Date.now(), isSub: id !== 'main' }
  bots.set(id, bot)

  sock.ev.on('creds.update', saveCreds)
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
      const code = lastDisconnect?.error?.output?.statusCode
      bots.delete(id)
      if (code === DisconnectReason.loggedOut) { fs.rmSync(dir, { recursive: true, force: true }); console.log(`[${id}] sesión cerrada`) }
      else setTimeout(() => startBot({ id, dir, phone, onCode }).catch(e => {
        console.error(`[${id}] no se pudo reconectar:`, e)
        setTimeout(() => startBot({ id, dir, phone, onCode }).catch(console.error), 5000)
      }), 3000)
    }
  })
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) await handle(bot, m).catch(e => console.error(e))
  })
  sock.ev.on('group-participants.update', u => onParticipants(bot, u).catch(console.error))
  sock.ev.on('groups.update', u => onGroupUpdate(bot, u).catch(console.error))
  sock.ev.on('call', async calls => {
    if (!db.settings.anticall) return
    for (const c of calls) if (c.status === 'offer') await sock.rejectCall(c.id, c.from).catch(() => {})
  })
  return bot
}

export async function requestPairingCode(id, phone) {
  const bot = bots.get(id)
  if (!bot) throw new Error('El proceso del bot no está iniciado')
  if (bot.authState?.creds?.registered) throw new Error('Este número ya tiene una sesión vinculada')
  return bot.sock.requestPairingCode(String(phone).replace(/\D/g, ''))
}
