# Rizz Rater

Drop your best pickup line, get a (very scientific) rizz score from 0–100, and fight for a spot on the shared leaderboards.

- **No login**: type your name + a line and go (name is remembered on your device)
- **Rizz engine**: deterministic scoring (the same line can't be re-rolled), tier, verdict, and a score breakdown
- **Leaderboards**: Top Rizzlers (each name's best line), Hall of Shame (worst lines), Latest (live feed)
- **Animated gauge + confetti** for 80+
- **Zero dependencies**: plain Node.js, no `npm install` needed

## Run locally

```bash
node server.js          # http://localhost:3000
npm test                # 11 tests: rizz engine + full API on both storage backends
```

Locally, data is saved to `data/db.json` (git-ignored). Set `PORT` to change the port.

## Storage

| Env vars set | Storage used |
|---|---|
| none | local JSON file (`data/db.json`) |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (or the Vercel-integration names) | Supabase Postgres |

## Deploy (GitHub → Supabase → Vercel)

See **[DEPLOY.md](DEPLOY.md)**.

## Project layout

```
server.js            HTTP server + API routes (also exported as a handler for Vercel)
rizz.js              scoring engine
store.js             storage: file store + Supabase store (REST over fetch)
api/index.js         Vercel serverless entry
vercel.json          Vercel config (static from public/, /api/* -> function)
supabase/migrations/ tables + RLS for Supabase
public/              frontend (index.html, style.css, client.js)
test/                node:test suites
```
