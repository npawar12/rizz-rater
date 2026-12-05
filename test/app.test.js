// Rizz engine unit tests + full API scenario on the local file store.
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rizz-test-"));
process.env.DATA_DIR = tmp;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { server } = require("../server");
const { rateLine } = require("../rizz");
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("rating is deterministic and in range", () => {
  const line = "Are you a magician? Because whenever I look at you, everyone else disappears.";
  const a = rateLine(line);
  assert.deepEqual(a, rateLine(line));
  assert.equal(a.score, rateLine("  ARE you a magician?   Because whenever I look at you, everyone else disappears.").score, "case/whitespace can't re-roll");
  assert.ok(a.score >= 0 && a.score <= 100);
  assert.ok(a.tier && a.verdict && Array.isArray(a.breakdown));
});

test("good lines beat cringe lines", () => {
  const good = rateLine("Are you a magician? Because your smile makes everyone else disappear.");
  const bad = rateLine("hey sexy u up send pics pls");
  assert.ok(good.score > bad.score, `${good.score} should beat ${bad.score}`);
  assert.ok(bad.breakdown.some((b) => b.label === "Cringe detected"));
});

test("score is clamped to 0..100", () => {
  for (const s of ["x", "HEY SEXY U UP SEND PICS PLS PLEASE!!!!! 😍😍😍😍😍", "Are you a star? Because your smile and your eyes and your laugh are beautiful 😊"]) {
    const { score } = rateLine(s);
    assert.ok(score >= 0 && score <= 100, `${s} -> ${score}`);
  }
});

require("./api-scenario")("file store", {
  server,
  inspectRaw: () => JSON.parse(fs.readFileSync(path.join(tmp, "db.json"), "utf8")),
});
