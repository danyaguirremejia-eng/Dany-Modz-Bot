import fs from 'fs'
import config from '../config.js'
import { db, user, save, currentTenant } from '../lib/db.js'
import { num, duration, pick } from '../lib/utils.js'

const chars = JSON.parse(fs.readFileSync(new URL('../data/characters.json', import.meta.url), 'utf8'))
const byId = Object.fromEntries(chars.map(x => [String(x.id), x]))
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
const find = q => { q = norm(q); return q ? (byId[q] || chars.find(x => norm(x.name) === q) || chars.find(x => norm(x.name).includes(q))) : null }
const owned = (g, jid) => Object.entries(g.owners).filter(([, o]) => o === jid).map(([id]) => byId[id]).filter(Boolean)
const tag = j => '@' + num(j)
const trades = new Map()   // propuestas aisladas por cuenta Firebase
const tradeKey = jid => currentTenant() + ':' + jid

async function sendChar(c, ch, caption, mentions = []) {
  if (ch.img) { try { return await c.send({ image: { url: ch.img }, caption, mentions }) } catch {} }
  return c.reply(caption, mentions)
}
const G = (name, aliases, desc, usage, run, extra = {}) => ({ name, aliases, category: 'gacha', desc, usage, group: true, run, ...extra })

function top(entries, limit = 10) {
  return entries.sort((a, b) => b[1] - a[1]).slice(0, limit)
}

