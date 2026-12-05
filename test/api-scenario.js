// Shared end-to-end API scenario, run against every storage backend.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

module.exports = function defineApiTests(label, { server }) {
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

  test(`[${label}] rating validates input, rate-limits, and feeds leaderboards`, async () => {
    const ip = (n) => ({ "X-Forwarded-For": `10.0.0.${n}` });
    const rate = (body, n) =>
      fetch(base + "/api/rate", { method: "POST", headers: { "Content-Type": "application/json", ...ip(n) }, body: JSON.stringify(body) })
        .then(async (r) => ({ status: r.status, data: await r.json() }));

    assert.equal((await rate({ name: "", line: "hi there" }, 1)).status, 400, "name required");
    assert.equal((await rate({ name: "x".repeat(21), line: "hi there" }, 1)).status, 400, "name too long");
    assert.equal((await rate({ name: "<script>", line: "hi there" }, 1)).status, 400, "bad name chars");
    assert.equal((await rate({ name: "Smooth Op", line: "   " }, 1)).status, 400, "line required");
    assert.equal((await rate({ name: "Smooth Op", line: "x".repeat(201) }, 1)).status, 400, "line too long");

    const good = await rate({ name: "Smooth Op", line: "Are you a magician? Because your smile makes everyone else disappear." }, 2);
    assert.equal(good.status, 200);
    assert.equal(typeof good.data.score, "number");
    assert.ok(good.data.tier && good.data.verdict && Array.isArray(good.data.breakdown));
    assert.equal((await rate({ name: "Smooth Op", line: "another one" }, 2)).status, 429, "cooldown per IP");

    assert.equal((await rate({ name: "Down Bad", line: "hey sexy u up send pics pls" }, 3)).status, 200);
    assert.equal((await rate({ name: "José", line: "Do you believe in love at first sight?" }, 4)).status, 200, "unicode names ok");

    const board = (await call("/api/leaderboard")).data;
    assert.equal(board.top[0].username, "Smooth Op");
    assert.equal(board.shame[0].username, "Down Bad");
    assert.equal(board.latest[0].username, "José", "latest is newest first");
    assert.equal(board.latest.length, 3);
    assert.deepEqual(Object.keys(board.top[0]).sort(), ["line", "score", "tier", "username"]);
  });

  test(`[${label}] auth endpoints are gone`, async () => {
    for (const p of ["/api/login", "/api/signup", "/api/me"]) assert.equal((await call(p, { body: {} })).status, 404, p);
  });

  test(`[${label}] bad requests are handled cleanly`, async () => {
    const res = await fetch(base + "/api/rate", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{not json" });
    assert.equal(res.status, 400);
    assert.equal((await call("/api/nope")).status, 404);
  });
};
