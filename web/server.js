import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import config from '../config.js'
import { bots, startBot, requestPairingCode, waitForPairingReady, stopBot } from '../lib/bot.js'
import { db, save, runWithTenant, getTenantIds } from '../lib/db.js'
import { authenticateRequest } from '../lib/firebase-auth.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public')
const attempts = new Map()
const sasukeNonces = new Map()
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml' }
const safeEqual = (a, b) => { const x=Buffer.from(String(a)), y=Buffer.from(String(b)); return x.length===y.length && crypto.timingSafeEqual(x,y) }
function json(res, status, data) { res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}); res.end(JSON.stringify(data)) }
function rawBody(req, limit=4096) { return new Promise((resolve,reject)=>{ let raw=''; req.on('data',c=>{ raw+=c; if(raw.length>limit) { reject(new Error('Solicitud demasiado grande')); req.destroy() } }); req.on('end',()=>resolve(raw)); req.on('error',reject) }) }
async function body(req) { const raw=await rawBody(req); try { return JSON.parse(raw||'{}') } catch { throw new Error('JSON inválido') } }
function clientIp(req) { return String(req.headers['x-dany-client-ip'] || req.socket.remoteAddress || 'unknown').slice(0,64) }
function isLoopback(address) { return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address) }
function isLocalBrowser(req) {
  const host=String(req.headers.host||'').toLowerCase()
  return isLoopback(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)
}
function trustedRequest(req) {
  if(isLocalBrowser(req)) return true
  const expected=config.webRelayToken
  const authorization=String(req.headers['x-dany-relay-token']||'')
  if(!expected || expected.length<32 || !safeEqual(authorization,`Bearer ${expected}`)) return false
  const origin=req.headers.origin || req.headers['x-dany-public-origin'] || ''
  return config.webAllowedOrigins.includes(origin)
}
function sasukeTenantId(base44UserId) {
  return 'b44_' + crypto.createHash('sha256').update(base44UserId).digest('hex').slice(0,40)
}
function verifySasukeSignature(req, raw) {
  const key=process.env.BOT_API_KEY || ''
  const timestamp=String(req.headers['x-sasuke-timestamp'] || '')
  const nonce=String(req.headers['x-sasuke-nonce'] || '')
  const signature=String(req.headers['x-sasuke-signature'] || '')
  const seconds=Number(timestamp)
  if(key.length<32 || !/^\d{10}$/.test(timestamp) || !/^[A-Za-z0-9_-]{16,96}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) return false
  if(!Number.isFinite(seconds) || Math.abs(Math.floor(Date.now()/1000)-seconds)>300) return false
  const replayKey=timestamp+':'+nonce
  for(const [k,expires] of sasukeNonces) if(expires<Date.now()) sasukeNonces.delete(k)
  if(sasukeNonces.has(replayKey)) return false
  const message=[timestamp,nonce,req.method.toUpperCase(),new URL(req.url,'http://localhost').pathname,raw].join('\n')
  const expected=crypto.createHmac('sha256',key).update(message).digest('hex')
  if(!safeEqual(signature,expected)) return false
  sasukeNonces.set(replayKey,Date.now()+300000)
  if(sasukeNonces.size>4096) sasukeNonces.delete(sasukeNonces.keys().next().value)
  return true
}
async function handleSasukeApi(req,res,url) {
  const raw=await rawBody(req)
  if(!verifySasukeSignature(req,raw)) return json(res,401,{error:'Autenticación de servicio SASUKE inválida o caducada.'})
  let payload
  try { payload=JSON.parse(raw||'{}') } catch { return json(res,400,{error:'JSON inválido'}) }
  const identity=payload.identity && typeof payload.identity==='object' ? payload.identity : {}
  const base44Uid=String(identity.uid||'')
  const email=String(identity.email||'').trim().toLowerCase()
  const name=String(identity.name||'').slice(0,120)
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(base44Uid) || !email || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res,401,{error:'Identidad Base44 incompleta.'})
  const uid=sasukeTenantId(base44Uid)
  const role=email===String(config.ownerEmail||'').toLowerCase()?'owner':'user'
  const account=runWithTenant(uid,()=>db.account||null)
  if(account?.disabled) return json(res,403,{error:'Esta cuenta está deshabilitada.'})
  runWithTenant(uid,()=>{db.account={...(db.account||{}),uid,email,name,role,provider:'base44',base44Uid,disabled:false,lastSeenAt:Date.now()};save()})
  const operation=url.pathname.slice('/api/sasuke/'.length)
  if(req.method==='GET' && operation==='me') return json(res,200,{uid,email,name,role,provider:'base44'})
  if(req.method==='GET' && operation==='status') return json(res,200,status(uid))
  if(req.method==='POST' && operation==='prefix') {
    const prefixes=[...new Set(Array.isArray(payload.prefixes)?payload.prefixes.map(String):[])]
    const allowed=['/','+','!','.']
    if(prefixes.length<1 || prefixes.length>2 || prefixes.some(x=>!allowed.includes(x))) return json(res,400,{error:'Elige uno o dos prefijos permitidos.'})
    runWithTenant(uid,()=>{db.botSettings[uid]={...(db.botSettings[uid]||{}),commandPrefixes:prefixes};save()})
    return json(res,200,{ok:true,prefixes})
  }
  if(req.method==='POST' && operation==='pair') {
    const phoneRaw=String(payload.phone||''), phoneDigits=phoneRaw.replace(/\D/g,'')
    const key='pair:'+uid, now=Date.now(), last=attempts.get(key)||0
    if(now-last<60000) return json(res,429,{error:'Espera un minuto antes de solicitar otro código.'})
    if(!/^(?:\+)?[1-9]\d{7,14}$/.test(phoneRaw) || !/^[1-9]\d{7,14}$/.test(phoneDigits)) return json(res,400,{error:'Escribe el código de país y el número, solo números y sin separadores.'})
    if(bots.has(uid)) return json(res,409,{error:'Ya tienes una sesión principal iniciada. Revisa el estado del bot.'})
    attempts.set(key,now)
    const dir=path.join('./sessions',uid)
    await startBot({id:uid,tenantId:uid,dir,isPlatformOwner:role==='owner'})
    await waitForPairingReady(uid,15000)
    const code=await requestPairingCode(uid,phoneDigits)
    return json(res,200,{ok:true,code,expiresIn:60,message:'En WhatsApp abre Dispositivos vinculados > Vincular con número de teléfono.'})
  }
  return json(res,404,{error:'Ruta SASUKE no encontrada'})
}
function status(uid) {
  const main=bots.get(uid)
  const saved=runWithTenant(uid,()=>db.botSettings[uid]?.commandPrefixes)
  return { authenticated:true, prefixes:Array.isArray(saved)&&saved.length?saved:[config.displayPrefix||'.'], bot: main ? (main.sock?.user ? 'connected' : 'starting') : 'offline', number: main?.sock?.user?.id?.split(':')[0]?.split('@')[0] || null, subbots:[...bots.values()].filter(b=>b.tenantId===uid && b.isSub).map(b=>({id:b.id,status:b.sock?.user?'connected':'starting'})) }
}

