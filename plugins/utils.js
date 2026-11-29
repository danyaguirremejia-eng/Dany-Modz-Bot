import fs from 'fs'\nimport { lookup } from 'node:dns/promises'\nimport { isIP } from 'node:net'
import { findMedia } from '../lib/message.js'
import { run, tmpFile, rm, getJson, num } from '../lib/utils.js'
import { toWebp, emojiSticker, extractAudio } from '../lib/media.js'
import config from '../config.js'

const enc=s=>encodeURIComponent(String(s||'').trim())
const validUrl=s=>{try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)&&!['localhost','127.0.0.1','::1'].includes(u.hostname)}catch{return false}}
const U=(name,aliases,usage,desc,run)=>({name,aliases,category:'utils',usage,desc,run})
const mediaReply=c=>findMedia(c.p,['imageMessage','videoMessage','audioMessage','stickerMessage'])
const urlOf=async c=>{const m=mediaReply(c);if(!m)return null;return m}

const privateIp = ip => {
  if (isIP(ip) === 4) {
    const a=ip.split('.').map(Number)
    return a[0]===0||a[0]===10||a[0]===127||a[0]===169&&a[1]===254||a[0]===172&&a[1]>=16&&a[1]<=31||a[0]===192&&a[1]===168||a[0]===100&&a[1]>=64&&a[1]<=127||a[0]>=224
  }
  const x=ip.toLowerCase()
  return x==='::'||x==='::1'||x.startsWith('fc')||x.startsWith('fd')||x.startsWith('fe80:')||x.startsWith('::ffff:127.')||x.startsWith('::ffff:10.')||x.startsWith('::ffff:192.168.')
}
const safeHost=s=>{const u=new URL(s);return !['localhost','127.0.0.1','0.0.0.0','::1'].includes(u.hostname)&&!/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname)}

export default [\n U('get',[],'<url pública>','Realiza una solicitud GET segura a una página pública.',async c=>{
   const raw=c.args[0];if(!validUrl(raw))return c.reply('Envía una URL HTTP/HTTPS pública válida.')
   const url=new URL(raw);const host=url.hostname.replace(/^\[|\]$/g,'')
   if(url.username||url.password)return c.reply('No se permiten credenciales dentro de la URL.')
   const addresses=isIP(host)?[{address:host}]:await lookup(host,{all:true}).catch(()=>[])
   if(!addresses.length||addresses.some(x=>privateIp(x.address)))return c.reply('La dirección no es pública o no se pudo validar.')
   const res=await fetch(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'user-agent':'DanyModzBot/1.0'}})
   const type=res.headers.get('content-type')||''
   if(res.status>=300&&res.status<400)return c.reply('La página redirige a otra dirección; por seguridad no sigo redirecciones.')
   const body=(await res.text()).slice(0,5000)
   const title=body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g,' ').trim()
   return c.reply('🌐 *GET '+res.status+'*\nURL: '+url.href+'\nTipo: '+type+'\n'+(title?'Título: '+title+'\n':'')+'\nRespuesta (máx. 5 KB):\n'+body.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,1800))
 }),
