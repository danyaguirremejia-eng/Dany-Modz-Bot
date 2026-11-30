import { db, user, save } from '../lib/db.js'
import { num } from '../lib/utils.js'

const validDate = value => {
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value || '')
  if (!m) return null
  const a = Number(m[1]), b = Number(m[2]), y = Number(m[3])
  // Accept day/month/year or month/day; prefer day/month when both are valid.
  let day = a, month = b
  if (a <= 12 && b > 12) { month = a; day = b }
  const d = new Date(Date.UTC(y, month - 1, day))
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
  if (y < 1900 || d > new Date()) return null
  return { day, month, year: y }
}
const clean = (s, max = 240) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max)
const P = c => c.prefix || '.'

export default [
  {
    name: 'profile', aliases: ['perfil'], category: 'profile', usage: 'mención', desc: 'Muestra tu perfil o el de otro usuario.',
    run(c) {
      const jid = c.target || c.sender, u = user(jid), name = jid === c.sender ? (c.pushName || num(jid)) : '@' + num(jid)
      const birth = u.birth ? [u.birth.day, String(u.birth.month).padStart(2, '0'), u.birth.year].join('/') : 'Sin definir'
      return c.reply(
        `╭─ ✦ *PERFIL DE ${name}*\n│ Descripción: ${u.description || 'Sin descripción'}\n│ Género: ${u.genre || 'Sin definir'}\n│ Pasatiempo: ${u.hobby || 'Sin definir'}\n│ Cumpleaños: ${birth}\n│ Pareja: ${u.partner ? '@' + num(u.partner) : 'Sin pareja'}\n╰──────────`,
        [jid, ...(u.partner ? [u.partner] : [])]
      )
    }
  },
  {
    name: 'setbirth', category: 'profile', usage: 'día/mes/año', desc: 'Define una fecha de nacimiento en tu perfil.',
    run(c) {
      const birth = validDate(c.text)
      if (!birth) return c.reply(`Formato inválido. Usa ${P(c)}setbirth 24/12/2000 (día/mes/año).`)
      user(c.sender).birth = birth; save()
      return c.reply('🎂 Fecha de nacimiento guardada en tu perfil.')
    }
  },
  { name: 'delbirth', category: 'profile', desc: 'Elimina tu fecha de nacimiento del perfil.', run(c) { delete user(c.sender).birth; save(); return c.reply('Fecha de nacimiento eliminada.') } },
  {
    name: 'setdescription', aliases: ['setdesc'], category: 'profile', usage: 'texto', desc: 'Define la descripción de tu perfil.',
    run(c) {
      const value = clean(c.text)
      if (!value) return c.reply(`Escribe una descripción. Ej: ${P(c)}setdesc Me gusta programar.`)
      user(c.sender).description = value; save(); return c.reply('Descripción actualizada.')
    }
  },
  { name: 'deldescription', aliases: ['deldesc'], category: 'profile', desc: 'Elimina tu descripción del perfil.', run(c) { delete user(c.sender).description; save(); return c.reply('Descripción eliminada.') } },
  {
    name: 'setgenre', category: 'profile', usage: 'hombre|mujer', desc: 'Define el género mostrado en tu perfil.',
    run(c) {
      const value = (c.args[0] || '').toLowerCase()
      if (!['hombre', 'mujer'].includes(value)) return c.reply(`Usa ${P(c)}setgenre hombre o mujer.`)
      user(c.sender).genre = value; save(); return c.reply('Género actualizado.')
    }
  },
  { name: 'delgenre', category: 'profile', desc: 'Elimina el género de tu perfil.', run(c) { delete user(c.sender).genre; save(); return c.reply('Género eliminado.') } },
  {
    name: 'setpasatiempo', aliases: ['sethobby'], category: 'profile', usage: 'texto', desc: 'Establece o cambia tu pasatiempo.',
    run(c) {
      const value = clean(c.text, 80)
      if (!value) return c.reply(`Escribe tu pasatiempo. Ej: ${P(c)}sethobby Música.`)
      user(c.sender).hobby = value; save(); return c.reply('Pasatiempo actualizado.')
    }
  },
  { name: 'delpasatiempo', aliases: ['removehobby'], category: 'profile', desc: 'Elimina tu pasatiempo del perfil.', run(c) { delete user(c.sender).hobby; save(); return c.reply('Pasatiempo eliminado.') } },
  {
    name: 'level', aliases: ['levelup', 'lvl'], category: 'profile', usage: 'mención', desc: 'Muestra el nivel y progreso registrados.',
    run(c) {
      const jid = c.target || c.sender, u = user(jid)
      if (!Number.isFinite(u.xp) || !Number.isFinite(u.level)) return c.reply('Aún no hay progreso de niveles registrado para este usuario.')
      return c.reply(`Nivel: *${u.level}*\nXP: *${u.xp}*`, [jid])
    }
  },
  {
    name: 'divorce', category: 'profile', desc: 'Te divorcia de tu pareja registrada.',
    run(c) {
      const u = user(c.sender)
      if (!u.partner) return c.reply('No tienes una pareja registrada.')
      const other = user(u.partner)
      if (other.partner === c.sender) delete other.partner
      delete u.partner; save()
      return c.reply('💔 Tu relación registrada ha sido eliminada.')
    }
  }
]
