export default {
  botName: 'Dany Modz',
  prefixes: ['.'],               // se actualiza desde el panel web
  displayPrefix: '.',            // prefijo activo del bot
  owners: (process.env.BOT_OWNER || '').split(',').map(n => n.replace(/\D/g, '')).filter(Boolean), // números con código de país, sin +
  web: 'https://dany-modz.vercel.app',
  webHost: process.env.WEB_HOST || '127.0.0.1',
  webPort: Number(process.env.WEB_PORT || 8787),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || 'dany-protect-app',
  ownerEmail: (process.env.OWNER_EMAIL || 'maradonaronalr5@gmail.com').trim().toLowerCase(),
  webRelayToken: process.env.WEB_RELAY_TOKEN || '',
  webPublicOrigin: process.env.WEB_PUBLIC_ORIGIN || '',
  webAllowedOrigins: (process.env.WEB_ALLOWED_ORIGINS || process.env.WEB_PUBLIC_ORIGIN || '').split(',').map(origin => origin.trim().replace(/\\/$/, '')).filter(Boolean),
  pairingNumber: process.env.BOT_NUMBER || '',
  timezone: process.env.TZ || 'America/Bogota',
  rollCooldown: 15 * 60 * 1000,  // gacha: tirada cada 15 min
  maxSeconds: 10,                // stickers: máximo 10 s
  ytdlp: 'yt-dlp',
  fontFile: process.env.BRAT_FONT || '',
  removeBgKey: process.env.REMOVE_BG_API_KEY || '',
  auddToken: process.env.AUDD_API_TOKEN || ''
}
