# SASUKE / Base44 API integration

This branch adds a separate signed service API. It does not replace the existing Firebase-authenticated web API.

## Termux environment

Add a new independent secret to the bot's local `.env`:

```env
BOT_API_KEY=<a-new-random-secret-of-at-least-32-characters>
```

Generate it locally in Termux with:

```bash
openssl rand -hex 32
```

Do not reuse `WEB_RELAY_TOKEN`, Firebase credentials, or any existing token. Do not commit the value or paste it into chat. Restart the bot after adding it.

The public base URL is the active HTTPS Tunnl.gg URL that forwards to the bot web server port (normally 8787), without a trailing slash.

## Routes

All routes are under `/api/sasuke/` and require a signed server-to-server request:

- `GET /api/sasuke/me`
- `GET /api/sasuke/status`
- `POST /api/sasuke/prefix` with `{"identity":...,"prefixes":[".","!"]}`
- `POST /api/sasuke/pair` with `{"identity":...,"phone":"+573001234567"}`

The JSON request body must always contain a verified Base44 identity:

```json
{"identity":{"uid":"BASE44_USER_ID","email":"user@example.com","name":"User"}}
```

For prefix and pair requests, include the operation fields in the same JSON object.

## Request signature

Base44 server functions must create the exact JSON string once and send those exact bytes as the request body. Do not reserialize after signing.

Headers:

- `Content-Type: application/json`
- `X-Sasuke-Timestamp`: current Unix time in seconds (10 digits)
- `X-Sasuke-Nonce`: fresh random URL-safe value, at least 16 characters
- `X-Sasuke-Signature`: lowercase hexadecimal HMAC-SHA256

The signed message is the UTF-8 string:

```text
<TIMESTAMP>\n<HTTP_METHOD_UPPERCASE>\n<URL_PATH_ONLY>\n<EXACT_RAW_JSON_BODY>
```

The HMAC key is the same `BOT_API_KEY` secret stored in Termux and Base44 server secrets. Never expose it to browser code. The server enforces a five-minute timestamp window and rejects reused timestamp/nonce pairs.

## Identity and isolation

The bot derives a separate deterministic tenant ID from the verified Base44 user ID. It does not accept a tenant ID from the browser. The existing Firebase API and existing tenant/session data are left intact. Base44 accounts use separate `b44_...` tenant/session namespaces; they are not automatically merged with existing Firebase accounts.

The configured `OWNER_EMAIL` determines whether the matching Base44 email receives the owner role. Keep that environment setting protected.

## Important deployment order

1. Deploy this branch to the Termux checkout and restart the bot with `BOT_API_KEY` set.
2. Keep the Tunnl.gg tunnel forwarding to the web server port.
3. Configure Base44 server secrets `BOT_API_BASE_URL` and `BOT_API_KEY`.
4. Implement the Base44 server function using the signing contract above.
5. Test `/api/sasuke/status`, then prefix saving, and only then WhatsApp pairing.

A direct unsigned curl to `/api/sasuke/status` should return 401. This is expected and confirms the route is not public.
