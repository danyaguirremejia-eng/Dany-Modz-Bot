import config from '../config.js'
import { db, group, user, save } from './db.js'
import { parse } from './message.js'
import { registry } from './loader.js'
import { num, same, nj } from './utils.js'

const metaCache = new Map()
export async function getMeta(sock, gid, tenantId = 'main') {
  const cacheKey = tenantId + ':' + gid
  const c = metaCache.get(cacheKey)
  if (c && Date.now() - c.t < 30000) return c.m
  const m = await sock.groupMetadata(gid)
  metaCache.set(cacheKey, { m, t: Date.now() })
  return m
}
export const clearMeta = (gid, tenantId = 'main') => metaCache.delete(tenantId + ':' + gid)
export const adminOf = (meta, jid) => !!jid && meta.participants.some(p => p.admin && (same(p.id, jid) || same(p.phoneNumber, jid) || same(p.lid, jid)))

const LINK = /chat\.whatsapp\.com\/[A-Za-z0-9]{10,}|whatsapp\.com\/channel\//i

export async function handle(bot, raw) {
  const { sock } = bot
  if (!raw.message || raw.key.remoteJid === 'status@broadcast') return
  const p = parse(sock, raw)
  if (!p) return
  const senderProfile = user(p.sender)
  if (senderProfile.afk && !/^[.!/+]?afk(?:\s|$)/i.test(p.text.trim())) { delete senderProfile.afk; save(); }
  if (p.isGroup && p.mentioned.length) {
    for (const jid of p.mentioned) {
      const profile = user(jid)
      if (profile.afk) {
        const key = p.chat + ':' + jid
        if (!metaCache.has('afk:' + bot.tenantId + ':' + key)) {
          metaCache.set('afk:' + bot.tenantId + ':' + key, { t: Date.now() })
          const mins = Math.max(1, Math.floor((Date.now() - profile.afk.at) / 60000))
          await sock.sendMessage(p.chat, { text: '🌙 @' + num(jid) + ' está ausente desde hace ' + mins + ' min. Motivo: ' + (profile.afk.reason || 'No especificado'), mentions: [jid] })
        }
      }
    }
  }
  const isOwner = !!raw.key.fromMe || bot.isPlatformOwner === true || config.owners.some(o => same(o, p.sender))
  let meta = null, g = null, isAdmin = false, isBotAdmin = false

  if (p.isGroup) {
    meta = await getMeta(sock, p.chat, bot.tenantId).catch(() => null)
    if (!meta) return
    g = group(p.chat)
    isAdmin = isOwner || adminOf(meta, p.sender)
    isBotAdmin = adminOf(meta, sock.user.id) || adminOf(meta, sock.user.lid)
    g.activity[num(p.sender)] = Date.now(); save()

    const del = () => sock.sendMessage(p.chat, { delete: raw.key }).catch(() => {})
    // silenciados
    for (const k of ['all', num(p.sender)]) {
      if (k in g.mutes) {
        const exp = g.mutes[k]
        if (exp && Date.now() > exp) { delete g.mutes[k]; save() }
        else if (!isAdmin && isBotAdmin) { await del(); return }
      }
    }
    // anti-estados
    if (g.antistatus && !isAdmin && isBotAdmin && p.type === 'groupStatusMentionMessage') { await del(); return }
    // anti-enlaces
    if (g.antilink && !isAdmin && isBotAdmin && LINK.test(p.text)) {
      await del()
      await sock.sendMessage(p.chat, { text: `🚫 @${num(p.sender)}, no se permiten enlaces de grupos/canales.`, mentions: [p.sender] })
      return
    }
  }

  const botPrefixes = db.botSettings[bot.id]?.commandPrefixes
  const activePrefixes = Array.isArray(botPrefixes) && botPrefixes.length ? botPrefixes : [config.displayPrefix || '.']
  const prefix = activePrefixes.find(value => p.text.startsWith(value)) || null
  if (!prefix) return
  const [raw0, ...args] = p.text.slice(prefix.length).trim().split(/\s+/)
  const name = (raw0 || '').toLowerCase()
  const cmd = registry.get(name)
  if (!cmd) return

  if (g) {
    if (g.primary && g.primary !== num(sock.user.id)) return          // solo responde el bot primario
    if (g.off && cmd.name !== 'bot') return
    if (g.adminonly && !isAdmin) return
  }

  const reply = (t, mentions = []) => sock.sendMessage(p.chat, { text: t, mentions }, { quoted: p.msg })
  if (cmd.owner && !isOwner) return reply('⚠️ Solo el dueño del bot puede usar este comando.')
  if (cmd.group && !p.isGroup) return reply('⚠️ Este comando solo funciona en grupos.')
  if (cmd.admin && !isAdmin) return reply('⚠️ Solo los admins pueden usar este comando.')
  if (cmd.botAdmin && !isBotAdmin) return reply('⚠️ Necesito ser admin del grupo para hacer eso.')
  if (cmd.category === 'gacha' && g && !g.gacha) return reply('⚠️ El gacha está desactivado en este grupo.')

  const numArg = a => a.replace(/\D/g, '')
  const target = p.mentioned[0] || p.quoted?.sender || (args.find(a => numArg(a).length >= 8) ? numArg(args.find(a => numArg(a).length >= 8)) + '@s.whatsapp.net' : null)
  const ctx = {
    bot, sock, p, msg: p.msg, chat: p.chat, sender: p.sender, isGroup: p.isGroup, meta, g,
    isOwner, isAdmin, isBotAdmin, args, text: args.join(' '),
    rest: args.filter(a => !/^@?\d{8,}$/.test(a)),
    command: name, prefix, quoted: p.quoted, pushName: raw.pushName || '', target: target ? nj(target) : null,
    reply, send: (content, o = {}) => sock.sendMessage(p.chat, content, { quoted: p.msg, ...o })
  }
  try {
    await cmd.run(ctx)
    const profile = user(p.sender)
    if (Date.now() - (profile.lastXpAt || 0) >= 60000) {
      profile.xp = (profile.xp || 0) + 5 + Math.floor(Math.random() * 6)
      profile.lastXpAt = Date.now()
      while (profile.xp >= (profile.level || 1) * 100) {
        profile.xp -= (profile.level || 1) * 100
        profile.level = (profile.level || 1) + 1
      }
      save()
    }
  } catch (e) {
    console.error(`[${name}]`, e)
    await reply(`❌ Error en *${name}*: ${String(e.message || e).slice(0, 200)}`).catch(() => {})
  }
}

