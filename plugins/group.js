import config from '../config.js'
import { db, save } from '../lib/db.js'
import { clearMeta, adminOf } from '../lib/handler.js'
import { findMedia } from '../lib/message.js'
import { num, nj, parseTime, duration } from '../lib/utils.js'

const P = c => db.botSettings[c?.bot?.id]?.commandPrefixes?.[0] || config.displayPrefix || '.'
const tag = j => '@' + num(j)
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const onoff = v => ({ on: true, 1: true, activar: true, off: false, 0: false, desactivar: false })[String(v || '').toLowerCase()]
const G = (name, aliases, desc, usage, run, extra = {}) => ({ name, aliases, category: 'grupo', desc, usage, group: true, admin: true, run, ...extra })

const toggle = (name, aliases, field, desc, invert = false) => G(name, aliases, desc, 'on|off', async c => {
  const v = onoff(c.args[0]), cur = invert ? !c.g[field] : !!c.g[field]
  if (v === undefined) return c.reply(`*${name}* está ${cur ? 'activado' : 'desactivado'}. Usa ${P(c)}${name} on|off`)
  c.g[field] = invert ? !v : v; save()
  return c.reply(`*${name}* ${v ? 'activado' : 'desactivado'}.` + (v && ['antilink', 'antistatus'].includes(name) && !c.isBotAdmin ? '\n⚠️ Necesito ser admin para borrar mensajes.' : ''))
})

const setMode = (name, aliases, mode, desc) => G(name, aliases, desc, 'tiempo', async c => {
  await c.sock.groupSettingUpdate(c.chat, mode)
  const ms = parseTime(c.args[0])
  if (ms) c.g.flip = { at: Date.now() + ms, mode: mode === 'announcement' ? 'not_announcement' : 'announcement' }
  save()
  return c.reply(`${mode === 'announcement' ? '🔒 Grupo cerrado' : '🔓 Grupo abierto'}${ms ? ` por ${duration(ms)}` : ''}.`)
}, { botAdmin: true })

const promoteCmd = (name, action, desc) => G(name, [], desc, 'mención', async c => {
  if (!c.target) return c.reply('Menciona a alguien.')
  await c.sock.groupParticipantsUpdate(c.chat, [c.target], action); clearMeta(c.chat)
  return c.reply(`✅ ${tag(c.target)} ${action === 'promote' ? 'ahora es admin' : 'ya no es admin'}.`, [c.target])
}, { botAdmin: true })

const setText = (name, field, desc) => G(name, [], desc, 'texto', async c => {
  if (!c.text) return c.reply(`Escribe el mensaje. Puedes usar {user} y {group}.`)
  c.g[field] = c.text; save(); return c.reply('✅ Mensaje guardado.')
})

const members = c => c.meta.participants
const phoneOf = p => num(p.phoneNumber || p.id)

