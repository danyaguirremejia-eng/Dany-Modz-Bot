import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'

export const num = j => String(j || '').split('@')[0].split(':')[0]
export const nj = j => { if (!j) return j; const [a, d] = String(j).split('@'); return a.split(':')[0] + '@' + (d || 's.whatsapp.net') }
export const same = (a, b) => !!a && !!b && num(a) === num(b)
export const pick = a => a[Math.floor(Math.random() * a.length)]
export const sleep = ms => new Promise(r => setTimeout(r, ms))
export const tmpFile = ext => path.join(os.tmpdir(), `dany_${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`)
export const rm = (...f) => f.forEach(x => { try { fs.unlinkSync(x) } catch {} })

export function run(cmd, args, opts = {}) {
  return new Promise((res, rej) =>
    execFile(cmd, args, { maxBuffer: 1024 * 1024 * 64, ...opts }, (e, so, se) =>
      e ? rej(new Error((se || e.message).slice(-400))) : res(so)))
}
export async function getBuffer(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return Buffer.from(await r.arrayBuffer())
}
export async function getJson(url, opts) {
  const r = await fetch(url, opts)
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return r.json()
}
export function duration(ms) {
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60)
  return [d && `${d} días`, h && `${h} horas`, m && `${m} minutos`, `${s % 60} segundos`].filter(Boolean).join(' ')
}
export function parseTime(t) {
  const m = /^(\d+)(s|m|h|d)$/i.exec(t || '')
  return m ? +m[1] * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2].toLowerCase()] : 0
}
