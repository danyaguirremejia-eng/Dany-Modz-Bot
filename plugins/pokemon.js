import { user, save } from '../lib/db.js'
import { getJson, pick, num } from '../lib/utils.js'

const API='https://pokeapi.co/api/v2/pokemon/'
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()
const getName=async q=>{ if(!q) throw new Error('Escribe el nombre o número del Pokémon.'); const d=await getJson(API+encodeURIComponent(norm(q))); return {id:d.id,name:d.name,types:d.types.map(x=>x.type.name),sprite:d.sprites?.other?.['official-artwork']?.front_default||d.sprites?.front_default||null,base:d.stats.reduce((n,x)=>n+x.base_stat,0)} }
const bag=u=>u.pbag|| (u.pbag={balls:{pokeball:5,super:0,ultra:0,master:0},items:{potion:2,berry:2,poffin:0,candy:0,megastone:0}})
const team=u=>u.pokemon|| (u.pokemon=[])
const state=g=>g.pokemon|| (g.pokemon={wild:null,market:[],trades:{},duels:{}})
const money=u=>Number.isFinite(u.pokecoins)?u.pokecoins:(u.pokecoins=500)
const add=(u,n)=>{u.pokecoins=Math.max(0,money(u)+n)}
const find=(u,q)=>{const t=team(u),s=norm(q);return t.find(x=>String(x.uid)===s)||t.find(x=>String(x.id)===s)||t.find(x=>norm(x.nickname||x.name)===s)||t.find(x=>norm(x.nickname||x.name).includes(s))}
const tag=j=>'@'+num(j)
const mk=(name,aliases,usage,desc,run)=>({name,aliases,category:'pokemon',usage,desc,group:true,run})
const saveReply=async(c,msg)=>{save();return c.reply(msg)}
const create=async(d)=>({uid:Math.random().toString(36).slice(2,9),id:d.id,name:d.name,nickname:'',types:d.types,sprite:d.sprite,level:5,xp:0,hp:Math.max(20,Math.round(d.base/3)),maxHp:Math.max(20,Math.round(d.base/3)),mega:false})
const itemPrice={pokeball:100,super:250,ultra:600,master:5000,potion:150,berry:80,poffin:250,candy:400,megastone:3000}
const itemNames={pokeball:'Poké Ball',super:'Super Ball',ultra:'Ultra Ball',master:'Master Ball',potion:'Poción',berry:'Baya',poffin:'Poffin',candy:'Caramelo',megastone:'Megapiedra'}
const usage=(c,s)=>c.reply('Uso: '+c.prefix+s)

