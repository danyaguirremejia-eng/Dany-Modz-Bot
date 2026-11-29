import fs from 'fs'
import config from './config.js'
import { loadPlugins, commands } from './lib/loader.js'
import { startBot } from './lib/bot.js'
import { db, runWithTenant } from './lib/db.js'
import { startScheduler } from './lib/scheduler.js'
import { startWebServer } from './web/server.js'

await loadPlugins()
console.log(`✔ ${commands.length} comandos cargados`)
fs.mkdirSync('./sessions', { recursive: true })
if (fs.existsSync('./sessions/main/creds.json')) {
  await startBot({ id: 'main', tenantId: 'main', dir: './sessions/main' })
  console.log('✔ Sesión principal encontrada; intentando reconectar')
}
for (const d of fs.readdirSync('./sessions').filter(d => d.startsWith('sub-'))) {
  if (fs.existsSync(`./sessions/${d}/creds.json`)) startBot({ id: d, tenantId: 'main', dir: `./sessions/${d}` }).catch(console.error)
}
for (const tenantId of fs.readdirSync('./sessions').filter(d => /^[A-Za-z0-9_-]{1,128}$/.test(d) && d !== 'main' && !d.startsWith('sub-'))) {
  const dir = `./sessions/${tenantId}`
  const account = runWithTenant(tenantId, () => db.account || null)
  const isPlatformOwner = account?.role === 'owner'
  if (!account?.disabled && fs.existsSync(`${dir}/creds.json`)) startBot({ id: tenantId, tenantId, dir, isPlatformOwner }).catch(console.error)
  if (account?.disabled) continue
  for (const sub of fs.readdirSync(dir).filter(d => d.startsWith(`sub-${tenantId}-`))) {
    const subDir = `${dir}/${sub}`
    if (fs.existsSync(`${subDir}/creds.json`)) startBot({ id: sub, tenantId, dir: subDir, isPlatformOwner }).catch(console.error)
  }
}
startScheduler()
await startWebServer()
console.log(`🌐 Panel Dany Modz disponible en http://127.0.0.1:${config.webPort}`)
