# SETUP — DX Agenda

> **Producción ya desplegada:** https://dx-agenda.vercel.app
> **Repo:** https://github.com/raulvillanueva33/dx-agenda
> **Estado de variables y próximos pasos:** ver [PRODUCTION.md](./PRODUCTION.md)

Guía paso a paso para tener la app conectada a tu Gmail real, en local y en producción. Tiempo estimado: **20-30 min** la primera vez.

> Antes de empezar, ten a mano: tu Gmail (`raulvillanueva@gmail.com`), tarjeta opcional para Google Cloud (no se cobra en este uso), y una terminal en `dx-agenda/`.

---

## Checklist global

- [ ] **1.** Proyecto Google Cloud creado
- [ ] **2.** Gmail API + Pub/Sub API habilitadas
- [ ] **3.** OAuth Consent Screen configurado y tu Gmail añadido como Test User
- [ ] **4.** OAuth Client ID (Web) creado con redirect URIs
- [ ] **5.** Topic Pub/Sub `gmail-watch` creado
- [ ] **6.** Permiso `Pub/Sub Publisher` para `gmail-api-push@system.gserviceaccount.com`
- [ ] **7.** Subscription push apuntando a `/api/gmail/webhook`
- [ ] **8.** Proyecto Supabase creado y `schema.sql` ejecutado
- [ ] **9.** `.env.local` lleno con secretos generados
- [ ] **10.** `npm run dev` y conectaste tu Gmail
- [ ] **11.** Deploy a Vercel + redirect URI actualizado en Google + endpoint Pub/Sub actualizado

---

## 1) Crear proyecto en Google Cloud Console

