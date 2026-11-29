import fs from 'fs'
import os from 'os'
import path from 'path'
import config from '../config.js'
import { run, tmpFile, rm, getJson } from '../lib/utils.js'

const isUrl = s => /^https?:\/\//i.test(s || '')

// Todo se descarga con yt-dlp (YouTube, TikTok, Facebook, Instagram, X, Reddit, Pinterest...).
async function dl(input, audio) {
  const base = tmpFile('x').replace(/\.x$/, '')
  const args = ['--no-playlist', '--no-warnings', '--restrict-filenames', '--max-filesize', '60M', '--print', 'title', '--no-simulate', '-o', base + '.%(ext)s']
  if (audio) args.push('-x', '--audio-format', 'mp3', '--audio-quality', '5')
  else args.push('-f', 'bv*[height<=480]+ba/b[height<=480]/b', '--merge-output-format', 'mp4')
  args.push(isUrl(input) ? input : `ytsearch1:${input}`)
  const out = await run(config.ytdlp, args, { timeout: 240000 })
  const name = path.basename(base)
  const file = fs.readdirSync(os.tmpdir()).find(f => f.startsWith(name + '.'))
  if (!file) throw new Error('No se pudo descargar (¿pasa de 60 MB?)')
  const full = path.join(os.tmpdir(), file), buf = fs.readFileSync(full); rm(full)
  return { buf, title: out.split('\n')[0].trim() || 'archivo' }
}
async function sendDl(c, input, audio) {
  await c.reply('⏳ Descargando...')
  const { buf, title } = await dl(input, audio)
  return audio
    ? c.send({ audio: buf, mimetype: 'audio/mpeg', fileName: title + '.mp3' })
    : c.send({ video: buf, mimetype: 'video/mp4', caption: title })
}
const D = (name, aliases, desc, usage, run) => ({ name, aliases, category: 'download', desc, usage, run })
const yt = (name, aliases, audio, desc) => D(name, aliases, desc, 'url|búsqueda', c => c.text ? sendDl(c, c.text, audio) : c.reply('Escribe una búsqueda o un enlace.'))
const social = (name, aliases, desc, audio = false) => D(name, aliases, desc, 'url', c => isUrl(c.args[0]) ? sendDl(c, c.args[0], audio) : c.reply('Envía un enlace válido.'))

export default [
  yt('play', ['mp3', 'playaudio'], true, 'Descarga audio de YouTube.'),
  yt('play2', ['mp4', 'playvideo'], false, 'Descarga video de YouTube.'),
  yt('y2mate', ['ytmp3v3', 'playv3'], true, 'Descarga audio de YouTube (y2mate).'),
  yt('y2matev', ['ytmp4v3', 'play2v3'], false, 'Descarga video de YouTube (y2mate).'),
  social('facebook', ['fb'], 'Descarga videos de Facebook.'),
  social('instagram', ['ig', 'reel'], 'Descarga videos de Instagram.'),
  social('pinvideo', ['pinvid'], 'Descarga videos de Pinterest.'),
  social('tiktok', ['tt'], 'Descarga videos de TikTok.'),
  social('tiktokmp3', ['ttmp3'], 'Descarga el audio de un video de TikTok.', true),
  social('twitter', ['x', 'xdl'], 'Descarga videos de Twitter/X.'),
  D('reddit', ['redditdl', 'rddl'], 'Descarga videos de Reddit.', 'url mp3|mp4', c => isUrl(c.args[0]) ? sendDl(c, c.args[0], (c.args[1] || '').toLowerCase() === 'mp3') : c.reply('Envía un enlace válido.')),

  D('mediafire', ['mf'], 'Descarga archivos desde MediaFire.', 'url', async c => {
    if (!isUrl(c.args[0])) return c.reply('Envía un enlace de MediaFire.')
    const html = await (await fetch(c.args[0], { headers: { 'user-agent': 'Mozilla/5.0' } })).text()
    const link = html.match(/https?:\/\/download[0-9]*\.mediafire\.com\/[^"'\s]+/)?.[0]
    if (!link) return c.reply('No encontré el enlace de descarga.')
    const r = await fetch(link)
    if (Number(r.headers.get('content-length') || 0) > 100 * 1048576) return c.reply('El archivo pesa más de 100 MB.')
    const buf = Buffer.from(await r.arrayBuffer())
    return c.send({ document: buf, mimetype: 'application/octet-stream', fileName: decodeURIComponent(link.split('/').pop()) })
  }),

  D('spotify', ['sp'], 'Descarga audio de una canción de Spotify (se busca el audio en YouTube).', 'url|búsqueda', async c => {
    if (!c.text) return c.reply('Escribe una canción o un enlace de Spotify.')
    let q = c.text
    if (/open\.spotify\.com/i.test(q)) {
      const o = await getJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(q)}`).catch(() => null)
      if (!o?.title) return c.reply('No pude leer ese enlace de Spotify.')
      q = o.title
    }
    return sendDl(c, q + ' audio', true)
  }),

  D('spotifysearch', ['spsearch', 'spbuscar'], 'Busca canciones (resultados vía YouTube).', 'búsqueda', async c => {
    if (!c.text) return c.reply('Escribe qué buscar.')
    const out = await run(config.ytdlp, ['--flat-playlist', '--print', '%(title)s | %(url)s', `ytsearch5:${c.text}`], { timeout: 60000 })
    return c.reply(`*Resultados*\n\n${out.trim().split('\n').map((l, i) => `${i + 1}. ${l}`).join('\n\n')}`)
  })
]
