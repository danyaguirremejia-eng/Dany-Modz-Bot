import os from 'os'
import config from '../config.js'
import { commands } from '../lib/loader.js'
import { bots } from '../lib/bot.js'
import { db } from '../lib/db.js'
import { duration } from '../lib/utils.js'

const CATS = { anime:'ANIME', download:'DESCARGAS', gacha:'GACHA', grupo:'GRUPOS', info:'INFORMACIÓN', profile:'PERFIL', search:'BÚSQUEDA', sticker:'STICKERS', subbot:'SOCKETS', utils:'UTILIDADES', pokemon:'POKÉMON' }
const CAT_ALIASES = { stickers:'sticker', sockets:'subbot', util:'utils', perfil:'profile', descargas:'download', grupos:'grupo', poke:'pokemon' }
const P = c => db.botSettings[c?.bot?.id]?.commandPrefixes?.[0] || config.displayPrefix || '.'
const prefixesFor = c => db.botSettings[c.bot.id]?.commandPrefixes?.length ? db.botSettings[c.bot.id].commandPrefixes : [config.displayPrefix || '.']
const fmt = (command, prefixes) => {
  const names = [command.name, ...(command.aliases || [])]
  const invocations = names.map(n => prefixes.map(p => '*' + p + n + '*').join(' / ')).join(' · ')
  return '▸ ' + invocations + (command.usage ? '  _<' + command.usage + '>_' : '') + '\n  ' + (command.desc || 'Sin descripción.')
}
const categoryBlock = (cat, prefixes) => {
  const list = commands.filter(c => c.category === cat)
  return '╭─ ✦ *' + (CATS[cat] || cat.toUpperCase()) + '* · ' + list.length + ' comandos\n\n' + (list.map(c => fmt(c, prefixes)).join('\n\n') || 'Próximamente.') + '\n\n╰────────────'
}
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: config.timezone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  return h < 6 ? 'Buenas madrugadas' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
}
const owners = () => config.owners.map(o => o + '@s.whatsapp.net')
const toOwners = async (c, label) => {
  if (!c.text) return c.reply('Escribe el mensaje. Ej: ' + P(c) + c.command + ' texto')
  for (const o of owners()) await c.sock.sendMessage(o, { text: '*' + label + '* de @' + c.sender.split('@')[0] + ':\n' + c.text, mentions: [c.sender] }).catch(() => {})
  return c.reply('✅ Enviado al staff, gracias.')
}

