import { getJson, getBuffer } from '../lib/utils.js'
import { gifToMp4 } from '../lib/media.js'

// [comando, alias, endpoint nekos.best, endpoint waifu.pics, "con mención", "sin mención"]
const A = [
  ['angry', [], 'angry', null, 'se enojó con', 'está enojado/a'],
  ['bath', [], 'smile', null, 'bañó a', 'se está bañando'],
  ['bite', ['morder'], 'bite', 'bite', 'mordió a', 'mordió el aire'],
  ['bleh', [], 'smug', 'smug', 'le sacó la lengua a', 'sacó la lengua'],
  ['blowkiss', [], 'peck', null, 'le lanzó un beso a', 'lanzó un beso'],
  ['blush', [], 'blush', 'blush', 'se sonrojó con', 'se sonrojó'],
  ['bonk', [], 'baka', 'bonk', 'golpeó a', 'golpeó el aire'],
  ['bored', ['aburrido'], 'bored', null, 'está aburrido/a de', 'está aburrido/a'],
  ['bully', [], 'baka', 'bully', 'le hace bullying a', 'anda molestón/a'],
  ['call', [], 'wave', 'wave', 'está llamando a', 'está llamando a alguien'],
  ['clap', [], 'thumbsup', null, 'aplaude a', 'aplaude'],
  ['coffee', ['cafe'], 'nom', null, 'toma café con', 'toma café'],
  ['cold', [], 'cry', null, 'tiene mucho frío con', 'tiene mucho frío'],
  ['comfort', [], 'pat', 'pat', 'consoló a', 'necesita consuelo'],
  ['cringe', [], 'facepalm', 'cringe', 'siente cringe por', 'siente cringe'],
  ['cry', [], 'cry', 'cry', 'lloró por', 'está llorando'],
  ['cuddle', [], 'cuddle', 'cuddle', 'se acurrucó con', 'quiere acurrucarse'],
  ['curious', [], 'lurk', null, 'siente curiosidad por', 'siente curiosidad'],
  ['dance', [], 'dance', 'dance', 'bailó con', 'está bailando'],
  ['dramatic', ['drama'], 'shrug', null, 'le hizo un drama a', 'está haciendo un drama'],
  ['draw', [], 'nod', null, 'dibuja con', 'está dibujando'],
  ['drunk', [], 'yawn', null, 'está borracho/a con', 'está borracho/a'],
  ['eat', ['nom', 'comer'], 'nom', 'nom', 'come con', 'está comiendo'],
  ['gaming', [], 'thumbsup', null, 'juega videojuegos con', 'está jugando videojuegos'],
  ['handhold', [], 'handhold', 'handhold', 'tomó de la mano a', 'quiere tomar una mano'],
  ['happy', ['feliz'], 'happy', 'happy', 'está feliz con', 'está feliz'],
  ['heat', [], 'bored', null, 'siente calor con', 'siente calor'],
  ['highfive', [], 'highfive', 'highfive', 'chocó los cinco con', 'chocó los cinco'],
  ['hug', [], 'hug', 'hug', 'abrazó a', 'pide un abrazo'],
  ['jump', [], 'happy', null, 'saltó de felicidad con', 'salta de felicidad'],
  ['kill', [], 'shoot', 'kill', 'asesinó a', 'anda con ganas de asesinar'],
  ['kiss', ['muak'], 'kiss', 'kiss', 'besó a', 'manda un beso'],
  ['kisscheek', ['beso'], 'peck', 'kiss', 'besó en la mejilla a', 'manda un beso en la mejilla'],
  ['laugh', [], 'laugh', null, 'se ríe de', 'se ríe'],
  ['lick', [], 'nom', 'lick', 'lamió a', 'lamió el aire'],
  ['love', ['amor'], 'cuddle', null, 'siente amor por', 'siente amor'],
  ['nope', [], 'nope', null, 'dijo que no a', 'dijo que no'],
  ['pat', [], 'pat', 'pat', 'acarició a', 'quiere una caricia'],
  ['peek', [], 'lurk', null, 'espía a', 'está espiando'],
  ['pout', [], 'pout', null, 'hace pucheros a', 'hace pucheros'],
  ['punch', [], 'punch', null, 'le dio un puñetazo a', 'dio un puñetazo al aire'],
  ['push', [], 'yeet', 'yeet', 'empujó a', 'empuja a alguien'],
  ['run', ['correr'], 'run', null, 'corre con', 'está corriendo'],
  ['sad', ['triste'], 'cry', 'cry', 'está triste por', 'está triste'],
  ['scared', [], 'cry', null, 'se asustó de', 'está asustado/a'],
  ['scream', [], 'angry', null, 'le gritó a', 'gritó fuerte'],
  ['shy', ['timido'], 'blush', 'blush', 'siente timidez con', 'siente timidez'],
  ['sing', [], 'happy', null, 'le canta a', 'está cantando'],
  ['slap', [], 'slap', 'slap', 'le dio una bofetada a', 'dio una bofetada al aire'],
  ['sleep', [], 'sleep', null, 'duerme con', 'está durmiendo'],
  ['smile', [], 'smile', 'smile', 'le sonríe a', 'sonríe'],
  ['smoke', ['fumar'], 'bored', null, 'fuma con', 'está fumando'],
  ['smug', [], 'smug', 'smug', 'presume ante', 'está presumiendo'],
  ['sniff', [], 'lurk', null, 'olfatea a', 'está olfateando'],
  ['snuggle', [], 'cuddle', 'cuddle', 'se acurrucó con', 'quiere acurrucarse'],
  ['spit', ['escupir'], 'baka', null, 'escupió a', 'escupió'],
  ['stare', [], 'stare', null, 'mira fijamente a', 'mira fijamente'],
  ['step', ['pisar'], 'kick', 'kick', 'pisó a', 'pisó fuerte'],
  ['think', [], 'think', null, 'piensa en', 'está pensando'],
  ['thinkhard', [], 'think', null, 'piensa intensamente en', 'está pensando intensamente'],
  ['tickle', [], 'tickle', null, 'le hizo cosquillas a', 'quiere hacer cosquillas'],
  ['trip', [], 'yeet', null, 'tropezó con', 'tropezó accidentalmente'],
  ['walk', [], 'run', null, 'camina con', 'está caminando'],
  ['wave', [], 'wave', 'wave', 'saludó a', 'saluda a todos'],
  ['wink', [], 'wink', 'wink', 'le guiñó a', 'guiña']
]

async function getGif(n, w) {
  if (n) try { const u = (await getJson(`https://nekos.best/api/v2/${n}`)).results?.[0]?.url; if (u) return u } catch {}
  if (w) try { const u = (await getJson(`https://api.waifu.pics/sfw/${w}`)).url; if (u) return u } catch {}
  return null
}

export default A.map(([name, aliases, n, w, withT, aloneT]) => ({
  name, aliases, category: 'anime', usage: 'mención', desc: `Reacción: ${name}.`,
  async run(c) {
    const url = await getGif(n, w)
    if (!url) return c.reply('❌ No pude obtener la animación ahora, intenta de nuevo.')
    const who = '@' + c.sender.split('@')[0]
    const mentions = [c.sender]
    let caption
    if (c.target && c.target !== c.sender) { caption = `${who} ${withT} @${c.target.split('@')[0]}`; mentions.push(c.target) }
    else caption = `${who} ${aloneT}`
    try {
      const mp4 = await gifToMp4(await getBuffer(url))
      await c.send({ video: mp4, gifPlayback: true, caption, mentions })
    } catch { await c.send({ image: { url }, caption, mentions }) }
  }
}))
