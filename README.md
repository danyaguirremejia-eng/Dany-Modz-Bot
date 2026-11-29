# Dany Modz Bot

Bot de WhatsApp independiente basado en Node.js y Baileys. El proceso de WhatsApp debe ejecutarse en Termux o en un servidor persistente; Vercel se reservará para la web cuando se construya.

## Estado real de este ZIP

- 11 plugins.
- 227 comandos registrados y 182 aliases (409 nombres invocables); el conteo se valida cargando todos los plugins en CI.
- Categorías: anime, descargas, gacha, grupos, información, perfil, búsqueda, Pokémon, sockets, stickers y utilidades.
- En SOCKETS se conserva únicamente `code` para vincular subbots; no se registran `serbot`, `subbot` ni `qr`.
- El bot principal puede tener uno o dos prefijos simultáneos (`/`, `+`, `!` o `.`); la selección se guarda en el almacén privado de cada cuenta.
- `kickavisos` informa honestamente que no puede enumerar todos los miembros de una comunidad con la API disponible.
- `kickc` usa `communityParticipantsUpdate(..., 'remove')`; Baileys 7.0.0-rc14 envía `linked_groups: true` para retirar al participante de los grupos vinculados y devuelve resultados individuales.
- Gacha usa únicamente los personajes incluidos en `data/characters.json`.
- `.bratvoz` fue retirado; `.brat` y `.s2` se conservan.
- `removebg` y `whatmusic` requieren `REMOVE_BG_API_KEY` y `AUDD_API_TOKEN`, respectivamente. `tourl` sube el archivo a un alojamiento público; úsalo solo con contenido que quieras compartir.
- Pokémon y paquetes de stickers guardan su estado localmente en `data/`.
- CI ejecuta `npm ci`, valida la sintaxis y carga todos los plugins para detectar colisiones de comandos y aliases; la instalación auditada terminó con 0 vulnerabilidades.
- No se ha validado todavía una sesión real de WhatsApp ni el funcionamiento de todos los proveedores externos en un teléfono. Los comandos para revelar mensajes de visualización única se excluyen por privacidad; las operaciones GET se limitan a hosts públicos y no siguen redirecciones.

## Requisitos en Termux (F-Droid)

```sh
pkg update && pkg upgrade
pkg install nodejs-lts git ffmpeg python
python -m pip install -U yt-dlp
```

Comprueba las herramientas:

```sh
node --version
npm --version
ffmpeg -version
yt-dlp --version
```

## Instalar y configurar

Descomprime el ZIP, entra en la carpeta del proyecto y ejecuta:

```sh
npm install
```

Edita `config.js`:

- `owners`: números autorizados con código de país, sin `+` ni espacios. Ejemplo Colombia: `['57XXXXXXXXXX']`.
- `timezone`: usa `America/Bogota` para Colombia.
- `maxSeconds`: duración máxima de los stickers de video (10 segundos).

También puedes configurar el número de emparejamiento antes de iniciar:

```sh
export BOT_NUMBER='57XXXXXXXXXX'
```

El número del propietario se puede definir con `BOT_OWNER` (varios números separados por coma). No compartas códigos de vinculación ni la carpeta `sessions/`.

## Iniciar

```sh
termux-wake-lock
npm start
```

Si no existe una sesión y no definiste `BOT_NUMBER`, el bot pedirá el número en la terminal. En WhatsApp abre **Dispositivos vinculados → Vincular con número de teléfono** e introduce el código que muestre Termux.

Para validar sintaxis sin conectar WhatsApp:

```sh
npm run check
```

## Descargas: comandos y límites

- `.play` / `.mp3`: busca y descarga audio de YouTube; `.play2` / `.mp4`: video de YouTube hasta 480p.
- `.y2mate` y `.y2matev` son alias de compatibilidad que usan yt-dlp; no dependen del sitio Y2mate.
- `.facebook`, `.instagram`, `.pinvideo`, `.tiktok`, `.tiktokmp3`, `.twitter` y `.reddit` procesan enlaces HTTPS públicos de sus respectivas plataformas.
- `.mediafire` descarga documentos de enlaces públicos; límite 100 MB.
- `.spotify` busca el audio en YouTube (no descarga el archivo protegido de Spotify); `.spotifysearch` muestra resultados de búsqueda.
- Las descargas con yt-dlp tienen un límite de 60 MB y requieren `yt-dlp` y FFmpeg instalados en Termux. Enlaces privados, eliminados, restringidos por región, con inicio de sesión, DRM o bloqueados por la plataforma pueden fallar. No se garantiza compatibilidad permanente porque las plataformas cambian sus páginas y restricciones.
- No se debe interpretar que los comandos estén probados en vivo solo porque pasen las verificaciones de sintaxis de CI.

## Stickers con audio

- `/s2` (o `.s2`) procesa el medio citado, recorta el video a un máximo de 10 segundos y extrae su audio.
- Los WebP animados se comprimen para no superar 500 KB; los stickers estáticos, 100 KB. Si el video es muy detallado, el codificador reduce los FPS antes de fallar.
- `.brat` genera stickers brat. `.bratvoz` no está disponible.
- Baileys no ofrece aquí un método estable/documentado para enviar el sticker y su audio como un único elemento nativo. El fallback actual envía el sticker y luego una nota de voz OGG/Opus.
- FFmpeg se utiliza para generar WebP, extraer audio y convertir medios.

