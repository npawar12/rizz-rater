// Rizz Rater — zero-dependency Node server (rating + shared leaderboards, no login).
// Runs locally with `node server.js`, or on Vercel via api/index.js.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { rateLine } = require("./rizz");
const { createStore } = require("./store");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const RATE_COOLDOWN_MS = 1500;
const MAX_BODY = 4096;
// Display names: 1-20 chars of letters, numbers, spaces, _ . ' - (any language)
const NAME_RE = /^[\p{L}\p{N}_ .'-]{1,20}$/u;

let store; // created lazily so a config error becomes a clean API error, not a crash
function getStore() {
  if (!store) store = createStore(process.env, path.join(__dirname, "data"));
  return store;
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
function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "local").split(",")[0].trim();
}

// ---------- routes ----------
const lastRate = new Map();

async function handleApi(req, res) {
  const route = `${req.method} ${req.url.split("?")[0]}`;

  if (route === "GET /api/leaderboard") {
    return send(res, 200, await getStore().leaderboards());
  }

  if (route === "POST /api/rate") {
    const { name, line } = await readJson(req);
    const cleanName = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
    const cleanLine = typeof line === "string" ? line.trim() : "";
    if (!NAME_RE.test(cleanName))
      return send(res, 400, { error: "Name: 1-20 letters, numbers, spaces or _ . ' -" });
    if (!cleanLine) return send(res, 400, { error: "Type a line first" });
    if (cleanLine.length > 200) return send(res, 400, { error: "Max 200 characters" });

    const ip = clientIp(req);
    const now = Date.now();
    if (now - (lastRate.get(ip) || 0) < RATE_COOLDOWN_MS) return send(res, 429, { error: "Slow down, Casanova" });
    lastRate.set(ip, now);
    if (lastRate.size > 5000) lastRate.clear(); // keep memory bounded

    const result = rateLine(cleanLine);
    await getStore().addRating({ username: cleanName, line: cleanLine, ...result });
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
