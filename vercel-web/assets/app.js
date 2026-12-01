import { auth, googleProvider } from './firebase-config.js'
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendEmailVerification, signInWithRedirect, getRedirectResult, signOut, reload
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'

const $ = id => document.getElementById(id)
let currentProfile = null
async function api(path, options = {}) {
  const user = auth.currentUser
  if (!user) throw new Error('Inicia sesión para continuar')
  const token = await user.getIdToken()
  const r = await fetch(path, {
    ...options,
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, ...(options.headers || {}) }
  })
  const raw = await r.text()
  let data
  try { data = JSON.parse(raw) } catch {
    const type = r.headers.get('content-type') || 'tipo desconocido'
    throw new Error(`El servidor respondió un formato inválido (HTTP ${r.status}, ${type}). Comprueba el puente de Termux y vuelve a intentar.`)
  }
  if (!r.ok) throw new Error(data.error || `Error HTTP ${r.status}`)
  return data
}
function formatAuthError(error) {
  const code = error?.code || 'auth/unknown'
  const messages = {
    'auth/unauthorized-domain': 'Este dominio de Vercel no está autorizado en Firebase Authentication. Autoriza dany-modz-bot.vercel.app en Authentication → Settings → Authorized domains.',
    'auth/operation-not-allowed': 'El acceso con Google no está habilitado en el proyecto Firebase usado por esta web.',
    'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Intenta nuevamente.',
    'auth/network-request-failed': 'No se pudo conectar con Firebase. Revisa tu conexión e inténtalo otra vez.',
    'auth/invalid-api-key': 'La configuración de Firebase de esta web tiene una API key inválida.'
  }
  return (messages[code] || error?.message || 'No se pudo completar el acceso con Google.') + ' (' + code + ')'
}
function showLanding() { $('landing').hidden = false; $('login').hidden = true; $('dashboard').hidden = true; window.scrollTo({ top: 0, behavior: 'smooth' }) }
function showLogin(message = '') {
  $('landing').hidden = true; $('dashboard').hidden = true; $('login').hidden = false
  $('loginError').textContent = message; window.scrollTo({ top: 0, behavior: 'smooth' })
  $('email').focus()
}
function showDashboard() {
  $('landing').hidden = true; $('login').hidden = true; $('dashboard').hidden = false
  if (currentProfile) {
    $('userName').textContent = currentProfile.name || currentProfile.email || 'usuario'
    $('userRole').textContent = currentProfile.role === 'owner' ? 'OWNER' : 'USUARIO'
  }
  if ($('ownerAdmin')) $('ownerAdmin').hidden = currentProfile?.role !== 'owner';
  if (currentProfile?.role === 'owner') loadOwnerUsers();
  refresh(); window.scrollTo({ top: 0, behavior: 'smooth' })
}
async function loadOwnerUsers() {
  const host = $('ownerUsers')
  if (!host || currentProfile?.role !== 'owner') return
  host.textContent = 'Cargando cuentas…'
  try {
    const { users } = await api('/api/admin/users')
    host.replaceChildren()
    if (!users.length) { host.textContent = 'Aún no hay otras cuentas registradas.'; return }
    for (const account of users) {
      const row = document.createElement('div')
      row.className = 'owner-user'
      const details = document.createElement('div')
      const name = document.createElement('b')
      name.textContent = account.name || account.email || account.uid
      const meta = document.createElement('small')
      meta.textContent = (account.email || account.uid) + ' · Bot: ' + account.bot + ' · ' + (account.disabled ? 'Suspendida' : 'Activa')
      details.append(name, meta)
      const button = document.createElement('button')
      button.className = 'ghost'
      button.type = 'button'
      button.textContent = account.disabled ? 'Reactivar' : 'Suspender'
      button.addEventListener('click', async () => {
        button.disabled = true
        try {
          await api('/api/admin/users/' + encodeURIComponent(account.uid) + '/' + (account.disabled ? 'enable' : 'disable'), { method: 'POST', body: '{}' })
          await loadOwnerUsers()
        } catch (error) { meta.textContent = error.message; button.disabled = false }
      })
      row.append(details, button)
      host.append(row)
    }
  } catch (error) { host.textContent = error.message }
}
async function refresh() {
  try {
    const s = await api('/api/status')
    $('botState').textContent = s.bot === 'connected' ? 'Conectado' : s.bot === 'starting' ? 'Iniciando' : 'Desconectado'
    $('botNumber').textContent = s.number || 'Sin número vinculado'
    $('subCount').textContent = (s.subbots || []).length
    if ($('lastRefresh')) $('lastRefresh').textContent = 'Última consulta: ' + new Date().toLocaleTimeString()
    if ($('panelState')) $('panelState').textContent = 'Firebase · ' + (currentProfile?.role === 'owner' ? 'Owner' : 'Cuenta aislada')
    document.querySelectorAll('input[name="prefix"]').forEach(el => el.checked = (s.prefixes || ['.']).includes(el.value))
  } catch (e) {
    if ($('lastRefresh')) $('lastRefresh').textContent = 'No se pudo actualizar'
    if (/Inicia sesión|Firebase|verifica/i.test(e.message)) showLogin(e.message)
  }
}
async function loadProfile() {
  currentProfile = await api('/api/me')
  showDashboard()
}
['openLogin', 'heroLogin', 'featureLogin', 'bottomLogin'].forEach(id => $(id).addEventListener('click', () => showLogin()))
$('backHome').addEventListener('click', showLanding)
$('footerHome').addEventListener('click', e => { if (!$('dashboard').hidden || !$('login').hidden) { e.preventDefault(); showLanding() } })
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault(); $('loginError').textContent = ''
  try {
    const credential = await signInWithEmailAndPassword(auth, $('email').value.trim(), $('password').value)
    await reload(credential.user)
    if (!credential.user.emailVerified) {
      await sendEmailVerification(credential.user)
      await signOut(auth)
      $('loginError').textContent = 'Tu correo aún no está verificado. Te enviamos un enlace; verifica tu bandeja y vuelve a entrar.'
      return
    }
    await loadProfile()
  } catch (err) { $('loginError').textContent = err.message }
})
$('registerAccount').addEventListener('click', async () => {
  $('loginError').textContent = ''
  const email = $('email').value.trim(), password = $('password').value
  if (!email || password.length < 8) { $('loginError').textContent = 'Escribe tu correo y una contraseña de al menos 8 caracteres.'; return }
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password)
    await sendEmailVerification(credential.user)
    await signOut(auth)
    $('loginError').textContent = 'Cuenta creada. Revisa tu correo y confirma la dirección antes de iniciar sesión.'
  } catch (err) { $('loginError').textContent = err.message }
})
$('googleLogin').addEventListener('click', async () => {
  $('loginError').textContent = ''
  try {
    googleProvider.setCustomParameters({ prompt: 'select_account' })
    await signInWithRedirect(auth, googleProvider)
  } catch (err) { showLogin(formatAuthError(err)) }
})
$('logout').addEventListener('click', async () => { await signOut(auth); currentProfile = null; showLanding() })
$('pairForm').addEventListener('submit', async e => {
  e.preventDefault(); $('pairError').textContent = ''; $('pairResult').hidden = true
  $('pairButton').disabled = true; $('pairButton').textContent = 'Generando código…'
  try {
    const phoneDigits = $('phone').value.replace(/\D/g, '')
    if (!/^[1-9]\d{7,14}$/.test(phoneDigits)) throw new Error('Escribe el código de país y el número, solo números.')
    const d = await api('/api/pair', { method: 'POST', body: JSON.stringify({ phone: '+' + phoneDigits }) })
    const code = String(d.code || '').trim()
    if (!code) throw new Error(d.message || 'El servidor no devolvió un código de vinculación. Comprueba el estado del bot y vuelve a intentarlo.')
    $('pairCode').textContent = code
    $('copyPairStatus').textContent = 'Código listo. Pulsa «Copiar código» para copiarlo.'
    $('copyPairCode').textContent = 'Copiar código'
    $('copyPairCode').disabled = false
    $('pairResult').hidden = false
    $('pairResult').scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    refresh()
  } catch (err) { $('pairError').textContent = err.message; $('pairResult').hidden = true }
  finally { $('pairButton').disabled = false; $('pairButton').innerHTML = 'Generar código de vinculación <span>→</span>' }
})
$('copyPairCode').addEventListener('click', async () => {
  const code = $('pairCode').textContent.trim()
  if (!code) { $('copyPairStatus').textContent = 'Primero genera un código.'; return }
  const button = $('copyPairCode')
  button.disabled = true
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(code)
    } else {
      const field = document.createElement('textarea')
      field.value = code
      field.setAttribute('readonly', '')
      field.style.position = 'fixed'
      field.style.opacity = '0'
      document.body.append(field)
      field.select()
      const copied = document.execCommand('copy')
      field.remove()
      if (!copied) throw new Error('El navegador no permitió copiar. Mantén pulsado el código para copiarlo.')
    }
    $('copyPairStatus').textContent = 'Código copiado. Pégalo en WhatsApp.'
    button.textContent = '¡Copiado!'
  } catch (error) {
    $('copyPairStatus').textContent = error.message || 'No se pudo copiar el código.'
  } finally {
    button.disabled = false
  }
})
document.querySelectorAll('input[name="prefix"]').forEach(el => el.addEventListener('change', () => {
  const chosen = [...document.querySelectorAll('input[name="prefix"]:checked')]
  if (chosen.length > 2) { el.checked = false; $('prefixResult').textContent = 'Puedes seleccionar como máximo dos prefijos.' }
  else $('prefixResult').textContent = ''
}))
$('prefixForm').addEventListener('submit', async e => {
  e.preventDefault()
  const prefixes = [...document.querySelectorAll('input[name="prefix"]:checked')].map(el => el.value)
  $('prefixButton').disabled = true; $('prefixResult').textContent = 'Guardando…'
  try {
    const d = await api('/api/prefix', { method: 'POST', body: JSON.stringify({ prefixes }) })
    $('prefixResult').textContent = 'Prefijos guardados: ' + d.prefixes.join(' y ')
  } catch (err) { $('prefixResult').textContent = err.message }
  finally { $('prefixButton').disabled = false }
})
$('phone').addEventListener('input', e => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 15)
  e.target.setCustomValidity('')
  if (e.target.value && !/^[1-9]\d{7,14}$/.test(e.target.value)) e.target.setCustomValidity('Escribe el código de país y el número, solo números y sin el signo +.')
})
if ($('refreshStatus')) $('refreshStatus').addEventListener('click', refresh)
onAuthStateChanged(auth, async user => {
  if (!user) { currentProfile = null; showLanding(); return }
  try {
    await user.reload()
    if (!user.emailVerified) { await signOut(auth); showLogin('Verifica tu correo electrónico antes de usar el panel.'); return }
    await loadProfile()
  } catch (error) { showLogin(error.message || 'No se pudo validar tu cuenta.') }
})
getRedirectResult(auth).catch(error => showLogin(formatAuthError(error)))

setInterval(() => { if (!$('dashboard').hidden) refresh() }, 15000)
