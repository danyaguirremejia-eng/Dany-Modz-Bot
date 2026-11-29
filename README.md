# Dany Modz Bot

Bot de WhatsApp independiente basado en Node.js y Baileys. El proceso de WhatsApp debe ejecutarse en Termux o en un servidor persistente; Vercel se reservará para la web cuando se construya.

## Estado real de este ZIP

- 11 plugins.
- 227 comandos registrados y 182 aliases (409 nombres invocables); el conteo se valida cargando todos los plugins en CI.
- Categorías: anime, descargas, gacha, grupos, información, perfil, búsqueda, Pokémon, sockets, stickers y utilidades.
- En SOCKETS se conserva únicamente `code` para vincular subbots; no se registran `serbot`, `subbot` ni `qr`.
- El bot principal puede tener uno o dos prefijos simultáneos (`/`, `+`, `!` o `.`); la selección se guarda en `data/db.json`.
- `kickavisos` informa honestamente que no puede enumerar todos los miembros de una comunidad con la API disponible.
- `kickc` usa `communityParticipantsUpdate(..., 'remove')`; Baileys 7.0.0-rc14 envía `linked_groups: true` para retirar al participante de los grupos vinculados y devuelve resultados individuales.
- Gacha usa únicamente los personajes incluidos en `data/characters.json`.
- `bratvoz` crea el sticker brat y envía aparte una nota de voz con procesamiento local de tono grave/cómico; `.s2` conserva su flujo original.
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

## Stickers con audio

- `/s2` (o `.s2`) procesa el medio citado, recorta el video a un máximo de 10 segundos y extrae su audio.
- Los WebP animados se comprimen para no superar 500 KB; los stickers estáticos, 100 KB. Si el video es muy detallado, el codificador reduce los FPS antes de fallar.
- `/bratvoz texto` genera el sticker brat y trata de generar voz con Google Translate TTS (servicio no oficial, puede dejar de funcionar).
- Baileys no ofrece aquí un método estable/documentado para enviar el sticker y su audio como un único elemento nativo. El fallback actual envía el sticker y luego una nota de voz OGG/Opus.
- FFmpeg se utiliza para generar WebP, extraer audio y convertir medios.

## Seguridad y respaldos

- No publiques `sessions/`, `data/db.json`, números privados ni credenciales.
- La carpeta `sessions/` contiene credenciales de WhatsApp. Trátala como una contraseña.
- Haz una copia privada de `data/db.json` si quieres conservar datos del bot.
- No subas sesiones al repositorio.


## Arquitectura web: Vercel + Termux

El motor de WhatsApp (Baileys), las credenciales de sesión y `data/db.json` permanecen en Termux. Vercel aloja únicamente el frontend y una función API que reenvía un conjunto cerrado de rutas al servidor local mediante un túnel HTTPS. Vercel no mantiene conexiones persistentes de WhatsApp.

La función `api/[...path].js` solo permite `login`, `logout`, `status`, `prefix` y `pair`, con métodos HTTP explícitos. No acepta destinos enviados por el navegador, no expone el token de relay al frontend y devuelve `503` hasta que el puente se configure. El servidor de Termux exige un token compartido de al menos 32 caracteres para las solicitudes remotas; el acceso local directo continúa disponible en `127.0.0.1`.

### Variables en Termux

Genera secretos aleatorios (no los publiques ni los envíes por chat):

```sh
export WEB_PASSWORD='una-contraseña-larga-y-única-de-al-menos-12-caracteres'
export WEB_SESSION_SECRET="$(node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\")"
export WEB_RELAY_TOKEN="$(node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\")"
export WEB_PUBLIC_ORIGIN='https://TU-PROYECTO.vercel.app'
export WEB_HOST='127.0.0.1'
export WEB_PORT='8787'
```

Guarda `WEB_RELAY_TOKEN` de forma privada para introducir el mismo valor en Vercel como `BOT_RELAY_TOKEN`. No pongas estos valores en el repositorio, en el frontend ni en capturas. El panel local sigue disponible en `http://127.0.0.1:8787`.

### Variables en Vercel

Configura en Project Settings → Environment Variables:

- `BOT_RELAY_URL`: URL HTTPS del túnel que termina en el servidor de Termux (sin rutas ni parámetros).
- `BOT_RELAY_TOKEN`: el mismo secreto que `WEB_RELAY_TOKEN`.
- `WEB_PUBLIC_ORIGIN`: origen exacto del sitio, por ejemplo `https://tu-proyecto.vercel.app`, sin barra final.

Vuelve a desplegar después de guardar las variables. Mientras falte alguna, la API responde `503` de forma explícita; el panel no simula estar conectado.

### Túnel desde Termux

El servidor escucha solo en `127.0.0.1:8787`. Para que Vercel pueda alcanzarlo, inicia un túnel HTTPS saliente (por ejemplo Cloudflare Tunnel) que apunte a `http://127.0.0.1:8787`. No cambies `WEB_HOST` a `0.0.0.0`, no abras el puerto del router y no publiques el servidor directamente. Para una URL estable de producción se necesita configurar un túnel con hostname persistente; los Quick Tunnels son temporales y su URL puede cambiar.

### Limitaciones actuales

- El motor Baileys debe permanecer ejecutándose en Termux; si Android cierra Termux o se cae el túnel, la web no podrá operar el bot.
- La sesión del panel vive en memoria del proceso Termux y se pierde al reiniciar el servidor; el usuario tendrá que iniciar sesión otra vez.
- El único comando de vinculación de subbots es `code`; sus sesiones guardadas se reconectan al iniciar.
- No se ha validado una vinculación real de WhatsApp en esta revisión. Antes de usarlo en producción, completa la configuración del túnel y prueba el emparejamiento con una cuenta de prueba.

## Panel web privado (vinculación)

El panel local se sirve desde el mismo proceso Node.js del bot y escucha por defecto solo en `127.0.0.1:8787`. Configura `WEB_PASSWORD` (mínimo 12 caracteres) y `WEB_SESSION_SECRET` (mínimo 32 caracteres). Para las peticiones remotas, `WEB_RELAY_TOKEN` y `WEB_PUBLIC_ORIGIN` deben coincidir con los valores configurados en Vercel. El servidor rechaza peticiones remotas si falta el token o el origen no coincide.

En el campo de vinculación se escribe el número completo con `+` y código de país, sin espacios, puntos ni guiones (por ejemplo `+57XXXXXXXXXX`). El servidor valida el formato y elimina únicamente el `+` antes de solicitar el código a Baileys.

El panel permite elegir uno o dos prefijos activos entre `/`, `+`, `!` y `.` para la instancia principal. La selección se guarda en `data/db.json` para el bot principal; los subbots conservan su propia sesión.

No publiques `sessions/`, `data/db.json`, `.env`, contraseñas, tokens ni códigos de vinculación. La carpeta `sessions/` contiene credenciales de WhatsApp y debe tratarse como una contraseña.

## Sitio público y panel privado

La portada pública presenta Dany Modz Bot, sus módulos y el flujo de puesta en marcha. El acceso administrativo está separado en una vista de inicio de sesión y el panel privado; la portada no expone acciones de administración ni credenciales. La misma interfaz se sirve desde `index.html` para Vercel y desde `web/public/` para el servidor local.

