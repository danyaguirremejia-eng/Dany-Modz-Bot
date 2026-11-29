import fs from 'fs'
const FILE = './data/db.json'
const def = { users: {}, groups: {}, botSettings: {}, settings: { anticall: false, commandPrefix: '.' } }
let data = def
try { data = { ...def, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) } } catch {}
data.settings = { ...def.settings, ...(data.settings || {}) }
data.botSettings = { ...(data.botSettings || {}) }
export const db = data
let t = null
export function save() {
  clearTimeout(t)
  t = setTimeout(() => { fs.mkdirSync('./data', { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(data)) }, 500)
}
export const user = jid => {
  const defaults = { lastRoll: 0, lastSteal: 0, fav: null, claimMsg: '', xp: 0, level: 1, lastXpAt: 0 }
  data.users[jid] = { ...defaults, ...(data.users[jid] || {}) }
  return data.users[jid]
}
export const group = gid => (data.groups[gid] ??= {
  off: false, adminonly: false, antilink: false, antistatus: false, welcome: false, goodbye: false,
  alerts: false, gacha: true, welcomeMsg: '', byeMsg: '', warnLimit: 3, warns: {}, mutes: {},
  owners: {}, activity: {}, trackSince: Date.now(), primary: null, schedule: null, flip: null, lastRoll: null
})