1. Abre [console.cloud.google.com](https://console.cloud.google.com).
2. Click en el selector de proyecto (arriba a la izquierda) → **New Project**.
3. Nombre sugerido: `dx-agenda`. Organization: tu cuenta o sin organización. → **Create**.
4. Espera ~10s. Asegúrate de que el proyecto activo en el header sea `dx-agenda`.
5. Anota el **Project ID** (puede ser `dx-agenda-xxxxxx`). Lo necesitas para `PUBSUB_TOPIC`.

---

## 2) Habilitar APIs necesarias

En el menú lateral → **APIs & Services → Library**.

Busca y habilita una por una (botón **Enable**):

- [ ] **Gmail API**
- [ ] **Cloud Pub/Sub API**

O por CLI si tienes `gcloud`:

```bash
gcloud config set project TU_PROJECT_ID
gcloud services enable gmail.googleapis.com pubsub.googleapis.com
```

---

## 3) Configurar OAuth Consent Screen

**APIs & Services → OAuth consent screen**.

1. **User Type**: External → **Create**.
2. **App information**:
   - App name: `DX Agenda`
   - User support email: `raulvillanueva@gmail.com`
   - App logo: opcional
3. **Developer contact information**: `raulvillanueva@gmail.com` → **Save and Continue**.
4. **Scopes** → **Add or Remove Scopes** y añade exactamente estos cinco:
   - `openid`
   - `https://www.googleapis.com/auth/userinfo.email`
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/gmail.modify`
   - `https://www.googleapis.com/auth/gmail.send`
   → **Update** → **Save and Continue**.
5. **Test users** → **Add Users** → añade tu Gmail (`raulvillanueva@gmail.com`). → **Save and Continue**.
6. **Summary** → **Back to Dashboard**.

> Mientras la app esté en modo **Testing**, solo los Test Users pueden conectarse. Para uso solo tuyo no necesitas verificación de Google.

---

## 4) Crear OAuth Client ID (Web)

**APIs & Services → Credentials → Create Credentials → OAuth client ID**.

- **Application type**: Web application
- **Name**: `DX Agenda Web`
- **Authorized JavaScript origins**:
  - `http://localhost:3000`
  - `https://dx-agenda.vercel.app` *(producción actual)* *(o el dominio que use Vercel)*
- **Authorized redirect URIs**:
  - `http://localhost:3000/api/gmail/callback`
  - `https://dx-agenda.vercel.app/api/gmail/callback` *(producción actual)*
- **Create**.

Se abre un modal con:
- **Client ID** → copia → será `GOOGLE_CLIENT_ID`
- **Client secret** → copia → será `GOOGLE_CLIENT_SECRET`

> Si después cambias el dominio de Vercel, vuelve aquí y edita las URIs.

---

## 5) Crear topic Pub/Sub `gmail-watch`

**Menú lateral → Pub/Sub → Topics → Create topic**.

- **Topic ID**: `gmail-watch`
- Deja **Add a default subscription** desmarcado (vamos a crear la suscripción manualmente).
- **Create**.

Anota el nombre completo:
```
projects/TU_PROJECT_ID/topics/gmail-watch
```
Eso va en `PUBSUB_TOPIC`.

---

## 6) Permiso para que Gmail publique en el topic

Sin este paso, Gmail no puede mandarte notificaciones y `users.watch` falla con `PERMISSION_DENIED`.

1. Abre el topic `gmail-watch` que acabas de crear.
2. Tab lateral derecho **Permissions** (si no lo ves: botón **Show Info Panel** arriba a la derecha).
3. **Add Principal**.
   - **New principals**: `gmail-api-push@system.gserviceaccount.com`
   - **Role**: `Pub/Sub Publisher`
   - **Save**.

Verificación CLI:
```bash
gcloud pubsub topics get-iam-policy gmail-watch
# debe listar: serviceAccount:gmail-api-push@system.gserviceaccount.com con role roles/pubsub.publisher
```

---

## 7) Crear subscription push hacia tu webhook

**Pub/Sub → Subscriptions → Create subscription**.

- **Subscription ID**: `gmail-watch-push`
- **Select a Cloud Pub/Sub topic**: `projects/TU_PROJECT_ID/topics/gmail-watch`
- **Delivery type**: **Push**
- **Endpoint URL**:
  - En producción: `https://dx-agenda.vercel.app/api/gmail/webhook?token=EL_VALOR_DE_PUBSUB_VERIFICATION_TOKEN`
  - El query `?token=` valida que la request viene de Pub/Sub.
- **Enable authentication**: opcional pero recomendado en prod (service account + audience). Para empezar puedes saltarlo.
- **Acknowledgement deadline**: 60 seconds
- **Message retention duration**: 1 day
- **Create**.

> En desarrollo local, **salta este paso**. Puedes refrescar manualmente con el botón "Sincronizar" del dashboard. Una vez que despliegues a Vercel, vuelve aquí y crea la subscription.

---

## 8) Crear proyecto Supabase y correr el schema

1. Entra a [supabase.com](https://supabase.com) → **New project**.
   - Name: `dx-agenda`
   - Database password: genera una fuerte y guárdala en tu password manager.
   - Region: la más cercana a Puerto Rico (`us-east-1` o similar).
   - Plan: Free.
2. Espera 1-2 min a que provisione.
3. Sidebar → **SQL Editor** → **New query**.
4. Abre el archivo [`schema.sql`](./schema.sql) de este repo, copia TODO su contenido, pégalo en el editor → **Run**.
5. Verifica en **Table Editor** que existen: `users`, `gmail_connections`, `messages`, `audit_log`, `rules`.
6. Sidebar → **Project Settings → API**:
   - Copia **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - Copia **anon public** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Copia **service_role secret** → `SUPABASE_SERVICE_ROLE` *(no expongas esto en cliente)*

---

## 9) Llenar `.env.local`

```bash
cd dx-agenda
cp .env.example .env.local
```

Generar secretos (Mac/Linux):
```bash
openssl rand -hex 32   # → NEXTAUTH_SECRET
openssl rand -hex 32   # → TOKEN_ENC_KEY  (debe ser exactamente 64 hex chars)
openssl rand -hex 16   # → PUBSUB_VERIFICATION_TOKEN
```

Llenar `.env.local`:

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXTAUTH_SECRET=<openssl rand -hex 32>

GOOGLE_CLIENT_ID=<paso 4>
GOOGLE_CLIENT_SECRET=<paso 4>
GOOGLE_REDIRECT_URI=http://localhost:3000/api/gmail/callback

PUBSUB_TOPIC=projects/TU_PROJECT_ID/topics/gmail-watch
PUBSUB_VERIFICATION_TOKEN=<openssl rand -hex 16>

NEXT_PUBLIC_SUPABASE_URL=<paso 8>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<paso 8>
SUPABASE_SERVICE_ROLE=<paso 8>

OPENAI_API_KEY=sk-...        # opcional; si lo omites, la clasificación cae a heurísticas y el resumen al snippet
OPENAI_MODEL=gpt-4o-mini

TOKEN_ENC_KEY=<openssl rand -hex 32>   # exactamente 64 hex chars
```

> `TOKEN_ENC_KEY` cifra los `access_token`/`refresh_token` en `gmail_connections`. **Si la pierdes, las conexiones existentes dejan de funcionar** — desconecta y reconecta tu Gmail después de regenerarla.

---

## 10) Correr en local y conectar tu Gmail

```bash
npm install
npm run dev
```

1. Abre [http://localhost:3000](http://localhost:3000).
2. Click **Conectar Gmail** → te redirige a Google → consientes los scopes → vuelves al dashboard.
3. Click **Sincronizar** → trae todos los UNREAD del inbox y los clasifica.
4. Click una tarjeta → se abre el detalle (`status` pasa a `reviewing` en DB; **NO** se quita UNREAD).
5. Opcional **Responder recibido** → envía acuse en el mismo thread (**NO** quita UNREAD).
6. Cuando termines de trabajarlo → **Confirmar trabajado** → DB pasa a `worked`, **y solo entonces** se llama `removeLabelIds:['UNREAD']` en Gmail.

Verificación de la regla crítica:
```bash
npm run audit:rule
# OK: removeLabelIds only used in confirm-worked route
```

---

## 11) Deploy a Vercel

```bash
npm install -g vercel
cd dx-agenda
vercel login
vercel link        # selecciona / crea project "dx-agenda"
```

Importa cada variable del `.env.local` (Vercel Dashboard → Settings → Environment Variables, o por CLI):

```bash
for v in NEXT_PUBLIC_APP_URL NEXTAUTH_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET \
  GOOGLE_REDIRECT_URI PUBSUB_TOPIC PUBSUB_VERIFICATION_TOKEN \
  NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE \
  OPENAI_API_KEY OPENAI_MODEL TOKEN_ENC_KEY; do
  vercel env add "$v" production
done
```

Deploy:
```bash
vercel --prod
```

**Después del primer deploy** anota el dominio (ej. `dx-agenda.vercel.app`) y actualiza:

1. **Vercel env vars**:
   - `NEXT_PUBLIC_APP_URL` → `https://dx-agenda.vercel.app`
   - `GOOGLE_REDIRECT_URI` → `https://dx-agenda.vercel.app/api/gmail/callback`
   - Re-deploy: `vercel --prod`
2. **Google Cloud Credentials** → tu OAuth Client → añade en redirect URIs:
   - `https://dx-agenda.vercel.app/api/gmail/callback` *(producción actual)*
3. **Pub/Sub subscription** `gmail-watch-push` → Edit → Push endpoint:
   - `https://dx-agenda.vercel.app/api/gmail/webhook?token=EL_PUBSUB_VERIFICATION_TOKEN`

---

## 12) Renovación del Gmail watch

Gmail expira cada `users.watch` después de **~7 días**. Hay dos opciones:

**A — Cron de Vercel** (recomendado). Crea `vercel.json`:
```json
{ "crons": [{ "path": "/api/gmail/refresh", "schedule": "0 6 * * *" }] }
```
Y añade un endpoint `/api/gmail/renew-watch` que llame `startWatch(userId)` para todas las connections (extensión natural — pídelo y lo agrego).

**B — Manual**: cada lunes, login en la app y pulsa "Sincronizar"; eso ya refresca tokens y al ingerir history vuelve a estar al día. El watch se renueva la próxima vez que llames manualmente al endpoint que lo dispara.

---

## Troubleshooting

| Síntoma | Causa probable | Fix |
|---|---|---|
| `invalid_state` en callback | Cookie de state expiró (10 min) o se borró | Empieza el flow de nuevo desde la landing |
| `missing_tokens` en callback | Google no devolvió `refresh_token` | Revoca acceso en [myaccount.google.com/permissions](https://myaccount.google.com/permissions) y vuelve a conectar (force `prompt=consent`) |
| `PERMISSION_DENIED` al iniciar watch | Falta paso 6 (rol Publisher al SA `gmail-api-push@system.gserviceaccount.com`) | Añade el principal y vuelve a sincronizar |
| Webhook devuelve 403 | Query `?token=` no coincide con `PUBSUB_VERIFICATION_TOKEN` | Edita la subscription o el env var para que coincidan |
| `TOKEN_ENC_KEY missing or invalid` | Var no es 64 hex chars | `openssl rand -hex 32` y reemplaza |
| Sync no trae nada | No tienes UNREAD en INBOX, o el query no aplica | Marca un correo como no leído en Gmail y reintenta |
| Auto-ack se mandó a un newsletter | Categoría mal clasificada como no-publicidad | Crea una `rule` con `match_type='domain'` o `keyword` apuntando a `publicidad` y `auto_ack=false` |

---

## Variables de entorno — referencia rápida

| Var | Origen | Notas |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Tú decides | `http://localhost:3000` o el dominio de Vercel |
| `NEXTAUTH_SECRET` | `openssl rand -hex 32` | Cualquier secreto largo |
| `GOOGLE_CLIENT_ID` | Paso 4 | |
| `GOOGLE_CLIENT_SECRET` | Paso 4 | |
| `GOOGLE_REDIRECT_URI` | Tú | Debe coincidir con la URI registrada en Google |
| `PUBSUB_TOPIC` | Paso 5 | Formato `projects/<PID>/topics/gmail-watch` |
| `PUBSUB_VERIFICATION_TOKEN` | `openssl rand -hex 16` | Validación del webhook |
| `NEXT_PUBLIC_SUPABASE_URL` | Paso 8 | Public, va al cliente |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Paso 8 | Public |
| `SUPABASE_SERVICE_ROLE` | Paso 8 | **Solo server-side** |
| `OPENAI_API_KEY` | platform.openai.com | Opcional |
| `OPENAI_MODEL` | Default `gpt-4o-mini` | Cualquier modelo de chat-completions |
| `TOKEN_ENC_KEY` | `openssl rand -hex 32` | **64 hex chars exactos**; AES-256-GCM |

---

✓ Cuando todos los checks de arriba estén marcados, el flujo end-to-end debe funcionar sin tocar nada del código.