const ids = list => list.map(x => nj(typeof x === 'string' ? x : x.id))
const fill = (t, jid, subject) => t.replaceAll('{user}', '@' + num(jid)).replaceAll('{group}', subject)

export async function onParticipants(bot, { id, participants, action }) {
  const { sock } = bot
  clearMeta(id, bot.tenantId)
  const g = group(id)
  if (g.primary && g.primary !== num(sock.user.id)) return
  const meta = await getMeta(sock, id, bot.tenantId).catch(() => null)
  const subject = meta?.subject || 'el grupo'
  for (const jid of ids(participants)) {
    const mention = [jid]
    if (action === 'add' && g.welcome) await sock.sendMessage(id, { text: fill(g.welcomeMsg || '👋 Bienvenido/a {user} a *{group}*', jid, subject), mentions: mention })
    else if (action === 'remove' && g.goodbye) await sock.sendMessage(id, { text: fill(g.byeMsg || '👋 {user} salió de *{group}*', jid, subject), mentions: mention })
    else if (g.alerts && action === 'promote') await sock.sendMessage(id, { text: `⬆️ @${num(jid)} ahora es admin.`, mentions: mention })
    else if (g.alerts && action === 'demote') await sock.sendMessage(id, { text: `⬇️ @${num(jid)} ya no es admin.`, mentions: mention })
  }
}

export async function onGroupUpdate(bot, updates) {
  for (const u of updates) {
    if (!u.id) continue
    clearMeta(u.id, bot.tenantId)
    const g = group(u.id)
    if (!g.alerts || (g.primary && g.primary !== num(bot.sock.user.id))) continue
    if (u.subject) await bot.sock.sendMessage(u.id, { text: `✏️ Nuevo nombre del grupo: *${u.subject}*` })
    if (u.desc !== undefined) await bot.sock.sendMessage(u.id, { text: '📝 La descripción del grupo fue cambiada.' })
    if (u.announce !== undefined) await bot.sock.sendMessage(u.id, { text: u.announce ? '🔒 Grupo cerrado: solo admins escriben.' : '🔓 Grupo abierto: todos pueden escribir.' })
  }
}
