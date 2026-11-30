import config from '../config.js'
import { findMedia, quotedText } from '../lib/message.js'
import { toWebp, extractAudio, bratVoice, brat } from '../lib/media.js'

const s2Cooldowns = new Map()
const S2_COOLDOWN_MS = 30_000

// Baileys no expone todavía un método estable/documentado para adjuntar audio al sticker.
// Fallback compatible: envía el sticker y después la pista como nota de voz.
async function sendStickerWithAudio(c, webp, audio) {
  await c.send({ sticker: webp })
  if (!audio) return false
  try {
    await c.send({ audio, mimetype: 'audio/ogg; codecs=opus', ptt: true })
    return true
  } catch (error) {
    console.error('[sticker-audio]', error)
    await c.reply('⚠️ El sticker se envió, pero no pude enviar el audio.')
    return false
  }
}
const packKey = s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32)
const splitPipe = s => String(s || '').split('|').map(x => x.trim())

export default [
  {
    name: 's2', aliases: ['sticker2', 'sa'], category: 'sticker', desc: `Responde a un video: lo convierte en sticker (máx. ${config.maxSeconds} s) y conserva su audio. Cooldown: 30 s por usuario y chat.`,
    async run(c) {
      const m = findMedia(c.p, ['videoMessage', 'imageMessage'])
      if (!m) return c.reply(`Responde a un video con *${c.prefix}s2*.`)

      const now = Date.now()
      for (const [key, expiresAt] of s2Cooldowns) {
        if (expiresAt <= now) s2Cooldowns.delete(key)
      }

      const cooldownKey = `${c.chat}:${c.sender}`
      const expiresAt = s2Cooldowns.get(cooldownKey) || 0
      if (expiresAt > now) {
        const remaining = Math.ceil((expiresAt - now) / 1000)
        return c.reply(`⏳ Espera ${remaining} segundos antes de volver a usar *s2*.`)
      }
      s2Cooldowns.set(cooldownKey, now + S2_COOLDOWN_MS)

      const isVideo = m.type === 'videoMessage'
      const buf = await m.buffer()
      const webp = await toWebp(buf, { video: isVideo })
      const audio = isVideo ? await extractAudio(buf) : null
      if (isVideo && m.seconds > config.maxSeconds) await c.reply(`✂️ Lo recorté a ${config.maxSeconds} s.`)
      await sendStickerWithAudio(c, webp, audio)
      if (isVideo && !audio) await c.reply('ℹ️ El video no tenía una pista de audio compatible; envié el sticker sin sonido.')
    }
  },
  {
    name: 's', aliases: ['sticker'], category: 'sticker', desc: 'Convierte una imagen o video en sticker (sin audio).',
    async run(c) {
      const m = findMedia(c.p, ['videoMessage', 'imageMessage'])
      if (!m) return c.reply(`Responde a una imagen o video con *${c.prefix}s*.`)
      await c.send({ sticker: await toWebp(await m.buffer(), { video: m.type === 'videoMessage' }) })
    }
  },
  {
    name: 'brat', aliases: ['bratv'], category: 'sticker', usage: 'texto', desc: 'Sticker estilo brat (sin voz).',
    async run(c) {
      const text = c.text || quotedText(c.p)
      if (!text) return c.reply(`Escribe un texto. Ej: *${c.prefix}brat hola*`)
      await c.send({ sticker: await toWebp(await brat(text)) })
    }
  }
]
