import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import config from '../config.js'
import { bots, startBot, requestPairingCode, waitForPairingReady } from '../lib/bot.js'
import { db, save } from '../lib/db.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public')
const sessions = new Map()
const attempts = new Map()
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml' }
const safeEqual = (a, b) => { const x=Buffer.from(String(a)), y=Buffer.from(String(b)); return x.length===y.length && crypto.timingSafeEqual(x,y) }
const parseCookies = s => Object.fromEntries(String(s||'').split(';').map(v=>v.trim().split(/=(.*)/s).slice(0,2)).filter(x=>x.length===2))
function json(res, status, data) { res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}); res.end(JSON.stringify(data)) }
function body(req) { return new Promise((resolve,reject)=>{ let raw=''; req.on('data',c=>{ raw+=c; if(raw.length>4096) { reject(new Error('Solicitud demasiado grande')); req.destroy() } }); req.on('end',()=>{ try { resolve(JSON.parse(raw||'{}')) } catch { reject(new Error('JSON inválido')) } }); req.on('error',reject) }) }
function session(req) { const sid=parseCookies(req.headers.cookie).dany_session; return sid && sessions.has(sid) ? sessions.get(sid) : null }
function authorized(req) { const s=session(req); return !!s && s.expires>Date.now() }
function cleanExpired() { for(const [k,v] of sessions) if(v.expires<Date.now()) sessions.delete(k) }
function clientIp(req) { return String(req.headers['x-dany-client-ip'] || req.socket.remoteAddress || 'unknown').slice(0,64) }
function isLoopback(address) { return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address) }
function isLocalBrowser(req) {
  const host=String(req.headers.host||'').toLowerCase()
  return isLoopback(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)
}
function trustedRequest(req) {
  if(isLocalBrowser(req)) return { ok:true, local:true }
  const expected=config.webRelayToken
  const authorization=String(req.headers.authorization||'')
  if(!expected || expected.length<32 || !safeEqual(authorization,`Bearer ${expected}`)) return { ok:false, local:false }
  const origin=req.headers.origin || req.headers['x-dany-public-origin'] || ''
  if(!config.webPublicOrigin || origin!==config.webPublicOrigin) return { ok:false, local:false }
  return { ok:true, local:false }
}
function status() {
  const main=bots.get('main')
  const saved=db.botSettings.main?.commandPrefixes
  return { authenticated:true, prefixes:Array.isArray(saved)&&saved.length?saved:[config.displayPrefix||'.'], bot: main ? (main.sock?.user ? 'connected' : 'starting') : 'offline', number: main?.sock?.user?.id?.split(':')[0]?.split('@')[0] || null, subbots:[...bots.values()].filter(b=>b.isSub).map(b=>({id:b.id,status:b.sock?.user?'connected':'starting'})) }
}

