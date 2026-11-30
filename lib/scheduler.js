import config from '../config.js'
import { bots } from './bot.js'
import { db, save, getTenantIds, runWithTenant } from './db.js'

const partsInZone = date => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
}).formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, p.value]))
const zonedClock = date => { const p = partsInZone(date); return `${p.hour}:${p.minute}` }
const zonedDate = date => { const p = partsInZone(date); return `${p.year}-${p.month}-${p.day}` }

async function setMode(gid, mode, tenantId) {
  for (const b of bots.values()) {
    if (b.tenantId !== tenantId) continue
    try { await b.sock.groupSettingUpdate(gid, mode); return } catch {}
  }
}

export function startScheduler() {
  let running = false
  setInterval(async () => {
    if (running) return
    running = true
    try {
      const now = zonedClock(new Date()), day = zonedDate(new Date())
      for (const tenantId of getTenantIds()) {
        await runWithTenant(tenantId, async () => {
          for (const [gid, g] of Object.entries(db.groups)) {
            if (g.flip && Date.now() >= g.flip.at) {
              const mode = g.flip.mode; g.flip = null; save()
              await setMode(gid, mode, tenantId)
            }
            const s = g.schedule
            if (!s) continue
            if (now === s.close && s.last !== `c${day}`) {
              s.last = `c${day}`; save(); await setMode(gid, 'announcement', tenantId)
            }
            if (now === s.open && s.lastO !== `o${day}`) {
              s.lastO = `o${day}`; save(); await setMode(gid, 'not_announcement', tenantId)
            }
          }
        })
      }
    } catch (e) { console.error('[scheduler]', e) }
    finally { running = false }
  }, 20000)
}
