import fs from 'node:fs'
import path from 'node:path'
import { AsyncLocalStorage } from 'node:async_hooks'

const context = new AsyncLocalStorage()
const DEFAULT_TENANT = 'main'
const root = path.resolve('./data')
const def = () => ({ users: {}, groups: {}, botSettings: {}, settings: { anticall: false, commandPrefix: '.' } })
const stores = new Map()
const timers = new Map()

function tenantId() {
  return context.getStore() || DEFAULT_TENANT
}
function fileFor(id) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Error('Identificador de cuenta inválido')
  return id === DEFAULT_TENANT ? path.join(root, 'db.json') : path.join(root, 'tenants', id, 'db.json')
}
function load(id) {
  if (stores.has(id)) return stores.get(id)
  const defaults = def()
  try {
    const saved = JSON.parse(fs.readFileSync(fileFor(id), 'utf8'))
    const data = { ...defaults, ...saved }
    data.users ||= {}
    data.groups ||= {}
    data.botSettings ||= {}
    data.settings = { ...defaults.settings, ...(data.settings || {}) }
    stores.set(id, data)
  } catch {
    stores.set(id, defaults)
  }
  return stores.get(id)
}
export function runWithTenant(id, fn) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Error('Cuenta inválida')
  return context.run(id, fn)
}
export function currentTenant() { return tenantId() }
export function getTenantIds() {
  const ids = new Set([DEFAULT_TENANT, ...stores.keys()])
  try {
    for (const name of fs.readdirSync(path.join(root, 'tenants'))) {
      if (/^[A-Za-z0-9_-]{1,128}$/.test(name)) ids.add(name)
    }
  } catch {}
  return [...ids]
}

export const db = new Proxy({}, {
  get(_target, key) { return load(tenantId())[key] },
  set(_target, key, value) { load(tenantId())[key] = value; return true },
  ownKeys() { return Reflect.ownKeys(load(tenantId())) },
  getOwnPropertyDescriptor(_target, key) {
    const descriptor = Object.getOwnPropertyDescriptor(load(tenantId()), key)
    return descriptor ? { ...descriptor, configurable: true } : undefined
  },
  has(_target, key) { return key in load(tenantId()) }
})

export function save() {
  const id = tenantId()
  clearTimeout(timers.get(id))
  timers.set(id, setTimeout(() => {
    try {
      const file = fileFor(id)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const temp = file + '.tmp'
      fs.writeFileSync(temp, JSON.stringify(load(id)))
      fs.renameSync(temp, file)
    } catch (error) {
      console.error('[db] No se pudo guardar la cuenta:', error.message)
    } finally {
      timers.delete(id)
    }
  }, 500))
}

export const user = jid => {
  const data = load(tenantId())
  const defaults = { lastRoll: 0, lastSteal: 0, fav: null, claimMsg: '', xp: 0, level: 1, lastXpAt: 0 }
  data.users[jid] = { ...defaults, ...(data.users[jid] || {}) }
  return data.users[jid]
}
export const group = gid => {
  const data = load(tenantId())
  return (data.groups[gid] ??= {
    off: false, adminonly: false, antilink: false, antistatus: false, welcome: false, goodbye: false,
    alerts: false, gacha: true, welcomeMsg: '', byeMsg: '', warnLimit: 3, warns: {}, mutes: {},
    owners: {}, activity: {}, trackSince: Date.now(), primary: null, schedule: null, flip: null, lastRoll: null
  })
}
