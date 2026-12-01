import config from '../config.js'
import { findMedia, quotedText } from '../lib/message.js'
import { toWebp, extractAudio, tts, brat } from '../lib/media.js'
import { prepareWAMessageMedia, generateWAMessageFromContent } from '@whiskeysockets/baileys'

// Envía sticker y pista como un único sound sticker nativo de WhatsApp.
async function sendStickerWithAudio(c, webp, audio) {
  if (!audio) {
    await c.send({ sticker: webp })
    return false
  }
  const upload = { upload: c.sock.waUploadToServer }
  const { stickerMessage } = await prepareWAMessageMedia({ sticker: webp }, upload)
  stickerMessage.isAnimated = true
  const { audioMessage } = await prepareWAMessageMedia({ audio, mimetype: 'audio/ogg; codecs=opus', ptt: false }, upload)
  stickerMessage.audioMessage = audioMessage
  const message = generateWAMessageFromContent(c.chat, {
    audioStickerMessage: { message: { stickerMessage } }
  }, { userJid: c.sock.user.id })
  await c.sock.relayMessage(c.chat, message.message, { messageId: message.key.id })
  return true
}

export default [
  {
    name: 's2', aliases: ['sticker2'], category: 'sticker', desc: `Responde a un video: lo convierte en sticker (máx. ${config.maxSeconds} s) y conserva su audio.`,
    async run(c) {
      const m = findMedia(c.p, ['videoMessage', 'imageMessage'])
      if (!m) return c.reply(`Responde a un video con *${c.prefix}s2*.`)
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
    name: 'bratvoz', category: 'sticker', usage: 'texto', desc: 'Sticker estilo brat con el texto, más una voz que lo lee.',
    async run(c) {
      const text = c.text || quotedText(c.p)
      if (!text) return c.reply(`Escribe un texto. Ej: *${c.prefix}bratvoz hola mundo*`)
      const webp = await toWebp(await brat(text))
      const audio = await tts(text).catch(error => { console.error('[bratvoz-tts]', error); return null })
      await sendStickerWithAudio(c, webp, audio)
      if (!audio) await c.reply('⚠️ No pude generar la voz esta vez; te envié el sticker sin audio.')
    }
  },
  {
    name: 'brat', category: 'sticker', usage: 'texto', desc: 'Sticker estilo brat (sin voz).',
    async run(c) {
      const text = c.text || quotedText(c.p)
      if (!text) return c.reply(`Escribe un texto. Ej: *${c.prefix}brat hola*`)
      await c.send({ sticker: await toWebp(await brat(text)) })
    }
  }
]
