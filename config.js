export default {
  botName: 'Dany Modz',
  prefixes: ['.'],               // se actualiza desde el panel web
  displayPrefix: '.',            // prefijo activo del bot
  owners: (process.env.BOT_OWNER || '').split(',').map(n => n.replace(/\D/g, '')).filter(Boolean), // números con código de país, sin +
  web: 'https://dany-modz.vercel.app',
  webHost: process.env.WEB_HOST || '127.0.0.1',
  webPort: Number(process.env.WEB_PORT || 8787),
  webPassword: process.env.WEB_PASSWORD || '',
  webSessionSecret: process.env.WEB_SESSION_SECRET || '',
  webRelayToken: process.env.WEB_RELAY_TOKEN || '',
  webPublicOrigin: process.env.WEB_PUBLIC_ORIGIN || '',
  pairingNumber: process.env.BOT_NUMBER || '',
  timezone: process.env.TZ || 'America/Bogota',
  rollCooldown: 15 * 60 * 1000,  // gacha: tirada cada 15 min
  maxSeconds: 10,                // stickers: máximo 10 s
  ytdlp: 'yt-dlp',
  fontFile: process.env.BRAT_FONT || '',\n  removeBgKey: process.env.REMOVE_BG_API_KEY || '',\n  auddToken: process.env.AUDD_API_TOKEN || ''
}