export default [
 mk('pokemon',['pkm'],'','Hace aparecer un Pokémon salvaje.',async c=>{
   const d=await getName(String(Math.floor(Math.random()*1010)+1)),g=state(c.g)
   g.wild={...d,at:Date.now(),by:c.sender}
   const u=user(c.sender);u.pokedex=u.pokedex||{};u.pokedex[d.id]=true;save()
   const msg='🌿 *¡Un Pokémon salvaje apareció!*\n\n#'+d.id+' *'+d.name.toUpperCase()+'*\nTipo: '+d.types.join(', ')+'\n\nUsa '+c.prefix+'catch [super|ultra|master] para intentar atraparlo.'
   return d.sprite?c.send({image:{url:d.sprite},caption:msg}):c.reply(msg)
 }),
 mk('atrapar',['catch'],'[super|ultra|master]','Lanza una Poké Ball al Pokémon salvaje.',async c=>{
   const g=state(c.g),w=g.wild,u=user(c.sender),b=bag(u),kind=(c.args[0]||'pokeball').toLowerCase()
   if(!w||Date.now()-w.at>180000)return c.reply('No hay un Pokémon salvaje activo. Usa '+c.prefix+'pokemon.')
   if(!['pokeball','super','ultra','master'].includes(kind))return c.reply('Tipos: pokeball, super, ultra o master.')
   if(!(b.balls[kind]>0))return c.reply('No tienes esa Poké Ball. Compra en '+c.prefix+'ptienda.')
   b.balls[kind]--
   const chance={pokeball:.38,super:.58,ultra:.78,master:1}[kind]
   if(Math.random()>chance){save();return c.reply('💨 ¡Se escapó! Poké Balls restantes: '+b.balls[kind])}
   const p=await create(w);team(u).push(p);u.pokedex=u.pokedex||{};u.pokedex[p.id]=true;g.wild=null
   return saveReply(c,'🎉 ¡Atrapaste a *'+p.name+'*! ID de equipo: '+p.uid+' · Nivel '+p.level+'.')
 }),
 mk('mispk',['mispokemon'],'[mención]','Muestra tus Pokémon o los de otro usuario.',async c=>{
   const jid=c.target||c.sender,u=user(jid),list=team(u)
   if(!list.length)return c.reply(tag(jid)+' todavía no tiene Pokémon.',[jid])
   return c.reply('🎒 *Equipo de '+tag(jid)+'* ('+list.length+')\n\n'+list.map((p,i)=>(i+1)+'. '+(p.nickname||p.name)+' · Nv.'+p.level+' · HP '+p.hp+'/'+p.maxHp+' · ID '+p.uid).join('\n'),[jid])
 }),
 mk('alimentar',['feed'],'<pokémon> <baya|poffin|caramelo>','Da de comer a tu Pokémon.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]),kind=norm(c.args[1]||'berry'),b=bag(u)
   if(!p)return usage(c,'alimentar <id o nombre> <baya|poffin|caramelo>')
   if(!['berry','poffin','candy'].includes(kind))return c.reply('Elige baya, poffin o caramelo.')
   if(!b.items[kind])return c.reply('No tienes ese objeto. Visita '+c.prefix+'ptienda.')
   b.items[kind]--;p.xp+=(kind==='candy'?30:kind==='poffin'?18:10);p.hp=Math.min(p.maxHp,p.hp+(kind==='berry'?10:5))
   return saveReply(c,'🍓 '+p.name+' comió '+itemNames[kind]+'. XP: '+p.xp+'.')
 }),
 mk('apodo',['nickname'],'<pokémon> <apodo>','Ponle un apodo a tu Pokémon.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]),name=c.args.slice(1).join(' ').slice(0,24)
   if(!p||!name)return usage(c,'apodo <id> <apodo>')
   p.nickname=name;return saveReply(c,'🏷️ Ahora '+p.name+' se llama *'+name+'*.')
 }),
 mk('entrenar',['train'],'<pokémon>','Entrena a tu Pokémon para ganar XP.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]);if(!p)return usage(c,'entrenar <id>')
   if(p.hp<=0)return c.reply('Está debilitado. Usa '+c.prefix+'pcurar.')
   p.xp+=20;p.hp=Math.max(1,p.hp-5)
   while(p.xp>=p.level*25){p.xp-=p.level*25;p.level++;p.maxHp+=3;p.hp=p.maxHp}
   return saveReply(c,'💪 '+(p.nickname||p.name)+' entrenó. Nivel '+p.level+' · XP '+p.xp+'.')
 }),
 mk('evo',['evolucionar'],'<pokémon> [especie]','Evoluciona usando la cadena oficial de evolución.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]);if(!p)return usage(c,'evo <id>')
   if(p.level<16)return c.reply('Necesita nivel 16 como mínimo para intentar evolucionar.')
   const species=await getJson('https://pokeapi.co/api/v2/pokemon-species/'+p.id)
   const chain=await getJson(species.evolution_chain.url)
   const next=chain.chain.evolves_to?.[0]?.species?.name
   if(!next)return c.reply('No encontré una evolución disponible para esta especie.')
   const d=await getName(c.args[1]||next)
   if(d.name!==next)return c.reply('La siguiente evolución disponible es '+next+'.')
   Object.assign(p,{id:d.id,name:d.name,types:d.types,sprite:d.sprite,maxHp:p.maxHp+15,hp:p.maxHp+15,level:p.level})
   return saveReply(c,'✨ ¡Evolucionó a *'+d.name+'*!')
 }),
 mk('liberar',['release'],'<pokémon>','Libera un Pokémon a cambio de monedas.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]);if(!p)return usage(c,'liberar <id>')
   u.pokemon=team(u).filter(x=>x.uid!==p.uid);const gain=100+p.level*10;add(u,gain)
   return saveReply(c,'👋 Liberaste a '+p.name+'. Recibiste '+gain+' pokémonedas.')
 }),
 mk('luchar',['fight'],'<pokémon>','Combate de práctica para ganar XP y monedas.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]);if(!p)return usage(c,'luchar <id>')
   if(p.hp<=0)return c.reply('Tu Pokémon está debilitado. Cúralo primero.')
   const win=Math.random()<Math.min(.9,.45+p.level/80),xp=win?25:8,coins=win?60:15
   p.xp+=xp;p.hp=Math.max(1,p.hp-(win?5:12));add(u,coins)
   while(p.xp>=p.level*25){p.xp-=p.level*25;p.level++;p.maxHp+=3;p.hp=p.maxHp}
   return saveReply(c,(win?'🏆 ¡Victoria! ':'⚔️ Buen intento. ')+p.name+' ganó '+xp+' XP y '+coins+' monedas.')
 }),
 mk('mega',['megaevo'],'<pokémon> [x|y]','Activa la megaevolución para el próximo combate.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]),b=bag(u);if(!p)return usage(c,'mega <id> [x|y]')
   if(!b.items.megastone)return c.reply('Necesitas una megapiedra. Compra una en la tienda.')
   b.items.megastone--;p.mega=(c.args[1]||'x').toLowerCase()==='y'?'y':'x'
   return saveReply(c,'💎 '+p.name+' tiene la megaevolución preparada para su próximo combate.')
 }),
 mk('mercado',['pmarket'],'[número]','Mira los Pokémon disponibles en el mercado del grupo.',async c=>{
   const g=state(c.g),list=g.market
   if(!list.length)return c.reply('El mercado está vacío. Publica uno con '+c.prefix+'pvender.')
   const page=Math.max(1,Number(c.args[0])||1),items=list.slice((page-1)*10,page*10)
   return c.reply('🏪 *MERCADO POKÉMON*\n\n'+items.map((x,i)=>(i+1)+'. '+x.name+' · Nv.'+x.level+' · '+x.price+' monedas · ID '+x.mid).join('\n')+'\n\nCompra con '+c.prefix+'pcomprarpk <número>.')
 }),
 mk('pvender',['sellpk'],'<pokémon> <precio>','Publica un Pokémon en el mercado.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]),price=Number(c.args[1]),g=state(c.g)
   if(!p||!Number.isInteger(price)||price<1||price>1000000)return usage(c,'pvender <id> <precio>')
   if(g.market.some(x=>x.uid===p.uid))return c.reply('Ese Pokémon ya está publicado.')
   g.market.push({...p,mid:Math.random().toString(36).slice(2,8),seller:c.sender,price})
   u.pokemon=team(u).filter(x=>x.uid!==p.uid)
   return saveReply(c,'📢 '+p.name+' está en el mercado por '+price+' monedas.')
 }),
 mk('pretirar',[],'<pokémon>','Retira tu Pokémon del mercado.',async c=>{
   const g=state(c.g),x=g.market.find(x=>x.uid===c.args[0]&&x.seller===c.sender);if(!x)return c.reply('No encontré esa publicación tuya.')
   g.market=g.market.filter(y=>y!==x);team(user(c.sender)).push(x);return saveReply(c,'Publicación retirada; Pokémon devuelto a tu equipo.')
 }),
 mk('pcomprarpk',['comprarpk','pbuypk'],'<número>','Compra un Pokémon del mercado.',async c=>{
   const g=state(c.g),i=Number(c.args[0])-1,x=g.market[i],u=user(c.sender)
   if(!x)return c.reply('No existe ese número del mercado.')
   if(x.seller===c.sender)return c.reply('No puedes comprar tu propia publicación.')
   if(money(u)<x.price)return c.reply('No tienes suficientes pokémonedas.')
   add(u,-x.price);add(user(x.seller),x.price);team(u).push({...x,seller:undefined,price:undefined,mid:undefined})
   g.market.splice(i,1);return saveReply(c,'✅ Compraste a '+x.name+' por '+x.price+' monedas.')
 }),
 mk('pbag',['mochila'],'','Muestra pokémonedas y objetos.',async c=>{
   const u=user(c.sender),b=bag(u)
   return c.reply('🎒 *MOCHILA*\nPokémonedas: *'+money(u)+'*\n\n*Poké Balls*\n'+Object.entries(b.balls).map(([k,v])=>itemNames[k]+': '+v).join('\n')+'\n\n*Objetos*\n'+Object.entries(b.items).map(([k,v])=>itemNames[k]+': '+v).join('\n'))
 }),
 mk('pbuy',['pcomprar'],'<objeto> [cantidad]','Compra objetos de la tienda.',async c=>{
   const u=user(c.sender),b=bag(u),key=norm(c.args[0]),qty=Math.max(1,Math.min(50,Number(c.args[1])||1))
   if(!itemPrice[key])return c.reply('Objetos: pokeball, super, ultra, master, potion, berry, poffin, candy, megastone.')
   const cost=itemPrice[key]*qty;if(money(u)<cost)return c.reply('Te faltan monedas. Usa '+c.prefix+'pdaily para reclamar tu recompensa.')
   add(u,-cost);const target=['pokeball','super','ultra','master'].includes(key)?b.balls:b.items;target[key]+=qty
   return saveReply(c,'🛒 Compraste '+qty+' × '+itemNames[key]+' por '+cost+' monedas.')
 }),
 mk('ptienda',['pokemart'],'','Muestra la tienda Pokémon.',async c=>{
   return c.reply('🛍️ *POKÉMART*\n'+Object.entries(itemPrice).map(([k,v])=>itemNames[k]+' — '+v+' monedas ('+k+')').join('\n')+'\n\nCompra: '+c.prefix+'pbuy <objeto> [cantidad]')
 }),
 mk('pcurar',['pheal'],'<pokémon>','Cura a tu Pokémon con una poción.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]),b=bag(u);if(!p)return usage(c,'pcurar <id>')
   if(!b.items.potion)return c.reply('No tienes pociones. Compra en '+c.prefix+'ptienda.')
   b.items.potion--;p.hp=p.maxHp;return saveReply(c,'💚 '+p.name+' recuperó toda su salud.')
 }),
 mk('pdiario',['pdaily'],'','Recompensa diaria con racha.',async c=>{
   const u=user(c.sender),day=86400000,now=Date.now()
   if(u.pdaily&&now-u.pdaily<day)return c.reply('Ya reclamaste tu premio diario. Vuelve más tarde.')
   u.pstreak=u.pdaily&&now-u.pdaily<2*day?(u.pstreak||0)+1:1;u.pdaily=now
   const reward=200+Math.min(10,u.pstreak)*50;add(u,reward)
   return saveReply(c,'🎁 Recompensa diaria: '+reward+' pokémonedas. Racha: '+u.pstreak+' días.')
 }),
 mk('premio',['racha'],'','Consulta tu racha diaria.',async c=>{
   const u=user(c.sender);return c.reply('🔥 Racha actual: '+(u.pstreak||0)+' días. '+(u.pdaily&&Date.now()-u.pdaily<86400000?'Ya reclamaste hoy.':'Puedes reclamar con '+c.prefix+'pdiario.'))
 }),
 mk('pokedex',['pdex'],'','Muestra tu progreso en la Pokédex.',async c=>{
   const u=user(c.sender),ids=Object.keys(u.pokedex||{});return c.reply('📕 *POKÉDEX*\nRegistrados: '+ids.length+'\nPokémon capturados: '+team(u).length+'\nCompleta tu colección explorando con '+c.prefix+'pokemon.')
 }),
 mk('pkinfo',['pinfo'],'<pokémon>','Ficha completa de un Pokémon.',async c=>{
   try{const d=await getName(c.args.join(' '));const s=await getJson('https://pokeapi.co/api/v2/pokemon-species/'+d.id);const msg='📘 *'+d.name.toUpperCase()+'* #'+d.id+'\nTipos: '+d.types.join(', ')+'\nAltura: '+(await getJson(API+d.id)).height/10+' m\nColor: '+(s.color?.name||'desconocido')+'\n'+(s.flavor_text_entries?.find(x=>x.language.name==='es')?.flavor_text||'Sin descripción disponible.').replace(/[\n\f]/g,' ');return d.sprite?c.send({image:{url:d.sprite},caption:msg}):c.reply(msg)}catch(e){return c.reply('No encontré ese Pokémon.') }
 }),
 mk('pguia',['pokeguia'],'','Guía rápida para jugar Pokémon.',async c=>{
   return c.reply('📖 *GUÍA POKÉMON*\n1. '+c.prefix+'pokemon: encuentra uno salvaje.\n2. '+c.prefix+'catch: intenta capturarlo.\n3. '+c.prefix+'mispk: revisa tu equipo.\n4. '+c.prefix+'train: gana experiencia.\n5. '+c.prefix+'pbuy y '+c.prefix+'pcurar: compra y usa objetos.\n6. '+c.prefix+'pvender / '+c.prefix+'pmarket: comercia en el grupo.\n7. '+c.prefix+'pdiario: reclama monedas cada día.')
 }),
 mk('salvaje',['explorar'],'<pokémon>','Combate contra un Pokémon salvaje por XP y monedas.',async c=>{
   const u=user(c.sender),p=find(u,c.args[0]);if(!p)return usage(c,'salvaje <id>')
   if(p.hp<=0)return c.reply('Está debilitado. Usa '+c.prefix+'pcurar.')
   const d=await getName(String(Math.floor(Math.random()*1010)+1)),win=Math.random()<.6,xp=win?30:10,coins=win?80:20
   p.xp+=xp;p.hp=Math.max(1,p.hp-(win?8:15));add(u,coins)
   return saveReply(c,(win?'🏆 Derrotaste a ':'⚔️ Perdiste contra ')+d.name+'. '+p.name+' ganó '+xp+' XP y '+coins+' monedas.')
 }),
 mk('pregalar',['darpk'],'<mención> <pokémon>','Regala un Pokémon a otro usuario.',async c=>{
   const u=user(c.sender),p=find(u,c.args.slice(c.target?1:0).join(' '));if(!c.target||!p)return usage(c,'pregalar @usuario <id>')
   u.pokemon=team(u).filter(x=>x.uid!==p.uid);team(user(c.target)).push(p);return saveReply(c,'🎁 '+p.name+' fue regalado a '+tag(c.target)+'.')
 }),
 mk('pregalartodo',['giveallpk'],'<mención>','Regala todo tu equipo a otro usuario.',async c=>{
   if(!c.target)return usage(c,'pregalartodo @usuario')
   const u=user(c.sender),list=[...team(u)];u.pokemon=[];team(user(c.target)).push(...list);return saveReply(c,'🎁 Transferiste '+list.length+' Pokémon a '+tag(c.target)+'.')
 }),
 mk('pvp',['pretar'],'<mención> <pokémon>','Reta a otro entrenador a una batalla.',async c=>{
   if(!c.target||c.target===c.sender)return usage(c,'pvp @usuario <id>')
   const p=find(user(c.sender),c.args.slice(1).join(' '));if(!p)return c.reply('No encontré ese Pokémon en tu equipo.')
   const g=state(c.g);g.duels[c.target]={from:c.sender,uid:p.uid,at:Date.now()};return c.reply('⚔️ '+tag(c.target)+', '+tag(c.sender)+' te reta. Responde '+c.prefix+'aceptar para luchar o '+c.prefix+'rechazar.',[c.sender,c.target])
 }),
 mk('aceptar',[],'','Acepta un intercambio o un desafío Pokémon pendiente.',async c=>{
   const g=state(c.g),t=g.trades[c.sender]
   if(t&&Date.now()-t.at<=120000){
     const a=find(user(t.from),t.a),b=find(user(c.sender),t.b)
     if(!a||!b)return c.reply('El intercambio ya no es válido.')
     const ua=user(t.from),ub=user(c.sender)
     ua.pokemon=team(ua).filter(x=>x.uid!==a.uid);ub.pokemon=team(ub).filter(x=>x.uid!==b.uid)
     ua.pokemon.push(b);ub.pokemon.push(a);delete g.trades[c.sender]
     return saveReply(c,'🤝 ¡Intercambio Pokémon completado!')
   }
   const d=g.duels[c.sender]
   if(!d||Date.now()-d.at>120000)return c.reply('No tienes desafíos pendientes.')
   const a=find(user(d.from),d.uid),b=team(user(c.sender))[0]
   if(!a||!b)return c.reply('Ambos entrenadores necesitan al menos un Pokémon.')
   const win=Math.random()<.5;add(user(win?d.from:c.sender),100);delete g.duels[c.sender]
   return saveReply(c,'⚔️ '+a.name+' contra '+b.name+'\n'+(win?tag(d.from):tag(c.sender))+' ganó el combate y recibió 100 monedas.')
 }),
 mk('rechazar',[],'','Rechaza un intercambio o un desafío Pokémon pendiente.',async c=>{
   const g=state(c.g),d=g.duels[c.sender],t=g.trades[c.sender]
   if(!d&&!t)return c.reply('No tienes desafíos ni intercambios pendientes.')
   if(d)delete g.duels[c.sender]
   if(t)delete g.trades[c.sender]
   return saveReply(c,d?'Desafío rechazado.':'Intercambio rechazado.')
 }),
 mk('cambiar',['ptrade'],'<mención> <tu id> <su id>','Propone un intercambio Pokémon.',async c=>{
   if(!c.target||c.target===c.sender)return usage(c,'cambiar @usuario <tu id> <su id>')
   const a=find(user(c.sender),c.args[1]),b=find(user(c.target),c.args[2]);if(!a||!b)return c.reply('No encuentro ambos Pokémon. Indica sus ID de equipo.')
   const g=state(c.g);g.trades[c.target]={from:c.sender,a:a.uid,b:b.uid,at:Date.now()}
   return c.reply('🔄 '+tag(c.target)+', '+tag(c.sender)+' propone intercambiar '+a.name+' por '+b.name+'. Usa '+c.prefix+'aceptarintercambio o '+c.prefix+'rechazar.',[c.sender,c.target])
 }),
 mk('aceptarintercambio',['accepttrade'],'','Acepta un intercambio pendiente.',async c=>{
   const g=state(c.g),t=g.trades[c.sender];if(!t||Date.now()-t.at>120000)return c.reply('No tienes intercambios pendientes.')
   const a=find(user(t.from),t.a),b=find(user(c.sender),t.b);if(!a||!b)return c.reply('El intercambio ya no es válido.')
   const ua=user(t.from),ub=user(c.sender);ua.pokemon=team(ua).filter(x=>x.uid!==a.uid);ub.pokemon=team(ub).filter(x=>x.uid!==b.uid);ua.pokemon.push(b);ub.pokemon.push(a);delete g.trades[c.sender]
   return saveReply(c,'🤝 ¡Intercambio completado!')
 }),
 mk('ptop',['toppk'],'[global]','Clasifica entrenadores del grupo por Pokémon.',async c=>{
   const {db}=await import('../lib/db.js');const rows=Object.entries(db.users).map(([jid,u])=>[jid,(u.pokemon||[]).length]).sort((a,b)=>b[1]-a[1]).slice(0,10)
   return c.reply('🏆 *TOP ENTRENADORES*\n'+rows.map((x,i)=>(i+1)+'. '+tag(x[0])+' — '+x[1]+' Pokémon').join('\n'),rows.map(x=>x[0]))
 }),
 mk('pvendertodo',['sellallpk'],'<mención> <precio>','Transfiere tu equipo a un comprador por un precio acordado.',async c=>{
   const price=Number(c.args[1]),buyer=c.target;if(!buyer||!Number.isInteger(price)||price<1)return usage(c,'pvendertodo @usuario <precio>')
   const seller=user(c.sender),list=[...team(seller)],u=user(buyer);if(money(u)<price)return c.reply('El comprador no tiene suficientes monedas.')
   add(u,-price);add(seller,price);seller.pokemon=[];team(u).push(...list);return saveReply(c,'💰 Vendiste tu equipo completo ('+list.length+' Pokémon) a '+tag(buyer)+'.')
 })
]
