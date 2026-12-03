import { authenticateRequest } from '../lib/firebase-auth.js'

const ALLOWED = new Map([
  ['me', new Set(['GET'])],
  ['admin/users', new Set(['GET'])],
  ['status', new Set(['GET'])],
  ['prefix', new Set(['POST'])],
  ['pair', new Set(['POST'])],
])

function send(res, status, data) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store, max-age=0')
  res.setHeader('x-content-type-options', 'nosniff')
  res.end(JSON.stringify(data))
}

async function readBody(req) {
  if (req.body !== undefined) {
    const value = typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
    if (Buffer.byteLength(value) > 4096) throw new Error('Solicitud demasiado grande')
    return value
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4096) throw new Error('Solicitud demasiado grande')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export default async function handler(req, res) {
  const rawPath = String(req.url || '').split('?')[0]
  const endpoint = rawPath.replace(/^\/api\//, '').replace(/\/$/, '')
  const methods = ALLOWED.get(endpoint)
  const adminAction = /^admin\/users\/[A-Za-z0-9_-]{1,128}\/(?:disable|enable)$/.test(endpoint)
  if ((!methods || !methods.has(req.method || '')) && !(adminAction && req.method === 'POST')) return send(res, 404, { error: 'Ruta API no encontrada' })

  const publicOrigin = process.env.WEB_PUBLIC_ORIGIN
  const allowedOrigins = (process.env.WEB_ALLOWED_ORIGINS || publicOrigin || '').split(',').map(value => value.trim().replace(/\\/$/, '')).filter(Boolean)
  const origin = req.headers.origin
  if (!allowedOrigins.length || (origin && !allowedOrigins.includes(origin)) || (req.method !== 'GET' && !allowedOrigins.includes(origin || ''))) {
    return send(res, 403, { error: 'Origen no permitido' })
  }

  let user
  try { user = await authenticateRequest(req) }
  catch (error) { return send(res, 401, { error: error.message || 'Inicia sesión con Firebase' }) }

  const relayUrl = process.env.BOT_RELAY_URL
  const relayToken = process.env.BOT_RELAY_TOKEN
  if (!relayUrl || !relayToken || relayToken.length < 32) {
    return send(res, 503, { error: 'El puente seguro con Termux aún no está configurado.' })
  }

  let target
  try {
    target = new URL(relayUrl)
    if (target.protocol !== 'https:' || target.username || target.password || target.search || target.hash) throw new Error('URL no segura')
  } catch {
    return send(res, 503, { error: 'La dirección HTTPS del puente no es válida.' })
  }

  let body = undefined
  if (req.method !== 'GET') {
    try {
      body = await readBody(req)
      JSON.parse(body || '{}')
    } catch (error) {
      return send(res, 400, { error: error.message === 'Solicitud demasiado grande' ? error.message : 'JSON inválido' })
    }
  }

  const headers = {
    'x-dany-relay-token': `Bearer ${relayToken}`,
    'x-dany-public-origin': publicOrigin,
    'x-dany-client-ip': String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',').pop().trim().slice(0, 64),
    authorization: req.headers.authorization,
    accept: 'application/json',
  }
  if (origin) headers.origin = origin
  if (body !== undefined) headers['content-type'] = 'application/json'

  try {
    const upstream = await fetch(new URL(`/api/${endpoint}`, target), {
      method: req.method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    })
    const contentType = upstream.headers.get('content-type')
    res.statusCode = upstream.status
    res.setHeader('cache-control', upstream.headers.get('cache-control') || 'no-store')
    res.setHeader('x-content-type-options', 'nosniff')
    if (contentType) res.setHeader('content-type', contentType)
    res.end(await upstream.text())
  } catch (error) {
    console.error('[dany-relay]', error?.name || 'RelayError')
    send(res, 502, { error: 'No se pudo contactar el bot en Termux. Comprueba que esté iniciado y que el túnel HTTPS siga activo.' })
  }
}
