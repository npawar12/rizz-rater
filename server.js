// Rizz Rater — zero-dependency Node server (auth + leaderboards + rating).
// Runs locally with `node server.js`, or on Vercel via api/index.js.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { rateLine } = require("./rizz");
const { createStore } = require("./store");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RATE_COOLDOWN_MS = 1500;
const MAX_BODY = 4096;
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

let store; // created lazily so a config error becomes a clean API error, not a crash
function getStore() {
  if (!store) store = createStore(process.env, path.join(__dirname, "data"));
  return store;
}

// ---------- auth helpers ----------
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString("hex") };
}
function verifyPassword(password, user) {
  const { hash } = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.hash, "hex"));
}
// Only a hash of the session token is stored, so a leaked DB can't be used to hijack sessions.
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
async function currentUser(req) {
  const token = parseCookies(req).sid;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const s = await getStore().getSession(hashToken(token));
  if (!s) return null;
  if (s.expiresAt < Date.now()) {
    await getStore().deleteSession(hashToken(token));
    return null;
  }
  return s.username;
}
function sessionCookie(req, token, maxAgeSec) {
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secure}`;
}

// ---------- http helpers ----------
function send(res, status, obj, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(obj));
}
function readJson(req) {
  // Vercel pre-parses JSON bodies onto req.body; plain Node gives us a stream.
  if (req.body !== undefined) {
    if (typeof req.body === "object" && req.body !== null) return Promise.resolve(req.body);
    try {
      return Promise.resolve(req.body ? JSON.parse(req.body) : {});
    } catch {
      return Promise.reject(new Error("Invalid JSON"));
    }
  }
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        reject(new Error("Body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
function serveStatic(req, res) {
  const urlPath = req.url.split("?")[0];
  const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, { error: "Forbidden" });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: "Not found" });
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}

// ---------- routes ----------
const lastRate = new Map();

async function handleApi(req, res) {
  const route = `${req.method} ${req.url.split("?")[0]}`;
  const db = getStore();

  if (route === "POST /api/signup" || route === "POST /api/login") {
    const { username, password } = await readJson(req);
    if (typeof username !== "string" || typeof password !== "string")
      return send(res, 400, { error: "Username and password required" });
    const key = username.toLowerCase();
    let display;

    if (route === "POST /api/signup") {
      if (!USERNAME_RE.test(username))
        return send(res, 400, { error: "Username: 3-20 letters, numbers or _" });
      if (password.length < 6 || password.length > 100)
        return send(res, 400, { error: "Password must be 6-100 characters" });
      if (!(await db.createUser({ key, display: username, ...hashPassword(password) })))
        return send(res, 409, { error: "Username taken" });
      display = username;
    } else {
      const user = USERNAME_RE.test(username) ? await db.getUser(key) : null;
      if (!user || password.length > 100 || !verifyPassword(password, user))
        return send(res, 401, { error: "Wrong username or password" });
      display = user.display;
    }
    const token = crypto.randomBytes(32).toString("hex");
    await db.createSession(hashToken(token), display, Date.now() + SESSION_TTL_MS);
    return send(res, 200, { username: display }, {
      "Set-Cookie": sessionCookie(req, token, SESSION_TTL_MS / 1000),
    });
  }

  if (route === "POST /api/logout") {
    const token = parseCookies(req).sid;
    if (token && /^[a-f0-9]{64}$/.test(token)) await db.deleteSession(hashToken(token));
    return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, "", 0) });
  }

  if (route === "GET /api/me") {
    return send(res, 200, { username: await currentUser(req) });
  }

  if (route === "GET /api/leaderboard") {
    return send(res, 200, await db.leaderboards(await currentUser(req)));
  }

  if (route === "POST /api/rate") {
    const username = await currentUser(req);
    if (!username) return send(res, 401, { error: "Log in to rate your rizz" });
    const now = Date.now();
    if (now - (lastRate.get(username) || 0) < RATE_COOLDOWN_MS)
      return send(res, 429, { error: "Slow down, Casanova" });
    const { line } = await readJson(req);
    if (typeof line !== "string" || !line.trim()) return send(res, 400, { error: "Type a line first" });
    if (line.length > 200) return send(res, 400, { error: "Max 200 characters" });
    lastRate.set(username, now);

    const result = rateLine(line.trim());
    await db.addRating({ username, line: line.trim(), ...result });
    return send(res, 200, result);
  }

  return send(res, 404, { error: "Not found" });
}

async function handle(req, res) {
  try {
    if (req.url.startsWith("/api/")) return await handleApi(req, res);
    if (req.method === "GET") return serveStatic(req, res);
    send(res, 405, { error: "Method not allowed" });
  } catch (err) {
    const clientError = /^(Invalid JSON|Body too large)$/.test(err.message);
    if (!clientError) console.error(err);
    if (!res.headersSent) send(res, clientError ? 400 : 500, { error: clientError ? err.message : "Server error" });
  }
}

const server = http.createServer(handle);
if (require.main === module) {
  server.listen(PORT, () =>
    console.log(`Rizz Rater running at http://localhost:${PORT} (storage: ${getStore().kind})`)
  );
}
module.exports = { server, handle };