export default [
  toggle('adminonly', ['onlyadmin'], 'adminonly', 'Solo los admins pueden usar los comandos del bot.'),
  toggle('alerts', ['alertas'], 'alerts', 'Avisa cuando cambian el nombre, la descripción o los admins.'),
  toggle('antilink', ['antilinks', 'antienlaces'], 'antilink', 'Borra los enlaces de grupos y canales.'),
  toggle('antistatus', ['antiestados'], 'antistatus', 'Borra los estados que mencionan al grupo.'),
  toggle('welcome', ['bienvenidas'], 'welcome', 'Saluda a quien entra al grupo.'),
  toggle('goodbye', ['despedidas', 'bye'], 'goodbye', 'Se despide de quien sale del grupo.'),
  toggle('gacha', [], 'gacha', 'Habilita los comandos de gacha y waifus.'),
  { ...toggle('bot', [], 'off', 'Activa y desactiva el bot en el grupo.', true) },

  {
    name: 'anticall', aliases: ['anticalls', 'antillamadas'], category: 'grupo', usage: 'on|off', owner: true, desc: 'Rechaza automáticamente las llamadas al bot (global).',
    async run(c) {
      const v = onoff(c.args[0]); if (v === undefined) return c.reply(`anticall: ${db.settings.anticall ? 'activado' : 'desactivado'}`)
      db.settings.anticall = v; save(); return c.reply(`anticall ${v ? 'activado' : 'desactivado'}.`)
    }
  },

  G('aviso', ['anuncio', 'avisos'], 'Publica un aviso en el grupo de avisos de la comunidad.', 'texto', async c => {
    if (!c.text) return c.reply('Escribe el aviso.')
    const parent = c.meta.linkedParent
    if (!parent) return c.reply('Este grupo no pertenece a una comunidad.')
    await c.sock.sendMessage(parent, { text: `📢 *AVISO*\n\n${c.text}` })
    return c.reply('✅ Aviso publicado.')
  }),

  G('clear', [], 'Ve la actividad o expulsa a los inactivos tras 30 días.', 'delete|views', async c => {
    const days30 = 30 * 864e5
    if (Date.now() - c.g.trackSince < days30 && c.args[0] === 'delete')
      return c.reply(`⚠️ Llevo menos de 30 días registrando actividad en este grupo; por seguridad no expulso a nadie todavía.`)
    const inactive = members(c).filter(p => !p.admin && Date.now() - (c.g.activity[phoneOf(p)] || 0) > days30)
    if (c.args[0] === 'delete') {
      if (!c.isBotAdmin) return c.reply('Necesito ser admin.')
      for (const p of inactive) await c.sock.groupParticipantsUpdate(c.chat, [p.id], 'remove').catch(() => {})
      clearMeta(c.chat); return c.reply(`🧹 Expulsé a ${inactive.length} inactivos.`)
    }
    return c.reply(`Inactivos (+30 días): *${inactive.length}* de ${members(c).length}.\nUsa ${P(c)}clear delete para expulsarlos.`)
  }),

  setMode('close', ['cerrar', 'closet'], 'announcement', 'Cierra el grupo (opcional: tiempo, ej. 10m).'),
  setMode('open', ['abrir'], 'not_announcement', 'Abre el grupo (opcional: tiempo, ej. 10m).'),

  G('del', ['delete'], 'Elimina un mensaje del grupo.', 'respuesta', async c => {
    if (!c.quoted) return c.reply('Responde al mensaje que quieres borrar.')
    await c.sock.sendMessage(c.chat, { delete: { remoteJid: c.chat, fromMe: false, id: c.quoted.key.id, participant: c.quoted.sender } })
  }, { botAdmin: true }),

  G('delwarn', [], 'Elimina advertencias de un usuario.', 'mención número|all', async c => {
    if (!c.target) return c.reply('Menciona a alguien.')
    const w = c.g.warns[num(c.target)] || []
    const arg = c.args.find(a => a === 'all' || /^\d{1,2}$/.test(a))
    if (arg === 'all') delete c.g.warns[num(c.target)]; else w.splice((parseInt(arg) || w.length) - 1, 1)
    save(); return c.reply('✅ Advertencia(s) eliminada(s).')
  }),

  G('delwelcome', ['delbye', 'delbienvenida'], 'Borra los mensajes de bienvenida y despedida.', null, async c => { c.g.welcomeMsg = ''; c.g.byeMsg = ''; save(); return c.reply('✅ Mensajes restablecidos.') }),

  promoteCmd('promote', 'promote', 'Promueve a un usuario a administrador.'),
  promoteCmd('demote', 'demote', 'Degrada a un usuario de administrador.'),

  G('gpbanner', ['groupimg', 'gpdesc'], 'Cambia la foto (imagen) o la descripción (texto) del grupo.', 'imagen|texto', async c => {
    const m = findMedia(c.p, ['imageMessage'])
    if (m) { await c.sock.updateProfilePicture(c.chat, await m.buffer()); return c.reply('✅ Foto actualizada.') }
    if (c.text) { await c.sock.groupUpdateDescription(c.chat, c.text); return c.reply('✅ Descripción actualizada.') }
    return c.reply('Envía o responde a una imagen, o escribe un texto.')
  }, { botAdmin: true }),
  G('setgpbanner', [], 'Cambia la imagen del grupo.', 'imagen', async c => {
    const m = findMedia(c.p, ['imageMessage']); if (!m) return c.reply('Envía o responde a una imagen.')
    await c.sock.updateProfilePicture(c.chat, await m.buffer()); return c.reply('✅ Foto actualizada.')
  }, { botAdmin: true }),
  G('setgpdesc', [], 'Cambia la descripción del grupo.', 'texto', async c => { if (!c.text) return c.reply('Escribe el texto.'); await c.sock.groupUpdateDescription(c.chat, c.text); return c.reply('✅ Descripción actualizada.') }, { botAdmin: true }),
  G('setgpname', [], 'Cambia el nombre del grupo.', 'texto', async c => { if (!c.text) return c.reply('Escribe el nombre.'); await c.sock.groupUpdateSubject(c.chat, c.text); return c.reply('✅ Nombre actualizado.') }, { botAdmin: true }),

  G('groupinfo', ['gp'], 'Muestra la información del grupo.', null, async c => {
    const m = c.meta, g = c.g
    return c.reply(`*${m.subject}*\n• Miembros: ${members(c).length}\n• Admins: ${members(c).filter(p => p.admin).length}\n• Creado: ${m.creation ? new Date(m.creation * 1000).toLocaleDateString('es') : '—'}\n• Bot: ${g.off ? 'apagado' : 'activo'}\n• Antilink: ${g.antilink ? 'sí' : 'no'} | Welcome: ${g.welcome ? 'sí' : 'no'} | Gacha: ${g.gacha ? 'sí' : 'no'}\n\n${m.desc || ''}`)
  }, { admin: false }),

  G('gstatus', [], 'Sube un estado de WhatsApp en el grupo.', 'texto', async c => c.reply('⚠️ Los estados de grupo aún no están disponibles en esta versión del bot.')),

  G('horario', ['programar', 'autocerrar'], 'Cierra y abre el grupo todos los días a una hora.', 'cierre apertura | off', async c => {
    if (c.args[0] === 'off') { c.g.schedule = null; save(); return c.reply('✅ Horario desactivado.') }
    const [cl, op] = c.args
    if (!TIME.test(cl || '') || !TIME.test(op || '')) return c.reply(`Uso: ${P(c)}horario 22:00 07:00 (hora de ${config.timezone})`)
    c.g.schedule = { close: cl, open: op }; save()
    return c.reply(`✅ Se cerrará a las ${cl} y se abrirá a las ${op}.`)
  }),

  G('kick', [], 'Expulsa a un usuario del grupo.', 'mención', async c => {
    if (!c.target) return c.reply('Menciona a alguien.')
    if (adminOf(c.meta, c.target)) return c.reply('No puedo expulsar a un admin.')
    await c.sock.groupParticipantsUpdate(c.chat, [c.target], 'remove'); clearMeta(c.chat)
    return c.reply(`👢 ${tag(c.target)} fue expulsado.`, [c.target])
  }, { botAdmin: true }),

  G('kickavisos', ['kickfantasmas', 'limpiarcomunidad'], 'Expulsa de la comunidad a quien no está en ningún grupo.', 'cantidad|all', async c => {
    const parent = c.meta.linkedParent
    if (!parent) return c.reply('Este grupo no pertenece a una comunidad.')
    if (!c.isBotAdmin) return c.reply('⚠️ Necesito ser admin del grupo para hacer eso.')
    // communityRequestParticipantsList() solo devuelve solicitudes pendientes, no la lista completa de miembros
    // No existe en Baileys 7.0.0-rc14 un método fiable para obtener todos los participantes de una comunidad
    return c.reply('⚠️ No es posible obtener la lista completa de miembros de la comunidad con la versión actual de Baileys. Esta función quedará disponible en una futura actualización.')
  }),
  G('kickc', ['kickcomunidad', 'kickcom'], 'Expulsa a un usuario de toda la comunidad.', '@usuario', async c => {
    const parent = c.meta.linkedParent
    if (!parent) return c.reply('Este grupo no pertenece a una comunidad.')
    if (!c.target) return c.reply('Menciona a alguien.')
    if (!c.isBotAdmin) return c.reply('⚠️ Necesito ser admin del grupo para hacer eso.')
    try {
      // Baileys 7.0.0-rc14 implementa linked_groups=true dentro de
      // communityParticipantsUpdate(action='remove'). No repetir la expulsión
      // con groupParticipantsUpdate en cada subgrupo: sería redundante y puede
      // producir errores engañosos después de que la comunidad ya lo retiró.
      const results = await c.sock.communityParticipantsUpdate(parent, [c.target], 'remove')
      const result = Array.isArray(results)
        ? results.find(r => r.jid === c.target || (r.jid && num(r.jid) === num(c.target)))
        : null
      if (result?.status !== '200') {
        const status = result?.status ? ` (código ${result.status})` : ''
        return c.reply(`❌ WhatsApp no confirmó la expulsión de ${tag(c.target)}${status}.`)
      }
      clearMeta(c.chat)
      return c.reply(`✅ WhatsApp confirmó la expulsión de ${tag(c.target)} de la comunidad y sus grupos vinculados.`, [c.target])
    } catch (e) {
      console.error('[kickc]', e)
      return c.reply(`❌ Error: ${String(e.message || e).slice(0, 200)}`)
    }
  }),

  G('kicknum', [], 'Expulsa a los miembros con un prefijo telefónico.', 'prefijo', async c => {
    const pre = (c.args[0] || '').replace(/\D/g, ''); if (!pre) return c.reply('Escribe el prefijo. Ej: 212')
    const list = members(c).filter(p => !p.admin && phoneOf(p).startsWith(pre))
    for (const p of list) await c.sock.groupParticipantsUpdate(c.chat, [p.id], 'remove').catch(() => {})
    clearMeta(c.chat); return c.reply(`👢 Expulsé a ${list.length} miembros con prefijo +${pre}.`)
  }, { botAdmin: true }),
  G('listnum', ['listanum'], 'Lista a los miembros con un prefijo telefónico.', 'prefijo', async c => {
    const pre = (c.args[0] || '').replace(/\D/g, ''); if (!pre) return c.reply('Escribe el prefijo. Ej: 52')
    const list = members(c).filter(p => phoneOf(p).startsWith(pre))
    return c.reply(`*+${pre}* (${list.length})\n${list.map(p => '• ' + tag(p.id)).join('\n')}`, list.map(p => p.id))
  }),

  G('link', ['enlace'], 'Muestra el enlace de invitación del grupo.', null, async c => c.reply('https://chat.whatsapp.com/' + await c.sock.groupInviteCode(c.chat)), { botAdmin: true }),
  G('revoke', ['restablecer'], 'Restablece el enlace de invitación del grupo.', null, async c => { await c.sock.groupRevokeInvite(c.chat); return c.reply('✅ Enlace restablecido.') }, { botAdmin: true }),

  G('mencion', ['tagprefix', 'tagpais'], 'Menciona a los miembros de un país o prefijo.', 'prefijo', async c => {
    const pre = (c.args[0] || '').replace(/\D/g, ''); if (!pre) return c.reply('Escribe el prefijo. Ej: 51')
    const list = members(c).filter(p => phoneOf(p).startsWith(pre))
    return c.reply(`📢 +${pre}\n${list.map(p => tag(p.id)).join(' ')}`, list.map(p => p.id))
  }),

  G('mute', ['silenciar'], 'Borra cada mensaje de un usuario (o de todos con "all").', 'mención|all tiempo', async c => {
    const ms = parseTime(c.args.find(a => /^\d+[smhd]$/i.test(a)))
    const key = c.args[0] === 'all' ? 'all' : c.target && num(c.target)
    if (!key) return c.reply('Menciona a alguien o usa "all".')
    c.g.mutes[key] = ms ? Date.now() + ms : 0; save()
    return c.reply(`🔇 ${key === 'all' ? 'Grupo' : tag(c.target)} silenciado${ms ? ` por ${duration(ms)}` : ''}.`, c.target ? [c.target] : [])
  }, { botAdmin: true }),
  G('unmute', ['desmute'], 'Quita el silencio a un usuario o al grupo.', 'mención|all', async c => {
    const key = c.args[0] === 'all' ? 'all' : c.target && num(c.target)
    if (!key) return c.reply('Menciona a alguien o usa "all".')
    delete c.g.mutes[key]; save(); return c.reply('🔊 Silencio quitado.')
  }),
  G('mutelist', ['silenciados'], 'Lista de silenciados del grupo.', null, async c => {
    const k = Object.keys(c.g.mutes); return c.reply(k.length ? `*Silenciados*\n${k.map(x => x === 'all' ? '• Todo el grupo' : `• @${x}`).join('\n')}` : 'No hay silenciados.', k.filter(x => x !== 'all').map(x => x + '@s.whatsapp.net'))
  }),

  G('setprimary', [], 'Establece qué bot responde en este grupo.', 'mención|off', async c => {
    if (c.args[0] === 'off') { c.g.primary = null; save(); return c.reply('✅ Todos los bots responderán de nuevo.') }
    if (!c.target) return c.reply('Menciona al bot que será el primario.')
    c.g.primary = num(c.target); save(); return c.reply(`✅ ${tag(c.target)} es ahora el bot primario.`, [c.target])
  }),
  G('setwarnlimit', [], 'Establece el límite de advertencias.', 'número', async c => {
    const n = parseInt(c.args[0]); if (!n || n < 1 || n > 20) return c.reply('Escribe un número entre 1 y 20.')
    c.g.warnLimit = n; save(); return c.reply(`✅ Límite: ${n} advertencias.`)
  }),
  setText('setwelcome', 'welcomeMsg', 'Configura el mensaje de bienvenida.'),
  setText('setbye', 'byeMsg', 'Configura el mensaje de despedida.'),

  G('tag', ['hidetag'], 'Menciona a todos los usuarios del grupo.', 'texto', async c => {
    const t = c.text || (c.quoted?.message?.conversation) || '📢'
    return c.sock.sendMessage(c.chat, { text: t, mentions: members(c).map(p => p.id) })
  }),

  G('viewconf', [], 'Muestra la bienvenida y la despedida configuradas.', null, async c =>
    c.reply(`*Bienvenida:*\n${c.g.welcomeMsg || '(por defecto)'}\n\n*Despedida:*\n${c.g.byeMsg || '(por defecto)'}\n\nLímite de warns: ${c.g.warnLimit}${c.g.schedule ? `\nHorario: cierra ${c.g.schedule.close}, abre ${c.g.schedule.open}` : ''}`)),

  G('warn', [], 'Añade una advertencia a un usuario.', 'mención razón', async c => {
    if (!c.target) return c.reply('Menciona a alguien.')
    const k = num(c.target), w = (c.g.warns[k] ??= [])
    w.push({ reason: c.rest.join(' ') || 'Sin razón', at: Date.now() }); save()
    if (w.length >= c.g.warnLimit && c.isBotAdmin && !adminOf(c.meta, c.target)) {
      await c.sock.groupParticipantsUpdate(c.chat, [c.target], 'remove'); delete c.g.warns[k]; save(); clearMeta(c.chat)
      return c.reply(`⛔ ${tag(c.target)} llegó al límite y fue expulsado.`, [c.target])
    }
    return c.reply(`⚠️ ${tag(c.target)}: advertencia ${w.length}/${c.g.warnLimit}.`, [c.target])
  }),
  G('warns', [], 'Muestra tus advertencias o las de otro usuario.', 'mención', async c => {
    const t = c.target || c.sender, w = c.g.warns[num(t)] || []
    return c.reply(w.length ? `*Advertencias de ${tag(t)}* (${w.length}/${c.g.warnLimit})\n${w.map((x, i) => `${i + 1}. ${x.reason}`).join('\n')}` : `${tag(t)} no tiene advertencias.`, [t])
  }, { admin: false })
]
