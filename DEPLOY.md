# Deploying Rizz Rater: GitHub → Supabase → Vercel

Total time: about 10 minutes. You need free accounts on GitHub, Supabase, and Vercel.

---

## 1. GitHub

The code lives in a **private** repo: `https://github.com/npawar12/rizz-rater`.

To push future changes:

```bash
git add -A
git commit -m "Describe your change"
git push
```

If you deploy with Vercel's GitHub integration (step 3), every push to `main` redeploys automatically.

---

## 2. Supabase (database)

1. Go to <https://supabase.com/dashboard> → **New project**.
   - Name: `rizz-rater`. Pick a region close to you and set a database password (save it in your password manager).
   - Wait about 1 minute for it to finish provisioning.
2. Open **SQL Editor** → **New query**, paste the full contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   You should see `Success. No rows returned`. The **Table Editor** now shows `users`, `sessions`, and `ratings`.
3. Open **Project Settings** → **API** (called **API Keys** / **Data API** in newer dashboards) and copy two values:
   - **Project URL**, e.g. `https://abcdefgh.supabase.co` → this is `SUPABASE_URL`
   - **service_role** secret key (under *Legacy API keys*; on newer projects, create a **Secret key** instead) → this is `SUPABASE_SERVICE_ROLE_KEY`

> ⚠️ The service_role key bypasses all security. Only put it in Vercel environment variables.
> Never commit it, paste it into frontend code, or share it. The app only uses it on the server.

### Optional: try Supabase locally first

```bash
# macOS/Linux
SUPABASE_URL="https://abcdefgh.supabase.co" SUPABASE_SERVICE_ROLE_KEY="..." node server.js

# Windows PowerShell
$env:SUPABASE_URL="https://abcdefgh.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="..."; node server.js
```

The startup log should say `storage: supabase`.

---

## 3. Vercel (hosting)

### Option A: dashboard (easiest)

1. Go to <https://vercel.com/new> and **Import** the `rizz-rater` GitHub repo.
   (The first time, click *Adjust GitHub App Permissions* and grant access to the private repo.)
2. Framework preset: **Other**. Leave the build command empty. `vercel.json` already sets the output directory to `public`.
3. Expand **Environment Variables** and add:
   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | your Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | your service_role / secret key |
4. Click **Deploy**. You get a URL like `https://rizz-rater-xxxx.vercel.app`.

### Option B: CLI

```bash
npx vercel login
npx vercel link                                  # create/link the project
npx vercel env add SUPABASE_URL production
npx vercel env add SUPABASE_SERVICE_ROLE_KEY production
npx vercel --prod
```

---

## 4. Check it's live

1. Open your Vercel URL, sign up, and rate a line.
2. In Supabase **Table Editor** → `ratings`, your line should appear.
3. Open the site in a second browser or incognito, make another account, and check that both show on the leaderboard.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Every API call returns `Server error` | Env vars missing or misspelled in Vercel. Add them, then **Redeploy** (env changes need a redeploy). Check Vercel → Deployments → Functions logs. |
| Log says `relation "public.users" does not exist` | You didn't run `supabase/schema.sql`. Run it in the SQL Editor. |
| Log says `Invalid API key` | You pasted the anon/publishable key. Use the **service_role / secret** key. |
| Top Rizzlers is empty but ratings exist | The `top_rizzlers` view is missing. Re-run `schema.sql` (it's safe to re-run). |

### Notes

- The "slow down" rate limit is kept in memory per server instance. On Vercel it is best-effort, which is fine for a hackathon.
- Expired sessions stay in the `sessions` table but are rejected. To clean them up:
  `delete from sessions where expires_at < now();`