## Seguridad y respaldos

- No publiques `sessions/`, `data/tenants/`, `data/db.json`, números privados ni credenciales.
- La carpeta `sessions/` contiene credenciales de WhatsApp. Trátala como una contraseña.
- Haz una copia privada de `data/tenants/` y `data/db.json` para conservar los datos de cada cuenta y la instalación heredada.
- No subas sesiones al repositorio.


## Arquitectura web: Vercel + Termux

El motor de WhatsApp (Baileys), las credenciales y las bases de datos separadas por usuario permanecen en Termux. Vercel aloja únicamente el frontend y una función API que reenvía un conjunto cerrado de rutas al servidor local mediante un túnel HTTPS. Vercel no mantiene conexiones persistentes de WhatsApp.

La función `api/[...path].js` valida Firebase ID tokens y solo permite rutas explícitas de perfil, estado, prefijos, vinculación y administración Owner. No acepta destinos enviados por el navegador, no expone el token de relay al frontend y devuelve `503` hasta que el puente se configure. El servidor de Termux exige un token compartido de al menos 32 caracteres para las solicitudes remotas; el acceso local directo continúa disponible en `127.0.0.1`.

### Variables en Termux

El panel usa Firebase Authentication. El proyecto configurado es `dany-protect-app`; habilita en Firebase Console los proveedores **Google** y **Correo/contraseña**, y agrega el dominio de producción a Authentication → Settings → Authorized domains. El registro por correo exige verificación antes de acceder.

Configura en Termux:

```sh
export FIREBASE_PROJECT_ID='dany-protect-app'
export OWNER_EMAIL='maradonaronalr5@gmail.com'
export WEB_RELAY_TOKEN="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
export WEB_PUBLIC_ORIGIN='https://dany-modz-bot.vercel.app'
export WEB_HOST='127.0.0.1'
export WEB_PORT='8787'
```

Conserva el mismo `WEB_RELAY_TOKEN` de forma privada para Vercel. El correo Owner se compara en el servidor con el correo verificado del token Firebase; el navegador no puede asignarse ese rol.

### Variables en Vercel

Configura en Project Settings → Environment Variables (Production):

- `BOT_RELAY_URL`: URL HTTPS del túnel estable hacia Termux.
- `BOT_RELAY_TOKEN`: el mismo valor que `WEB_RELAY_TOKEN`.
- `WEB_PUBLIC_ORIGIN`: origen exacto del sitio de producción.
- `FIREBASE_PROJECT_ID=dany-protect-app`.
- `OWNER_EMAIL=maradonaronalr5@gmail.com`.

La API valida la firma, emisor, audiencia, caducidad y correo verificado del ID token de Firebase tanto en Vercel como en Termux. Las sesiones, ajustes, grupos y perfiles del bot se guardan por UID en `sessions/<uid>/` y `data/tenants/<uid>/`; los subbots quedan dentro de la carpeta de su propietario. Ninguna cuenta puede consultar ni modificar la sesión o los datos de otra.

### Túnel desde Termux

El servidor escucha solo en `127.0.0.1:8787`. Para que Vercel pueda alcanzarlo, inicia un túnel HTTPS saliente (por ejemplo Cloudflare Tunnel) que apunte a `http://127.0.0.1:8787`. No cambies `WEB_HOST` a `0.0.0.0`, no abras el puerto del router y no publiques el servidor directamente. Para una URL estable de producción se necesita configurar un túnel con hostname persistente; los Quick Tunnels son temporales y su URL puede cambiar.

### Limitaciones actuales

- El motor Baileys debe permanecer ejecutándose en Termux; si Android cierra Termux o se cae el túnel, la web no podrá operar el bot.
- La autenticación la gestiona Firebase; las sesiones de WhatsApp y los datos de cada cuenta persisten localmente en Termux.
- El único comando de vinculación de subbots es `code`; sus sesiones guardadas se reconectan al iniciar.
- No se ha validado una vinculación real de WhatsApp en esta revisión. Antes de usarlo en producción, completa la configuración del túnel y prueba el emparejamiento con una cuenta de prueba.

## Panel web privado (Firebase)

Inicia sesión con Google o con correo y contraseña. Las cuentas creadas por correo deben verificar su dirección. El servidor no acepta contraseñas compartidas ni roles enviados por el navegador. El correo Owner configurado en el servidor recibe el rol de propietario después de validar el token de Firebase.

Cada UID tiene su propio proceso principal, directorio de credenciales de WhatsApp, base de datos y subbots. El proceso principal de cada usuario se inicia al vincular su número y se restaura desde su carpeta al reiniciar Termux. Los prefijos se guardan en la base de datos de esa cuenta.

No publiques `sessions/`, `data/tenants/`, `data/db.json`, `.env`, tokens ni códigos de vinculación. La carpeta de sesiones contiene credenciales de WhatsApp y debe tratarse como una contraseña.

## Sitio público y panel privado

La portada pública presenta Dany Modz Bot, sus módulos y el flujo de puesta en marcha. El acceso administrativo está separado en una vista de inicio de sesión y el panel privado; la portada no expone acciones de administración ni credenciales. La misma interfaz se sirve desde `index.html` para Vercel y desde `web/public/` para el servidor local.

