// Shared end-to-end API scenario, run against every storage backend.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

module.exports = function defineApiTests(label, { server, inspectRaw }) {
  let base;
  before(async () => {
    await new Promise((r) => server.listen(0, r));
    base = `http://localhost:${server.address().port}`;
  });
  after(() => server.close());

  async function call(pathname, { body, cookie } = {}) {
    const res = await fetch(base + pathname, {
      method: body ? "POST" : "GET",
      headers: { ...(body && { "Content-Type": "application/json" }), ...(cookie && { Cookie: cookie }) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, cookie: setCookie && setCookie.split(";")[0] };
  }

  test(`[${label}] static page is served`, async () => {
    const r = await call("/");
    assert.equal(r.status, 200);
    assert.match(r.data, /Rizz/);
  });

  test(`[${label}] auth flow: signup, me, logout, login, wrong password, duplicates`, async () => {
    assert.equal((await call("/api/signup", { body: { username: "ab", password: "secret123" } })).status, 400);
    assert.equal((await call("/api/signup", { body: { username: "casanova", password: "123" } })).status, 400);

    let r = await call("/api/signup", { body: { username: "Casanova", password: "secret123" } });
    assert.equal(r.status, 200);
    assert.equal(r.data.username, "Casanova");
    assert.match(r.cookie, /^sid=[a-f0-9]{64}$/);
    const cookie = r.cookie;

    assert.equal((await call("/api/signup", { body: { username: "casanova", password: "secret123" } })).status, 409);
    assert.equal((await call("/api/me", { cookie })).data.username, "Casanova");
    assert.equal((await call("/api/me")).data.username, null);
    assert.equal((await call("/api/me", { cookie: "sid=garbage" })).data.username, null);

    assert.equal((await call("/api/logout", { body: {}, cookie })).status, 200, "logout succeeds");
    assert.equal((await call("/api/me", { cookie })).data.username, null, "session killed on logout");

    assert.equal((await call("/api/login", { body: { username: "casanova", password: "nope123" } })).status, 401);
    assert.equal((await call("/api/login", { body: { username: "nobody_here", password: "nope123" } })).status, 401);
    r = await call("/api/login", { body: { username: "CASANOVA", password: "secret123" } });
    assert.equal(r.status, 200, "login is case-insensitive");
    assert.equal(r.data.username, "Casanova");

    const raw = JSON.stringify(inspectRaw());
    assert.ok(!raw.includes("secret123"), "password never stored in plain text");
    assert.ok(!raw.includes(r.cookie.slice(4)), "raw session token never stored");
  });

  test(`[${label}] rating requires auth, validates, rate-limits, and feeds leaderboards`, async () => {
    assert.equal((await call("/api/rate", { body: { line: "hi there" } })).status, 401);

    const a = (await call("/api/signup", { body: { username: "smooth_op", password: "password1" } })).cookie;
    const b = (await call("/api/signup", { body: { username: "downbad", password: "password1" } })).cookie;

    assert.equal((await call("/api/rate", { body: { line: "   " }, cookie: a })).status, 400);
    assert.equal((await call("/api/rate", { body: { line: "x".repeat(201) }, cookie: a })).status, 400);

    const good = await call("/api/rate", { body: { line: "Are you a magician? Because your smile makes everyone else disappear." }, cookie: a });
    assert.equal(good.status, 200);
    assert.equal(typeof good.data.score, "number");
    assert.equal((await call("/api/rate", { body: { line: "another one" }, cookie: a })).status, 429, "cooldown");

    assert.equal((await call("/api/rate", { body: { line: "hey sexy u up send pics pls" }, cookie: b })).status, 200);

    const board = (await call("/api/leaderboard", { cookie: a })).data;
    assert.equal(board.top[0].username, "smooth_op");
    assert.equal(board.shame[0].username, "downbad");
    assert.equal(board.mine.length, 1);
    assert.equal(board.mine[0].username, "smooth_op");
    assert.deepEqual(Object.keys(board.top[0]).sort(), ["line", "score", "tier", "username"]);
    assert.deepEqual((await call("/api/leaderboard")).data.mine, []);
  });

  test(`[${label}] bad requests are handled cleanly`, async () => {
    const res = await fetch(base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{not json" });
    assert.equal(res.status, 400);
    assert.equal((await call("/api/nope")).status, 404);
  });
};