export default [
  G('rw', ['roll', 'rollwaifu'], 'Tirada gratis de un personaje (con cooldown).', null, async c => {
    const u = user(c.sender), left = u.lastRoll + config.rollCooldown - Date.now()
    if (left > 0) return c.reply(`⏳ Espera *${duration(left)}* para tu próxima tirada.`)
    const free = chars.filter(x => !c.g.owners[x.id])
    if (!free.length) return c.reply('Ya no quedan personajes libres en este grupo.')
    const ch = pick(free)
    u.lastRoll = Date.now(); c.g.lastRoll = { id: String(ch.id), at: Date.now(), claimed: false }; save()
    return sendChar(c, ch, `❀ *${ch.name}*\n✦ ${ch.anime}\n\n> Reclámalo con *${c.prefix}claim* (2 min)`)
  }),

  G('claim', ['c'], 'Reclama el personaje que acaba de salir.', null, async c => {
    const r = c.g.lastRoll
    if (!r || r.claimed || Date.now() - r.at > 120000) return c.reply('No hay ningún personaje para reclamar.')
    if (c.g.owners[r.id]) return c.reply('Ese personaje ya tiene dueño.')
    c.g.owners[r.id] = c.sender; r.claimed = true; save()
    const ch = byId[r.id], u = user(c.sender)
    const t = (u.claimMsg || '✅ {user} reclamó a *{char}*').replaceAll('{user}', tag(c.sender)).replaceAll('{char}', ch.name)
    return c.reply(t, [c.sender])
  }),

  G('setclaim', ['setclaimmsg', 'delclaimmsg'], 'Personaliza o restablece tu mensaje al reclamar ({user} y {char}).', 'texto', async c => {
    const u = user(c.sender)
    u.claimMsg = c.command === 'delclaimmsg' ? '' : c.text; save()
    return c.reply(u.claimMsg ? '✅ Mensaje guardado.' : '✅ Mensaje restablecido.')
  }),

  G('harem', ['miswaifus', 'claims'], 'Mira tus personajes obtenidos.', 'mención / página', async c => {
    const t = c.target || c.sender, page = Math.max(1, parseInt(c.args.find(a => /^\d{1,3}$/.test(a))) || 1)
    const u = user(t), list = owned(c.g, t).sort((a, b) => (String(b.id) === String(u.fav)) - (String(a.id) === String(u.fav)))
    if (!list.length) return c.reply(`${tag(t)} no tiene personajes aún.`, [t])
    const pages = Math.ceil(list.length / 15), slice = list.slice((page - 1) * 15, page * 15)
    return c.reply(`*Harem de ${tag(t)}* (${list.length})\n\n${slice.map(x => `${String(x.id) === String(u.fav) ? '⭐' : '•'} ${x.name} — _${x.anime}_`).join('\n')}\n\nPágina ${page}/${pages}`, [t])
  }),

  G('winfo', ['charinfo', 'cinfo'], 'Información de un personaje.', 'nombre', async c => {
    const ch = find(c.text); if (!ch) return c.reply('No encontré ese personaje.')
    const o = c.g.owners[ch.id]
    return sendChar(c, ch, `❀ *${ch.name}*\n✦ Anime: ${ch.anime}\n✦ ID: ${ch.id}\n✦ Dueño: ${o ? tag(o) : 'libre'}`, o ? [o] : [])
  }),

  G('wimage', ['charimage', 'cimage'], 'Ver la imagen de un personaje.', 'nombre', async c => {
    const ch = find(c.text); if (!ch) return c.reply('No encontré ese personaje.')
    if (!ch.img) return c.reply('Ese personaje no tiene imagen.')
    return c.send({ image: { url: ch.img }, caption: ch.name })
  }),

  G('animeinfo', ['ainfo', 'serieinfo'], 'Información de un anime.', 'anime', async c => {
    const q = norm(c.text), list = chars.filter(x => norm(x.anime).includes(q))
    if (!q || !list.length) return c.reply('No encontré ese anime.')
    return c.reply(`*${list[0].anime}* (${list.length} personajes)\n\n${list.map(x => `${c.g.owners[x.id] ? '🔒' : '🆓'} ${x.name}`).join('\n')}`)
  }),

  G('animelist', ['slist', 'serielist'], 'Lista los animes disponibles.', null, async c => {
    const m = {}; chars.forEach(x => m[x.anime] = (m[x.anime] || 0) + 1)
    return c.reply(`*Animes disponibles*\n\n${Object.entries(m).map(([a, n]) => `• ${a} (${n})`).join('\n')}`)
  }),

  G('setfav', ['wfav', 'delfav'], 'Marca o quita tu personaje favorito.', 'personaje', async c => {
    const u = user(c.sender)
    if (c.command === 'delfav') { u.fav = null; save(); return c.reply('⭐ Favorito quitado.') }
    const ch = find(c.text)
    if (!ch || c.g.owners[ch.id] !== c.sender) return c.reply('Ese personaje no está en tu harem.')
    u.fav = String(ch.id); save(); return c.reply(`⭐ *${ch.name}* es ahora tu favorito.`)
  }),

  G('delchar', ['deletechar', 'delwaifu'], 'Elimina un personaje de tu harem.', 'personaje', async c => {
    const ch = find(c.text)
    if (!ch || c.g.owners[ch.id] !== c.sender) return c.reply('Ese personaje no está en tu harem.')
    delete c.g.owners[ch.id]; save(); return c.reply(`🗑️ *${ch.name}* eliminado de tu harem.`)
  }),

  G('givechar', ['regalar', 'givewaifu'], 'Regala un personaje a otro usuario.', 'mención + personaje', async c => {
    const ch = find(c.rest.filter(a => !a.startsWith('@')).join(' '))
    if (!c.target || !ch || c.g.owners[ch.id] !== c.sender) return c.reply(`Uso: ${c.prefix}givechar @usuario nombre`)
    c.g.owners[ch.id] = c.target; save()
    return c.reply(`🎁 ${tag(c.sender)} regaló a *${ch.name}* a ${tag(c.target)}.`, [c.sender, c.target])
  }),

  G('giveallharem', [], 'Regala todos tus personajes a un usuario.', 'mención', async c => {
    if (!c.target) return c.reply('Menciona a alguien.')
    const list = owned(c.g, c.sender); list.forEach(x => c.g.owners[x.id] = c.target); save()
    return c.reply(`🎁 Regalaste ${list.length} personajes a ${tag(c.target)}.`, [c.target])
  }),

  G('trade', [], 'Propón un intercambio.', 'tu personaje / personaje 2', async c => {
    const [a, b] = c.text.split('/').map(s => s.trim())
    const mine = find(a), theirs = find(b)
    if (!mine || !theirs || c.g.owners[mine.id] !== c.sender) return c.reply(`Uso: ${c.prefix}trade tu personaje / personaje del otro`)
    const o = c.g.owners[theirs.id]
    if (!o || o === c.sender) return c.reply('Ese personaje no pertenece a otro usuario.')
    trades.set(tradeKey(o), { from: c.sender, mine: mine.id, theirs: theirs.id, at: Date.now() })
    return c.reply(`🔄 ${tag(o)}, ${tag(c.sender)} te ofrece *${mine.name}* por *${theirs.name}*.\nResponde con *${c.prefix}accepttrade* (60 s).`, [o, c.sender])
  }),

  G('accepttrade', [], 'Acepta un intercambio pendiente.', null, async c => {
    const t = trades.get(tradeKey(c.sender))
    if (!t || Date.now() - t.at > 60000) return c.reply('No tienes intercambios pendientes.')
    if (c.g.owners[t.mine] !== t.from || c.g.owners[t.theirs] !== c.sender) return c.reply('El intercambio ya no es válido.')
    c.g.owners[t.mine] = c.sender; c.g.owners[t.theirs] = t.from; trades.delete(tradeKey(c.sender)); save()
    return c.reply(`✅ Intercambio hecho: *${byId[t.mine].name}* ⇄ *${byId[t.theirs].name}*`)
  }),

  G('robwaifu', ['robarwaifu'], 'Intenta robar un personaje (cooldown 1 h, 25% de éxito).', 'mención', async c => {
    const u = user(c.sender), left = u.lastSteal + 3600000 - Date.now()
    if (left > 0) return c.reply(`⏳ Espera *${duration(left)}*.`)
    if (!c.target || c.target === c.sender) return c.reply('Menciona a quién quieres robar.')
    const list = owned(c.g, c.target)
    if (!list.length) return c.reply('Esa persona no tiene personajes.')
    u.lastSteal = Date.now()
    if (Math.random() > 0.25) { save(); return c.reply('😅 Te descubrieron, el robo falló.') }
    const ch = pick(list); c.g.owners[ch.id] = c.sender; save()
    return c.reply(`🦹 ${tag(c.sender)} le robó a *${ch.name}* a ${tag(c.target)}.`, [c.sender, c.target])
  }),

  G('gtop', ['gachatop'], 'Top global de usuarios con más personajes.', 'página', async c => {
    const m = {}; Object.values(db.groups).forEach(g => Object.values(g.owners || {}).forEach(o => m[o] = (m[o] || 0) + 1))
    const t = top(Object.entries(m))
    return c.reply(`*Top global*\n\n${t.map(([j, n], i) => `${i + 1}. ${tag(j)} — ${n}`).join('\n') || 'Sin datos.'}`, t.map(x => x[0]))
  }, { group: false }),

  G('htop', ['haremtop', 'topharem'], 'Top de usuarios con más personajes del grupo.', 'página', async c => {
    const m = {}; Object.values(c.g.owners).forEach(o => m[o] = (m[o] || 0) + 1)
    const t = top(Object.entries(m))
    return c.reply(`*Top del grupo*\n\n${t.map(([j, n], i) => `${i + 1}. ${tag(j)} — ${n}`).join('\n') || 'Sin datos.'}`, t.map(x => x[0]))
  }),

  G('waifusboard', ['topwaifus', 'waifustop'], 'Usuarios con más waifus del grupo y su favorito.', 'mención', async c => {
    const m = {}; Object.values(c.g.owners).forEach(o => m[o] = (m[o] || 0) + 1)
    const t = top(Object.entries(m), 10)
    return c.reply(`*Waifus board*\n\n${t.map(([j, n], i) => `${i + 1}. ${tag(j)} — ${n}${byId[user(j).fav] ? ` ⭐ ${byId[user(j).fav].name}` : ''}`).join('\n') || 'Sin datos.'}`, t.map(x => x[0]))
  }),

  G('ginfo', ['infogacha', 'gachainfo'], 'Ver tus enfriamientos del gacha.', null, async c => {
    const u = user(c.sender)
    const r = Math.max(0, u.lastRoll + config.rollCooldown - Date.now()), s = Math.max(0, u.lastSteal + 3600000 - Date.now())
    return c.reply(`*Gacha*\n• Tirada: ${r ? duration(r) : 'lista ✅'}\n• Robo: ${s ? duration(s) : 'listo ✅'}\n• Personajes: ${owned(c.g, c.sender).length}`)
  })
]
