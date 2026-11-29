import { startBot, bots } from '../lib/bot.js'
import { num } from '../lib/utils.js'

export default [{
  name: 'code', category: 'subbot', usage: 'número', desc: 'Vincula tu propio número como Sub Bot mediante código de emparejamiento.',
  async run(c) {
    const phone = (c.args[0] || (c.sender.endsWith('@s.whatsapp.net') ? num(c.sender) : '')).replace(/\D/g, '')
    if (phone.length < 8) return c.reply(`Escribe tu número con código de país, sin +. Ej: ${c.prefix}code 521234567890`)
    const tenantId = c.bot.tenantId || c.bot.id
    const id = `sub-${tenantId}-${phone}`
    if (bots.has(id)) return c.reply('Ese número ya está conectado como Sub Bot.')
    await c.reply('⏳ Generando código...')
    await startBot({
      id, tenantId, dir: `./sessions/${tenantId}/${id}`, phone,
      onCode: async (code, err) => {
        if (!code) return c.reply('❌ No pude generar el código: ' + (err?.message || 'error'))
        await c.reply(`Tu código: *${code}*\n\nWhatsApp > Dispositivos vinculados > Vincular con número de teléfono. No compartas este código con nadie.`)
      }
    })
  }
}]
