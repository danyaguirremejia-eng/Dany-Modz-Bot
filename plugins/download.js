import fs from 'fs'
import os from 'os'
import path from 'path'
import config from '../config.js'
import { run, tmpFile, rm, getJson } from '../lib/utils.js'

const isUrl = s => /^https?:\/\//i.test(s || '')
const allowedHost = (input, domains) => {
  try {
    const u = new URL(input)
    return u.protocol === 'https:' && domains.some(d => u.hostname === d || u.hostname.endsWith('.' + d))
  } catch { return false }
}
const readLimited = async (response, limit) => {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Respuesta de descarga vacía.')
  const chunks = []; let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) { await reader.cancel(); throw new Error('El archivo supera el límite permitido.') }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks, size)
}

// Todo se descarga con yt-dlp (YouTube, TikTok, Facebook, Instagram, X, Reddit, Pinterest...).
async function dl(input, audio) {
  const base = tmpFile('x').replace(/\.x$/, '')
  const args = ['--no-playlist', '--no-warnings', '--restrict-filenames', '--max-filesize', '60M', '--print', 'title', '--no-simulate', '-o', base + '.%(ext)s']
  if (audio) args.push('-x', '--audio-format', 'mp3', '--audio-quality', '5')
  else args.push('-f', 'bv*[height<=480]+ba/b[height<=480]/b', '--merge-output-format', 'mp4')
  args.push(isUrl(input) ? input : `ytsearch1:${input}`)
  let out = ''
  const name = path.basename(base)
  try {
    out = await run(config.ytdlp, args, { timeout: 240000 })
    const file = fs.readdirSync(os.tmpdir()).find(f => f.startsWith(name + '.') && !/\.part$|\.ytdl$/.test(f))
    if (!file) throw new Error('No se encontró el archivo descargado (límite: 60 MB).')
    const full = path.join(os.tmpdir(), file)
    const buf = fs.readFileSync(full)
    if (buf.length > 60 * 1048576) throw new Error('El archivo supera el límite de 60 MB.')
    return { buf, title: out.split('\n')[0].trim() || 'archivo' }
  } catch (error) {
    if (/ENOENT|not found|spawn/i.test(error.message)) throw new Error('Falta yt-dlp o FFmpeg. Instálalos en Termux con: pkg install yt-dlp ffmpeg')
    throw error
  } finally {
    try { for (const file of fs.readdirSync(os.tmpdir()).filter(f => f.startsWith(name + '.'))) rm(path.join(os.tmpdir(), file)) } catch {}
  }
}
async function sendDl(c, input, audio) {
  await c.reply('⏳ Descargando...')
  const { buf, title } = await dl(input, audio)
  return audio
    ? c.send({ audio: buf, mimetype: 'audio/mpeg', fileName: title + '.mp3' })
    : c.send({ video: buf, mimetype: 'video/mp4', caption: title })
}
const D = (name, aliases, desc, usage, run) => ({ name, aliases, category: 'download', desc, usage, run })
const yt = (name, aliases, audio, desc) => D(name, aliases, desc, 'url|búsqueda', c => {
  if (!c.text) return c.reply('Escribe una búsqueda o un enlace.')
  if (isUrl(c.text) && !allowedHost(c.text, ['youtube.com', 'youtu.be'])) return c.reply('Para este comando usa un enlace de YouTube o una búsqueda por nombre.')
  return sendDl(c, c.text, audio)
})
const social = (name, aliases, desc, domains, audio = false) => D(name, aliases, desc, 'url', c => {
  if (!isUrl(c.args[0]) || !allowedHost(c.args[0], domains)) return c.reply('Envía un enlace HTTPS público de la plataforma indicada.')
  return sendDl(c, c.args[0], audio)
})

export default [
  yt('play', ['mp3', 'playaudio'], true, 'Descarga audio de YouTube.'),
  yt('play2', ['mp4', 'playvideo'], false, 'Descarga video de YouTube.'),
  yt('y2mate', ['ytmp3v3', 'playv3'], true, 'Descarga audio de YouTube (y2mate).'),
  yt('y2matev', ['ytmp4v3', 'play2v3'], false, 'Descarga video de YouTube (y2mate).'),
  social('facebook', ['fb'], 'Descarga videos públicos de Facebook.', ['facebook.com', 'fb.watch']),
  social('instagram', ['ig', 'reel'], 'Descarga videos públicos de Instagram.', ['instagram.com']),
  social('pinvideo', ['pinvid'], 'Descarga videos públicos de Pinterest.', ['pinterest.com', 'pin.it']),
  social('tiktok', ['tt'], 'Descarga videos públicos de TikTok.', ['tiktok.com']),
  social('tiktokmp3', ['ttmp3'], 'Descarga el audio de un video público de TikTok.', ['tiktok.com'], true),
  social('twitter', ['x', 'xdl'], 'Descarga videos públicos de Twitter/X.', ['x.com', 'twitter.com']),
  D('reddit', ['redditdl', 'rddl'], 'Descarga videos públicos de Reddit.', 'url mp3|mp4', c => allowedHost(c.args[0], ['reddit.com', 'redd.it', 'v.redd.it']) ? sendDl(c, c.args[0], (c.args[1] || '').toLowerCase() === 'mp3') : c.reply('Envía un enlace HTTPS público de Reddit.')),

  D('mediafire', ['mf'], 'Descarga archivos desde MediaFire.', 'url', async c => {
    if (!allowedHost(c.args[0], ['mediafire.com'])) return c.reply('Envía un enlace HTTPS de MediaFire.')
    const page = await fetch(c.args[0], { headers: { 'user-agent': 'Mozilla/5.0' }, redirect: 'error', signal: AbortSignal.timeout(15000) })
    if (!page.ok) return c.reply('MediaFire respondió con un error.')
    const html = (await readLimited(page, 2 * 1048576)).toString('utf8')
    const link = html.match(/https?:\/\/download[0-9]*\.mediafire\.com\/[^"'\s]+/)?.[0]
    if (!link) return c.reply('No encontré el enlace de descarga.')
    if (!allowedHost(link, ['mediafire.com'])) return c.reply('El enlace de descarga de MediaFire no es válido.')
    const r = await fetch(link, { redirect: 'error', signal: AbortSignal.timeout(60000) })
    if (!r.ok) return c.reply('No se pudo descargar el archivo de MediaFire.')
    if (Number(r.headers.get('content-length') || 0) > 100 * 1048576) return c.reply('El archivo pesa más de 100 MB.')
    const buf = await readLimited(r, 100 * 1048576)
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
