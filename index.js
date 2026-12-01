import fs from 'fs'
import config from './config.js'
import { loadPlugins, commands } from './lib/loader.js'
import { startBot } from './lib/bot.js'
import { startScheduler } from './lib/scheduler.js'
import { startWebServer } from './web/server.js'

await loadPlugins()
console.log(`✔ ${commands.length} comandos cargados`)
fs.mkdirSync('./sessions', { recursive: true })
if (fs.existsSync('./sessions/main/creds.json')) {
  await startBot({ id: 'main', dir: './sessions/main' })
  console.log('✔ Sesión principal encontrada; intentando reconectar')
}
startScheduler()
await startWebServer()
console.log(`🌐 Panel Dany Modz disponible en http://127.0.0.1:${config.webPort}`)
