// Runs the full API scenario against the Supabase store, using an in-memory fake of
// Supabase's REST API (PostgREST). The fake only understands the exact query shapes the
// app is supposed to send, so a malformed request fails loudly here instead of in production.
const assert = require("node:assert/strict");

const FAKE_URL = "https://fake-project.supabase.co";
const KEY = "test-service-role-key";
process.env.SUPABASE_URL = FAKE_URL;
process.env.SUPABASE_SERVICE_ROLE_KEY = KEY;
delete process.env.DATA_DIR;

const tables = { users: [], sessions: [], ratings: [] };
const PKS = { users: "key", sessions: "token_hash", ratings: "id" };
const ALLOWED = {
  users: ["key", "display", "salt", "hash"],
  sessions: ["token_hash", "username", "expires_at"],
  ratings: ["username", "line", "score", "tier", "verdict"],
};
let nextId = 1;

function topRizzlers() {
  const best = new Map();
  for (const r of tables.ratings) {
    const cur = best.get(r.username);
    if (!cur || r.score > cur.score) best.set(r.username, r);
  }
  return [...best.values()];
}

function fakePostgrest(url, init) {
  const u = new URL(url);
  assert.equal(init.headers.apikey, KEY, "apikey header");
  assert.equal(init.headers.Authorization, `Bearer ${KEY}`, "auth header");
  const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/);
  assert.ok(m, `bad path ${u.pathname}`);
  const table = m[1];
  const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });

  if (init.method === "POST") {
    assert.ok(tables[table], `insert into unknown table ${table}`);
    const row = JSON.parse(init.body);
    for (const k of Object.keys(row)) assert.ok(ALLOWED[table].includes(k), `unknown column ${table}.${k}`);
    const pk = PKS[table];
    if (pk !== "id" && tables[table].some((r) => r[pk] === row[pk]))
      return json(409, { code: "23505", message: "duplicate key value violates unique constraint" });
    tables[table].push({ ...row, id: nextId++, created_at: new Date(Date.now() + nextId).toISOString() });
    return json(201);
  }

  let rows = table === "top_rizzlers" ? topRizzlers() : tables[table];
  assert.ok(rows, `unknown table ${table}`);
  let select, order, limit;
  for (const [k, v] of u.searchParams) {
    if (k === "select") select = v.split(",");
    else if (k === "order") order = v.split(",").map((o) => o.split("."));
    else if (k === "limit") limit = Number(v);
    else {
      assert.ok(v.startsWith("eq."), `unsupported filter ${k}=${v}`);
      rows = rows.filter((r) => String(r[k]) === v.slice(3));
    }
  }

  if (init.method === "DELETE") {
    tables[table] = tables[table].filter((r) => !rows.includes(r));
    return json(204);
  }

  assert.equal(init.method, "GET");
  rows = [...rows];
  if (order)
    rows.sort((a, b) => {
      for (const [col, dir] of order) {
        if (a[col] < b[col]) return dir === "desc" ? 1 : -1;
        if (a[col] > b[col]) return dir === "desc" ? -1 : 1;
      }
      return 0;
    });
  if (limit) rows = rows.slice(0, limit);
  if (select) rows = rows.map((r) => Object.fromEntries(select.map((c) => [c, r[c]])));
  return json(200, rows);
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) =>
  String(url).startsWith(FAKE_URL) ? fakePostgrest(String(url), init) : realFetch(url, init);

const { server } = require("../server");
require("./api-scenario")("supabase store", { server, inspectRaw: () => tables });
