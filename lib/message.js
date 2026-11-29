import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { nj } from './utils.js'

const unwrap = m => {
  let x = m
  for (let i = 0; i < 4; i++) {
    const n = x?.ephemeralMessage?.message || x?.viewOnceMessage?.message || x?.viewOnceMessageV2?.message || x?.documentWithCaptionMessage?.message
    if (!n) break
    x = n
  }
  return x
}
export const typeOf = m => Object.keys(m || {}).find(k => !['messageContextInfo', 'senderKeyDistributionMessage'].includes(k))

export function parse(sock, msg) {
  if (!msg.message) return null
  const message = unwrap(msg.message)
  const type = typeOf(message)
  if (!type) return null
  const c = message[type]
  const text = message.conversation || c?.text || c?.caption || ''
  const ci = c?.contextInfo
  const chat = msg.key.remoteJid
  const isGroup = chat.endsWith('@g.us')
  const sender = nj(msg.key.fromMe ? sock.user.id : (isGroup ? msg.key.participant : chat))
  let quoted = null
  if (ci?.quotedMessage) {
    const qm = unwrap(ci.quotedMessage)
    quoted = { key: { remoteJid: chat, id: ci.stanzaId, participant: ci.participant, fromMe: false }, message: qm, type: typeOf(qm), sender: nj(ci.participant || chat) }
  }
  return { msg, chat, isGroup, sender, type, text, message, mentioned: (ci?.mentionedJid || []).map(nj), quoted }
}

export function quotedText(p) {
  const q = p.quoted?.message; if (!q) return ''
  const t = p.quoted.type
  return q.conversation || q[t]?.text || q[t]?.caption || ''
}

export function findMedia(p, kinds = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage']) {
  const srcs = [{ key: p.msg.key, message: p.message }]
  if (p.quoted) srcs.push({ key: p.quoted.key, message: p.quoted.message })
  for (const src of srcs) {
    const t = typeOf(src.message)
    if (kinds.includes(t)) return { type: t, seconds: src.message[t].seconds || 0, buffer: () => downloadMediaMessage(src, 'buffer', {}) }
  }
  return null
}
