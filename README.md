# DX Agenda

[![Production](https://img.shields.io/badge/prod-dx--agenda.vercel.app-black)](https://dx-agenda.vercel.app) [![Repo](https://img.shields.io/badge/github-raulvillanueva33%2Fdx--agenda-blue)](https://github.com/raulvillanueva33/dx-agenda)

**Producción:** https://dx-agenda.vercel.app

Gestión de correos UNREAD para DiSignXpress. Resume y clasifica tus emails en negocio / proveedor / finanzas / publicidad / otros, te deja responder un acuse de recibido y solo marca el email como READ en Gmail cuando tú presionas **Confirmar trabajado**.

---

## ⚠️ REGLA CRÍTICA E INVIOLABLE

> **Ningún correo se marca como READ en Gmail hasta que el usuario presione "Confirmar trabajado" en la app.**
>
> - Abrir un correo, leerlo, resumirlo, clasificarlo o enviar acuse de recibido **NO** quita el label `UNREAD` en Gmail.
> - El **único** endpoint autorizado para llamar `users.messages.modify` con `removeLabelIds: ['UNREAD']` es:
>
>   **`app/api/gmail/confirm-worked/route.ts`** — y solo después de marcar `status = 'worked'` y `worked_at` en Supabase con `worked_by = user.id`.

### Cómo se garantiza

- `lib/sync.ts` y `app/api/gmail/webhook/route.ts` ingresan correos a Supabase **sin** llamar `messages.modify`.
- `app/api/messages/[id]/route.ts` (abrir detalle) cambia `status` a `reviewing` en DB pero **no** toca Gmail.
- `lib/ack.ts` (responder recibido) llama solo `users.messages.send` — **no** `modify`.
- Cualquier fallo en la llamada a Gmail después de marcar `worked` queda registrado en `audit_log` con `action = 'gmail.unread.remove_failed'` para reconciliación.

### Verificación automática

```bash
grep -rn "removeLabelIds" --include="*.ts" --include="*.tsx" .
# Único match en código de la app debe ser:
# app/api/gmail/confirm-worked/route.ts:NN:  removeLabelIds: ["UNREAD"]
```

También hay un test de auditoría sugerido en `npm run audit:rule` (ver `package.json`).

---

## Stack

- Next.js 14 App Router + TypeScript + TailwindCSS
- Supabase (Postgres + service role)
- Gmail API + OAuth 2.0 (`access_type=offline`, `prompt=consent`)
- Google Cloud Pub/Sub para `users.watch`
- OpenAI `gpt-4o-mini` para refinar clasificación + resumen (opcional)
- Vercel para deploy

---

## 1. Crear proyecto en Google Cloud

1. Entra a [console.cloud.google.com](https://console.cloud.google.com), crea (o elige) un proyecto, p.ej. `dx-agenda`.
2. **APIs & Services → Library**: habilita `Gmail API` y `Cloud Pub/Sub API`.
3. **APIs & Services → OAuth consent screen**:
   - User type: External
   - App name: DX Agenda
   - User support email: tu email
   - Scopes: añade `gmail.readonly`, `gmail.modify`, `gmail.send`, `userinfo.email`, `openid`
   - Test users: añade tu cuenta de Gmail mientras esté en modo Testing
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: Web application
   - Authorized redirect URIs:
     - `http://localhost:3000/api/gmail/callback`
     - `https://TU-DOMINIO.vercel.app/api/gmail/callback`
   - Guarda `Client ID` y `Client Secret` para el `.env`.

## 2. Crear topic + subscription en Pub/Sub

1. **Pub/Sub → Topics → Create topic**: nombre `gmail-watch`. Anota el nombre completo: `projects/<PROJECT_ID>/topics/gmail-watch` → eso va en `PUBSUB_TOPIC`.
2. En el topic recién creado, **Permissions → Add principal**:
   - Principal: `gmail-api-push@system.gserviceaccount.com`
   - Role: `Pub/Sub Publisher`
3. **Subscriptions → Create subscription**:
   - Subscription ID: `gmail-watch-push`
   - Delivery type: **Push**
   - Endpoint URL: `https://TU-DOMINIO.vercel.app/api/gmail/webhook?token=EL_VALOR_DE_PUBSUB_VERIFICATION_TOKEN`
   - Ack deadline: 60s
   - (En desarrollo local puedes posponer este paso y solo usar el botón "Sincronizar".)

## 3. Crear proyecto en Supabase

1. [supabase.com](https://supabase.com) → New project. Anota la URL y las keys: `anon` y `service_role`.
2. Abre **SQL Editor** y pega/ejecuta el contenido de [`schema.sql`](./schema.sql).
3. Verifica las tablas en **Table Editor**: `users`, `gmail_connections`, `messages`, `audit_log`, `rules`.

## 4. Configurar `.env`

```bash
cp .env.example .env.local
# Generar secretos:
openssl rand -hex 32   # → NEXTAUTH_SECRET
openssl rand -hex 32   # → TOKEN_ENC_KEY (debe ser 64 hex chars)
openssl rand -hex 16   # → PUBSUB_VERIFICATION_TOKEN
```

Llena el resto con las credenciales de los pasos anteriores.

## 5. Correr en local

```bash
npm install
npm run dev
# abre http://localhost:3000
```

Flujo:
1. Click **Conectar Gmail** → consientes en Google → vuelves al dashboard.
2. Click **Sincronizar** → trae todos los UNREAD de tu inbox y los clasifica.
3. Click una tarjeta → se abre el detalle (estado pasa a `reviewing`, **NO se quita UNREAD**).
4. Opcional: **Responder recibido** envía un acuse a la misma thread (**NO quita UNREAD**).
5. Cuando termines de trabajarlo → **Confirmar trabajado** → DB pasa a `worked`, y **solo entonces** se llama `removeLabelIds:['UNREAD']`.

## 6. Deploy a Vercel

```bash
npm install -g vercel
vercel link
vercel env add GOOGLE_CLIENT_ID
# ... añade todas las variables del .env.example
vercel --prod
```

Después del primer deploy:
- Actualiza `GOOGLE_REDIRECT_URI` en Google Cloud + en Vercel a `https://TU-DOMINIO.vercel.app/api/gmail/callback`.
- Actualiza `NEXT_PUBLIC_APP_URL` a `https://TU-DOMINIO.vercel.app`.
- Actualiza el endpoint del Pub/Sub subscription a `https://TU-DOMINIO.vercel.app/api/gmail/webhook?token=...`.

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/gmail/connect` | Inicia OAuth (genera state cookie). |
| GET | `/api/gmail/callback` | Intercambia code, guarda tokens encriptados, activa watch. |
| POST | `/api/gmail/sync` | Lista `in:inbox is:unread`, ingesta, clasifica, resume. |
| POST | `/api/gmail/confirm-worked` | **Único** path que llama `removeLabelIds:['UNREAD']`. |
| POST | `/api/gmail/webhook` | Push de Pub/Sub: procesa `historyId` con `users.history.list`. |
| POST | `/api/gmail/refresh` | Fuerza refresh del access_token. |
| GET | `/api/messages` | Lista UNREAD/reviewing del usuario. |
| GET | `/api/messages/:id` | Detalle (cambia a `reviewing` si era `new`). |
| POST | `/api/messages/:id/ack` | Envía acuse en thread (no toca UNREAD). |
| GET / PATCH | `/api/me` | Sesión + cambiar `ack_mode`. |

## Auto-acuse: 3 modos

`users.ack_mode`:
- **off** — nunca envía acuse automático.
- **suggest** — la UI te muestra el botón pero no envía solo. (default)
- **auto** — el sync envía acuse automático **excepto**:
  - categoría `publicidad`
  - remitente con `no-reply`, `noreply`, `do-not-reply`, `donotreply`, `mailer-daemon` en el From

## Reglas duras (tabla `rules`)

Pre-clasificación por dominio / sender / keyword. Ejemplo:

```sql
insert into public.rules (user_id, match_type, match_value, category, auto_ack, priority)
values
  (NULL, 'domain', 'mail.alibaba.com', 'proveedor', false, 'normal'),
  (NULL, 'keyword', 'invoice', 'finanzas', false, 'high'),
  (NULL, 'sender', 'no-reply@', 'publicidad', false, 'low');
```

Si una regla matchea, no se llama al LLM. Si no, heurísticas + LLM (si `OPENAI_API_KEY` está set).

## Refresh automático de tokens

`lib/gmail.ts → gmailClientForUser` adjunta un listener `oauth.on("tokens", ...)` que persiste cualquier `access_token`/`refresh_token`/`expiry_date` nuevo en `gmail_connections` cifrado con AES-256-GCM. Si el token está vencido, fuerza `refreshAccessToken()` antes de cualquier llamada.

## Auditoría

Cada cambio de estado y cada llamada sensible queda en `audit_log`:
- `gmail.connected`, `gmail.token.refreshed`, `gmail.watch.started`, `gmail.watch.failed`
- `sync.completed`, `sync.created`
- `status.reviewing`, `status.worked`
- `gmail.unread.removed`, `gmail.unread.remove_failed`
- `ack.sent`
- `webhook.processed`

## Renovación del watch

Gmail expira el watch cada ~7 días. Cron recomendado en Vercel:

```json
// vercel.json
{ "crons": [{ "path": "/api/gmail/refresh", "schedule": "0 6 * * *" }] }
```

(O añade un endpoint `/api/gmail/renew-watch` que llame `startWatch` para todas las connections — extensión natural.)
