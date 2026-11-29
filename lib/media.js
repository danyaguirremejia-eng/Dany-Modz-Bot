import fs from 'fs'
import config from '../config.js'
import { run, tmpFile, rm, getBuffer } from './utils.js'

export async function toWebp(buf, { video = false } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw new Error('El archivo multimedia está vacío.')
  const inp = tmpFile('in'), out = tmpFile('webp')
  fs.writeFileSync(inp, buf)
  const target = video ? 500 * 1024 : 100 * 1024
  const attempts = video
    ? [{ fps: 10, q: [35, 20, 10] }, { fps: 8, q: [20, 10] }, { fps: 6, q: [10] }]
    : [{ fps: null, q: [80, 60, 40, 20, 10] }]
  let lastSize = 0
  try {
    for (const attempt of attempts) {
      for (const quality of attempt.q) {
        const vf = `scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000${attempt.fps ? `,fps=${attempt.fps}` : ''}`
        const args = ['-y', '-i', inp, '-map', '0:v:0', ...(video ? ['-t', String(config.maxSeconds)] : []), '-vf', vf, '-an', '-sn', '-dn', '-c:v', 'libwebp', '-loop', '0', '-q:v', String(quality), '-compression_level', '4', '-threads', '2', ...(video ? [] : ['-frames:v', '1']), out]
        await run('ffmpeg', args)
        lastSize = fs.statSync(out).size
        if (lastSize <= target) return fs.readFileSync(out)
      }
    }
    throw new Error(`No pude comprimir el sticker al límite de ${Math.round(target / 1024)} KB (resultado: ${Math.ceil(lastSize / 1024)} KB). Prueba con un medio más corto o menos detallado.`)
  } finally { rm(inp, out) }
}

// Devuelve el audio (ogg/opus, máx. 10 s) o null si el archivo no tiene audio
export async function extractAudio(buf) {
  const inp = tmpFile('in'), out = tmpFile('ogg')
  fs.writeFileSync(inp, buf)
  try {
    await run('ffmpeg', ['-y', '-i', inp, '-t', String(config.maxSeconds), '-map', '0:a:0', '-vn', '-sn', '-dn', '-c:a', 'libopus', '-b:a', '48k', '-application', 'audio', '-f', 'ogg', out])
    const b = fs.readFileSync(out)
    return b.length > 1000 ? b : null
  } catch { return null } finally { rm(inp, out) }
}

export async function gifToMp4(buf) {
  const inp = tmpFile('gif'), out = tmpFile('mp4')
  fs.writeFileSync(inp, buf)
  try {
    await run('ffmpeg', ['-y', '-i', inp, '-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-an', out])
    return fs.readFileSync(out)
  } finally { rm(inp, out) }
}

// Genera un sticker animado a partir de un emoji usando el set abierto Twemoji.
export async function emojiSticker(emoji) {
  const code = [...emoji].map(ch => ch.codePointAt(0).toString(16)).filter(x => x !== 'fe0f').join('-')
  if (!code || !/^[0-9a-f-]+$/i.test(code)) throw new Error('Emoji no válido.')
  const png = await getBuffer(`https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/72x72/${code}.png`)
  const inp = tmpFile('png'), webm = tmpFile('webm')
  fs.writeFileSync(inp, png)
  try {
    await run('ffmpeg', ['-y', '-loop', '1', '-i', inp, '-t', '2',
      '-vf', "scale=420:420:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,zoompan=z='1+0.06*sin(2*PI*on/50)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=50:s=512x512:fps=25",
      '-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', webm])
    return await toWebp(fs.readFileSync(webm), { video: true })
  } finally { rm(inp, webm) }
}

// Voz con el TTS de Google Translate (no oficial; cambia esta función si deja de funcionar)
export async function tts(text, lang = 'es') {
  const mp3 = await getBuffer(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(text.slice(0, 200))}`)
  return extractAudio(mp3)
}

// Procesamiento local para una voz más grave, caricaturesca y con presencia.
// Conserva el tono del TTS base, baja el pitch y añade compresión/saturación suave.
export async function bratVoice(text) {
  const source = await tts(text, 'es')
  if (!source) return null
  const inp = tmpFile('ogg'), out = tmpFile('ogg')
  fs.writeFileSync(inp, source)
  try {
    await run('ffmpeg', ['-y', '-i', inp, '-vn', '-af',
      'asetrate=48000*0.82,aresample=48000,atempo=1.12,equalizer=f=130:t=q:w=1.0:g=5,equalizer=f=2800:t=q:w=1.2:g=2,acompressor=threshold=-18dB:ratio=3:attack=8:release=100,alimiter=limit=0.92',
      '-c:a', 'libopus', '-b:a', '48k', '-application', 'voip', '-f', 'ogg', out])
    return fs.readFileSync(out)
  } finally { rm(inp, out) }
}

const FONTS = ['/system/fonts/Roboto-Regular.ttf', '/system/fonts/DroidSans.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']

// Imagen estilo "brat": fondo verde, texto negro en minúsculas, ligeramente borroso
export async function brat(text) {
  text = text.toLowerCase().trim().slice(0, 200)
  const size = text.length <= 12 ? 110 : text.length <= 40 ? 72 : text.length <= 90 ? 52 : 38
  const per = Math.max(5, Math.floor(470 / (size * 0.52)))
  const lines = []; let cur = ''
  for (let w of text.split(/\s+/)) {
    while (w.length > per) { if (cur) { lines.push(cur); cur = '' } lines.push(w.slice(0, per)); w = w.slice(per) }
    if ((cur + ' ' + w).trim().length > per) { lines.push(cur); cur = w } else cur = (cur + ' ' + w).trim()
  }
  if (cur) lines.push(cur)
  const tf = tmpFile('txt'), out = tmpFile('png')
  fs.writeFileSync(tf, lines.join('\n'))
  const font = config.fontFile || FONTS.find(f => fs.existsSync(f))
  const vf = `drawtext=textfile=${tf}${font ? `:fontfile=${font}` : ''}:fontcolor=black:fontsize=${size}:x=24:y=24:line_spacing=${Math.round(size * 0.1)},gblur=sigma=1`
  try {
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x8ACE00:s=512x512:d=1', '-vf', vf, '-frames:v', '1', out])
    return fs.readFileSync(out)
  } finally { rm(tf, out) }
}
