/* Sidequest Sniper GUI: plain JS, no build step. */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const S = { me: null, trips: [], board: null, runs: [], cfg: {} };

/* ---------- api ---------- */
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || "GET",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Sniper": "1" },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (_) { /* empty */ }
  if (!res.ok) {
    let msg = data && data.detail;
    if (Array.isArray(msg)) msg = msg.map((d) => d.msg).join("; ");
    const err = new Error(msg || `Something went wrong (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg, err = false) {
  const t = document.createElement("div");
  t.className = "toast" + (err ? " err" : "");
  t.textContent = msg;
  $("#toasts").append(t);
  setTimeout(() => t.remove(), err ? 5200 : 2800);
}

async function busy(btn, fn) {
  const html = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spin"></span>${btn.dataset.busy || ""}`;
  try { return await fn(); }
  catch (e) { toast(e.message, true); }
  finally { btn.disabled = false; btn.innerHTML = html; }
}

/* ---------- formatting ---------- */
const D = (iso) => new Date(iso + "T12:00:00");
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmtDay = (iso) => { const d = D(iso); return `${DOW[d.getDay()]} ${MON[d.getMonth()]} ${d.getDate()}`; };
const nights = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const fmtRange = (a, b) => `${fmtDay(a)} → ${fmtDay(b)} · ${nights(a, b)} night${nights(a, b) === 1 ? "" : "s"}`;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
function money(n) {
  if (n === null || n === undefined) return "—";
  const cur = (S.me && S.me.settings.currency) || "USD";
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(n); }
  catch (_) { return `${cur} ${Math.round(n)}`; }
}
const stopsText = (s) => (s === null || s === undefined ? "" : s === 0 ? "Nonstop" : `${s} stop${s > 1 ? "s" : ""}`);
const ago = (isoTs) => {
  if (!isoTs) return "never";
  const days = Math.round((D(iso(new Date())) - D(isoTs.slice(0, 10))) / 864e5);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

/* ---------- icons ---------- */
const I = {
  board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18M9 4v16"/></svg>',
  trips: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  plane: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 15.5v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V8.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5z" transform="rotate(90 12 12)"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>',
};
const LOGO = '<svg class="brand-mark" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="var(--accent)"/><circle cx="32" cy="32" r="17" fill="none" stroke="#fff" stroke-width="3"/><path d="M32 9v9M32 46v9M9 32h9M46 32h9" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M24.5 35.5l14-14 3 3-14 14-4.5 1.5z" fill="#fff"/></svg>';

/* ---------- theme ---------- */
function getTheme() { try { return localStorage.getItem("sniper-theme") || "auto"; } catch (_) { return "auto"; } }
function applyTheme(t) {
  if (t === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", t);
}
function cycleTheme() {
  const next = { auto: "light", light: "dark", dark: "auto" }[getTheme()];
  try { localStorage.setItem("sniper-theme", next); } catch (_) { /* private mode */ }
  applyTheme(next);
  const b = $("#theme"); if (b) b.innerHTML = I[{ auto: "auto", light: "sun", dark: "moon" }[next]];
}
applyTheme(getTheme());

/* ---------- auth ---------- */
function renderAuth(mode = "in") {
  const demo = [["HNL", "Oahu", "$327", "TRACKING"], ["MEX", "Mexico City", "$244", "DEAL"], ["SJU", "San Juan", "$306", "DEAL"], ["GUA", "Guatemala", "$571", "TRACKING"]];
  $("#app").innerHTML = `
  <div class="auth">
    <section class="auth-art">
      <div class="brand">${LOGO}<span class="brand-name">Sidequest <em>Sniper</em></span></div>
      <div>
        <h1>Cheap flights for the weekends <em>you're actually free.</em></h1>
        <p>Tell it where you want to go and which weekends work. It quietly checks Google Flights every day and pings your phone when a fare drops.</p>
      </div>
      <div class="board-rows" aria-hidden="true">
        ${demo.map(([c, n, p, s]) => `<div class="board-row"><span class="code">${c}</span><span>${n}</span><span class="px">${p}</span><span class="st ${s === "DEAL" ? "" : "wait"}">${s}</span></div>`).join("")}
      </div>
    </section>
    <section class="auth-form">
      <form class="auth-box" id="auth">
        <h2>${mode === "in" ? "Welcome back" : "Get set up"}</h2>
        <p class="muted">${mode === "in" ? "Sign in to your sniper." : "Make an account. You'll add your own SerpApi key next."}</p>
        <div class="seg" role="tablist"><button type="button" class="${mode === "in" ? "on" : ""}" data-mode="in">Sign in</button><button type="button" class="${mode === "up" ? "on" : ""}" data-mode="up">Create account</button></div>
        <div class="stack">
          <label class="field"><span>Username</span><input class="input" name="username" autocomplete="username" required minlength="3" maxlength="32"></label>
          <label class="field"><span>Password</span><input class="input" type="password" name="password" autocomplete="${mode === "in" ? "current-password" : "new-password"}" required minlength="${mode === "up" ? 8 : 1}"></label>
          ${mode === "up" && S.cfg.invite_required ? `<label class="field"><span>Invite code</span><input class="input" name="invite" required><small>Ask whoever runs this sniper.</small></label>` : ""}
          <button class="btn primary" data-busy="${mode === "in" ? "Signing in" : "Creating"}">${mode === "in" ? "Sign in" : "Create account"}</button>
        </div>
      </form>
    </section>
  </div>`;
  $$("[data-mode]").forEach((b) => (b.onclick = () => renderAuth(b.dataset.mode)));
  $("#auth").onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    busy($("#auth button.primary"), async () => {
      await api(mode === "in" ? "/api/login" : "/api/signup", { method: "POST", body: f });
      await boot();
      if (mode === "up") location.hash = "#/settings";
    });
  };
}

/* ---------- shell ---------- */
const ROUTES = { board: ["Board", I.board], trips: ["Trips", I.trips], calendar: ["Calendar", I.cal], settings: ["Settings", I.gear] };
const route = () => (location.hash.replace(/^#\/?/, "").split("/")[0] || "board");

function quotaPill() {
  const q = S.me.quota;
  if (!S.me.key.set || !q) return `<a class="quota-pill" href="#/settings" style="text-decoration:none"><span class="lbl">No SerpApi key yet</span></a>`;
  const per = q.per_month || 250, pct = Math.max(0, Math.min(1, (q.left ?? 0) / per));
  const r = 7, c = 2 * Math.PI * r;
  return `<span class="quota-pill" title="Searches left until ${esc(q.renews || "renewal")}">
    <svg class="ring" viewBox="0 0 18 18"><circle cx="9" cy="9" r="${r}" fill="none" stroke="var(--line-2)" stroke-width="2.5"/><circle cx="9" cy="9" r="${r}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-dasharray="${c * pct} ${c}" transform="rotate(-90 9 9)" stroke-linecap="round"/></svg>
    <b>${q.left ?? "?"}</b><span class="lbl">searches left</span></span>`;
}

function renderShell() {
  const r = route();
  $("#app").innerHTML = `
  <header class="topbar">
    <a class="brand" href="#/board">${LOGO}<span class="brand-name">Sidequest <em>Sniper</em></span></a>
    <nav class="nav">${Object.entries(ROUTES).map(([k, [n, ic]]) => `<a href="#/${k}" class="${k === r ? "on" : ""}">${ic}<span>${n}</span></a>`).join("")}</nav>
    <div class="top-right">${quotaPill()}<button class="icon-btn" id="theme" title="Theme">${I[{ auto: "auto", light: "sun", dark: "moon" }[getTheme()]]}</button></div>
  </header>
  <main class="shell" id="page"></main>`;
  $("#theme").onclick = cycleTheme;
  ({ board: pageBoard, trips: pageTrips, calendar: pageCalendar, settings: pageSettings }[r] || pageBoard)();
}
const refreshPill = () => { const p = $(".quota-pill"); if (p) p.outerHTML = quotaPill(); };

/* ---------- board ---------- */
function spark(hist) {
  if (!hist || hist.length < 2) return "";
  const w = 96, h = 28, lo = Math.min(...hist), hi = Math.max(...hist), span = hi - lo || 1;
  const pts = hist.map((v, i) => [i * (w - 6) / (hist.length - 1) + 3, h - 4 - (v - lo) / span * (h - 8)]);
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-label="Price history"><path d="M${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" L")}"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.6"/></svg>`;
}

function ticket(c) {
  const hub = (S.me.settings.hub || "").split(",")[0] || "HOME";
  const lvl = c.level ? `<span class="pill ${c.level === "low" ? "low" : c.level === "high" ? "high" : ""}">Google: ${esc(c.level)}${c.typical_lo ? ` · usually ${money(c.typical_lo)}–${money(c.typical_hi)}` : ""}</span>` : "";
  const target = c.target ? `<small>target ${money(c.target)}</small>` : "<small>&nbsp;</small>";
  return `<article class="card ticket ${c.deal ? "is-deal" : ""}">
    <div class="stub"><span class="dest">${esc(c.to.split(",")[0])}</span><small>${c.deal ? "Deal" : esc(c.want)}</small></div>
    <div class="main">
      <div class="top">
        <div style="min-width:0"><div class="name">${esc(c.name)}</div><div class="when">${fmtRange(c.out, c.back)}</div></div>
        <div class="price">${money(c.price)}${target}</div>
      </div>
      <div class="route"><span>${esc(c.origin ? c.origin.split(",")[0] : hub)}</span><span class="line">${I.plane}</span><span>${esc(c.to.split(",")[0])}</span></div>
      <div class="meta">
        ${c.deal ? `<span class="pill deal dot">Worth grabbing</span>` : ""}
        ${c.airline ? `<span class="pill">${esc(c.airline)}</span>` : ""}
        ${c.stops !== null && c.stops !== undefined ? `<span class="pill">${stopsText(c.stops)}</span>` : ""}
        ${lvl}
        ${c.cheapest ? `<span class="pill" title="Your preferred airline was close enough">cheapest ${money(c.cheapest)} · ${esc(c.cheapest_airline)}</span>` : ""}
      </div>
      <div class="foot">
        <span class="muted" style="font-size:12.5px">Checked ${ago(c.checked)}${c.low && c.low < c.price ? ` · low ${money(c.low)}` : ""}</span>
        ${spark(c.history)}
        ${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">Book ↗</a>` : ""}
      </div>
    </div>
  </article>`;
}

function setupSteps() {
  const st = S.me.settings;
  const steps = [
    ["Home airports", "Your hub: the airports you'd fly out of.", !!st.hub, "#/settings/s-hub", "Set hub"],
    ["SerpApi key", "Free, 250 searches a month. Takes two minutes.", S.me.key.set, "#/settings/s-key", "Add key"],
    ["Phone alerts", "Install ntfy and subscribe to your topic.", !!(st.ntfy && st.ntfy.tested), "#/settings/s-alerts", "Set up"],
    ["First trip", "A place, a target price, and when.", S.trips.length > 0, "#/trips", "Add a trip"],
  ];
  if (steps.every((s) => s[2])) return "";
  return `<div class="section-title">Get set up</div><div class="setup">${steps.map(([h, p, done, href, go], i) =>
    `<a class="card step ${done ? "done" : ""}" href="${href}"><span class="num">0${i + 1}</span><h3>${h}</h3><p>${p}</p><span class="go">${done ? "Done ✓" : go + " →"}</span></a>`).join("")}</div>`;
}

async function pageBoard() {
  const page = $("#page");
  page.innerHTML = `<div class="page-head"><div><h1>Loading…</h1></div></div>`;
  try { [S.board, S.trips, S.runs] = await Promise.all([api("/api/board"), api("/api/trips"), api("/api/runs")]); }
  catch (e) { return toast(e.message, true); }
  const b = S.board, deals = b.cards.filter((c) => c.deal), rest = b.cards.filter((c) => !c.deal);
  deals.sort((x, y) => x.out.localeCompare(y.out)); rest.sort((x, y) => x.out.localeCompare(y.out));
  const q = b.quota, per = (q && q.per_month) || 250;
  const nextRun = b.last_run === iso(new Date()) ? `tomorrow after ${b.run_hour}:00` : `today after ${b.run_hour}:00`;
  page.innerHTML = `
    <div class="page-head">
      <div><h1>${deals.length ? `<em>${deals.length}</em> fare${deals.length > 1 ? "s" : ""} worth grabbing` : "Your departures board"}</h1>
      <p>${b.cards.length ? `Watching ${b.cards.length} trip${b.cards.length > 1 ? "s" : ""} & dates. Next check ${nextRun}.` : "Prices show up here after the first check."}</p></div>
      <button class="btn primary" id="runnow" data-busy="Checking">${I.bolt}Check now</button>
    </div>
    ${setupSteps()}
    <div class="stats">
      <div class="card stat"><div class="k">Searches left</div><div class="v">${q ? q.left : "—"} <small>/ ${per}</small></div><div class="meter"><i style="width:${q ? Math.max(2, Math.min(100, q.left / per * 100)) : 0}%"></i></div><div class="muted" style="font-size:12.5px;margin-top:8px">${q && q.renews ? `Renews ${fmtDay(q.renews)}` : "Add a key to see your quota"}</div></div>
      <div class="card stat"><div class="k">Today's budget</div><div class="v">${b.budget} <small>searches</small></div><div class="muted" style="font-size:12.5px;margin-top:8px">Spread evenly until your plan renews</div></div>
      <div class="card stat"><div class="k">Last check</div><div class="v" style="font-size:30px">${b.last_run ? ago(b.last_run) : "Not yet"}</div><div class="muted" style="font-size:12.5px;margin-top:8px">Daily, after ${b.run_hour}:00</div></div>
    </div>
    ${deals.length ? `<div class="section-title">Worth grabbing</div><div class="tickets">${deals.map(ticket).join("")}</div>` : ""}
    ${rest.length ? `<div class="section-title">Watching</div><div class="tickets">${rest.map(ticket).join("")}</div>` : ""}
    ${!b.cards.length && S.trips.length && S.me.key.set ? `<div class="card empty"><h3>Nothing checked yet</h3><p>Hit <b>Check now</b> to run the first search, or wait for the daily check.</p></div>` : ""}
    ${b.next.length ? `<div class="section-title">Up next</div><div class="next-list">${b.next.map((n) => `<span class="next-chip"><b>${esc(n.to.split(",")[0])}</b>${esc(n.name)} · <span class="muted">${fmtDay(n.out)} → ${fmtDay(n.back)}</span></span>`).join("")}</div>` : ""}
    ${S.runs.length ? `<div class="section-title">Recent checks</div><div class="log">${S.runs.slice(0, 6).map(runRow).join("")}</div>` : ""}`;
  $("#runnow").onclick = () => runNow($("#runnow"));
}

function runRow(r) {
  const when = new Date(r.at);
  const lines = (r.lines || []).map((l) => l.error
    ? `<tr><td>${esc(l.trip)}</td><td class="muted">${fmtDay(l.out)} → ${fmtDay(l.back)}</td><td class="muted" colspan="2">${esc(l.error)}</td></tr>`
    : `<tr><td>${esc(l.trip)}</td><td class="muted">${fmtDay(l.out)} → ${fmtDay(l.back)}</td><td>${l.deal ? '<span class="pill deal">deal</span>' : ""}</td><td class="num">${money(l.price)}</td></tr>`).join("");
  return `<details class="card"><summary><b>${when.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</b>
    <span class="muted">${when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · ${r.kind}</span>
    <span style="margin-left:auto" class="muted">${r.error ? esc(r.error) : `${r.searches} search${r.searches === 1 ? "" : "es"} · ${r.alerts} alert${r.alerts === 1 ? "" : "s"}`}</span></summary>
    ${lines ? `<table>${lines}</table>` : ""}</details>`;
}

async function runNow(btn) {
  await busy(btn, async () => {
    const before = (S.runs[0] && S.runs[0].id) || 0;
    await api("/api/run", { method: "POST" });
    toast("Checking fares…");
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const runs = await api("/api/runs");
      if (runs[0] && runs[0].id > before) {
        const r = runs[0];
        toast(r.error ? r.error : `Done: ${r.searches} search${r.searches === 1 ? "" : "es"}, ${r.alerts} alert${r.alerts === 1 ? "" : "s"}`, !!r.error);
        S.me = await api("/api/me");
        return route() === "board" ? renderShell() : refreshPill();
      }
    }
    toast("Still running. Check back in a minute.");
  });
}

/* ---------- trips ---------- */
const WANT = { must: "Must go", keen: "Keen", maybe: "If cheap", paused: "Paused" };
function tripSummary(t) {
  if (t.kind === "dates") return `${fmtRange(t.out, t.back)}`;
  const parts = ["Any free weekend"];
  if (t.min_nights) parts.push(`${t.min_nights}+ nights`);
  if (t.from || t.until) parts.push(`${t.from ? fmtDay(t.from) : "now"} – ${t.until ? fmtDay(t.until) : "whenever"}`);
  return parts.join(" · ");
}

async function pageTrips() {
  const page = $("#page");
  try { [S.trips, S.board] = await Promise.all([api("/api/trips"), api("/api/board")]); }
  catch (e) { return toast(e.message, true); }
  const best = {};
  for (const c of S.board.cards) if (c.price != null && (!best[c.trip_id] || c.price < best[c.trip_id].price)) best[c.trip_id] = c;
  const order = { must: 0, keen: 1, maybe: 2, paused: 3 };
  const trips = [...S.trips].sort((a, b) => order[a.want] - order[b.want] || a.name.localeCompare(b.name));
  page.innerHTML = `
    <div class="page-head"><div><h1>Where to?</h1><p>Places you'd go. Flexible trips get checked across your free weekends; dated ones on exactly those days.</p></div>
    <button class="btn primary" id="add">${I.plus}Add trip</button></div>
    ${trips.length ? `<div class="trip-list">${trips.map((t) => `
      <article class="card trip ${t.want === "paused" ? "paused" : ""}" data-id="${t.id}" tabindex="0">
        <div class="t-head"><span class="codes">${esc(t.to.replaceAll(",", " · "))}</span><span class="pill ${t.want === "must" ? "must" : ""}">${WANT[t.want]}</span></div>
        <h3>${esc(t.name)}</h3>
        <div class="sum">${tripSummary(t)}</div>
        <div class="muted" style="font-size:13.5px">${t.target ? `Target ${money(t.target)}` : "No target: alerts when Google says it's low"}${best[t.id] ? ` · best seen <span class="best" style="color:var(--ink)">${money(best[t.id].price)}</span>` : ""}</div>
      </article>`).join("")}</div>`
    : `<div class="card empty"><h3>No trips yet</h3><p>Add somewhere you'd fly to: a city for any free weekend, or a festival on fixed dates.</p><button class="btn primary" id="add2" style="margin-top:12px">${I.plus}Add your first trip</button></div>`}`;
  $("#add").onclick = () => tripModal();
  const a2 = $("#add2"); if (a2) a2.onclick = () => tripModal();
  $$(".trip").forEach((el) => {
    const open = () => tripModal(S.trips.find((t) => t.id === +el.dataset.id));
    el.onclick = open; el.onkeydown = (e) => { if (e.key === "Enter") open(); };
  });
}

function tripModal(t) {
  const isNew = !t;
  t = t || { name: "", to: "", kind: "flex", want: "keen", min_nights: 0 };
  const scrim = document.createElement("div");
  scrim.className = "scrim";
  scrim.innerHTML = `<form class="card modal" id="tripf">
    <h2>${isNew ? "New trip" : esc(t.name)}</h2>
    <div class="stack">
      <div class="row">
        <label class="field"><span>Name</span><input class="input" name="name" value="${esc(t.name)}" placeholder="Mexico City" required maxlength="60"></label>
        <label class="field"><span>Airports</span><input class="input code" name="to" value="${esc(t.to)}" placeholder="MEX,NLU" required><small>Codes, comma-separated</small></label>
      </div>
      <div class="field"><span>When</span><div class="seg" id="kind"><button type="button" data-v="flex">Any free weekend</button><button type="button" data-v="dates">Specific dates</button></div></div>
      <div id="k-flex" class="stack">
        <div class="row">
          <label class="field"><span>Only from</span><input class="input" type="date" name="from" value="${esc(t.from || "")}"><small>Optional season start</small></label>
          <label class="field"><span>Until</span><input class="input" type="date" name="until" value="${esc(t.until || "")}"><small>Optional season end</small></label>
        </div>
        <label class="field"><span>At least this many nights</span><input class="input" type="number" min="0" max="30" name="min_nights" value="${t.min_nights || 0}"><small>Leaves earlier than your usual weekend if needed. 0 = your usual weekend.</small></label>
      </div>
      <div id="k-dates" class="row">
        <label class="field"><span>Depart</span><input class="input" type="date" name="out" value="${esc(t.out || "")}"></label>
        <label class="field"><span>Return</span><input class="input" type="date" name="back" value="${esc(t.back || "")}"></label>
      </div>
      <label class="field"><span>Target price (round trip)</span><input class="input" type="number" min="0" step="1" name="target" value="${t.target ?? ""}" placeholder="300"><small>You get a push at or under this. Leave empty to rely on Google's "low price" signal.</small></label>
      <div class="field"><span>How much do you want it?</span><div class="seg" id="want">${Object.entries(WANT).map(([k, v]) => `<button type="button" data-v="${k}">${v}</button>`).join("")}</div><small>Must-go trips get checked every couple of days, keen every ~4, if-cheap every ~10.</small></div>
      <label class="field"><span>Notes</span><input class="input" name="notes" value="${esc(t.notes || "")}" maxlength="500" placeholder="Optional"></label>
      ${!isNew ? `<div class="preview" id="pv">Working out dates…</div>` : ""}
    </div>
    <div class="actions">
      <div>${!isNew ? `<button type="button" class="btn ghost danger" id="del">Delete</button>` : ""}</div>
      <div class="btns"><button type="button" class="btn" id="cancel">Cancel</button><button class="btn primary" data-busy="Saving">${isNew ? "Add trip" : "Save"}</button></div>
    </div>
  </form>`;
  document.body.append(scrim);
  let kind = t.kind, want = t.want;
  const sync = () => {
    $$("#kind button", scrim).forEach((b) => b.classList.toggle("on", b.dataset.v === kind));
    $$("#want button", scrim).forEach((b) => b.classList.toggle("on", b.dataset.v === want));
    $("#k-flex", scrim).classList.toggle("hidden", kind !== "flex");
    $("#k-dates", scrim).classList.toggle("hidden", kind !== "dates");
  };
  $$("#kind button", scrim).forEach((b) => (b.onclick = () => { kind = b.dataset.v; sync(); }));
  $$("#want button", scrim).forEach((b) => (b.onclick = () => { want = b.dataset.v; sync(); }));
  sync();
  const close = () => { scrim.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  scrim.onclick = (e) => { if (e.target === scrim) close(); };
  $("#cancel", scrim).onclick = close;
  if (!isNew) {
    api(`/api/windows/${t.id}`).then((ws) => {
      $("#pv", scrim).textContent = !ws.length ? "No dates to check: no free weekends in range, or the dates have passed."
        : `Checks ${ws.length} date pair${ws.length > 1 ? "s" : ""}: ${ws.slice(0, 6).map((w) => `${fmtDay(w.out)}–${fmtDay(w.back)}`).join(", ")}${ws.length > 6 ? ", …" : ""}`;
    }).catch(() => { $("#pv", scrim).remove(); });
    $("#del", scrim).onclick = async () => {
      if (!confirm(`Delete ${t.name} and its price history?`)) return;
      try { await api(`/api/trips/${t.id}`, { method: "DELETE" }); close(); toast("Trip deleted"); pageTrips(); }
      catch (e) { toast(e.message, true); }
    };
  }
  $("#tripf", scrim).onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const body = { name: f.name, to: f.to, kind, want, notes: f.notes || null,
      target: f.target === "" ? null : +f.target,
      out: f.out || null, back: f.back || null, from: f.from || null, until: f.until || null,
      min_nights: f.min_nights === "" ? 0 : +f.min_nights };
    busy($("button.primary", scrim), async () => {
      await api(isNew ? "/api/trips" : `/api/trips/${t.id}`, { method: isNew ? "POST" : "PUT", body });
      close(); toast(isNew ? "Trip added" : "Saved");
      route() === "trips" ? pageTrips() : renderShell();
    });
  };
  setTimeout(() => $("input[name=name]", scrim).focus(), 30);
}

/* ---------- calendar ---------- */
let saveTimer = null;
function saveAvailability(av, quiet = false) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { S.me = await api("/api/settings", { method: "PUT", body: { availability: av } }); if (!quiet) toast("Saved"); }
    catch (e) { toast(e.message, true); }
  }, 350);
}

function wkLabel(sat) {
  const f = addDays(sat, -1), s = addDays(sat, 1);
  return f.getMonth() === s.getMonth() ? `${MON[f.getMonth()]} ${f.getDate()}–${s.getDate()}` : `${MON[f.getMonth()]} ${f.getDate()}–${MON[s.getMonth()]} ${s.getDate()}`;
}

async function pageCalendar() {
  const page = $("#page");
  try { S.trips = await api("/api/trips"); } catch (e) { return toast(e.message, true); }
  const av = JSON.parse(JSON.stringify(S.me.settings.availability));
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const start = av.from ? D(av.from) : addDays(today, 1);
  const end = av.to ? D(av.to) : addDays(today, 240);
  let s = addDays(start, (6 - start.getDay() + 7) % 7);
  const months = {};
  while (s <= end) { const k = `${s.getFullYear()}-${s.getMonth()}`; (months[k] = months[k] || []).push(new Date(s)); s = addDays(s, 7); }
  const dated = S.trips.filter((t) => t.kind === "dates" && t.want !== "paused");
  const tripOn = (sat) => { const fri = addDays(sat, -1), sun = addDays(sat, 1); return dated.find((t) => D(t.out) <= sun && D(t.back) >= fri); };
  const days = new Set(av.days_off || []);
  const DAYS = { wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
  page.innerHTML = `
    <div class="page-head"><div><h1>When you're free</h1><p>Tap a weekend to <b>star</b> it (checked most), tap again to mark it <b>off</b> (never checked), again to clear. Flexible trips fill your free weekends.</p></div></div>
    <div class="card cal-controls">
      <label class="field"><span>Usually leave</span><select class="input" id="leave">${Object.entries(DAYS).map(([k, v]) => `<option value="${k}" ${av.leave_day === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="field"><span>Usually back</span><select class="input" id="backd"><option value="sun" ${av.back_day === "sun" ? "selected" : ""}>Sunday</option><option value="mon" ${av.back_day === "mon" ? "selected" : ""}>Monday</option></select></label>
      <label class="field"><span>Free from</span><input class="input" type="date" id="from" value="${esc(av.from || "")}"></label>
      <label class="field"><span>Until</span><input class="input" type="date" id="to" value="${esc(av.to || "")}"></label>
    </div>
    <div class="card panel" style="margin-top:14px">
      <div class="row" style="align-items:flex-end">
        <label class="field" style="flex:0 1 240px"><span>Days off (holidays)</span><input class="input" type="date" id="dayoff"></label>
        <button class="btn" id="adddo" style="flex:0 0 auto">${I.plus}Add</button>
        <div class="note" style="flex:1 1 260px">A Monday off stretches that weekend to Monday; a Friday off lets you leave Thursday.</div>
      </div>
      <div class="chips" style="margin-top:12px">${[...days].sort().map((d) => `<span class="chip">${fmtDay(d)}<button data-rm="${d}" title="Remove">×</button></span>`).join("") || '<span class="note">None yet</span>'}</div>
    </div>
    <div class="legend" style="margin-top:22px"><span><i></i>Free</span><span><i class="star"></i>Starred</span><span><i class="off"></i>Off</span><span><i class="lg-trip"></i>Trip on the calendar</span></div>
    <div class="months">${Object.values(months).map((sats) => `
      <section class="card month"><h3>${MONTH[sats[0].getMonth()]} <span class="faint">${sats[0].getFullYear()}</span></h3>
      ${sats.map((sat) => {
        const k = iso(sat), stt = av.weekends[k] || "", trip = tripOn(sat);
        const mon = iso(addDays(sat, 2)), fri = iso(addDays(sat, -1));
        const hol = days.has(mon) ? "+Mon" : days.has(fri) ? "+Fri" : "";
        return `<button class="wk ${stt}" data-sat="${k}"><span class="dates">${wkLabel(sat)}</span>
          ${hol ? `<span class="hol">${hol}</span>` : ""}${trip ? `<span class="trip-tag">${esc(trip.name)}</span>` : ""}
          <span class="tag">${stt === "star" ? I.star + "Starred" : stt === "off" ? "Off" : ""}</span></button>`;
      }).join("")}</section>`).join("")}</div>`;
  $$(".wk").forEach((b) => (b.onclick = () => {
    const k = b.dataset.sat, cur = av.weekends[k] || "";
    const next = { "": "star", star: "off", off: "" }[cur];
    if (next) av.weekends[k] = next; else delete av.weekends[k];
    b.className = `wk ${next}`;
    $(".tag", b).innerHTML = next === "star" ? I.star + "Starred" : next === "off" ? "Off" : "";
    saveAvailability(av, true);
  }));
  $("#leave").onchange = (e) => { av.leave_day = e.target.value; saveAvailability(av); };
  $("#backd").onchange = (e) => { av.back_day = e.target.value; saveAvailability(av); };
  $("#from").onchange = (e) => { av.from = e.target.value || null; saveAvailability(av); setTimeout(pageCalendar, 600); };
  $("#to").onchange = (e) => { av.to = e.target.value || null; saveAvailability(av); setTimeout(pageCalendar, 600); };
  $("#adddo").onclick = () => {
    const v = $("#dayoff").value; if (!v) return toast("Pick a date first", true);
    av.days_off = [...new Set([...(av.days_off || []), v])]; saveAvailability(av); setTimeout(pageCalendar, 600);
  };
  $$("[data-rm]").forEach((b) => (b.onclick = () => { av.days_off = av.days_off.filter((d) => d !== b.dataset.rm); saveAvailability(av); setTimeout(pageCalendar, 600); }));
}

/* ---------- settings ---------- */
function pageSettings() {
  const st = S.me.settings, q = S.me.quota, p = st.prefs, nt = st.ntfy;
  $("#page").innerHTML = `
    <div class="page-head"><div><h1>Settings</h1><p>Signed in as <b>${esc(S.me.username)}</b>.</p></div></div>
    <div class="settings">
      <nav class="toc">${[["s-hub", "Home airports"], ["s-key", "SerpApi key"], ["s-alerts", "Phone alerts"], ["s-prefs", "Fare preferences"], ["s-budget", "Search budget"], ["s-acct", "Account"]].map(([id, n]) => `<a href="#/settings/${id}">${n}</a>`).join("")}</nav>
      <div class="stack" style="gap:18px">
        <section class="card panel" id="s-hub"><h2>Home airports</h2><p class="lead">Your hub. Every search flies out of these. List a few nearby airports to catch more fares; if Google returns nothing for the whole group, the sniper retries from the first one.</p>
          <div class="row"><label class="field" style="flex:2 1 260px"><span>Hub airports</span><input class="input code" id="hub" value="${esc(st.hub)}" placeholder="LAX,BUR,LGB,SNA"></label>
          <label class="field" style="flex:0 1 120px"><span>Currency</span><input class="input code" id="cur" value="${esc(st.currency)}" maxlength="3"></label></div>
          <div style="margin-top:14px"><button class="btn primary" id="savehub" data-busy="Saving">Save</button></div></section>

        <section class="card panel" id="s-key"><h2>SerpApi key</h2><p class="lead">The sniper reads Google Flights through SerpApi. The free plan gives you 250 searches a month, which the sniper spreads evenly across the month.</p>
          <ol class="steps"><li><span>Go to <a href="https://serpapi.com/users/sign_up" target="_blank" rel="noopener">serpapi.com</a> and sign up (Google or GitHub sign-in works). Pick the free plan.</span></li>
          <li><span>Open <a href="https://serpapi.com/manage-api-key" target="_blank" rel="noopener">your API key page</a> and copy the key.</span></li>
          <li><span>Paste it below. It's checked with SerpApi, then stored encrypted. Only the sniper uses it, and checking your balance doesn't cost a search.</span></li></ol>
          ${S.me.key.set ? `<div class="kv"><span>Key <b>••••${esc(S.me.key.last4)}</b></span>${q ? `<span>Plan <b>${esc(q.plan || "?")}</b></span><span>Left <b>${q.left}</b> / ${q.per_month || "?"}</span><span>Renews <b>${q.renews ? fmtDay(q.renews) : "?"}</b></span>` : ""}</div>` : ""}
          <div class="copy" style="margin-top:14px"><input class="input mono" id="key" type="password" placeholder="${S.me.key.set ? "Paste a new key to replace it" : "Your SerpApi key"}" autocomplete="off" spellcheck="false"><button class="btn primary" id="savekey" data-busy="Checking">Save & check</button></div>
          ${S.me.key.set ? `<div class="btns" style="margin-top:10px"><button class="btn ghost sm" id="refq">Refresh balance</button><button class="btn ghost sm danger" id="rmkey">Remove key</button></div>` : ""}</section>

        <section class="card panel" id="s-alerts"><h2>Phone alerts</h2><p class="lead">Pushes come through <b>ntfy</b>, a free notification app. No account needed: your topic name is your private channel.</p>
          <ol class="steps"><li><span>Install ntfy: <a href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a> · <a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a></span></li>
          <li><span>In the app, tap <b>+</b> to subscribe and enter the topic below exactly. Leave the server as ntfy.sh.</span></li>
          <li><span>Allow notifications, then hit <b>Send test</b>.</span></li></ol>
          <div class="row"><label class="field" style="flex:2 1 260px"><span>Topic</span><div class="copy"><input class="input mono" id="topic" value="${esc(nt.topic)}"><button class="btn" id="copyt" type="button">Copy</button><button class="btn ghost" id="newt" type="button" title="Make a new random topic">New</button></div><small>Anyone who knows the topic can read it, so keep it random.</small></label>
          <label class="field" style="flex:1 1 200px"><span>Server</span><input class="input" id="server" value="${esc(nt.server)}"><small>Only change this if you self-host ntfy</small></label></div>
          <div class="btns" style="margin-top:14px"><button class="btn primary" id="savent" data-busy="Saving">Save</button><button class="btn" id="test" data-busy="Sending">Send test</button></div></section>

        <section class="card panel" id="s-prefs"><h2>Fare preferences</h2><p class="lead">Cheap airlines are fair game, but not silly itineraries.</p>
          <div class="field"><span>Stops each way</span><div class="seg" id="stops">${["Nonstop only", "Up to 1", "Up to 2"].map((l, i) => `<button type="button" data-v="${i}" class="${+p.max_stops === i ? "on" : ""}">${l}</button>`).join("")}</div></div>
          <div class="grid2" style="margin-top:14px">
            <label class="field"><span>Longest layover (hours)</span><input class="input" type="number" min="1" max="24" step="0.5" id="lay" value="${p.max_layover_hours}"><small>Overnight layovers are always skipped</small></label>
            <label class="field"><span>Preferred airline</span><input class="input" id="pa" value="${esc(p.prefer_airline)}" placeholder="e.g. American"><small>Got status? It's picked when it's nearly as cheap</small></label>
            <label class="field"><span>…if within ($)</span><input class="input" type="number" min="0" id="pw" value="${p.prefer_within}"></label>
            <label class="field"><span>…or within (%)</span><input class="input" type="number" min="0" max="100" id="pp" value="${p.prefer_within_pct}"></label>
          </div>
          <div style="margin-top:14px"><button class="btn primary" id="saveprefs" data-busy="Saving">Save</button></div></section>

        <section class="card panel" id="s-budget"><h2>Search budget</h2><p class="lead">Each day the sniper uses (searches left − reserve) ÷ (days until your plan renews), up to the daily max. The reserve stays free for "Check now".</p>
          <div class="grid2"><label class="field"><span>Reserve</span><input class="input" type="number" min="0" id="res" value="${st.budget.reserve}"></label>
          <label class="field"><span>Max per day</span><input class="input" type="number" min="1" max="50" id="cap" value="${st.budget.cap}"></label></div>
          <div style="margin-top:14px"><button class="btn primary" id="savebud" data-busy="Saving">Save</button></div></section>

        <section class="card panel" id="s-acct"><h2>Account</h2><p class="lead">Daily checks run after ${S.me.run_hour}:00 server time.</p>
          <div class="btns"><button class="btn" id="logout">Sign out</button><button class="btn ghost danger" id="delacct">Delete account</button></div></section>
      </div>
    </div>`;
  const save = (btn, body, msg = "Saved") => busy(btn, async () => { S.me = await api("/api/settings", { method: "PUT", body }); toast(msg); refreshPill(); });
  $("#savehub").onclick = (e) => save(e.currentTarget, { hub: $("#hub").value, currency: $("#cur").value });
  $("#savekey").onclick = (e) => busy(e.currentTarget, async () => {
    const key = $("#key").value.trim(); if (!key) throw new Error("Paste your key first");
    S.me = await api("/api/key", { method: "PUT", body: { key } }); toast(`Key works: ${S.me.quota.left} searches left`); renderShell();
  });
  if ($("#rmkey")) $("#rmkey").onclick = async () => { if (!confirm("Remove your SerpApi key? Checks stop until you add one.")) return; S.me = await api("/api/key", { method: "DELETE" }); renderShell(); };
  if ($("#refq")) $("#refq").onclick = (e) => busy(e.currentTarget, async () => { await api("/api/quota", { method: "POST" }); S.me = await api("/api/me"); renderShell(); });
  $("#copyt").onclick = () => { navigator.clipboard && navigator.clipboard.writeText($("#topic").value).then(() => toast("Copied"), () => toast("Couldn't copy", true)); };
  $("#newt").onclick = () => { const a = new Uint8Array(6); crypto.getRandomValues(a); $("#topic").value = "sniper-" + [...a].map((x) => x.toString(16).padStart(2, "0")).join(""); toast("New topic: save, then subscribe to it in the app"); };
  $("#savent").onclick = (e) => save(e.currentTarget, { ntfy: { topic: $("#topic").value, server: $("#server").value } });
  $("#test").onclick = (e) => busy(e.currentTarget, async () => {
    S.me = await api("/api/settings", { method: "PUT", body: { ntfy: { topic: $("#topic").value, server: $("#server").value } } });
    await api("/api/test-alert", { method: "POST" }); S.me = await api("/api/me"); toast("Sent. Check your phone");
  });
  let stops = +p.max_stops;
  $$("#stops button").forEach((b) => (b.onclick = () => { stops = +b.dataset.v; $$("#stops button").forEach((x) => x.classList.toggle("on", x === b)); }));
  $("#saveprefs").onclick = (e) => save(e.currentTarget, { prefs: { max_stops: stops, max_layover_hours: +$("#lay").value, prefer_airline: $("#pa").value, prefer_within: +$("#pw").value, prefer_within_pct: +$("#pp").value } });
  $("#savebud").onclick = (e) => save(e.currentTarget, { budget: { reserve: +$("#res").value, cap: +$("#cap").value } });
  $("#logout").onclick = async () => { await api("/api/logout", { method: "POST" }); S.me = null; location.hash = ""; renderAuth(); };
  $("#delacct").onclick = async () => {
    if (!confirm("Delete your account, trips, price history and stored key? This can't be undone.")) return;
    await api("/api/account", { method: "DELETE" }); S.me = null; location.hash = ""; renderAuth("up");
  };
  const h = location.hash.split("/")[2]; if (h) { const el = document.getElementById(h); if (el) el.scrollIntoView(); }
}

/* ---------- boot ---------- */
async function boot() {
  try { S.cfg = await api("/api/config"); } catch (_) { S.cfg = {}; }
  try { S.me = await api("/api/me"); }
  catch (e) { S.me = null; return renderAuth(); }
  try { S.trips = await api("/api/trips"); } catch (_) { S.trips = []; }
  renderShell();
}
window.addEventListener("hashchange", () => { if (S.me) renderShell(); });
boot();
