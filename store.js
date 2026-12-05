// Storage layer. Uses Supabase when its URL + service key are set,
// otherwise a local JSON file (great for local dev / demos on one laptop).
// Every method is async so both backends share one interface.
const fs = require("node:fs");
const path = require("node:path");

const PUBLIC_FIELDS = ({ username, line, score, tier }) => ({ username, line, score, tier });

// ---------------- File store ----------------
function createFileStore(dataDir) {
  const file = path.join(dataDir, "db.json");
  let db;
  try {
    db = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    db = {};
  }
  if (!Array.isArray(db.ratings)) db.ratings = [];
  const save = () => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file + ".tmp", JSON.stringify({ ratings: db.ratings }));
    fs.renameSync(file + ".tmp", file);
  };

  return {
    kind: "file",
    async addRating({ username, line, score, tier, verdict }) {
      db.ratings.push({ username, line, score, tier, verdict, ts: Date.now() });
      save();
    },
    async leaderboards() {
      const best = new Map();
      for (const r of db.ratings) {
        const key = r.username.toLowerCase();
        const cur = best.get(key);
        if (!cur || r.score > cur.score) best.set(key, r);
      }
      return {
        top: [...best.values()].sort((a, b) => b.score - a.score).slice(0, 10).map(PUBLIC_FIELDS),
        shame: [...db.ratings].sort((a, b) => a.score - b.score).slice(0, 10).map(PUBLIC_FIELDS),
        latest: db.ratings.slice(-10).reverse().map(PUBLIC_FIELDS),
      };
    },
  };
}

// ---------------- Supabase store (PostgREST over fetch, no SDK needed) ----------------
function createSupabaseStore(url, serviceKey, fetchImpl = fetch) {
  const base = url.replace(/\/+$/, "") + "/rest/v1";
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  async function rest(method, pathAndQuery, body, extraHeaders = {}) {
    const res = await fetchImpl(base + pathAndQuery, {
      method,
      headers: { ...headers, ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text.slice(0, 200) };
    }
    if (!res.ok) {
      const err = new Error(`Supabase ${method} ${pathAndQuery.split("?")[0]} failed: ${(data && data.message) || res.status}`);
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }
  const cols = "select=username,line,score,tier";

  return {
    kind: "supabase",
    async addRating({ username, line, score, tier, verdict }) {
      await rest("POST", "/ratings", { username, line, score, tier, verdict }, { Prefer: "return=minimal" });
    },
    async leaderboards() {
      const [top, shame, latest] = await Promise.all([
        rest("GET", `/top_rizzlers?${cols}&order=score.desc&limit=10`),
        rest("GET", `/ratings?${cols}&order=score.asc,created_at.asc&limit=10`),
        rest("GET", `/ratings?${cols}&order=created_at.desc&limit=10`),
      ]);
      return { top, shame, latest };
    },
  };
}

function createStore(env = process.env, defaultDataDir) {
  // Names set by hand, or automatically by the Supabase <-> Vercel integration.
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
  if (url && key) return createSupabaseStore(url, key);
  if (env.VERCEL) {
    throw new Error("Running on Vercel without SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY. See DEPLOY.md.");
  }
  return createFileStore(env.DATA_DIR || defaultDataDir);
}

module.exports = { createStore, createFileStore, createSupabaseStore };
