import os from 'os'
import config from '../config.js'
import { commands } from '../lib/loader.js'
import { bots } from '../lib/bot.js'
import { db } from '../lib/db.js'
import { duration } from '../lib/utils.js'

const CATS = { anime: 'ANIME', download: 'DOWNLOAD', gacha: 'GACHA', grupo: 'GRUPO', info: 'INFO', profile: 'PROFILE', search: 'SEARCH', sticker: 'STICKERS', subbot: 'SOCKETS', utils: 'UTILS', pokemon: 'POKEMON' }
const P = c => db.botSettings[c?.bot?.id]?.commandPrefixes?.[0] || config.displayPrefix || '.'
const fmt = (command, prefixes) => `› ${[command.name, ...(command.aliases || [])].map(n => prefixes.map(p => `*${p}${n}*`).join(' / ')).join(' • ')}${command.usage ? ` + _<${command.usage}>_` : ''}\n> ${command.desc}`
const block = (cat, prefixes) => `╭─ ✐ *CATEGORÍA ${CATS[cat]}*\n\n${commands.filter(c => c.category === cat).map(c => fmt(c, prefixes)).join('\n\n')}\n╰──────────`
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: config.timezone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  return h < 6 ? '¡Buenas madrugadas!' : h < 12 ? '¡Buenos días!' : h < 19 ? '¡Buenas tardes!' : '¡Buenas noches!'
}
const owners = () => config.owners.map(o => o + '@s.whatsapp.net')
const toOwners = async (c, label) => {
  if (!c.text) return c.reply(`Escribe el mensaje. Ej: ${P(c)}${c.command} texto`)
  for (const o of owners()) await c.sock.sendMessage(o, { text: `*${label}* de @${c.sender.split('@')[0]}:\n${c.text}`, mentions: [c.sender] }).catch(() => {})
  return c.reply('✅ Enviado al staff, gracias.')
}

export default [
  {
    name: 'menu', aliases: ['allmenu', 'help'], category: 'info', usage: 'categoría', desc: 'Muestra la lista de comandos.',
    async run(c) {
      const arg = (c.args[0] || '').toLowerCase()
      if (arg === 'cats') return c.reply(`*Categorías:*\n${Object.keys(CATS).map(k => `• ${P(c)}menu ${k}`).join('\n')}`)
      const head = `> Hola *${c.pushName || 'usuario'}*, soy *${config.botName}*\n> ${greeting()} Aquí tienes el menú de mis comandos.\n\n: 〄 *BOT* › ${config.botName}\n: ☁︎ *WEB* › ${config.web}\n: ꕥ *TIPO* › ${c.bot.isSub ? 'Sub Bot' : 'Principal'}\n: ☄︎ *ACTIVO* › ${duration(Date.now() - c.bot.startedAt)}\n: ❀ *CMDS* › ${commands.length}\n\n> Usa *${P(c)}menu cats* para ver una categoría específica`
      const cats = CATS[arg] ? [arg] : Object.keys(CATS)
      const prefixes = db.botSettings[c.bot.id]?.commandPrefixes?.length ? db.botSettings[c.bot.id].commandPrefixes : [config.displayPrefix || '.']
      return c.reply(head + '\n\n' + cats.map(cat => block(cat, prefixes)).join('\n\n'))
    }
  },
  {
    name: 'infobot', aliases: ['infosocket', 'info'], category: 'info', desc: 'Muestra la información del bot.',
    async run(c) {
      const subs = [...bots.values()].filter(b => b.isSub).length
      return c.reply(`*${config.botName}*\n• Tipo: ${c.bot.isSub ? 'Sub Bot' : 'Principal'}\n• Activo: ${duration(Date.now() - c.bot.startedAt)}\n• Comandos: ${commands.length}\n• Subbots conectados: ${subs}\n• Grupos registrados: ${Object.keys(db.groups).length}\n• Web: ${config.web}`)
    }
  },
  {
    name: 'ping', aliases: ['p'], category: 'info', desc: 'Muestra la velocidad del bot.',
    async run(c) {
      const lat = Date.now() - Number(c.msg.messageTimestamp) * 1000
      return c.reply(`🏓 Pong! ${Math.max(0, lat)} ms`)
    }
  },
  {
    name: 'status', category: 'info', desc: 'Ver el estado del bot.',
    async run(c) {
      const mem = process.memoryUsage().rss / 1048576
      return c.reply(`*Estado*\n• Uptime del sistema: ${duration(os.uptime() * 1000)}\n• RAM del bot: ${mem.toFixed(0)} MB\n• Node: ${process.version}\n• Plataforma: ${os.platform()} ${os.arch()}`)
    }
  },
  { name: 'report', aliases: ['reporte'], category: 'info', usage: 'error', desc: 'Envía un reporte al staff.', run: c => toOwners(c, 'REPORTE') },
  { name: 'suggest', aliases: ['sug'], category: 'info', usage: 'sugerencia', desc: 'Envía una sugerencia al staff.', run: c => toOwners(c, 'SUGERENCIA') },
  { name: 'invite', aliases: ['invitar'], category: 'info', usage: 'link', desc: 'Sugiere un grupo a los moderadores.', run: c => toOwners(c, 'INVITACIÓN') }
]
