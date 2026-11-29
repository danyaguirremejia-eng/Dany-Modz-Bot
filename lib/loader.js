import fs from 'fs'
import path from 'path'
import { pathToFileURL, fileURLToPath } from 'url'

export const registry = new Map()
export const commands = []

export async function loadPlugins() {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../plugins')
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const mod = (await import(pathToFileURL(path.join(dir, f)).href)).default
    for (const c of [].concat(mod)) {
      commands.push(c)
      for (const n of [c.name, ...(c.aliases || [])]) {
        if (registry.has(n)) throw new Error(`Comando o alias duplicado: ${n} (conflicto en ${f})`)
        registry.set(n, c)
      }
    }
  }
}
