import { auth, googleProvider } from './firebase-config.js'
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendEmailVerification, signInWithRedirect, getRedirectResult, signOut, reload
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'

const $ = id => document.getElementById(id)
let profile = null

async function api(path, options = {}) {
  const user = auth.currentUser
  if (!user) throw new Error('Inicia sesión para continuar')
  const token = await user.getIdToken()
  const response = await fetch(path, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
      authorization: 'Bearer ' + token
    }
  })
  const data = await response.json().catch(() => ({ error: 'Respuesta inválida' }))
  if (!response.ok) throw new Error(data.error || 'Error')
  return data
}

function showLanding() {
  $('landing').hidden = false
  $('login').hidden = true
  $('dashboard').hidden = true
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function showLogin(message = '') {
  $('landing').hidden = true
  $('dashboard').hidden = true
  $('login').hidden = false
  $('loginError').textContent = message
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function refresh() {
  try {
    const status = await api('/api/status')
    $('botState').textContent = status.bot === 'connected' ? 'Conectado' : status.bot === 'starting' ? 'Iniciando' : 'Desconectado'
    $('botNumber').textContent = status.number || 'Sin número vinculado'
    $('subCount').textContent = Array.isArray(status.subbots) ? status.subbots.length : 0
    document.querySelectorAll('input[name="prefix"]').forEach(input => {
      input.checked = (status.prefixes || ['.']).includes(input.value)
    })
  } catch (error) {
    if (/Inicia sesión|Firebase|verifica/i.test(error.message)) showLogin(error.message)
    else $('botState').textContent = 'Sin conexión'
  }
}

async function loadProfile() {
  profile = await api('/api/me')
  $('userName').textContent = profile.name || profile.email || 'usuario'
  $('userRole').textContent = profile.role === 'owner' ? 'OWNER' : 'USUARIO'
  $('landing').hidden = true
  $('login').hidden = true
  $('dashboard').hidden = false
  window.scrollTo({ top: 0, behavior: 'smooth' })
  await refresh()
}

async function requireVerifiedEmail(user) {
  await reload(user)
  if (!user.emailVerified) {
    try { await sendEmailVerification(user) } catch {}
    await signOut(auth)
    showLogin('Debes verificar tu correo electrónico. Revisa tu bandeja de entrada y vuelve a iniciar sesión.')
    return false
  }
  return true
}

for (const id of ['openLogin', 'heroLogin', 'featureLogin', 'bottomLogin']) {
  $(id).addEventListener('click', () => showLogin())
}
$('backHome').addEventListener('click', showLanding)
$('footerHome').addEventListener('click', event => {
  if (!$('dashboard').hidden || !$('login').hidden) {
    event.preventDefault()
    showLanding()
  }
})

$('loginForm').addEventListener('submit', async event => {
  event.preventDefault()
  $('loginError').textContent = ''
  try {
    const credential = await signInWithEmailAndPassword(auth, $('email').value.trim(), $('password').value)
    if (await requireVerifiedEmail(credential.user)) await loadProfile()
  } catch (error) {
    $('loginError').textContent = error.message
  }
})

$('registerAccount').addEventListener('click', async () => {
  $('loginError').textContent = ''
  const email = $('email').value.trim()
  const password = $('password').value
  if (!email || password.length < 8) {
    $('loginError').textContent = 'Escribe tu correo y una contraseña de al menos 8 caracteres.'
    return
  }
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password)
    await sendEmailVerification(credential.user)
    await signOut(auth)
    $('loginError').textContent = 'Cuenta creada. Revisa tu correo y verifica la dirección antes de iniciar sesión.'
  } catch (error) {
    $('loginError').textContent = error.message
  }
})

$('googleLogin').addEventListener('click', async () => {
  $('loginError').textContent = ''
  try {
    googleProvider.setCustomParameters({ prompt: 'select_account' })
    await signInWithRedirect(auth, googleProvider)
  } catch (error) {
    $('loginError').textContent = error.message
  }
})

$('logout').addEventListener('click', async () => {
  await signOut(auth)
  profile = null
  showLanding()
})

$('pairForm').addEventListener('submit', async event => {
  event.preventDefault()
  $('pairError').textContent = ''
  $('pairResult').hidden = true
  $('pairButton').disabled = true
  $('pairButton').textContent = 'Generando código…'
  try {
    const result = await api('/api/pair', {
      method: 'POST',
      body: JSON.stringify({ phone: $('phone').value })
    })
    $('pairCode').textContent = result.code
    $('pairResult').hidden = false
    await refresh()
  } catch (error) {
    $('pairError').textContent = error.message
  } finally {
    $('pairButton').disabled = false
    $('pairButton').innerHTML = 'Generar código <span>→</span>'
  }
})

document.querySelectorAll('input[name="prefix"]').forEach(input => {
  input.addEventListener('change', () => {
    const selected = [...document.querySelectorAll('input[name="prefix"]:checked')]
    if (selected.length > 2) {
      input.checked = false
      $('prefixResult').textContent = 'Puedes seleccionar como máximo dos prefijos.'
    } else $('prefixResult').textContent = ''
  })
})

$('prefixForm').addEventListener('submit', async event => {
  event.preventDefault()
  const prefixes = [...document.querySelectorAll('input[name="prefix"]:checked')].map(input => input.value)
  $('prefixButton').disabled = true
  $('prefixResult').textContent = 'Guardando…'
  try {
    const result = await api('/api/prefix', {
      method: 'POST',
      body: JSON.stringify({ prefixes })
    })
    $('prefixResult').textContent = 'Prefijos guardados: ' + result.prefixes.join(' y ')
  } catch (error) {
    $('prefixResult').textContent = error.message
  } finally {
    $('prefixButton').disabled = false
  }
})

$('phone').addEventListener('input', event => {
  event.target.setCustomValidity('')
  if (event.target.value && !/^\+[1-9]\d{0,14}$/.test(event.target.value)) {
    event.target.setCustomValidity('Usa + y solo números, sin espacios ni signos adicionales.')
  }
})

getRedirectResult(auth).catch(error => {
  $('loginError').textContent = error.message || 'No se pudo completar el acceso con Google.'
  showLogin($('loginError').textContent)
})

onAuthStateChanged(auth, async user => {
  if (!user) {
    profile = null
    showLanding()
    return
  }
  try {
    if (await requireVerifiedEmail(user)) await loadProfile()
  } catch (error) {
    profile = null
    await signOut(auth).catch(() => {})
    showLogin(error.message || 'No se pudo validar tu cuenta.')
  }
})

setInterval(() => {
  if (!$('dashboard').hidden) refresh()
}, 15000)
