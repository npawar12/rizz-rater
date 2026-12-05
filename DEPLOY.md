# Deploying Rizz Rater: GitHub → Vercel + Supabase

Total time: about 5–10 minutes. The code is in the **private** repo `https://github.com/npawar12/rizz-rater`.
Every `git push` to `main` redeploys automatically once Vercel is connected.

---

## Fast path (Vercel and Supabase already linked to GitHub)

### 1. Import the repo into Vercel
1. Go to <https://vercel.com/new> → find **rizz-rater** → **Import**.
   (If it isn't listed: *Adjust GitHub App Permissions* → grant access to `rizz-rater`.)
2. Framework preset: **Other**. Leave Build Command empty. `vercel.json` already sets the output directory to `public`.
3. Click **Deploy**. The first deploy loads the page, but the API returns `Server error` until step 2 is done. That's expected.

### 2. Connect Supabase to the Vercel project (sets the keys for you)
1. In the Vercel project → **Storage** tab (or **Integrations**) → **Supabase** → **Connect / Create**.
   Pick an existing Supabase project or create a new one, and connect it to the **rizz-rater** Vercel project for all environments.
2. This automatically adds `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) to Vercel.
   The app reads any of those names, so no copy-pasting secrets.
   Check: Vercel project → **Settings → Environment Variables**.

### 3. Create the tables
Pick **one** of these:

- **Supabase GitHub integration (automatic):** Supabase dashboard → your project → **Project Settings → Integrations → GitHub** → connect `npawar12/rizz-rater`, Supabase directory `supabase`, production branch `main`, and turn on **Deploy to production**. It applies `supabase/migrations/20261204000000_init.sql` on the next push to `main` (any commit triggers it).
- **Manual (30 seconds):** Supabase dashboard → **SQL Editor** → **New query** → paste the full contents of [`supabase/migrations/20261204000000_init.sql`](supabase/migrations/20261204000000_init.sql) → **Run**.
  Expect `Success. No rows returned`. Table Editor then shows `users`, `sessions`, `ratings`.

### 4. Redeploy and check
1. Vercel → **Deployments** → latest → **⋯ → Redeploy** (needed so the new env vars apply).
2. Open your `https://rizz-rater-xxxx.vercel.app` URL, sign up, and rate a line.
3. Supabase → **Table Editor → ratings**: your line should be there.
4. Open an incognito window, make a second account, and check both show on the leaderboard.

---

## Manual env vars (if you skip the integration)

Supabase → **Project Settings → API / API Keys**, then copy:
- **Project URL** → Vercel env var `SUPABASE_URL`
- **service_role** key (or a new **Secret key**) → Vercel env var `SUPABASE_SERVICE_ROLE_KEY`

> ⚠️ The service_role / secret key bypasses all database security. Only put it in Vercel env vars.
> Never commit it or use it in frontend code. The app only uses it server-side.

## CLI alternative

Type each of these as its own message in Claude Code (`!` runs it here), or run it in a terminal:

```bash
npx vercel login
npx vercel link
npx vercel --prod
```

## Run against Supabase locally (optional)

```powershell
$env:SUPABASE_URL="https://abcdefgh.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="..."; node server.js
```

The startup log should say `storage: supabase`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Every API call returns `Server error` | Env vars missing in Vercel, or you didn't redeploy after adding them. See Vercel → Deployments → Functions logs. |
| Log says `relation "public.users" does not exist` | Tables not created. Do step 3. |
| Log says `Invalid API key` | That's the anon/publishable key. Use the service_role / secret key. |
| Top Rizzlers empty but ratings exist | The `top_rizzlers` view is missing. Re-run the migration SQL (safe to re-run). |

Notes: the "slow down" rate limit is in-memory per instance (best-effort on Vercel). Expired sessions are rejected. Clean them up with
`delete from sessions where expires_at < now();`