export default [
  {
    name: 'menu', aliases: ['allmenu', 'menú'], category: 'info', usage: 'categoría (opcional)', desc: 'Muestra el menú general o una categoría.',
    async run(c) {
      let arg = (c.args[0] || '').toLowerCase()
      arg = CAT_ALIASES[arg] || arg
      const prefixes = prefixesFor(c)
      const cats = Object.keys(CATS).filter(k => commands.some(cmd => cmd.category === k))
      const aliases = commands.reduce((n, cmd) => n + (cmd.aliases || []).length, 0)
      if (arg === 'cats' || arg === 'categorias' || arg === 'categorías') {
        return c.reply('╭─ ✦ *MENÚ DANY MODZ*\n│ Selecciona una categoría:\n\n' + cats.map(k => '▸ *' + prefixes[0] + 'menu ' + k + '* — ' + CATS[k] + ' (' + commands.filter(x => x.category === k).length + ')').join('\n') + '\n\n╰─ Usa ' + prefixes[0] + 'menu <categoría>')
      }
      if (CATS[arg] && cats.includes(arg)) return c.reply(categoryBlock(arg, prefixes))
      const list = cats.map(k => '▸ *' + prefixes[0] + 'menu ' + k + '*\n  ' + CATS[k] + ' · ' + commands.filter(x => x.category === k).length + ' comandos').join('\n\n')
      const head = '╭━━━〔 ✦ *DANY MODZ BOT* 〕━━━╮\n' +
        '│ ' + greeting() + ', *' + (c.pushName || 'usuario') + '* .\n' +
        '│ Tu asistente de WhatsApp está listo.\n│\n' +
        '│ 🤖 *Bot:* ' + config.botName + '\n' +
        '│ ⚙️ *Tipo:* ' + (c.bot.isSub ? 'Socket vinculado' : 'Principal') + '\n' +
        '│ ⏱️ *Activo:* ' + duration(Date.now() - c.bot.startedAt) + '\n' +
        '│ 📚 *Comandos:* ' + commands.length + ' · *Aliases:* ' + aliases + '\n' +
        '│ 🌐 *Panel:* ' + config.web + '\n' +
        '│ 🔣 *Prefijos:* ' + prefixes.join('  ') + '\n' +
        '╰━━━━━━━━━━━━━━━━━━━━╯\n\n*📂 CATEGORÍAS*\n' + list + '\n\n' +
        '*💡 CÓMO USAR*\n• Escribe ' + prefixes[0] + 'menu <categoría> para ver sus comandos.\n' +
        '• Usa ' + prefixes[0] + 'menu cats para ver solo las categorías.\n' +
        '• Usa ' + prefixes[0] + 'help para consultar cómo usar un comando.\n' +
        '• Respeta los permisos indicados por cada función.\n\n' +
        '_Desarrollado para comunidades. Usa los comandos con responsabilidad._'
      return c.reply(head)
    }
  },
  {
    name: 'help', aliases: ['ayuda'], category: 'info', usage: 'comando (opcional)', desc: 'Explica cómo usar el bot o un comando concreto.',
    async run(c) {
      const prefixes = prefixesFor(c)
      const query = (c.args[0] || '').toLowerCase().replace(/^[.!/+]/, '')
      if (query) {
        const command = commands.find(item => item.name === query || (item.aliases || []).includes(query))
        if (!command) return c.reply('❌ No encuentro ese comando. Usa *' + prefixes[0] + 'menu* para ver las categorías.')
        const aliases = (command.aliases || []).length ? '\n• Alias: ' + command.aliases.map(a => '*' + prefixes[0] + a + '*').join(', ') : ''
        return c.reply('╭─ ✦ *AYUDA: ' + command.name.toUpperCase() + '*\n\n• Uso: *' + prefixes[0] + command.name + (command.usage ? ' ' + command.usage : '') + '*\n• Categoría: ' + (CATS[command.category] || command.category) + '\n• Descripción: ' + (command.desc || 'Sin descripción.') + aliases + '\n\n╰─ Usa *' + prefixes[0] + 'menu* para explorar todos los comandos.')
      }
      return c.reply('╭━━〔 ✦ *CENTRO DE AYUDA* 〕━━╮\n\n' +
        '¿Cómo usar Dany Modz Bot?\n\n' +
        '1. Todos los comandos comienzan con uno de tus prefijos: ' + prefixes.join(' / ') + '\n' +
        '2. Escribe el comando y, si lo necesita, añade sus argumentos.\n' +
        '3. Para convertir medios, responde al video o imagen con el comando indicado.\n' +
        '4. Algunos comandos requieren permisos de administrador o del Owner.\n\n' +
        '*CONSULTAS RÁPIDAS*\n' +
        '• *' + prefixes[0] + 'help ping* — explica un comando.\n' +
        '• *' + prefixes[0] + 'menu* — abre el catálogo de comandos.\n' +
        '• *' + prefixes[0] + 'menu sticker* — muestra los comandos de stickers.\n' +
        '• *' + prefixes[0] + 'ping* — comprueba la respuesta del bot.\n\n' +
        '╰─ Si necesitas ver la lista completa, usa *' + prefixes[0] + 'menu*.')
    }
  },
  {
    name: 'infobot', aliases: ['infosocket', 'info'], category: 'info', desc: 'Muestra la información del bot.',
    async run(c) {
      const subs = [...bots.values()].filter(b => b.isSub).length
      return c.reply('*' + config.botName + '*\n• Tipo: ' + (c.bot.isSub ? 'Socket vinculado' : 'Principal') + '\n• Activo: ' + duration(Date.now() - c.bot.startedAt) + '\n• Comandos: ' + commands.length + '\n• Sockets conectados: ' + subs + '\n• Grupos registrados: ' + Object.keys(db.groups).length + '\n• Web: ' + config.web)
    }
  },
  { name:'ping', aliases:['p'], category:'info', desc:'Muestra la velocidad del bot.', async run(c) { const lat = Date.now() - Number(c.msg.messageTimestamp) * 1000; return c.reply('🏓 Pong! ' + Math.max(0, lat) + ' ms') } },
  { name:'status', category:'info', desc:'Ver el estado del bot.', async run(c) {
    const mem = process.memoryUsage().rss / 1048576
    return c.reply('*Estado*\n• Uptime del sistema: ' + duration(os.uptime() * 1000) + '\n• RAM del bot: ' + mem.toFixed(0) + ' MB\n• Node: ' + process.version + '\n• Plataforma: ' + os.platform() + ' ' + os.arch())
  } },
  { name:'report', aliases:['reporte'], category:'info', usage:'error', desc:'Envía un reporte al staff.', run:c => toOwners(c,'REPORTE') },
  { name:'suggest', aliases:['sug'], category:'info', usage:'sugerencia', desc:'Envía una sugerencia al staff.', run:c => toOwners(c,'SUGERENCIA') },
  { name:'invite', aliases:['invitar'], category:'info', usage:'link', desc:'Sugiere un grupo a los moderadores.', run:c => toOwners(c,'INVITACIÓN') }
]
