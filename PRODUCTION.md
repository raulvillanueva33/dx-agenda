# Estado de producción — DX Agenda

| Recurso | Valor |
|---|---|
| Producción (alias estable) | https://dx-agenda.vercel.app |
| Repo | https://github.com/raulvillanueva33/dx-agenda |
| Vercel project | `raulvillanueva33s-projects/dx-agenda` |
| Cron | `0 6 * * *` (UTC) → `/api/cron/sync-all` (Hobby tier permite 1×/día; sube a Pro para `*/2 * * * *`) |
| Build | OK — Next.js 14.2.15, 12 routes |
| HTTP `/` | 200 |

---

## Variables de entorno en Vercel

Ya están **todas** creadas en `production`, `preview` y `development`. Las siguientes 3 categorías:

### ✅ Listas (no toques, son secretos generados)

| Variable | Estado |
|---|---|
| `NEXTAUTH_SECRET` | `2aa7e2a2…66e3` (64 hex) |
| `TOKEN_ENC_KEY` | `c3ec845d…5a58` (64 hex, AES-256-GCM) |
| `PUBSUB_VERIFICATION_TOKEN` | `b245b166…7f73` (32 hex) |
| `CRON_SECRET` | `d183bdbb…c4e3` (64 hex) |
| `OPENAI_MODEL` | `gpt-4o-mini` |
| `NEXT_PUBLIC_APP_URL` | `https://dx-agenda.vercel.app` |
| `GOOGLE_REDIRECT_URI` | `https://dx-agenda.vercel.app/api/gmail/callback` |

### ⚠️ PENDING — reemplaza con tus valores reales

Estas variables están con placeholder y la app **no funcionará end-to-end** hasta que las llenes:

| Variable | De dónde sacarla | Valor actual (placeholder) |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Google Cloud → Credentials → OAuth Client | `PENDING_GOOGLE_CLIENT_ID` |
| `GOOGLE_CLIENT_SECRET` | Google Cloud → Credentials → OAuth Client | `PENDING_GOOGLE_CLIENT_SECRET` |
| `PUBSUB_TOPIC` | `projects/<TU_PROJECT_ID>/topics/gmail-watch` | `PENDING_PUBSUB_TOPIC` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | `https://pending.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API | `PENDING_NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `SUPABASE_SERVICE_ROLE` | Supabase → Project Settings → API | `PENDING_SUPABASE_SERVICE_ROLE` |
| `OPENAI_API_KEY` | platform.openai.com (opcional, pero recomendado) | `PENDING_OPENAI_API_KEY` |

### Cómo reemplazarlas

**Opción A — Vercel Dashboard (más fácil):**
1. https://vercel.com/raulvillanueva33s-projects/dx-agenda/settings/environment-variables
2. Click el `…` de cada `PENDING_…` → **Edit** → pega el valor real → marca production+preview+development → **Save**.
3. Cuando termines, **Redeploy**: Deployments → último deploy → `…` → **Redeploy**.

**Opción B — CLI:**
```bash
cd dx-agenda
for v in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET PUBSUB_TOPIC \
         NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY \
         SUPABASE_SERVICE_ROLE OPENAI_API_KEY; do
  for env in production preview development; do
    npx vercel env rm "$v" "$env" --yes 2>/dev/null
    printf "EL_VALOR_REAL" | npx vercel env add "$v" "$env"
  done
done
npx vercel --prod
```

---

## Próximos 3 pasos para conectar tu Gmail real

### Paso 1 — Crear credenciales en Google Cloud (10 min)

Sigue [`SETUP.md`](./SETUP.md) secciones 1-7. Asegúrate de incluir como **Authorized redirect URI** exactamente:
```
https://dx-agenda.vercel.app/api/gmail/callback
http://localhost:3000/api/gmail/callback
```

Y como **Authorized JavaScript origin**:
```
https://dx-agenda.vercel.app
http://localhost:3000
```

Pega `Client ID`, `Client Secret`, y el nombre completo del topic Pub/Sub en las 3 variables PENDING correspondientes.

### Paso 2 — Crear proyecto Supabase y correr `schema.sql` (5 min)

Sigue [`SETUP.md`](./SETUP.md) sección 8. Pega `Project URL`, `anon key` y `service_role` en las 3 variables PENDING correspondientes.

### Paso 3 — Redeploy y conectar Gmail (2 min)

```bash
cd dx-agenda
npx vercel --prod
```

Abre https://dx-agenda.vercel.app → **Conectar Gmail** → autoriza → **Sincronizar**.

Vuelve a la consola de Pub/Sub y crea la **subscription push** apuntando a:
```
https://dx-agenda.vercel.app/api/gmail/webhook?token=b245b166d8353d03c75fa8a2c8c17f73
```

---

## Verificación end-to-end

```bash
# 1) regla crítica
cd dx-agenda && npm run audit:rule
# → OK: removeLabelIds only used in confirm-worked route

# 2) producción responde
curl -sS -o /dev/null -w "HTTP %{http_code}\n" https://dx-agenda.vercel.app
# → HTTP 200

# 3) cron protegido
curl -sS -w "\nHTTP %{http_code}\n" https://dx-agenda.vercel.app/api/cron/sync-all
# → {"ok":false,"error":"unauthorized"}  HTTP 401   (correcto: requiere CRON_SECRET)
```

---

## Cron Jobs

Vercel Cron está configurado en [`vercel.json`](./vercel.json):

```json
{ "crons": [{ "path": "/api/cron/sync-all", "schedule": "0 6 * * *" }] }
```

- **Frecuencia actual:** diaria a las 6am UTC (= 2am AST). Hobby tier de Vercel **no permite** más de 1 ejecución/día.
- **Para frecuencia más alta** (tipo cada 2 min como pediste), upgrade a Vercel Pro y cambia el schedule a `*/2 * * * *`. Después de upgrade:
  ```bash
  sed -i '' 's|"0 6 \* \* \*"|"*/2 * * * *"|' vercel.json
  git commit -am "feat: cron every 2min (Pro tier)" && npx vercel --prod
  ```
- Mientras tanto, el botón **Sincronizar** del dashboard hace el mismo trabajo on-demand.
- El webhook de Pub/Sub (en tiempo real) también ingresa correos sin depender del cron.

El endpoint del cron requiere `Authorization: Bearer $CRON_SECRET`. Vercel Cron añade ese header automáticamente; cualquier llamada externa sin el header recibe 401.