\n U('tourl',[],'(responde a un archivo)','Sube un archivo a un servicio público y devuelve su enlace.',async c=>{
   const m=mediaReply(c);if(!m)return c.reply('Responde a una imagen, sticker, video o audio con '+c.prefix+'tourl.')
   const buf=await m.buffer();if(buf.length>10*1024*1024)return c.reply('El archivo supera el límite de 10 MB.')
   const ext=m.type==='imageMessage'?'jpg':m.type==='videoMessage'?'mp4':m.type==='audioMessage'?'ogg':'webp'
   const form=new FormData();form.append('reqtype','fileupload');form.append('fileToUpload',new Blob([buf]),'dany-upload.'+ext)
   const res=await fetch('https://catbox.moe/user/api.php',{method:'POST',body:form});const url=(await res.text()).trim()
   if(!res.ok||!/^https:\/\/files\.catbox\.moe\/[\w]+\.[\w]+$/i.test(url))return c.reply('No pude subir el archivo. Intenta más tarde.')
   return c.reply('🔗 Enlace público creado (cualquiera que lo tenga podrá abrirlo):\n'+url)
 }),
 U('removebg',[],'(responde a una imagen)','Elimina el fondo de una imagen usando remove.bg.',async c=>{
   if(!config.removeBgKey)return c.reply('Esta función necesita REMOVE_BG_API_KEY en el entorno del bot.')
   const m=mediaReply(c);if(!m||m.type!=='imageMessage')return c.reply('Responde a una imagen con '+c.prefix+'removebg.')
   const form=new FormData();form.append('image_file',new Blob([await m.buffer()],{type:'image/jpeg'}),'image.jpg');form.append('size','auto')
   const res=await fetch('https://api.remove.bg/v1.0/removebg',{method:'POST',headers:{'X-Api-Key':config.removeBgKey},body:form})
   if(!res.ok)return c.reply('remove.bg respondió con error '+res.status+'. Revisa tu clave o cuota.')
   return c.send({image:Buffer.from(await res.arrayBuffer()),caption:'Fondo eliminado.'})
 }),
 U('hd',['upscale'],'(responde a una imagen)','Mejora una imagen con escalado y enfoque local.',async c=>{
   const m=mediaReply(c);if(!m||m.type!=='imageMessage')return c.reply('Responde a una imagen con '+c.prefix+'hd.')
   const inp=tmpFile('in'),out=tmpFile('png')
   try{fs.writeFileSync(inp,await m.buffer());await run('ffmpeg',['-y','-i',inp,'-vf','scale=iw*2:ih*2:flags=lanczos,unsharp=5:5:0.8:3:3:0.35','-frames:v','1',out]);return c.send({image:fs.readFileSync(out),caption:'Imagen ampliada 2× y enfocada localmente.'})}finally{rm(inp,out)}
 }),
 U('whatmusic',['shazam'],'(responde a audio o video)','Reconoce una canción usando AudD.',async c=>{
   if(!config.auddToken)return c.reply('Esta función necesita AUDD_API_TOKEN en el entorno del bot.')
   const m=mediaReply(c);if(!m||!['audioMessage','videoMessage'].includes(m.type))return c.reply('Responde a un audio o video con '+c.prefix+'whatmusic.')
   let buf=await m.buffer();if(m.type==='videoMessage')buf=await extractAudio(buf)
   if(!buf)return c.reply('No pude extraer audio de ese archivo.')
   const form=new FormData();form.append('api_token',config.auddToken);form.append('return','apple_music,spotify');form.append('file',new Blob([buf],{type:'audio/ogg'}),'audio.ogg')
   const res=await fetch('https://api.audd.io/',{method:'POST',body:form}),data=await res.json()
   if(!res.ok||data.status!=='success'||!data.result)return c.reply('No pude identificar la canción.')
   const x=data.result;return c.reply('🎵 *'+x.title+'*\nArtista: '+x.artist+'\nÁlbum: '+(x.album||'N/D')+'\n'+(x.song_link||x.apple_music?.url||''))
 }),

 U('afk',[],'[motivo]','Activa o desactiva tu aviso de ausencia.',async c=>{
   const u=(await import('../lib/db.js')).user(c.sender)
   if(u.afk&&!c.text){delete u.afk;(await import('../lib/db.js')).save();return c.reply('🌤️ Ya no estás en modo AFK.')}
   u.afk={reason:(c.text||'Sin motivo').slice(0,120),at:Date.now()};(await import('../lib/db.js')).save()
   return c.reply('🌙 Modo AFK activado: '+u.afk.reason)
 }),
 U('emojisticker',['emojianimado','emojianim'],'<emoji>','Convierte un emoji en sticker animado.',async c=>{
   const emoji=c.args[0]
   if(!emoji)return c.reply('Envía un emoji. Ej: '+c.prefix+'emojisticker 😂')
   const sticker=await emojiSticker(emoji)
   return c.send({sticker})
 }),
 U('country',['pais','paisinfo'],'<país>','Muestra información de un país.',async c=>{
   if(!c.text)return c.reply('Escribe el nombre de un país.')
   const d=await getJson('https://restcountries.com/v3.1/name/'+enc(c.text)+'?fields=name,capital,region,subregion,population,currencies,languages,flags')
   const x=d[0],currency=Object.values(x.currencies||{}).map(v=>v.name).join(', ')
   return c.reply('🌍 *'+x.name.common+'*\nCapital: '+(x.capital||['N/D']).join(', ')+'\nRegión: '+x.region+' / '+(x.subregion||'')+'\nPoblación: '+Number(x.population).toLocaleString('es-CO')+'\nMoneda: '+(currency||'N/D')+'\nIdiomas: '+Object.values(x.languages||{}).join(', '))
 }),
 U('ipinfo',['ip'],'[ip]','Consulta datos públicos de una dirección IP.',async c=>{
   const ip=(c.args[0]||'').trim();if(ip&&!/^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]+$/i.test(ip))return c.reply('Escribe una dirección IPv4 o IPv6 válida.')
   const d=await getJson('https://ipwho.is/'+(ip||''))
   if(!d.success)return c.reply('No pude consultar esa dirección IP.')
   return c.reply('🌐 *INFORMACIÓN IP*\nIP: '+d.ip+'\nPaís: '+d.country+'\nRegión: '+d.region+'\nCiudad: '+d.city+'\nProveedor: '+(d.connection?.isp||'N/D')+'\nZona horaria: '+(d.timezone?.id||'N/D'))
 }),
 U('lyrics',['letracancion'],'<canción>','Busca la letra de una canción.',async c=>{
   if(!c.text)return c.reply('Escribe artista y canción.')
   const parts=c.text.split(' - ');if(parts.length<2)return c.reply('Usa artista - canción para buscar la letra.')
   const d=await getJson('https://api.lyrics.ovh/v1/'+enc(parts[0])+'/'+enc(parts.slice(1).join(' - ')))
   return c.reply('🎵 *'+c.text+'*\n\n'+String(d.lyrics||'No encontré la letra.').slice(0,3500))
 }),
 U('qrcode',[],'<url o texto>','Genera un código QR.',async c=>{
   if(!c.text)return c.reply('Escribe un enlace o texto para convertirlo en QR.')
   const url='https://api.qrserver.com/v1/create-qr-code/?size=600x600&data='+enc(c.text.slice(0,1500))
   return c.send({image:{url},caption:'QR generado por Dany Modz.'})
 }),
 U('say',['decir'],'<texto>','Repite el texto que envíes.',async c=>{
   if(!c.text)return c.reply('Escribe el texto que quieres repetir.')
   return c.reply(c.text.slice(0,1500))
 }),
 U('translate',['traducir','trad'],'<idioma> <texto>','Traduce un texto al idioma indicado.',async c=>{
   const lang=c.args[0];const text=c.args.slice(1).join(' ')
   if(!lang||!text)return c.reply('Uso: '+c.prefix+'translate en Hola, ¿cómo estás?')
   const d=await getJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl='+enc(lang)+'&dt=t&q='+enc(text))
   return c.reply((d[0]||[]).map(x=>x[0]).join(''))
 }),
 U('getpic',['pfp'],'<mención>','Muestra la foto de perfil pública de un usuario.',async c=>{
   const jid=c.target||c.sender
   try{const url=await c.sock.profilePictureUrl(jid,'image');return c.send({image:{url},caption:'Foto de perfil de @'+num(jid),mentions:[jid]})}
   catch{return c.reply('Ese usuario no tiene una foto de perfil visible.')}
 }),
 U('lid',['mylid'],'','Muestra tu identificador de WhatsApp disponible en el mensaje.',async c=>{
   return c.reply('Tu identificador disponible es:\n'+c.sender+'\nLID del mensaje: '+(c.msg.key.participant||c.msg.key.remoteJid))
 }),
 U('gitclone',[],'<url de GitHub>','Abre un repositorio de GitHub sin ejecutar código descargado.',async c=>{
   const raw=c.args[0]||'';if(!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(?:\.git)?\/?$/i.test(raw))return c.reply('Envía la URL HTTPS de un repositorio público de GitHub.')
   const url=raw.replace(/\.git$/,'').replace(/\/$/,'')
   const match=/github\.com\/([\w.-]+)\/([\w.-]+)/i.exec(url),repo=await getJson('https://api.github.com/repos/'+match[1]+'/'+match[2])
   return c.reply('📦 *'+repo.full_name+'*\nRama principal: '+repo.default_branch+'\nDescarga ZIP: '+url+'/archive/refs/heads/'+encodeURIComponent(repo.default_branch)+'.zip')
 }),
 U('ssweb',['ss'],'<url>','Genera una vista previa de una página web.',async c=>{
   if(!validUrl(c.args[0])||!safeHost(c.args[0]))return c.reply('Envía una URL pública válida.')
   const url='https://image.thum.io/get/width/1200/crop/900/noanimate/'+encodeURIComponent(c.args[0])
   return c.send({image:{url},caption:'Vista previa de '+c.args[0]})
 }),
 U('tenor',['tenorsearch'],'<texto>','Busca GIFs en Tenor.',async c=>{
   if(!c.text)return c.reply('Escribe qué GIF quieres buscar.')
   return c.reply('🎞️ Resultados de Tenor:\nhttps://tenor.com/search/'+enc(c.text).replace(/%20/g,'-')+'-gifs')
 }),
 U('toimg',['toimage'],'(responde a un sticker)','Convierte un sticker en imagen PNG.',async c=>{
   const m=await urlOf(c);if(!m||m.type!=='stickerMessage')return c.reply('Responde a un sticker con '+c.prefix+'toimg.')
   const inp=tmpFile('webp'),out=tmpFile('png')
   try{fs.writeFileSync(inp,await m.buffer());await run('ffmpeg',['-y','-i',inp,'-frames:v','1',out]);return c.send({image:fs.readFileSync(out),caption:'Sticker convertido a imagen.'})}finally{rm(inp,out)}
 }),
 U('tomp3',['toaud','toaudio'],'(responde a video o audio)','Convierte un video o audio en MP3.',async c=>{
   const m=await urlOf(c);if(!m||!['videoMessage','audioMessage'].includes(m.type))return c.reply('Responde a un video o audio con '+c.prefix+'tomp3.')
   const inp=tmpFile('in'),out=tmpFile('mp3')
   try{fs.writeFileSync(inp,await m.buffer());await run('ffmpeg',['-y','-i',inp,'-vn','-c:a','libmp3lame','-b:a','128k',out]);return c.send({audio:fs.readFileSync(out),mimetype:'audio/mpeg',fileName:'dany-audio.mp3'})}finally{rm(inp,out)}
 }),
 U('todoc',['tofile','todocumento'],'(responde a video o audio)','Envía un video o audio como archivo.',async c=>{
   const m=await urlOf(c);if(!m||!['videoMessage','audioMessage'].includes(m.type))return c.reply('Responde a un video o audio con '+c.prefix+'todoc.')
   return c.send({document:await m.buffer(),mimetype:m.type==='videoMessage'?'video/mp4':'audio/ogg',fileName:m.type==='videoMessage'?'video.mp4':'audio.ogg'})
 }),
 U('resize',['redimensionar'],'<ancho> <alto> (responde a imagen)','Cambia el tamaño de una imagen.',async c=>{
   const m=await urlOf(c),w=Number(c.args[0]),h=Number(c.args[1])
   if(!m||m.type!=='imageMessage'||!Number.isInteger(w)||!Number.isInteger(h)||w<32||h<32||w>2000||h>2000)return c.reply('Responde a una imagen: '+c.prefix+'resize 512 512 (32–2000 px).')
   const inp=tmpFile('in'),out=tmpFile('png')
   try{fs.writeFileSync(inp,await m.buffer());await run('ffmpeg',['-y','-i',inp,'-vf','scale='+w+':'+h,out]);return c.send({image:fs.readFileSync(out),caption:'Imagen redimensionada a '+w+'×'+h+'.'})}finally{rm(inp,out)}
 })
]
