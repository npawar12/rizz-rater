const $ = (id) => document.getElementById(id);
let authMode = "login";
let boardTab = "top";
let boardData = { top: [], shame: [], mine: [] };

async function api(path, body) {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ---------- auth ----------
function showUser(username) {
  $("auth").hidden = !!username;
  $("rater").hidden = !username;
  $("userbar").hidden = !username;
  $("who").textContent = username || "";
  if (!username) {
    $("result").hidden = true;
    $("username").focus();
  }
  renderBoard();
}

document.querySelectorAll("[data-mode]").forEach((btn) =>
  btn.addEventListener("click", () => {
    authMode = btn.dataset.mode;
    document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b === btn));
    $("authBtn").textContent = authMode === "login" ? "Log in" : "Create account";
    $("password").autocomplete = authMode === "login" ? "current-password" : "new-password";
    $("authErr").textContent = "";
  })
);

$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("authErr").textContent = "";
  $("authBtn").disabled = true;
  try {
    const { username } = await api(`/api/${authMode}`, {
      username: $("username").value.trim(),
      password: $("password").value,
    });
    $("password").value = "";
    showUser(username);
    loadBoard();
  } catch (err) {
    $("authErr").textContent = err.message;
  } finally {
    $("authBtn").disabled = false;
  }
});

$("logout").addEventListener("click", async () => {
  await api("/api/logout", {}).catch(() => {});
  showUser(null);
  loadBoard();
});

// ---------- rating ----------
$("line").addEventListener("input", () => {
  $("count").textContent = `${$("line").value.length}/200`;
});
$("line").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("rateForm").requestSubmit();
  }
});

$("rateForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("rateErr").textContent = "";
  const line = $("line").value.trim();
  if (!line) {
    $("rateErr").textContent = "Type a line first";
    return;
  }
  $("rateBtn").disabled = true;
  try {
    const result = await api("/api/rate", { line });
    showResult(result);
    loadBoard();
  } catch (err) {
    $("rateErr").textContent = err.message;
    if (err.message.startsWith("Log in")) showUser(null);
  } finally {
    setTimeout(() => ($("rateBtn").disabled = false), 1500);
  }
});

function showResult({ score, tier, verdict, breakdown }) {
  $("result").hidden = false;
  // reset gauge, then animate on the next frame so the transition plays every time
  $("arc").setAttribute("stroke-dasharray", "0 100");
  $("needle").style.transform = "rotate(-90deg)";
  $("tier").textContent = "";
  $("verdict").textContent = "";
  $("breakdown").replaceChildren();

  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      $("arc").setAttribute("stroke-dasharray", `${score} 100`);
      $("needle").style.transform = `rotate(${-90 + score * 1.8}deg)`;
    })
  );

  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / 1200);
    $("score").textContent = Math.round(score * (1 - Math.pow(1 - t, 3)));
    if (t < 1) return requestAnimationFrame(tick);
    $("tier").textContent = tier;
    $("verdict").textContent = `"${verdict}"`;
    for (const b of breakdown) {
      const li = document.createElement("li");
      li.className = b.pts >= 0 ? "plus" : "minus";
      li.textContent = `${b.pts >= 0 ? "+" : ""}${b.pts} ${b.label}`;
      $("breakdown").append(li);
    }
    if (score >= 80) confetti();
  };
  requestAnimationFrame(tick);
}

// ---------- leaderboard ----------
document.querySelectorAll("[data-board]").forEach((btn) =>
  btn.addEventListener("click", () => {
    boardTab = btn.dataset.board;
    document.querySelectorAll("[data-board]").forEach((b) => b.classList.toggle("active", b === btn));
    renderBoard();
  })
);

async function loadBoard() {
  try {
    boardData = await api("/api/leaderboard");
  } catch {
    /* keep old data */
  }
  renderBoard();
}

function renderBoard() {
  const rows = boardData[boardTab] || [];
  const list = $("boardList");
  list.replaceChildren();
  for (const r of rows) {
    const li = document.createElement("li");
    const mid = document.createElement("div");
    const who = document.createElement("div");
    who.className = "who";
    who.textContent = r.username;
    const ln = document.createElement("div");
    ln.className = "ln";
    ln.textContent = r.line;
    mid.append(who, ln);
    const pts = document.createElement("div");
    pts.className = "pts";
    pts.textContent = r.score;
    const tier = document.createElement("small");
    tier.textContent = r.tier;
    pts.append(tier);
    li.append(mid, pts);
    list.append(li);
  }
  $("boardEmpty").hidden = rows.length > 0;
  $("boardEmpty").textContent =
    boardTab === "mine" && $("rater").hidden ? "Log in to see your lines." : "Nothing here yet. Be the first.";
}

// ---------- confetti ----------
function confetti() {
  const canvas = $("confetti");
  const ctx = canvas.getContext("2d");
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const colors = ["#ff4fd8", "#8a5cff", "#3bff9d", "#ffd23f", "#ffffff"];
  const parts = Array.from({ length: 160 }, () => ({
    x: innerWidth / 2,
    y: innerHeight / 3,
    vx: (Math.random() - 0.5) * 16,
    vy: Math.random() * -14 - 4,
    s: Math.random() * 6 + 4,
    c: colors[Math.floor(Math.random() * colors.length)],
    r: Math.random() * Math.PI,
  }));
  const end = performance.now() + 2500;
  const frame = (now) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of parts) {
      p.vy += 0.4;
      p.x += p.vx;
      p.y += p.vy;
      p.r += 0.2;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
      ctx.restore();
    }
    if (now < end) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  requestAnimationFrame(frame);
}

// ---------- boot ----------
api("/api/me")
  .then(({ username }) => showUser(username))
  .catch(() => showUser(null));
loadBoard();
setInterval(loadBoard, 10000);
