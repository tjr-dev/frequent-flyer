/* Frequent Flyer GUI: plain JS, no build step. */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const S = { me: null, trips: [], board: null, runs: [], cfg: {} };
const inWindow = () => !!(window.pywebview && window.pywebview.api);

/* ---------- api ---------- */
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || "GET",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Flyer": "1" },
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
const svg = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const I = {
  deals: svg('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
  trips: svg('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  cal: svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  bolt: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', 'stroke-width="2"'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.2"'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  star: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>',
};
const PLANE = "M12 2.5c.8 0 1.4.9 1.4 2.2v4.9l7.6 4.6v1.9l-7.6-2.3v4.6l2.2 1.7v1.5L12 20.8l-3.6.8v-1.5l2.2-1.7v-4.6L3 16.1v-1.9l7.6-4.6V4.7c0-1.3.6-2.2 1.4-2.2z";
const LOGO = `<svg class="brand-mark" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="var(--accent)"/><path d="${PLANE}" fill="var(--accent-ink)" transform="translate(12 12) rotate(45) scale(.68) translate(-12 -12)"/></svg>`;
const BRAND = `<span class="brand">${LOGO}<span>Frequent Flyer</span></span>`;

/* ---------- theme ---------- */
const THEMES = { midnight: "Midnight", black: "Black", light: "Light", system: "Match system" };
const lightMq = matchMedia("(prefers-color-scheme: light)");
function themePref() {
  if (S.me && S.me.settings.theme) return S.me.settings.theme;
  try { return localStorage.getItem("ff-theme") || "midnight"; } catch (_) { return "midnight"; }
}
function applyTheme(t = themePref()) {
  try { localStorage.setItem("ff-theme", t); } catch (_) { /* private mode */ }
  document.documentElement.dataset.theme = t === "system" ? (lightMq.matches ? "light" : "midnight") : t;
}
if (lightMq.addEventListener) lightMq.addEventListener("change", () => applyTheme());
applyTheme();

/* ---------- airports & places ---------- */
let AIR = null;
async function airportsDb() {
  if (AIR) return AIR;
  const d = await fetch("/static/airports.json").then((r) => r.json());
  const list = d.airports.map(([code, name, city, cc, lat, lon, size, reg]) => ({ code, name, city, cc, lat, lon, size, reg, town: (city || name).split(/[,(]/)[0].trim() }));
  AIR = { list, countries: d.countries, by: Object.fromEntries(list.map((a) => [a.code, a])) };
  return AIR;
}
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function miles(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 3959 * 2 * Math.asin(Math.sqrt(h));
}
const placeName = (a) => `${a.town}${a.reg ? ", " + a.reg : ""}`;
const placeLong = (a) => `${placeName(a)}, ${(AIR && AIR.countries[a.cc]) || a.cc}`;

function searchPlaces(q) {
  q = fold(q.trim());
  if (q.length < 2 || !AIR) return [];
  const out = [], seen = new Set();
  const exact = AIR.by[q.toUpperCase()];
  if (exact) { out.push({ kind: "airport", a: exact }); seen.add("a" + exact.code); }
  const towns = AIR.list.filter((a) => fold(a.town).startsWith(q) || fold(a.city).startsWith(q));
  towns.sort((x, y) => y.size - x.size || fold(x.town).length - fold(y.town).length);
  for (const a of towns) {
    const key = "p" + a.town + a.reg + a.cc;
    if (seen.has(key)) continue;
    seen.add(key);
    const n = AIR.list.filter((b) => b.cc === a.cc && b.town === a.town && b.reg === a.reg).length;
    out.push({ kind: "place", a, n });
    if (out.length >= 6) break;
  }
  if (out.length < 8) {
    for (const a of AIR.list) {
      if (seen.has("a" + a.code) || !(fold(a.name).includes(q))) continue;
      seen.add("a" + a.code); out.push({ kind: "airport", a });
      if (out.length >= 8) break;
    }
  }
  return out.slice(0, 8);
}

function nearby(center, radius) {
  return AIR.list.map((a) => ({ a, d: miles(center, a) })).filter((x) => x.d <= radius)
    .sort((x, y) => (x.d < 5 ? -1 : 0) - (y.d < 5 ? -1 : 0) || y.a.size - x.a.size || x.d - y.d).slice(0, 10);
}

// The airports picked by default: the major ones in range, else the closest one or two.
function defaultPick(center, radius, max) {
  const near = nearby(center, radius), big = near.filter((x) => x.a.size === 2);
  const pick = (big.length ? big : near.filter((x) => x.d <= 25).slice(0, 2)).slice(0, max).map((x) => x.a.code);
  return pick.length ? pick : [center.code];
}

/* A search box for a city or airport, plus the nearby airports as toggles.
   kind "hub": where you fly from (radius choice, up to 5 picked); "dest": where you're going (up to 4). */
function placePicker(root, { kind, codes = [], name = "", onChange = () => {} }) {
  const cfg = kind === "hub" ? { radius: 50, pick: 5, ph: "Your city, e.g. Los Angeles" } : { radius: 40, pick: 4, ph: "A city or airport, e.g. Mexico City" };
  let radius = cfg.radius, center = null, chosen = codes.slice(), label = name, items = [], hi = 0;
  root.innerHTML = `<div class="picker">
    <div class="pk-search">${I.search}<input class="input" autocomplete="off" spellcheck="false" placeholder="${cfg.ph}"><div class="pk-menu hidden" role="listbox"></div></div>
    <div class="pk-near hidden"><div class="pk-head"><span class="note">Airports to use <span class="faint">· tap to add or remove</span></span>
      ${kind === "hub" ? `<div class="seg sm" data-r>${[25, 50, 100].map((r) => `<button type="button" data-v="${r}">${r} mi</button>`).join("")}</div>` : ""}</div>
      <div class="chips pk-chips"></div></div></div>`;
  const input = $("input", root), menu = $(".pk-menu", root), near = $(".pk-near", root), chips = $(".pk-chips", root);
  const emit = () => onChange({ name: label, codes: chosen.slice() });

  function drawChips() {
    if (!center) { near.classList.add("hidden"); return; }
    near.classList.remove("hidden");
    const list = nearby(center, radius);
    for (const c of chosen) if (!list.some((x) => x.a.code === c) && AIR.by[c]) list.push({ a: AIR.by[c], d: miles(center, AIR.by[c]) });
    chips.innerHTML = list.map(({ a, d }) => `<button type="button" class="pchip ${chosen.includes(a.code) ? "on" : ""}" data-c="${a.code}" title="${esc(a.name)}">
      <b>${a.code}</b><span>${esc(a.town)}</span>${d >= 3 ? `<i>${Math.round(d)} mi</i>` : ""}</button>`).join("");
    $$(".pchip", chips).forEach((b) => (b.onclick = () => {
      const c = b.dataset.c;
      if (chosen.includes(c)) { if (chosen.length === 1) return toast("Keep at least one airport", true); chosen = chosen.filter((x) => x !== c); }
      else { if (chosen.length >= 7) return toast("Up to 7 airports", true); chosen.push(c); }
      drawChips(); emit();
    }));
    $$("[data-r] button", root).forEach((b) => b.classList.toggle("on", +b.dataset.v === radius));
  }
  function choose(item) {
    const a = item.a;
    center = a;
    label = item.kind === "place" ? placeName(a) : `${placeName(a)} (${a.code})`;
    input.value = label;
    chosen = item.kind === "place" ? defaultPick(a, radius, cfg.pick) : [a.code];
    menu.classList.add("hidden"); drawChips(); emit();
  }
  function drawMenu() {
    items = searchPlaces(input.value);
    if (!items.length) { menu.classList.add("hidden"); return; }
    hi = Math.min(hi, items.length - 1);
    menu.innerHTML = items.map((it, i) => `<div class="pk-item ${i === hi ? "hi" : ""}" data-i="${i}" role="option">
      ${it.kind === "place" ? `<span>${esc(placeLong(it.a))}</span><span class="faint">${it.n > 1 ? `${it.n} airports` : it.a.code}</span>`
        : `<span>${esc(it.a.name)} <span class="faint">${esc(placeName(it.a))}</span></span><b class="mono">${it.a.code}</b>`}</div>`).join("");
    menu.classList.remove("hidden");
    $$(".pk-item", menu).forEach((el) => (el.onmousedown = (e) => { e.preventDefault(); choose(items[+el.dataset.i]); }));
  }
  input.oninput = async () => { await airportsDb(); hi = 0; drawMenu(); };
  input.onfocus = () => { input.select(); airportsDb(); };
  input.onblur = () => setTimeout(() => { menu.classList.add("hidden"); if (center && !input.value.trim()) input.value = label; }, 120);
  input.onkeydown = (e) => {
    if (menu.classList.contains("hidden")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); hi = (hi + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length; drawMenu(); }
    else if (e.key === "Enter") { e.preventDefault(); if (items[hi]) choose(items[hi]); }
    else if (e.key === "Escape") { e.stopPropagation(); menu.classList.add("hidden"); }
  };
  $$("[data-r] button", root).forEach((b) => (b.onclick = () => {
    radius = +b.dataset.v;
    if (center) { chosen = defaultPick(center, radius, cfg.pick); emit(); }
    drawChips();
  }));
  if (codes.length) {
    airportsDb().then(() => {
      center = AIR.by[codes[0]] || null;
      input.value = label || (center ? placeName(center) : codes.join(", "));
      drawChips();
    }).catch(() => { input.value = label || codes.join(", "); });
  }
  return { get: () => ({ name: label, codes: chosen.slice() }) };
}

/* ---------- auth (shared server only) ---------- */
function renderAuth(mode = "in") {
  $("#app").innerHTML = `
  <div class="auth">
    <form class="auth-box" id="auth">
      ${BRAND}
      <h1>${mode === "in" ? "Sign in" : "Create an account"}</h1>
      <p class="muted">${mode === "in" ? "Cheap flights for the weekends you're free." : "You'll connect Google Flights next."}</p>
      <div class="seg" role="tablist"><button type="button" class="${mode === "in" ? "on" : ""}" data-mode="in">Sign in</button><button type="button" class="${mode === "up" ? "on" : ""}" data-mode="up">Create account</button></div>
      <div class="stack">
        <label class="field"><span>Username</span><input class="input" name="username" autocomplete="username" required minlength="3" maxlength="32"></label>
        <label class="field"><span>Password</span><input class="input" type="password" name="password" autocomplete="${mode === "in" ? "current-password" : "new-password"}" required minlength="${mode === "up" ? 8 : 1}"></label>
        ${mode === "up" && S.cfg.invite_required ? `<label class="field"><span>Invite code</span><input class="input" name="invite" required><small>Ask whoever runs this server.</small></label>` : ""}
        <button class="btn primary" data-busy="${mode === "in" ? "Signing in" : "Creating"}">${mode === "in" ? "Sign in" : "Create account"}</button>
      </div>
    </form>
  </div>`;
  $$("[data-mode]").forEach((b) => (b.onclick = () => renderAuth(b.dataset.mode)));
  $("#auth").onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    busy($("#auth button.primary"), async () => {
      await api(mode === "in" ? "/api/login" : "/api/signup", { method: "POST", body: f });
      await boot();
    });
  };
}

/* ---------- shell ---------- */
const ROUTES = { deals: ["Deals", I.deals], trips: ["Trips", I.trips], weekends: ["Weekends", I.cal], settings: ["Settings", I.gear] };
const ALIAS = { board: "deals", calendar: "weekends" };
const route = () => { const r = location.hash.replace(/^#\/?/, "").split("/")[0] || "deals"; return ALIAS[r] || (ROUTES[r] ? r : "deals"); };

function quotaPill() {
  const q = S.me.quota;
  if (!S.me.key.set || !q) return `<a class="quota" href="#/settings/s-key">Google Flights not connected</a>`;
  const per = q.per_month || 250, pct = Math.max(0, Math.min(100, (q.left ?? 0) / per * 100));
  return `<div class="quota" title="Searches left until ${esc(q.renews || "renewal")}"><span><b>${q.left ?? "?"}</b> / ${per} searches left</span><div class="bar"><i style="width:${pct}%"></i></div></div>`;
}

function renderShell() {
  const r = route();
  $("#app").innerHTML = `
  <div class="layout">
    <aside class="side">
      <a href="#/deals" style="text-decoration:none">${BRAND}</a>
      <nav class="nav">${Object.entries(ROUTES).map(([k, [n, ic]]) => `<a href="#/${k}" class="${k === r ? "on" : ""}">${ic}<span>${n}</span></a>`).join("")}</nav>
      <div class="side-foot">${quotaPill()}<div class="side-row"><span>v${esc(S.me.version || "")}</span></div></div>
    </aside>
    <main class="main"><div class="page" id="page"></div></main>
  </div>`;
  ({ deals: pageDeals, trips: pageTrips, weekends: pageWeekends, settings: pageSettings }[r])();
}
const refreshPill = () => { const p = $(".quota"); if (p) p.outerHTML = quotaPill(); };

/* ---------- deals ---------- */
function spark(hist) {
  if (!hist || hist.length < 2) return "";
  const w = 72, h = 22, lo = Math.min(...hist), hi = Math.max(...hist), span = hi - lo || 1;
  const pts = hist.map((v, i) => [i * (w - 6) / (hist.length - 1) + 3, h - 4 - (v - lo) / span * (h - 8)]);
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-label="Price history"><path d="M${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" L")}"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2"/></svg>`;
}

const shortRange = (a, b) => {
  const x = D(a), y = D(b);
  return x.getMonth() === y.getMonth() ? `${MON[x.getMonth()]} ${x.getDate()}–${y.getDate()}` : `${MON[x.getMonth()]} ${x.getDate()} – ${MON[y.getMonth()]} ${y.getDate()}`;
};

// One row per trip: its cheapest dates up top, every date range it was checked on underneath.
function groupCards(cards, trips) {
  const by = new Map();
  for (const c of cards) {
    if (!by.has(c.trip_id)) by.set(c.trip_id, []);
    by.get(c.trip_id).push(c);
  }
  const groups = [...by.values()].map((cs) => {
    cs.sort((x, y) => x.out.localeCompare(y.out));
    const best = cs.reduce((m, c) => (c.price !== null && (m.price === null || c.price < m.price) ? c : m), cs[0]);
    return { trip_id: best.trip_id, name: best.name, to: best.to, target: best.target, best, cards: cs, deal: cs.some((c) => c.deal) };
  });
  const unchecked = trips.filter((t) => t.want !== "paused" && !by.has(t.id))
    .map((t) => ({ trip_id: t.id, name: t.name, to: t.to, target: t.target, best: null, cards: [], deal: false }));
  const rank = (g) => (g.best && g.best.price !== null ? (g.target ? g.best.price / g.target : 2) : 9);
  groups.sort((x, y) => rank(x) - rank(y));
  return { groups, unchecked };
}

function fareGroup(g) {
  const c = g.best, deals = g.cards.filter((x) => x.deal);
  if (!c) {
    return `<div class="fare-group"><div class="fare"><span class="code">${esc(g.to.split(",")[0])}</span>
      <div style="min-width:0"><div class="f-name">${esc(g.name)}</div><div class="f-sub">Not checked yet</div></div>
      <span></span><div class="f-price muted">—<small>${g.target ? `target ${money(g.target)}` : "no target"}</small></div><span></span></div></div>`;
  }
  const hint = [];
  if (c.level) hint.push(`Google: ${c.level}${c.typical_lo ? ` (usually ${money(c.typical_lo)}–${money(c.typical_hi)})` : ""}`);
  if (c.cheapest && c.cheapest < c.price) hint.push(`cheapest ${money(c.cheapest)} on ${c.cheapest_airline}`);
  if (c.low && c.low < c.price) hint.push(`lowest seen ${money(c.low)}`);
  hint.push(`checked ${ago(c.checked)}`);
  const n = g.cards.length;
  const sub = [n > 1 ? `${deals.length ? `${deals.length} of ${n}` : n} date${n > 1 ? "s" : ""}${deals.length ? " under target" : " checked"}` : fmtRange(c.out, c.back),
               c.airline, stopsText(c.stops), c.level === "high" ? "Google: high" : ""].filter(Boolean);
  const chips = n > 1 ? `<div class="fdates">${g.cards.map((x) => {
    const tag = x.url ? "a" : "span", cls = `dchip${x.deal ? " deal" : ""}${x === c ? " best" : ""}`;
    const tip = `${fmtRange(x.out, x.back)}${x.airline ? ` · ${x.airline}` : ""}${x.level ? ` · Google: ${x.level}` : ""} · checked ${ago(x.checked)}`;
    return `<${tag} class="${cls}" ${x.url ? `href="${esc(x.url)}" target="_blank" rel="noopener"` : ""} title="${esc(tip)}">${esc(shortRange(x.out, x.back))}<b>${money(x.price)}</b></${tag}>`;
  }).join("")}</div>` : "";
  return `<div class="fare-group ${g.deal ? "deal" : ""}"><div class="fare ${g.deal ? "deal" : ""}" title="${esc(hint.join(" · "))}">
    <span class="code">${esc(g.to.split(",")[0])}</span>
    <div style="min-width:0"><div class="f-name">${g.deal ? '<span class="dot deal"></span>' : ""}${esc(g.name)}${c.level === "low" && !g.deal ? '<span class="pill low">low</span>' : ""}</div>
      <div class="f-sub">${esc(sub.join(" · "))}</div></div>
    <span class="f-spark">${spark(c.history)}</span>
    <div class="f-price">${n > 1 ? '<small class="from">from</small>' : ""}${money(c.price)}<small>${g.target ? `target ${money(g.target)}` : "no target"}</small></div>
    ${c.url ? `<a class="f-book" href="${esc(c.url)}" target="_blank" rel="noopener">Book ↗</a>` : "<span></span>"}
  </div>${chips}</div>`;
}

function setupSteps() {
  const st = S.me.settings;
  return [
    ["Where you fly from", "Pick your city. Nearby airports are added for you.", !!st.hub, "#/settings/s-hub", "Set home"],
    ["Connect Google Flights", "A free SerpApi key: 250 searches a month, about two minutes.", S.me.key.set, "#/settings/s-key", "Connect"],
    ["Phone alerts", "Get a push when a fare drops. Free ntfy app.", !!(st.ntfy && st.ntfy.tested), "#/settings/s-alerts", "Set up"],
    ["Somewhere to go", "A place, and roughly when.", S.trips.length > 0, "#/trips/new", "Add a trip"],
  ];
}
function setupList(steps) {
  return `<div class="list">${steps.map(([h, p, done, href, go]) =>
    `<a class="list-row ${done ? "done" : ""}" href="${href}"><span class="check"></span><div><b>${h}</b><div class="muted" style="font-size:12.5px">${p}</div></div><span class="go">${done ? "" : go + " →"}</span></a>`).join("")}</div>`;
}

async function pageDeals() {
  const page = $("#page");
  try { [S.board, S.trips, S.runs] = await Promise.all([api("/api/board"), api("/api/trips"), api("/api/runs")]); }
  catch (e) { return toast(e.message, true); }
  const steps = setupSteps(), todo = steps.filter((s) => !s[2]).length;
  if (todo === steps.length || (todo && !S.board.cards.length)) {
    page.innerHTML = `<div class="page-head"><div><h1>Welcome to Frequent Flyer</h1>
      <p>It watches Google Flights for the places you want to go, on the weekends you're free, and pings your phone when a fare is worth grabbing.${S.me.local ? " It keeps checking in the background, even with this window closed." : ""} ${todo} quick step${todo > 1 ? "s" : ""} to go.</p></div></div>${setupList(steps)}`;
    return;
  }
  const b = S.board, { groups, unchecked } = groupCards(b.cards, S.trips);
  const deals = groups.filter((g) => g.deal), rest = groups.filter((g) => !g.deal).concat(unchecked);
  const q = b.quota, per = (q && q.per_month) || 250;
  const nextRun = b.last_run === iso(new Date()) ? `tomorrow after ${b.run_hour}:00` : `today after ${b.run_hour}:00`;
  page.innerHTML = `
    <div class="page-head">
      <div><h1>${deals.length ? `${deals.length} trip${deals.length > 1 ? "s" : ""} under target` : "Deals"}</h1>
      <p>${groups.length + unchecked.length ? `Watching ${groups.length + unchecked.length} trip${groups.length + unchecked.length > 1 ? "s" : ""}. Next check ${nextRun}.` : "Fares show up here after the first check."}</p></div>
      <button class="btn primary" id="runnow" data-busy="Checking">${I.bolt}Check now</button>
    </div>
    ${todo ? `<div class="section-title">Finish setting up <span class="n">${steps.length - todo}/${steps.length}</span></div>${setupList(steps)}` : ""}
    <div class="list stats" style="margin-top:${todo ? "12px" : "0"}">
      <div><div class="k">Searches left</div><div class="v">${q ? q.left : "—"} <small>/ ${per}<span class="x">${q && q.renews ? ` · renews ${fmtDay(q.renews)}` : ""}</span></small></div><div class="bar"><i style="width:${q ? Math.max(1, Math.min(100, q.left / per * 100)) : 0}%"></i></div></div>
      <div><div class="k">Today's budget</div><div class="v">${b.budget} <small>searches</small></div></div>
      <div><div class="k">Last check</div><div class="v">${b.last_run ? ago(b.last_run) : "not yet"} <small class="x">· daily after ${b.run_hour}:00</small></div></div>
    </div>
    ${deals.length ? `<div class="section-title">Worth grabbing <span class="n">${deals.length}</span></div><div class="list">${deals.map(fareGroup).join("")}</div>` : ""}
    ${rest.length ? `<div class="section-title">Watching <span class="n">${rest.length}</span></div><div class="list">${rest.map(fareGroup).join("")}</div>` : ""}
    ${!b.cards.length && S.trips.length && S.me.key.set ? `<div class="card empty" style="margin-top:16px"><h3>Nothing checked yet</h3><p>Hit <b>Check now</b> to run the first search, or wait for the daily check.</p></div>` : ""}
    ${b.next.length ? `<div class="section-title">Checking next</div><div class="next-list">${b.next.map((n) => `<span class="next-chip"><b>${esc(n.to.split(",")[0])}</b>${esc(n.name)} <span class="muted">${fmtDay(n.out)} → ${fmtDay(n.back)}</span></span>`).join("")}</div>` : ""}
    ${S.runs.length ? `<div class="section-title">Recent checks</div><div class="list log">${S.runs.slice(0, 6).map(runRow).join("")}</div>` : ""}`;
  $("#runnow").onclick = () => runNow($("#runnow"));
}

function runRow(r) {
  const when = new Date(r.at);
  const lines = (r.lines || []).map((l) => l.error
    ? `<tr><td>${esc(l.trip)}</td><td class="muted">${fmtDay(l.out)} → ${fmtDay(l.back)}</td><td class="muted" colspan="2">${esc(l.error)}</td></tr>`
    : `<tr><td>${esc(l.trip)}</td><td class="muted">${fmtDay(l.out)} → ${fmtDay(l.back)}</td><td>${l.deal ? '<span class="pill deal">deal</span>' : ""}</td><td class="num">${money(l.price)}</td></tr>`).join("");
  return `<details><summary><b>${when.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</b>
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
        return route() === "deals" ? renderShell() : refreshPill();
      }
    }
    toast("Still running. Check back in a minute.");
  });
}

/* ---------- trips ---------- */
const WANT = { must: "Must go", keen: "Keen", maybe: "If cheap", paused: "Paused" };
const WANT_HINT = { must: "Checked every couple of days.", keen: "Checked every few days.", maybe: "Checked about every 10 days. Alerts only for a real bargain.", paused: "Not checked." };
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
    <div class="page-head"><div><h1>Trips</h1><p>Places you'd go. "Any free weekend" trips are checked across the weekends you're free; dated trips on exactly those days.</p></div>
    <button class="btn primary" id="add">${I.plus}Add trip</button></div>
    ${trips.length ? `<div class="list">${trips.map((t) => `
      <div class="list-row click trip-row ${t.want === "paused" ? "paused" : ""}" data-id="${t.id}" tabindex="0">
        <div style="min-width:0"><div><span class="t-name">${esc(t.name)}</span><span class="t-codes">${esc(t.to.replaceAll(",", " "))}</span></div><div class="t-sum">${tripSummary(t)}</div></div>
        <div class="t-right"><span class="pill ${t.want === "must" ? "must" : ""}">${WANT[t.want]}</span>
          <span class="t-price">${best[t.id] ? money(best[t.id].price) : "—"}<small>${t.target ? `target ${money(t.target)}` : "no target"}</small></span></div>
      </div>`).join("")}</div>`
    : `<div class="card empty"><h3>No trips yet</h3><p>Add somewhere you'd fly to: a city for any free weekend, or a festival on fixed dates.</p><button class="btn primary" id="add2" style="margin-top:10px">${I.plus}Add your first trip</button></div>`}`;
  $("#add").onclick = () => tripModal();
  const a2 = $("#add2"); if (a2) a2.onclick = () => tripModal();
  $$(".trip-row").forEach((el) => {
    const open = () => tripModal(S.trips.find((t) => t.id === +el.dataset.id));
    el.onclick = open; el.onkeydown = (e) => { if (e.key === "Enter") open(); };
  });
  if (location.hash.split("/")[2] === "new") { history.replaceState(null, "", "#/trips"); tripModal(); }
}

function tripModal(t) {
  const isNew = !t;
  t = t || { name: "", to: "", kind: "flex", want: "keen", min_nights: 0 };
  const NIGHTS = [0, 2, 3, 4, 5, 6, 7, 10, 14];
  if (!NIGHTS.includes(+t.min_nights)) NIGHTS.push(+t.min_nights);
  const scrim = document.createElement("div");
  scrim.className = "scrim";
  scrim.innerHTML = `<form class="card modal" id="tripf" autocomplete="off">
    <h2>${isNew ? "New trip" : esc(t.name)}</h2>
    <div class="stack">
      <div class="field"><span>Where to?</span><div id="dest"></div></div>
      <div class="field"><span>When?</span><div class="seg" id="kind"><button type="button" data-v="flex">Any free weekend</button><button type="button" data-v="dates">Specific dates</button></div></div>
      <div id="k-flex" class="field"><span>How long?</span><select class="input" name="min_nights">${NIGHTS.sort((a, b) => a - b).map((n) => `<option value="${n}" ${+t.min_nights === n ? "selected" : ""}>${n ? `At least ${n} nights` : "My usual weekend"}</option>`).join("")}</select>
        <small>Your usual weekend is set on the Weekends page. Longer trips leave a little earlier.</small></div>
      <div id="k-dates" class="row">
        <label class="field"><span>Leave</span><input class="input" type="date" name="out" value="${esc(t.out || "")}"></label>
        <label class="field"><span>Come back</span><input class="input" type="date" name="back" value="${esc(t.back || "")}"></label>
      </div>
      <label class="field"><span>Alert me under</span><div class="money"><span>${esc(money(0).replace(/[\d.,\s]/g, "") || "$")}</span><input class="input" type="number" min="0" step="1" name="target" value="${t.target ?? ""}" placeholder="e.g. 300"></div>
        <small>Round trip. Leave empty to be alerted whenever Google says the price is low.</small></label>
      <div class="field"><span>How much do you want to go?</span><div class="seg" id="want">${Object.entries(WANT).map(([k, v]) => `<button type="button" data-v="${k}">${v}</button>`).join("")}</div><small id="wanthint"></small></div>
      <details class="more"><summary>More options</summary><div class="stack" style="margin-top:12px">
        <label class="field"><span>Name</span><input class="input" name="name" value="${esc(t.name)}" maxlength="60" placeholder="Filled in from the place"></label>
        <div id="k-season" class="row">
          <label class="field"><span>Only from</span><input class="input" type="date" name="from" value="${esc(t.from || "")}"></label>
          <label class="field"><span>Until</span><input class="input" type="date" name="until" value="${esc(t.until || "")}"></label>
        </div>
        <label class="field"><span>Notes</span><input class="input" name="notes" value="${esc(t.notes || "")}" maxlength="500" placeholder="Optional"></label>
      </div></details>
      ${!isNew ? `<div class="preview" id="pv">Working out dates…</div>` : ""}
    </div>
    <div class="actions">
      <div>${!isNew ? `<button type="button" class="btn ghost danger" id="del">Delete</button>` : ""}</div>
      <div class="btns"><button type="button" class="btn" id="cancel">Cancel</button><button class="btn primary" data-busy="Saving">${isNew ? "Add trip" : "Save"}</button></div>
    </div>
  </form>`;
  document.body.append(scrim);
  let kind = t.kind, want = t.want, place = { name: t.name, codes: t.to ? t.to.split(",") : [] };
  const nameIn = $("input[name=name]", scrim);
  placePicker($("#dest", scrim), { kind: "dest", codes: place.codes, name: t.name, onChange: (p) => {
    if (!nameIn.value || nameIn.value === place.name) nameIn.value = p.name.replace(/ \([A-Z]{3}\)$/, "");
    place = p;
  } });
  const sync = () => {
    $$("#kind button", scrim).forEach((b) => b.classList.toggle("on", b.dataset.v === kind));
    $$("#want button", scrim).forEach((b) => b.classList.toggle("on", b.dataset.v === want));
    $("#k-flex", scrim).classList.toggle("hidden", kind !== "flex");
    $("#k-season", scrim).classList.toggle("hidden", kind !== "flex");
    $("#k-dates", scrim).classList.toggle("hidden", kind !== "dates");
    $("#wanthint", scrim).textContent = WANT_HINT[want];
  };
  $$("#kind button", scrim).forEach((b) => (b.onclick = () => { kind = b.dataset.v; sync(); }));
  $$("#want button", scrim).forEach((b) => (b.onclick = () => { want = b.dataset.v; sync(); }));
  sync();
  const close = () => { scrim.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  scrim.onmousedown = (e) => { if (e.target === scrim) close(); };
  $("#cancel", scrim).onclick = close;
  if (!isNew) {
    api(`/api/windows/${t.id}`).then((ws) => {
      $("#pv", scrim).textContent = !ws.length ? "No dates to check right now: no free weekends in range, or the dates have passed."
        : `Checks ${ws.length} date${ws.length > 1 ? "s" : ""}: ${ws.slice(0, 6).map((w) => `${fmtDay(w.out)}–${fmtDay(w.back)}`).join(", ")}${ws.length > 6 ? ", …" : ""}`;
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
    busy($("button.primary", scrim), async () => {
      if (!place.codes.length) throw new Error("Pick where you want to go");
      if (kind === "dates" && (!f.out || !f.back)) throw new Error("Pick when you leave and come back");
      const body = { name: (f.name || place.name || place.codes[0]).replace(/ \([A-Z]{3}\)$/, "").slice(0, 60), to: place.codes.join(","), kind, want, notes: f.notes || null,
        target: f.target === "" ? null : +f.target,
        out: f.out || null, back: f.back || null, from: f.from || null, until: f.until || null,
        min_nights: f.min_nights === "" || f.min_nights === undefined ? 0 : +f.min_nights };
      await api(isNew ? "/api/trips" : `/api/trips/${t.id}`, { method: isNew ? "POST" : "PUT", body });
      close(); toast(isNew ? "Trip added" : "Saved");
      route() === "trips" ? pageTrips() : renderShell();
    });
  };
  setTimeout(() => { const i = $("#dest input", scrim); if (isNew && i) i.focus(); }, 30);
}

/* ---------- weekends ---------- */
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

async function pageWeekends() {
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
    <div class="page-head"><div><h1>Weekends</h1><p>When you're free to fly. Tap a weekend once to <b>★ star</b> it (watched most closely), again to mark it <b>busy</b>, and again to clear.</p></div></div>
    <div class="card cal-controls">
      <label class="field"><span>I usually leave</span><select class="input" id="leave">${Object.entries(DAYS).map(([k, v]) => `<option value="${k}" ${av.leave_day === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="field"><span>…and come back</span><select class="input" id="backd"><option value="sun" ${av.back_day === "sun" ? "selected" : ""}>Sunday</option><option value="mon" ${av.back_day === "mon" ? "selected" : ""}>Monday</option></select></label>
      <label class="field"><span>Free from</span><input class="input" type="date" id="from" value="${esc(av.from || "")}"></label>
      <label class="field"><span>Until</span><input class="input" type="date" id="to" value="${esc(av.to || "")}"></label>
    </div>
    <div class="card panel" style="margin-top:12px">
      <div class="row" style="align-items:flex-end">
        <label class="field" style="flex:0 1 220px"><span>Days off work</span><input class="input" type="date" id="dayoff"></label>
        <button class="btn" id="adddo" style="flex:0 0 auto">${I.plus}Add</button>
        <div class="note" style="flex:1 1 260px">A Monday off stretches that weekend to Monday; a Friday off lets you leave Thursday.</div>
      </div>
      <div class="chips" style="margin-top:12px">${[...days].sort().map((d) => `<span class="chip">${fmtDay(d)}<button data-rm="${d}" title="Remove">×</button></span>`).join("") || '<span class="note">None yet</span>'}</div>
    </div>
    <div class="legend"><span><i></i>Free</span><span><i class="star"></i>Starred</span><span><i class="off"></i>Busy</span><span><i class="lg-trip"></i>Trip booked in</span></div>
    <div class="months">${Object.values(months).map((sats) => `
      <section class="card month"><h3>${MONTH[sats[0].getMonth()]} <span class="faint" style="font-weight:400">${sats[0].getFullYear()}</span></h3>
      ${sats.map((sat) => {
        const k = iso(sat), stt = av.weekends[k] || "", trip = tripOn(sat);
        const mon = iso(addDays(sat, 2)), fri = iso(addDays(sat, -1));
        const hol = days.has(mon) ? "+Mon" : days.has(fri) ? "+Fri" : "";
        return `<button class="wk ${stt}" data-sat="${k}"><span class="dates">${wkLabel(sat)}</span>
          ${hol ? `<span class="hol">${hol}</span>` : ""}${trip ? `<span class="trip-tag">${esc(trip.name)}</span>` : ""}
          <span class="tag">${stt === "star" ? I.star + "Starred" : stt === "off" ? "Busy" : ""}</span></button>`;
      }).join("")}</section>`).join("")}</div>`;
  $$(".wk").forEach((b) => (b.onclick = () => {
    const k = b.dataset.sat, cur = av.weekends[k] || "";
    const next = { "": "star", star: "off", off: "" }[cur];
    if (next) av.weekends[k] = next; else delete av.weekends[k];
    b.className = `wk ${next}`;
    $(".tag", b).innerHTML = next === "star" ? I.star + "Starred" : next === "off" ? "Busy" : "";
    saveAvailability(av, true);
  }));
  $("#leave").onchange = (e) => { av.leave_day = e.target.value; saveAvailability(av); };
  $("#backd").onchange = (e) => { av.back_day = e.target.value; saveAvailability(av); };
  $("#from").onchange = (e) => { av.from = e.target.value || null; saveAvailability(av); setTimeout(pageWeekends, 600); };
  $("#to").onchange = (e) => { av.to = e.target.value || null; saveAvailability(av); setTimeout(pageWeekends, 600); };
  $("#adddo").onclick = () => {
    const v = $("#dayoff").value; if (!v) return toast("Pick a date first", true);
    av.days_off = [...new Set([...(av.days_off || []), v])]; saveAvailability(av); setTimeout(pageWeekends, 600);
  };
  $$("[data-rm]").forEach((b) => (b.onclick = () => { av.days_off = av.days_off.filter((d) => d !== b.dataset.rm); saveAvailability(av); setTimeout(pageWeekends, 600); }));
}

/* ---------- settings ---------- */
function pageSettings() {
  const st = S.me.settings, q = S.me.quota, p = st.prefs, nt = st.ntfy;
  const toc = [["s-hub", "Home"], ["s-key", "Google Flights"], ["s-alerts", "Phone alerts"], ["s-look", "Appearance"], ["s-adv", "Fare rules"], S.me.local ? ["s-app", "App"] : ["s-acct", "Account"]];
  $("#page").innerHTML = `
    <div class="page-head"><div><h1>Settings</h1><p>${S.me.local ? "Everything stays on this computer." : `Signed in as <b>${esc(S.me.username)}</b>.`}</p></div></div>
    <div class="settings">
      <nav class="toc">${toc.map(([id, n]) => `<a href="#/settings/${id}">${n}</a>`).join("")}</nav>
      <div class="stack" style="gap:12px">
        <section class="card panel" id="s-hub"><h2>Where you fly from</h2><p class="lead">Pick your city. Every search flies out of the airports below; more airports find more fares and cost nothing extra.</p>
          <div id="hubpick"></div>
          <div class="row" style="margin-top:14px;align-items:flex-end"><label class="field" style="flex:0 1 110px"><span>Currency</span><input class="input code" id="cur" value="${esc(st.currency)}" maxlength="3"></label>
          <div style="flex:1 1 auto"><button class="btn primary" id="savehub" data-busy="Saving">Save</button></div></div></section>

        <section class="card panel" id="s-key"><h2>Connect Google Flights</h2><p class="lead">Frequent Flyer reads Google Flights through SerpApi. Its free plan gives you 250 searches a month, which Frequent Flyer spreads across the month.</p>
          <ol class="steps"><li><span>Sign up at <a href="https://serpapi.com/users/sign_up" target="_blank" rel="noopener">serpapi.com</a> (Google or GitHub sign-in is quickest) and pick the free plan.</span></li>
          <li><span>Open <a href="https://serpapi.com/manage-api-key" target="_blank" rel="noopener">your API key page</a> and copy the key.</span></li>
          <li><span>Paste it below and hit <b>Connect</b>. Checking it doesn't use a search.</span></li></ol>
          ${S.me.key.set ? `<div class="kv"><span>Connected <b>••••${esc(S.me.key.last4)}</b></span>${q ? `<span>Plan <b>${esc(q.plan || "?")}</b></span><span>Left <b>${q.left}</b> / ${q.per_month || "?"}</span><span>Renews <b>${q.renews ? fmtDay(q.renews) : "?"}</b></span>` : ""}</div>` : ""}
          <div class="copy" style="margin-top:12px"><input class="input mono" id="key" type="password" placeholder="${S.me.key.set ? "Paste a new key to replace it" : "Your SerpApi key"}" autocomplete="off" spellcheck="false"><button class="btn primary" id="savekey" data-busy="Checking">Connect</button></div>
          ${S.me.key.set ? `<div class="btns" style="margin-top:10px"><button class="btn ghost sm" id="refq">Refresh balance</button><button class="btn ghost sm danger" id="rmkey">Disconnect</button></div>` : ""}</section>

        <section class="card panel" id="s-alerts"><h2>Phone alerts</h2><p class="lead">Deals arrive as push notifications through <b>ntfy</b>, a free app. No account: the topic below is your private channel.</p>
          <ol class="steps"><li><span>Install ntfy: <a href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a> · <a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a></span></li>
          <li><span>Tap <b>+</b>, paste the topic below exactly, and subscribe.</span></li>
          <li><span>Allow notifications, then hit <b>Send test</b>.</span></li></ol>
          <div class="field"><span>Your topic</span><div class="copy"><input class="input mono" id="topic" value="${esc(nt.topic)}"><button class="btn" id="copyt" type="button">Copy</button><button class="btn" id="test" data-busy="Sending">Send test</button></div>
            <small>${nt.tested ? '<span class="ok">✓ Test sent.</span> ' : ""}Anyone who knows the topic can read your alerts, so keep it random.</small></div>
          <details class="more" style="margin-top:12px"><summary>More options</summary><div class="stack" style="margin-top:12px">
            <label class="field"><span>Server</span><input class="input" id="server" value="${esc(nt.server)}"><small>Only change this if you run your own ntfy server.</small></label>
            <div class="btns"><button class="btn" id="newt" type="button">Make a new topic</button><button class="btn primary" id="savent" data-busy="Saving">Save</button></div></div></details></section>

        <section class="card panel" id="s-look"><h2>Appearance</h2>
          <div class="seg" id="theme" style="margin-top:8px">${Object.entries(THEMES).map(([k, v]) => `<button type="button" data-v="${k}" class="${themePref() === k ? "on" : ""}">${v}</button>`).join("")}</div></section>

        <section class="card panel" id="s-adv"><h2>Fare rules</h2><p class="lead">Cheap airlines are fair game, silly itineraries aren't. The defaults work for most people.</p>
          <div class="field"><span>Stops each way</span><div class="seg" id="stops">${["Nonstop only", "Up to 1", "Up to 2"].map((l, i) => `<button type="button" data-v="${i}" class="${+p.max_stops === i ? "on" : ""}">${l}</button>`).join("")}</div></div>
          <div class="grid2" style="margin-top:14px">
            <label class="field"><span>Longest layover (hours)</span><input class="input" type="number" min="1" max="24" step="0.5" id="lay" value="${p.max_layover_hours}"><small>Overnight layovers are always skipped.</small></label>
            <label class="field"><span>Favourite airline</span><input class="input" id="pa" value="${esc(p.prefer_airline)}" placeholder="e.g. American"><small>Got status? It's picked when it's close to the cheapest.</small></label>
          </div>
          <details class="more" style="margin-top:12px"><summary>More options</summary><div class="grid2" style="margin-top:12px">
            <label class="field"><span>"Close" means within ($)</span><input class="input" type="number" min="0" id="pw" value="${p.prefer_within}"></label>
            <label class="field"><span>…or within (%)</span><input class="input" type="number" min="0" max="100" id="pp" value="${p.prefer_within_pct}"></label>
            <label class="field"><span>Searches kept for "Check now"</span><input class="input" type="number" min="0" id="res" value="${st.budget.reserve}"></label>
            <label class="field"><span>Most searches per day</span><input class="input" type="number" min="1" max="50" id="cap" value="${st.budget.cap}"></label>
          </div></details>
          <div style="margin-top:14px"><button class="btn primary" id="saveprefs" data-busy="Saving">Save</button></div></section>

        ${S.me.local ? `<section class="card panel" id="s-app"><h2>App</h2><p class="lead">${inWindow() ? "Closing this window keeps Frequent Flyer checking in the background." : "Frequent Flyer keeps checking in the background when this tab is closed."} Checks run once a day after ${S.me.run_hour}:00 while your computer is awake, and catch up when it wakes.</p>
          <div class="field"><span>Start when I log in</span><div class="seg" id="autostart"><button type="button" data-v="1">On</button><button type="button" data-v="0">Off</button></div><small id="autonote">Recommended, so checks keep happening after a restart.</small></div>
          <div class="kv" style="margin-top:14px"><span>Version <b id="appver">…</b></span><span>Data <b class="mono" id="appdata" style="word-break:break-all">…</b></span></div>
          <div class="btns" style="margin-top:14px"><button class="btn" id="quitapp">Quit Frequent Flyer</button><button class="btn ghost danger" id="delacct">Erase all my data</button></div></section>`
        : `<section class="card panel" id="s-acct"><h2>Account</h2><p class="lead">Daily checks run after ${S.me.run_hour}:00 server time.</p>
          <div class="btns"><button class="btn" id="logout">Sign out</button><button class="btn ghost danger" id="delacct">Delete account</button></div></section>`}
      </div>
    </div>`;
  const save = (btn, body, msg = "Saved") => busy(btn, async () => { S.me = await api("/api/settings", { method: "PUT", body }); toast(msg); refreshPill(); });
  const hub = placePicker($("#hubpick"), { kind: "hub", codes: st.hub ? st.hub.split(",") : [], name: st.hub_name });
  $("#savehub").onclick = (e) => {
    const h = hub.get();
    if (!h.codes.length) return toast("Search for your city first", true);
    save(e.currentTarget, { hub: h.codes.join(","), hub_name: h.name, currency: $("#cur").value });
  };
  $("#savekey").onclick = (e) => busy(e.currentTarget, async () => {
    const key = $("#key").value.trim(); if (!key) throw new Error("Paste your key first");
    S.me = await api("/api/key", { method: "PUT", body: { key } }); toast(`Connected: ${S.me.quota.left} searches left`); renderShell();
  });
  if ($("#rmkey")) $("#rmkey").onclick = async () => { if (!confirm("Disconnect Google Flights? Checks stop until you add a key again.")) return; S.me = await api("/api/key", { method: "DELETE" }); renderShell(); };
  if ($("#refq")) $("#refq").onclick = (e) => busy(e.currentTarget, async () => { await api("/api/quota", { method: "POST" }); S.me = await api("/api/me"); renderShell(); });
  $("#copyt").onclick = () => { navigator.clipboard && navigator.clipboard.writeText($("#topic").value).then(() => toast("Copied"), () => toast("Couldn't copy", true)); };
  $("#newt").onclick = () => { const a = new Uint8Array(6); crypto.getRandomValues(a); $("#topic").value = "flyer-" + [...a].map((x) => x.toString(16).padStart(2, "0")).join(""); toast("New topic: save it, then subscribe to it in ntfy"); };
  $("#savent").onclick = (e) => save(e.currentTarget, { ntfy: { topic: $("#topic").value, server: $("#server").value } });
  $("#test").onclick = (e) => busy(e.currentTarget, async () => {
    S.me = await api("/api/settings", { method: "PUT", body: { ntfy: { topic: $("#topic").value, server: $("#server").value } } });
    await api("/api/test-alert", { method: "POST" }); S.me = await api("/api/me"); toast("Sent. Check your phone");
  });
  $$("#theme button").forEach((b) => (b.onclick = async () => {
    $$("#theme button").forEach((x) => x.classList.toggle("on", x === b));
    S.me.settings.theme = b.dataset.v; applyTheme(b.dataset.v);
    try { S.me = await api("/api/settings", { method: "PUT", body: { theme: b.dataset.v } }); } catch (err) { toast(err.message, true); }
  }));
  let stops = +p.max_stops;
  $$("#stops button").forEach((b) => (b.onclick = () => { stops = +b.dataset.v; $$("#stops button").forEach((x) => x.classList.toggle("on", x === b)); }));
  $("#saveprefs").onclick = (e) => save(e.currentTarget, {
    prefs: { max_stops: stops, max_layover_hours: +$("#lay").value, prefer_airline: $("#pa").value, prefer_within: +$("#pw").value, prefer_within_pct: +$("#pp").value },
    budget: { reserve: +$("#res").value, cap: +$("#cap").value } });
  if (S.me.local) appSection();
  if ($("#logout")) $("#logout").onclick = async () => { await api("/api/logout", { method: "POST" }); S.me = null; location.hash = ""; renderAuth(); };
  $("#delacct").onclick = async () => {
    if (!confirm(S.me.local ? "Erase your trips, weekends, price history, settings and Google Flights key? This can't be undone." : "Delete your account, trips, price history and stored key? This can't be undone.")) return;
    await api("/api/account", { method: "DELETE" });
    if (S.me.local) { location.hash = "#/deals"; return boot(); }
    S.me = null; location.hash = ""; renderAuth("up");
  };
  const h = location.hash.split("/")[2]; if (h) { const el = document.getElementById(h); if (el) el.scrollIntoView(); }
}

async function appSection() {
  const seg = $("#autostart"), note = $("#autonote");
  const show = (a) => {
    $("#appver").textContent = a.version; $("#appdata").textContent = a.data;
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", (b.dataset.v === "1") === a.autostart));
    if (!a.autostart_supported) { seg.querySelectorAll("button").forEach((b) => (b.disabled = true)); note.textContent = "Only available in the downloaded app."; }
  };
  try { show(await api("/api/app")); } catch (e) { return; }
  seg.onclick = async (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    try { show(await api("/api/app/autostart", { method: "PUT", body: { on: b.dataset.v === "1" } })); toast(b.dataset.v === "1" ? "Starts when you log in" : "Won't start when you log in"); }
    catch (err) { toast(err.message, true); }
  };
  $("#quitapp").onclick = async () => {
    if (!confirm("Quit Frequent Flyer? Checks stop until you open it again.")) return;
    try { await api("/api/app/quit", { method: "POST" }); } catch (err) { return toast(err.message, true); }
    if (inWindow()) return window.pywebview.api.close();
    document.body.innerHTML = `<div class="auth"><div class="auth-box">${BRAND}<h1>Frequent Flyer stopped</h1><p class="muted">Open the app again to restart it. You can close this tab.</p></div></div>`;
  };
}

/* ---------- boot ---------- */
async function boot() {
  try { S.cfg = await api("/api/config"); } catch (_) { S.cfg = {}; }
  try { S.me = await api("/api/me"); }
  catch (e) { S.me = null; return renderAuth(); }
  applyTheme();
  try { S.trips = await api("/api/trips"); } catch (_) { S.trips = []; }
  renderShell();
}
window.addEventListener("hashchange", () => { if (S.me) renderShell(); });
boot();