export function startWebServer() {
  if (!config.webPassword || config.webPassword.length < 12) throw new Error('Configura WEB_PASSWORD con al menos 12 caracteres antes de iniciar el panel.')
  if (!config.webSessionSecret || config.webSessionSecret.length < 32) throw new Error('Configura WEB_SESSION_SECRET con al menos 32 caracteres aleatorios.')
  const server=http.createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost')
      if(req.method==='GET' && url.pathname.startsWith('/assets/')) {
        const file=path.resolve(root, '.'+url.pathname.replace('/assets',''))
        if(!file.startsWith(root+path.sep)) return json(res,403,{error:'Prohibido'})
        if(!fs.existsSync(file)) return json(res,404,{error:'No encontrado'})
        res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store, max-age=0','x-content-type-options':'nosniff'}); return fs.createReadStream(file).pipe(res)
      }
      if(req.method==='GET' && url.pathname==='/') { res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}); return fs.createReadStream(path.join(root,'index.html')).pipe(res) }
      if(url.pathname.startsWith('/api/')) {
        const trust=trustedRequest(req)
        if(!trust.ok) return json(res,403,{error:'Acceso de servidor no autorizado'})
        const origin=req.headers.origin || req.headers['x-dany-public-origin']
        if(req.method==='POST' && origin) {
          const expected=trust.local ? `http://${req.headers.host}` : config.webPublicOrigin
          if(origin!==expected) return json(res,403,{error:'Origen no permitido'})
        }
        if(req.method==='POST' && url.pathname==='/api/login') {
          const ip=clientIp(req), now=Date.now(), a=attempts.get(ip)||{count:0,until:0}
          if(a.until>now) return json(res,429,{error:'Demasiados intentos. Espera unos minutos.'})
          const b=await body(req)
          if(!safeEqual(b.password||'',config.webPassword)) { a.count++; if(a.count>=5){a.until=now+10*60*1000;a.count=0} attempts.set(ip,a); return json(res,401,{error:'Contraseña incorrecta'}) }
          attempts.delete(ip); cleanExpired()
          const sid=crypto.randomBytes(32).toString('hex')
          sessions.set(sid,{expires:now+12*60*60*1000})
          const secure=trust.local?'':' Secure;'
          res.writeHead(200,{'content-type':'application/json','cache-control':'no-store','set-cookie':`dany_session=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200;${secure}`})
          return res.end(JSON.stringify({ok:true}))
        }
        if(req.method==='POST' && url.pathname==='/api/logout') {
          const sid=parseCookies(req.headers.cookie).dany_session
          if(sid)sessions.delete(sid)
          const secure=trust.local?'':' Secure;'
          res.writeHead(200,{'content-type':'application/json','set-cookie':`dany_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0;${secure}`,'cache-control':'no-store'})
          return res.end('{"ok":true}')
        }
        if(!authorized(req)) return json(res,401,{error:'Inicia sesión'})
        if(req.method==='GET' && url.pathname==='/api/status') return json(res,200,status())
        if(req.method==='POST' && url.pathname==='/api/prefix') {
          const b=await body(req)
          const prefixes=[...new Set(Array.isArray(b.prefixes)?b.prefixes.map(String):[])]
          const allowed=['/', '+', '!', '.']
          if(prefixes.length<1 || prefixes.length>2 || prefixes.some(x=>!allowed.includes(x))) return json(res,400,{error:'Elige uno o dos prefijos permitidos.'})
          db.botSettings.main={...(db.botSettings.main||{}),commandPrefixes:prefixes}
          save()
          return json(res,200,{ok:true,prefixes})
        }
        if(req.method==='POST' && url.pathname==='/api/pair') {
          const b=await body(req), phone=String(b.phone||'')
          const ip=clientIp(req), now=Date.now(), last=attempts.get('pair:'+ip)||0
          if(now-last<60000) return json(res,429,{error:'Espera un minuto antes de solicitar otro código.'})
          if(!/^\+[1-9]\d{7,14}$/.test(phone)) return json(res,400,{error:'Escribe el número con + y código de país, solo dígitos después del + y sin espacios, puntos ni guiones. Ejemplo: +573243479350.'})
          attempts.set('pair:'+ip,now)
          if(bots.has('main')) return json(res,409,{error:'Ya hay un proceso principal activo. Si ya vinculaste el número, revisa el estado del bot.'})
          await startBot({id:'main',dir:'./sessions/main'})
          await waitForPairingReady('main',15000)
          const code=await requestPairingCode('main',phone.slice(1))
          return json(res,200,{ok:true,code,expiresIn:60,message:'En WhatsApp abre Dispositivos vinculados > Vincular con número de teléfono.'})
        }
        return json(res,404,{error:'Ruta API no encontrada'})
      }
      return json(res,404,{error:'No encontrado'})
    } catch(e) { console.error('[web]',e); if(!res.headersSent) return json(res,500,{error:e.message||'Error interno'}); res.destroy() }
  })
  server.listen(config.webPort,config.webHost)
  return server
}