export function startWebServer() {
  if (!config.webRelayToken || config.webRelayToken.length < 32) throw new Error('Configura WEB_RELAY_TOKEN con al menos 32 caracteres aleatorios.')
  if (!config.webPublicOrigin || !config.webAllowedOrigins.length) throw new Error('Configura WEB_PUBLIC_ORIGIN y WEB_ALLOWED_ORIGINS con los orígenes exactos permitidos.')
  const server=http.createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost')
      if(req.method==='GET' && url.pathname.startsWith('/assets/')) {
        const file=path.resolve(root, '.'+url.pathname.replace('/assets',''))
        if(!file.startsWith(root+path.sep)) return json(res,403,{error:'Prohibido'})
        if(!fs.existsSync(file)) return json(res,404,{error:'No encontrado'})
        res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store, max-age=0','x-content-type-options':'nosniff'}); return fs.createReadStream(file).pipe(res)
      }
      if(req.method==='GET' && url.pathname==='/') { res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline' https://www.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com; frame-src https://*.firebaseapp.com https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}); return fs.createReadStream(path.join(root,'index.html')).pipe(res) }
      if(!url.pathname.startsWith('/api/')) return json(res,404,{error:'No encontrado'})
      if(url.pathname.startsWith('/api/sasuke/')) {
        if(!['GET','POST'].includes(req.method)) return json(res,405,{error:'Método no permitido'})
        return await handleSasukeApi(req,res,url)
      }
      if(!trustedRequest(req)) return json(res,403,{error:'Acceso de servidor no autorizado'})
      const origin=req.headers.origin || req.headers['x-dany-public-origin']
      if(req.method==='POST' && origin) {
        const allowed=isLocalBrowser(req) ? origin===`http://${req.headers.host}` : config.webAllowedOrigins.includes(origin)
        if(!allowed) return json(res,403,{error:'Origen no permitido'})
      }
      let user
      try { user=await authenticateRequest(req) }
      catch(e) { return json(res,401,{error:e.message||'Autenticación requerida'}) }
      const uid=user.uid
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return json(res,401,{error:'Identidad de Firebase no válida'})
      const account=runWithTenant(uid,()=>db.account||null)
      if(account?.disabled) return json(res,403,{error:'Esta cuenta está deshabilitada. Contacta al Owner.'})
      runWithTenant(uid,()=>{ db.account={...(db.account||{}),uid,email:user.email,name:user.name,role:user.role,disabled:false,lastSeenAt:Date.now()}; save() })
      if(url.pathname.startsWith('/api/admin/')) {
        if(user.role!=='owner') return json(res,403,{error:'Solo el Owner puede administrar cuentas.'})
        if(req.method==='GET' && url.pathname==='/api/admin/users') {
          const users=getTenantIds().filter(id=>id!=='main').map(id=>runWithTenant(id,()=>{
            const a=db.account
            return a ? {uid:id,email:a.email||'',name:a.name||'',role:a.role||'user',disabled:a.disabled===true,bot:bots.has(id)?(bots.get(id).sock?.user?'connected':'starting'):'offline'} : null
          })).filter(Boolean)
          return json(res,200,{users})
        }
        const match=url.pathname.match(/^\/api\/admin\/users\/([A-Za-z0-9_-]{1,128})\/(disable|enable)$/)
        if(req.method==='POST' && match) {
          const target=match[1], action=match[2]
          if(target===uid) return json(res,400,{error:'No puedes deshabilitar tu propia cuenta Owner.'})
          const exists=runWithTenant(target,()=>!!db.account)
          if(!exists) return json(res,404,{error:'Cuenta no encontrada.'})
          runWithTenant(target,()=>{db.account={...db.account,disabled:action==='disable',updatedAt:Date.now()};save()})
          if(action==='disable') {
            for(const bot of [...bots.values()]) if(bot.tenantId===target) await stopBot(bot.id)
          } else {
            const dir=path.join('./sessions',target)
            const isPlatformOwner=runWithTenant(target,()=>db.account?.role==='owner')
            if(fs.existsSync(path.join(dir,'creds.json'))) await startBot({id:target,tenantId:target,dir,isPlatformOwner})
            if(fs.existsSync(dir)) for(const sub of fs.readdirSync(dir).filter(name=>name.startsWith(`sub-${target}-`))) {
              const subDir=path.join(dir,sub)
              if(fs.existsSync(path.join(subDir,'creds.json'))) await startBot({id:sub,tenantId:target,dir:subDir,isPlatformOwner})
            }
          }
          return json(res,200,{ok:true,disabled:action==='disable'})
        }
        return json(res,404,{error:'Acción administrativa no encontrada.'})
      }
      if(req.method==='GET' && url.pathname==='/api/me') return json(res,200,{uid:user.uid,email:user.email,name:user.name,role:user.role})
      if(req.method==='GET' && url.pathname==='/api/status') return json(res,200,status(uid))
      if(req.method==='POST' && url.pathname==='/api/logout') return json(res,200,{ok:true})
      if(req.method==='POST' && url.pathname==='/api/prefix') {
        const b=await body(req)
        const prefixes=[...new Set(Array.isArray(b.prefixes)?b.prefixes.map(String):[])]
        const allowed=['/', '+', '!', '.']
        if(prefixes.length<1 || prefixes.length>2 || prefixes.some(x=>!allowed.includes(x))) return json(res,400,{error:'Elige uno o dos prefijos permitidos.'})
        runWithTenant(uid,()=>{ db.botSettings[uid]={...(db.botSettings[uid]||{}),commandPrefixes:prefixes}; save() })
        return json(res,200,{ok:true,prefixes})
      }
      if(req.method==='POST' && url.pathname==='/api/pair') {
        const b=await body(req), phoneRaw=String(b.phone||''), phoneDigits=phoneRaw.replace(/\D/g,'')
        const key='pair:'+uid, now=Date.now(), last=attempts.get(key)||0
        if(now-last<60000) return json(res,429,{error:'Espera un minuto antes de solicitar otro código.'})
        if(!/^(?:\+)?[1-9]\d{7,14}$/.test(phoneRaw) || !/^[1-9]\d{7,14}$/.test(phoneDigits)) return json(res,400,{error:'Escribe el código de país y el número, solo números y sin separadores.'})
        if(bots.has(uid)) return json(res,409,{error:'Ya tienes una sesión principal iniciada. Revisa el estado del bot.'})
        attempts.set(key,now)
        const dir=path.join('./sessions',uid)
        await startBot({id:uid,tenantId:uid,dir,isPlatformOwner:user.role==='owner'})
        await waitForPairingReady(uid,15000)
        const code=await requestPairingCode(uid,phoneDigits)
        return json(res,200,{ok:true,code,expiresIn:60,message:'En WhatsApp abre Dispositivos vinculados > Vincular con número de teléfono.'})
      }
      return json(res,404,{error:'Ruta API no encontrada'})
    } catch(e) { console.error('[web]',e); if(!res.headersSent) return json(res,500,{error:e.message||'Error interno'}); res.destroy() }
  })
  server.listen(config.webPort,config.webHost)
  return server
}
