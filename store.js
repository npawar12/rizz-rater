// Storage layer. Uses Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set,
// otherwise a local JSON file (great for local dev / hackathon demos on one laptop).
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
    db = { users: {}, sessions: {}, ratings: [] };
  }
  const save = () => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file + ".tmp", JSON.stringify(db));
    fs.renameSync(file + ".tmp", file);
  };

  return {
    kind: "file",
    async getUser(key) {
      return db.users[key] ? { key, ...db.users[key] } : null;
    },
    async createUser({ key, display, salt, hash }) {
      if (db.users[key]) return false;
      db.users[key] = { display, salt, hash, created: Date.now() };
      save();
      return true;
    },
    async createSession(tokenHash, username, expiresAt) {
      db.sessions[tokenHash] = { username, exp: expiresAt };
      save();
    },
    async getSession(tokenHash) {
      const s = db.sessions[tokenHash];
      return s ? { username: s.username, expiresAt: s.exp } : null;
    },
    async deleteSession(tokenHash) {
      if (db.sessions[tokenHash]) {
        delete db.sessions[tokenHash];
        save();
      }
    },
    async addRating({ username, line, score, tier, verdict }) {
      db.ratings.push({ username, line, score, tier, verdict, ts: Date.now() });
      save();
    },
    async leaderboards(username) {
      const best = new Map();
      for (const r of db.ratings) {
        const cur = best.get(r.username);
        if (!cur || r.score > cur.score) best.set(r.username, r);
      }
      return {
        top: [...best.values()].sort((a, b) => b.score - a.score).slice(0, 10).map(PUBLIC_FIELDS),
        shame: [...db.ratings].sort((a, b) => a.score - b.score).slice(0, 10).map(PUBLIC_FIELDS),
        mine: username
          ? db.ratings.filter((r) => r.username === username).slice(-10).reverse().map(PUBLIC_FIELDS)
          : [],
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
  const q = encodeURIComponent;

  async function rest(method, pathAndQuery, body, extraHeaders = {}) {
    const res = await fetchImpl(base + pathAndQuery, {
      method,
      headers: { ...headers, ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = new Error(`Supabase ${method} ${pathAndQuery.split("?")[0]} failed: ${(data && data.message) || res.status}`);
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }
  const minimal = { Prefer: "return=minimal" };
  const cols = "select=username,line,score,tier";

  return {
    kind: "supabase",
    async getUser(key) {
      const rows = await rest("GET", `/users?key=eq.${q(key)}&select=key,display,salt,hash&limit=1`);
      return rows[0] || null;
    },
    async createUser({ key, display, salt, hash }) {
      try {
        await rest("POST", "/users", { key, display, salt, hash }, minimal);
        return true;
      } catch (err) {
        if (err.code === "23505" || err.status === 409) return false; // unique violation
        throw err;
      }
    },
    async createSession(tokenHash, username, expiresAt) {
      await rest("POST", "/sessions", { token_hash: tokenHash, username, expires_at: new Date(expiresAt).toISOString() }, minimal);
    },
    async getSession(tokenHash) {
      const rows = await rest("GET", `/sessions?token_hash=eq.${q(tokenHash)}&select=username,expires_at&limit=1`);
      return rows[0] ? { username: rows[0].username, expiresAt: Date.parse(rows[0].expires_at) } : null;
    },
    async deleteSession(tokenHash) {
      await rest("DELETE", `/sessions?token_hash=eq.${q(tokenHash)}`, undefined, minimal);
    },
    async addRating({ username, line, score, tier, verdict }) {
      await rest("POST", "/ratings", { username, line, score, tier, verdict }, minimal);
    },
    async leaderboards(username) {
      const [top, shame, mine] = await Promise.all([
        rest("GET", `/top_rizzlers?${cols}&order=score.desc&limit=10`),
        rest("GET", `/ratings?${cols}&order=score.asc,created_at.asc&limit=10`),
        username
          ? rest("GET", `/ratings?${cols}&username=eq.${q(username)}&order=created_at.desc&limit=10`)
          : Promise.resolve([]),
      ]);
      return { top, shame, mine };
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
