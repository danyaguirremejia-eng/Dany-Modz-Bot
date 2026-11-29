import { getJson, run } from '../lib/utils.js'
import config from '../config.js'

const q = s => encodeURIComponent(String(s || '').trim())
const link = (title, url) => `🔎 *${title}*\n${url}`

export default [
  {
    name: 'applemusicsearch', aliases: ['ams'], category: 'search', usage: 'consulta', desc: 'Busca canciones en Apple Music.',
    async run(c) {
      if (!c.text) return c.reply('Escribe el nombre de una canción o artista.')
      const data = await getJson(`https://itunes.apple.com/search?term=${q(c.text)}&entity=song&limit=5`)
      const rows = (data.results || []).map((x, i) => `${i + 1}. *${x.trackName}* — ${x.artistName}\n${x.collectionName || ''}\n${x.trackViewUrl}`)
      return c.reply(rows.length ? `🎵 *Apple Music*\n\n${rows.join('\n\n')}` : 'No encontré canciones.')
    }
  },
  {
    name: 'aptoide', aliases: ['apk', 'apkdl'], category: 'search', usage: 'aplicación', desc: 'Busca aplicaciones en Aptoide.',
    async run(c) {
      if (!c.text) return c.reply('Escribe el nombre de una aplicación.')
      return c.reply(link('Buscar en Aptoide', `https://en.aptoide.com/search?query=${q(c.text)}`))
    }
  },
  {
    name: 'imagen', aliases: ['img'], category: 'search', usage: 'consulta', desc: 'Busca imágenes en Google.',
    run(c) { return c.text ? c.reply(link('Google Imágenes', `https://www.google.com/search?tbm=isch&q=${q(c.text)}`)) : c.reply('Escribe qué imagen quieres buscar.') }
  },
  {
    name: 'imdb', category: 'search', usage: 'película o serie', desc: 'Busca películas y series en IMDb.',
    run(c) { return c.text ? c.reply(link('Buscar en IMDb', `https://www.imdb.com/find/?q=${q(c.text)}`)) : c.reply('Escribe el nombre de una película o serie.') }
  },
  {
    name: 'pinterest', aliases: ['pin'], category: 'search', usage: 'consulta', desc: 'Busca imágenes en Pinterest.',
    run(c) { return c.text ? c.reply(link('Pinterest', `https://www.pinterest.com/search/pins/?q=${q(c.text)}`)) : c.reply('Escribe qué quieres buscar.') }
  },
  {
    name: 'ttsearch', aliases: ['tiktoksearch', 'tts'], category: 'search', usage: 'consulta', desc: 'Busca videos en TikTok.',
    run(c) { return c.text ? c.reply(link('Buscar en TikTok', `https://www.tiktok.com/search?q=${q(c.text)}`)) : c.reply('Escribe qué video quieres buscar.') }
  },
  {
    name: 'wikipedia', aliases: ['wiki'], category: 'search', usage: 'consulta', desc: 'Busca información en Wikipedia.',
    async run(c) {
      if (!c.text) return c.reply('Escribe qué quieres consultar.')
      const data = await getJson(`https://es.wikipedia.org/api/rest_v1/page/summary/${q(c.text.replace(/\s+/g, '_'))}`)
      if (!data.extract) return c.reply('No encontré un artículo con ese nombre.')
      return c.reply(`📚 *${data.title}*\n\n${data.extract.slice(0, 3000)}\n\n${data.content_urls?.desktop?.page || ''}`)
    }
  },
  {
    name: 'ytsearch', aliases: ['search'], category: 'search', usage: 'consulta', desc: 'Busca videos de YouTube.',
    async run(c) {
      if (!c.text) return c.reply('Escribe qué quieres buscar.')
      const out = await run(config.ytdlp, ['--flat-playlist', '--print', '%(title)s | https://www.youtube.com/watch?v=%(id)s', 'ytsearch5:' + c.text], { timeout: 60000 })
      return c.reply(`▶️ *YouTube*\n\n${out.trim().split('\n').map((x, i) => `${i + 1}. ${x}`).join('\n\n')}`)
    }
  }
]
