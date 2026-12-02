import crypto from 'node:crypto'

const projectId = process.env.FIREBASE_PROJECT_ID || 'dany-protect-app'
const issuer = `https://securetoken.google.com/${projectId}`
let certs = { expires: 0, values: {} }

function decode(value) {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
}

async function signingKeys() {
  if (certs.expires > Date.now()) return certs.values
  const response = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com', { signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error('No se pudieron validar las credenciales de Firebase')
  const values = await response.json()
  const cache = response.headers.get('cache-control') || ''
  const maxAge = Number(cache.match(/max-age=(\d+)/)?.[1] || 300)
  certs = { values, expires: Date.now() + Math.min(maxAge, 3600) * 1000 }
  return values
}

export async function verifyFirebaseIdToken(token) {
  if (typeof token !== 'string' || token.length > 8192) throw new Error('Inicia sesión con Firebase')
  const parts = token.split('.')
  if (parts.length !== 3) throw new Error('Token de Firebase inválido')
  const header = decode(parts[0])
  const claims = decode(parts[1])
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Firma de Firebase inválida')
  const keys = await signingKeys()
  const cert = keys[header.kid]
  if (!cert) { certs.expires = 0; throw new Error('Clave de Firebase no reconocida') }
  const valid = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), cert, Buffer.from(parts[2], 'base64url'))
  const now = Math.floor(Date.now() / 1000)
  if (!valid || claims.aud !== projectId || claims.iss !== issuer ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 60 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 60) {
    throw new Error('La sesión de Firebase no es válida o ha caducado')
  }
  const signInProvider = typeof claims.firebase?.sign_in_provider === 'string' ? claims.firebase.sign_in_provider : ''
  const identityEmails = ['google.com', 'github.com'].flatMap(provider => Array.isArray(claims.firebase?.identities?.[provider]) ? claims.firebase.identities[provider] : [])
  let tokenEmail = typeof claims.email === 'string' ? claims.email : identityEmails.find(value => typeof value === 'string' && value.includes('@')) || ''
  let emailVerified = claims.email_verified === true
  let displayName = typeof claims.name === 'string' ? claims.name.slice(0, 120) : ''
  let picture = typeof claims.picture === 'string' ? claims.picture.slice(0, 2048) : ''

  // Some OAuth Firebase ID tokens omit email even when the Firebase user record has it.
  // Resolve the canonical account record using the already-verified ID token.
  if (!tokenEmail) {
    const apiKey = process.env.FIREBASE_WEB_API_KEY || 'AIzaSyCSBxC7y0rZ9dj_F2M5xMk7PS7wLUOLJfY'
    const lookup = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
      signal: AbortSignal.timeout(8000)
    })
    if (!lookup.ok) throw new Error('Firebase no pudo recuperar el correo del perfil autenticado')
    const data = await lookup.json()
    const account = Array.isArray(data.users) ? data.users.find(item => item.localId === claims.sub) : null
    if (!account) throw new Error('Firebase no encontró el perfil de esta sesión')
    const providerEmail = Array.isArray(account.providerUserInfo)
      ? account.providerUserInfo.find(item => item.providerId === signInProvider && typeof item.email === 'string' && item.email.includes('@'))?.email
      : ''
    tokenEmail = typeof account.email === 'string' && account.email.includes('@')
      ? account.email
      : typeof providerEmail === 'string' ? providerEmail : ''
    emailVerified = account.emailVerified === true || emailVerified
    if (!displayName && typeof account.displayName === 'string') displayName = account.displayName.slice(0, 120)
    if (!picture && typeof account.photoUrl === 'string') picture = account.photoUrl.slice(0, 2048)
  }

  return {
    uid: claims.sub,
    email: tokenEmail.toLowerCase(),
    emailVerified,
    signInProvider,
    name: displayName,
    picture
  }
}

export async function authenticateRequest(req) {
  const header = String(req.headers.authorization || '')
  if (!header.startsWith('Bearer ')) throw new Error('Inicia sesión con Google o correo electrónico')
  const user = await verifyFirebaseIdToken(header.slice(7))
  const trustedOAuth = user.signInProvider === 'google.com' || user.signInProvider === 'github.com'
  if (!user.email) throw new Error('La cuenta de Firebase no tiene un correo electrónico asociado')
  if (!user.emailVerified && !trustedOAuth) throw new Error('Verifica tu correo electrónico antes de entrar al panel')
  const ownerEmail = String(process.env.OWNER_EMAIL || 'maradonaronalr5@gmail.com').trim().toLowerCase()
  return { ...user, role: ownerEmail && user.email === ownerEmail ? 'owner' : 'user' }
}
