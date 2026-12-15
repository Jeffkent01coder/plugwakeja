// Plug wa Keja app. A small single-page app served at /m/ by the same Worker as the website.
// Data comes from /m/api/*; sign-in, saving, messages, reports and posting use the website's own endpoints.
"use strict";
(() => {
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const view = $("#view");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const kes = (n) => "KES " + Number(n || 0).toLocaleString("en-KE");
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const cap = window.Capacitor;
// Tell the server this web view is the Android app, so website Google links use the app's sign-in.
if (cap && cap.isNativePlatform && cap.isNativePlatform()) document.cookie = "pwk_app=1; path=/; max-age=31536000; secure; samesite=lax";
const P = cap && cap.Plugins || {};

// ---------- icons (outline) ----------
const I = {
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  search: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.2 15.2 4.55 4.55"/>',
  filter: '<path d="M4 6h4m4 0h8M4 12h9m4 0h3M4 18h2m4 0h10"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  key: '<circle cx="8" cy="16" r="4"/><path d="m11 13 9-9m-4 4 3 3m-6 0 2 2"/>',
  home: '<path d="m3 10 9-7 9 7M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9m-9 11v-6h4v6"/>',
  land: '<path d="m3 8 6-3 6 3 6-3v12l-6 3-6-3-6 3V8Zm6-3v12m6-9v12"/>',
  shop: '<path d="M5 11v9h14v-9M3 9l2-5h14l2 5v1a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0A2.25 2.25 0 0 1 3 10V9Zm7 11v-5h4v5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1a6.5 6.5 0 0 1 13 0v1m1-15a3.5 3.5 0 0 1 0 7m2 2a5.5 5.5 0 0 1 3 5v1"/>',
  truck: '<path d="M2 16V6h12v10m0-7h4l4 4v3h-3M2 16h2m4 0h7"/><circle cx="6" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  bed: '<path d="M3 18V7M3 13h18v5M21 13a3 3 0 0 0-3-3h-7v3"/><circle cx="7" cy="10.5" r="1.5"/>',
  bath: '<path d="M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M6 12V6a2 2 0 0 1 4 0"/>',
  sofa: '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  wa: '<path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.5c.3 2.5 2.7 5 5.5 5.5l1-1.4-2-1-1 .8a5 5 0 0 1-2-2l.8-1-1-2z"/>',
  msg: '<path d="M4 5h16v11H8l-4 4z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  wallet: '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 7l12-4v4M17 13h.01"/>',
  check: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7v.5M12 17h.01"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  send: '<path d="M4 12l16-8-6 16-2-7z"/><path d="M12 13l8-9"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  moon: '<path d="M20.5 14.4A8.7 8.7 0 0 1 9.6 3.5a8.7 8.7 0 1 0 10.9 10.9ZM17 3v6m-3-3h6"/>',
};
const ic = (n, cls = "") => `<svg viewBox="0 0 24 24"${cls ? ` class="${cls}"` : ""} aria-hidden="true">${I[n] || ""}</svg>`;

// ---------- network ----------
const net = $("#net");
addEventListener("offline", () => (net.hidden = false));
addEventListener("online", () => (net.hidden = true));
if (!navigator.onLine) net.hidden = false;
const memo = new Map(); // listing lists fetched in the last minute, so switching tabs doesn't wait on the network
function api(path) {
  if (!/^\/m\/api\/(search|cards)\?/.test(path)) return apiNet(path);
  const h = memo.get(path);
  if (h && Date.now() - h.t < 60000) return h.p;
  const p = apiNet(path).catch((e) => { memo.delete(path); throw e; });
  memo.set(path, { t: Date.now(), p });
  return p;
}
async function apiNet(path) {
  const r = await fetch(path, { credentials: "same-origin", headers: { accept: "application/json" } });
  if (!r.ok && r.status !== 404) throw new Error("HTTP " + r.status);
  return r.json();
}
// Posts a form to one of the website's own endpoints. Returns the final page so we can read the outcome.
async function send(url, data) {
  const fd = data instanceof FormData ? data : Object.entries(data).reduce((f, [k, v]) => (Array.isArray(v) ? v.forEach((x) => f.append(k, x)) : f.append(k, v), f), new FormData());
  const r = await fetch(url, { method: "POST", body: fd, credentials: "same-origin" });
  const text = r.headers.get("content-type")?.includes("json") ? null : await r.text();
  return { ok: r.ok, status: r.status, url: new URL(r.url).pathname + new URL(r.url).search, text, res: r };
}
const pageError = (html) => { const d = new DOMParser().parseFromString(html || "", "text/html"); return $(".note-warn", d)?.textContent.trim() || ""; };

let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2600); }

// ---------- shared state ----------
const S = {
  me: undefined, saved: new Set(), locs: null, types: null,
  search: Object.assign({ q: "", deal: "", type: "", loc: "", beds: "", guests: "", min: "", max: "", lister: "", viewing: "", verified: "", sort: "new" }, store.get("pwk_search", {})),
};
const recent = { get: () => store.get("pwk_recent", []), add(id) { store.set("pwk_recent", [id, ...recent.get().filter((x) => x !== id)].slice(0, 20)); } };
async function loadMe(force) {
  if (S.me !== undefined && !force) return S.me;
  try { const d = await api("/m/api/me"); S.google = !!d.google || S.google; S.push = !!d.push; S.me = d.user ? d : null; S.saved = new Set((d.saved || []).map((x) => x.id)); } catch { S.me = S.me || null; }
  badge();
  return S.me;
}
async function loadLocs() {
  if (S.locs) return S.locs;
  const c = store.get("pwk_locs", null);
  const fetchLocs = async () => { const d = await api("/m/api/locations"); S.locs = d.items; S.types = d.types; store.set("pwk_locs", { at: Date.now(), items: d.items, types: d.types }); };
  if (c && c.items) { S.locs = c.items; S.types = c.types; if (Date.now() - c.at > 86400000) fetchLocs().catch(() => {}); return S.locs; }
  try { const d = await api("/m/api/locations"); S.locs = d.items; S.types = d.types; store.set("pwk_locs", { at: Date.now(), items: d.items, types: d.types }); }
  catch { S.locs = c?.items || []; S.types = c?.types || []; }
  return S.locs;
}
const locLabel = (v) => {
  if (!v) return "All Kenya";
  if (v.startsWith("county:")) return v.slice(7) + " County";
  const L = S.locs || [];
  if (v.startsWith("town:")) return L.find((l) => l.town_slug === v.slice(5))?.town || "Town";
  const l = L.find((x) => x.slug === v);
  return l ? (l.level === "town" ? l.town : l.name) : "Area";
};
// Red counters: messages on the chat icon, account updates on the bell, and both together on the Account tab.
function badge() {
  const n = S.me?.unread ?? (S.me?.inbox || []).filter((m) => m.unread).length, notes = S.me?.notes || 0, cap = (x) => (x > 99 ? "99+" : x);
  $$(".msgs .dot").forEach((d) => { d.textContent = cap(n); d.hidden = !n; });
  $$(".bell .dot").forEach((d) => { d.textContent = cap(notes); d.hidden = !notes; });
  const tab = $('.tabs a[data-tab="account"]');
  if (tab) {
    let b = $(".tn", tab);
    if (!b) { b = document.createElement("b"); b.className = "tn"; tab.append(b); }
    b.textContent = cap(n + notes); b.hidden = !(n + notes);
    tab.setAttribute("aria-label", n + notes ? `Account, ${n + notes} new` : "Account");
  }
}

// ---------- cards ----------
const typeLine = (x) => (["land", "commercial"].includes(x.type) ? x.typeName : x.beds ? `${x.beds} bed ${String(x.typeName).toLowerCase()}` : x.typeName);
function cardHtml(x, i = 99) {
  return `<a class="card" href="/m/p/${x.id}" data-id="${x.id}">
<div class="ph">${x.photo ? `<img src="${x.photo}" alt=""${i < 4 ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" onload="this.classList.add('ok')">` : `<div class="noph">No photo</div>`}
<button class="save${S.saved.has(x.id) ? " on" : ""}" data-save="${x.id}" aria-label="Save">${ic("heart")}</button></div>
<div class="price">${kes(x.price)}${x.deal === "rent" ? "<small>/mo</small>" : x.deal === "stay" ? "<small>/night</small>" : ""}</div>
<div class="meta">${esc(x.deal === "stay" ? `${typeLine(x)} · ${x.guests} guest${x.guests > 1 ? "s" : ""}` : typeLine(x))}</div>
<div class="loc">${ic("pin")}${esc(x.where)}</div>
<div class="badges">${x.deal === "stay" ? `<span class="bdg">BnB</span>` : x.fee ? `<span class="bdg fee">Viewing ${kes(x.fee)}</span>` : `<span class="bdg free">Free viewing</span>`}${x.verified ? `<span class="bdg ver">✓ Identity verified</span>` : ""}</div></a>`;
}
const skeleton = (n) => Array.from({ length: n }, () => `<div class="card skel"><div class="ph"></div><div class="ln"></div><div class="ln s"></div></div>`).join("");

// A results list that loads 20 at a time as you scroll.
function feed(el, query, onTotal) {
  let page = 0, busy = false, done = false;
  const grid = $(".grid", el), more = $(".more", el);
  grid.innerHTML = skeleton(6);
  async function next() {
    if (busy || done) return;
    busy = true; more.hidden = true;
    try {
      const d = await api(`/m/api/search?${query()}&page=${page + 1}`);
      if (page === 0) grid.innerHTML = "";
      page++;
      const first = page === 1;
      grid.insertAdjacentHTML("beforeend", d.items.map((x, i) => cardHtml(x, first ? i : 99)).join(""));
      done = !d.more;
      onTotal && onTotal(d.total);
      if (page === 1 && !d.items.length) grid.innerHTML = "";
      more.hidden = done;
      $(".empty", el) && ($(".empty", el).hidden = !!d.total);
    } catch {
      if (page === 0) grid.innerHTML = "";
      more.hidden = false; more.textContent = "Could not load. Tap to try again";
    }
    busy = false;
  }
  more.onclick = () => { more.textContent = "Show more"; next(); };
  const io = new IntersectionObserver((e) => e[0].isIntersecting && next(), { rootMargin: "600px" });
  io.observe(more);
  next();
  return { reset() { page = 0; done = false; grid.innerHTML = skeleton(6); next(); } };
}

// Save buttons anywhere
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-save]");
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = +b.dataset.save;
  const r = await fetch("/favourite", { method: "POST", body: new URLSearchParams({ listing: id }), headers: { "x-fetch": "1" }, credentials: "same-origin" }).catch(() => null);
  if (!r) return toast("No connection. Try again.");
  if (r.status === 401) return go(`/m/login?next=${encodeURIComponent(location.pathname)}`);
  const d = await r.json();
  d.saved ? S.saved.add(id) : S.saved.delete(id);
  $$(`[data-save="${id}"]`).forEach((x) => x.classList.toggle("on", d.saved));
  toast(d.saved ? "Saved" : "Removed from saved");
  if (S.me) loadMe(true);
}, true);

// ---------- router ----------
const routes = [
  [/^\/m\/?$/, home, "home", true],
  [/^\/m\/search$/, searchScreen, "search", true],
  [/^\/m\/p\/(\d+)$/, detail, "home"],
  [/^\/m\/saved$/, saved, "saved"],
  [/^\/m\/post$/, post, "post"],
  [/^\/m\/account$/, account, "account"],
  [/^\/m\/inbox$/, inbox, "account"],
  [/^\/m\/inbox\/(\d+)$/, threadScreen, "account"],
  [/^\/m\/mine$/, mine, "account"],
  [/^\/m\/notifications$/, notesScreen, "account"],
  [/^\/m\/recent$/, recentScreen, "account"],
  [/^\/m\/login$/, (m, q) => auth("login", q), "account"],
  [/^\/m\/signup$/, (m, q) => auth("signup", q), "account"],
];
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
const kept = {}; // screens kept alive so scroll position survives going into a property and back
let current = null;
function go(href, replace) {
  const u = new URL(href, location.href);
  if (u.origin !== location.origin || !u.pathname.startsWith("/m")) { location.href = u.href; return; }
  history[replace ? "replaceState" : "pushState"]({ y: 0 }, "", u.pathname + u.search);
  render();
}
async function render() {
  const path = location.pathname, q = new URLSearchParams(location.search);
  const hit = routes.find(([re]) => re.test(path)) || routes[0];
  const m = path.match(hit[0]);
  if (current) { current.y = scrollY; if (current.keep) current.el.hidden = true; else current.el.remove(); }
  document.body.classList.remove("has-cta");
  $$(".cta,.chatbar,.sheet-bg,.lbx").forEach((x) => x.remove());
  $$(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === hit[2]));
  const key = hit[3] ? path : null;
  if (key && kept[key]) {
    current = kept[key]; current.el.hidden = false;
    current.onShow && current.onShow(q);
    badge();
    const y = current.y || 0;
    scrollTo(0, y); requestAnimationFrame(() => scrollTo(0, y)); setTimeout(() => scrollY !== y && scrollTo(0, y), 60);
    return;
  }
  const el = document.createElement("section");
  el.className = "screen";
  view.append(el);
  current = { el, keep: !!key, y: 0 };
  if (key) kept[key] = current;
  scrollTo(0, 0);
  try { await hit[1](m, q, el, current); badge(); } catch (e) { console.error(e); el.innerHTML = `<div class="empty">${ic("help")}<b>Something went wrong</b>Check your connection and try again.<br><br><button class="btn" onclick="location.reload()">Try again</button></div>`; }
}
let tabAt = 0;
$(".tabs").addEventListener("pointerdown", (e) => {
  const a = e.target.closest("a[href]");
  if (!a || e.button) return;
  tabAt = Date.now();
  const u = new URL(a.href, location.href);
  if (u.pathname !== location.pathname) go(u.href); else scrollTo({ top: 0, behavior: "smooth" });
});
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (a && a.closest(".tabs") && Date.now() - tabAt < 1000) { e.preventDefault(); return; }
  if (!a || a.target === "_blank" || e.defaultPrevented) return;
  const u = new URL(a.href, location.href);
  if (u.origin === location.origin && u.pathname.startsWith("/m")) { e.preventDefault(); if (u.pathname + u.search !== location.pathname + location.search) go(u.href); else scrollTo({ top: 0, behavior: "smooth" }); }
});
// Closing a sheet or the photo viewer takes back its history entry without re-drawing the screen.
let skipPop = false, afterPop = null;
function popSilently(then) { skipPop = true; afterPop = then || null; history.back(); }
addEventListener("popstate", () => {
  if (skipPop) { skipPop = false; const f = afterPop; afterPop = null; f && f(); return; }
  const open = $(".lbx") || $$(".sheet-bg").pop();
  if (open) { open.remove(); return; }
  render();
});
// Android back button: close a sheet/viewer, else go back, else leave the app from Home.
if (P.App) P.App.addListener("backButton", () => {
  const open = $(".lbx") || $$(".sheet-bg").pop();
  if (open) return history.back();
  if (/^\/m\/?$/.test(location.pathname)) return P.App.exitApp();
  if (history.length > 1) history.back(); else go("/m/", true);
});
// Links to plugwakeja.com/listing/123 opened from WhatsApp, SMS etc. come here.
if (P.App) P.App.addListener("appUrlOpen", (e) => {
  if (String(e.url).startsWith("com.plugwakeja.app://auth")) {
    const u = new URL(e.url.replace("com.plugwakeja.app://", "https://x/")), v = store.get("pwk_gv", "");
    store.set("pwk_gv", ""); P.Browser && P.Browser.close().catch(() => {});
    location.href = `/m/auth?code=${encodeURIComponent(u.searchParams.get("code") || "")}&v=${v}&next=${encodeURIComponent(u.searchParams.get("next") || "/m/account")}`;
    return;
  }
  try { const u = new URL(e.url); const id = u.pathname.match(/^\/listing\/(\d+)/)?.[1]; go(id ? `/m/p/${id}` : u.pathname.startsWith("/m") ? u.pathname + u.search : "/m/"); } catch {}
});

// ---------- sheets ----------
function sheet(title, body, foot = "") {
  const bg = document.createElement("div");
  bg.className = "sheet-bg";
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-h"><h2>${esc(title)}</h2><button class="ib" data-x aria-label="Close">${ic("close")}</button></div><div class="sheet-b">${body}</div>${foot ? `<div class="sheet-f">${foot}</div>` : ""}</div>`;
  document.body.append(bg);
  history.pushState({ sheet: 1 }, "");
  const close = (then) => { if (bg.isConnected) { bg.remove(); popSilently(typeof then === "function" ? then : null); } };
  bg.addEventListener("click", (e) => { if (e.target === bg || e.target.closest("[data-x]")) close(); });
  return { el: bg, close };
}

function locationSheet(value, onPick) {
  const L = S.locs || [];
  const counties = [...new Set(L.map((l) => l.county).filter(Boolean))];
  const towns = [...new Map(L.filter((l) => l.level === "town").map((l) => [l.town_slug, l])).values()];
  const row = (v, a, b) => `<button data-v="${esc(v)}" class="${v === value ? "on" : ""}">${ic("pin")}<span>${esc(a)}${b ? ` <small>${esc(b)}</small>` : ""}</span></button>`;
  const list = (f) => {
    f = f.trim().toLowerCase();
    if (!f) return `<div class="loclist">${row("", "All Kenya")}<div class="grp">Towns</div>${towns.map((t) => row("town:" + t.town_slug, t.town, t.county)).join("")}<div class="grp">Counties</div>${counties.map((c) => row("county:" + c, c + " County")).join("")}</div>`;
    const est = L.filter((l) => l.level !== "town" && (l.name + " " + l.town).toLowerCase().includes(f)).slice(0, 40);
    const tw = towns.filter((t) => t.town.toLowerCase().includes(f));
    const co = counties.filter((c) => c.toLowerCase().includes(f));
    const out = tw.map((t) => row("town:" + t.town_slug, t.town, "All areas")).join("") + est.map((l) => row(l.slug, l.name, l.town)).join("") + co.map((c) => row("county:" + c, c + " County")).join("");
    return `<div class="loclist">${out || `<p class="muted">No place found. Try a town or estate name.</p>`}</div>`;
  };
  const s = sheet("Location", `<div class="sbox" style="margin-bottom:8px">${ic("search")}<input id="lf" placeholder="Estate, town or county" autocomplete="off"></div><div id="ll">${list("")}</div>`);
  const inp = $("#lf", s.el);
  inp.oninput = () => ($("#ll", s.el).innerHTML = list(inp.value));
  $("#ll", s.el).onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) s.close(() => onPick(b.dataset.v)); };
}

// ---------- search state ----------
const qs = (s) => new URLSearchParams(Object.entries(s).filter(([, v]) => v !== "" && v != null)).toString();
const setSearch = (o) => { Object.assign(S.search, o); store.set("pwk_search", S.search); };
const filterCount = () => ["type", "beds", "guests", "min", "max", "lister", "viewing", "verified"].filter((k) => S.search[k]).length;

function filterSheet(onApply) {
  const s = { ...S.search };
  const types = (S.types || []).filter((t) => t.s !== "houses");
  const segs = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" class="${s[k] === v ? "on" : ""}">${t}</button>`).join("")}</div>`;
  const pills = (k, opts) => `<div class="opts" data-k="${k}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" class="${s[k] === v ? "on" : ""}">${t}</button>`).join("")}</div>`;
  const body = () => `${segs("deal", [["", "All"], ["rent", "Rent"], ["sale", "Buy"], ["stay", "BnB"]])}
<label class="f"><span>Location</span><button type="button" class="chip" id="floc" style="width:100%;height:46px;border-radius:10px;justify-content:flex-start">${ic("pin")}${esc(locLabel(s.loc))}</button></label>
<label class="f"><span>Property type</span><select id="ftype"><option value="">Any type</option><option value="houses"${s.type === "houses" ? " selected" : ""}>All homes</option>${types.map((t) => `<option value="${t.s}"${s.type === t.s ? " selected" : ""}>${esc(t.pl)}</option>`).join("")}</select></label>
<div class="f"><span>Bedrooms</span>${pills("beds", [["", "Any"], ["0", "Studio"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4+"]])}</div>
${s.deal === "stay" ? `<div class="f"><span>Guests</span>${pills("guests", [["", "Any"], ["2", "2+"], ["4", "4+"], ["6", "6+"], ["8", "8+"]])}</div>` : ""}
<div class="f2"><label class="f"><span>Min price (KES${s.deal === "stay" ? "/night" : ""})</span><input id="fmin" inputmode="numeric" value="${esc(s.min)}" placeholder="No min"></label><label class="f"><span>Max price (KES${s.deal === "stay" ? "/night" : ""})</span><input id="fmax" inputmode="numeric" value="${esc(s.max)}" placeholder="No max"></label></div>
<div class="f"><span>Listed by</span>${pills("lister", [["", "Anyone"], ["owner", "Owner"], ["agent", "Agent"]])}</div>
<div class="f"><span>Viewing</span>${pills("viewing", [["", "Any"], ["free", "Free viewing"], ["paid", "Paid viewing"]])}</div>
<label class="chk"><input type="checkbox" id="fver"${s.verified ? " checked" : ""}> Verified listers only (ID checked)</label>
<div class="f"><span>Sort by</span>${pills("sort", [["new", "Newest"], ["cheap", "Lowest price"], ["dear", "Highest price"]])}</div>`;
  const sh = sheet("Filters", `<div id="fb">${body()}</div>`, `<button class="btn ghost" id="freset">Reset</button><button class="btn" id="fgo">Show results</button>`);
  const read = () => { s.type = $("#ftype", sh.el).value; s.min = $("#fmin", sh.el).value.replace(/\D/g, ""); s.max = $("#fmax", sh.el).value.replace(/\D/g, ""); s.verified = $("#fver", sh.el).checked ? "1" : ""; };
  let t;
  const count = async () => { read(); clearTimeout(t); t = setTimeout(async () => { try { const d = await api(`/m/api/search?${qs({ ...s, page: 1 })}`); $("#fgo", sh.el).textContent = `Show ${d.total.toLocaleString("en-KE")} result${d.total === 1 ? "" : "s"}`; } catch {} }, 250); };
  const wire = () => {
    $$("[data-k]", sh.el).forEach((g) => g.onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; read(); s[g.dataset.k] = b.dataset.v; if (g.dataset.k === "deal") { if (b.dataset.v !== "stay") s.guests = ""; $("#fb", sh.el).innerHTML = body(); wire(); } else $$("button", g).forEach((x) => x.classList.toggle("on", x === b)); count(); });
    $("#floc", sh.el).onclick = () => locationSheet(s.loc, (v) => { s.loc = v; $("#floc", sh.el).innerHTML = ic("pin") + esc(locLabel(v)); count(); });
    $$("select,input", sh.el).forEach((x) => (x.onchange = count));
  };
  wire(); count();
  $("#freset", sh.el).onclick = () => { Object.assign(s, { deal: "", type: "", loc: "", beds: "", guests: "", min: "", max: "", lister: "", viewing: "", verified: "", sort: "new" }); $("#fb", sh.el).innerHTML = body(); wire(); count(); };
  $("#fgo", sh.el).onclick = () => { read(); setSearch(s); sh.close(onApply); };
}

// ---------- screens ----------
const top = (inner, lined) => `<header class="top${lined ? " lined" : ""}">${inner}</header>`;
const bell = () => `<span class="hdr-ic"><a class="ib msgs" href="/m/inbox" aria-label="Messages">${ic("msg")}<span class="dot" hidden></span></a><a class="ib bell" href="/m/notifications" aria-label="Notifications">${ic("bell")}<span class="dot" hidden></span></a></span>`;

async function home(m, q, el, me) {
  const d0 = ["rent", "sale", "stay"].includes(S.search.deal) ? S.search.deal : "rent";
  el.innerHTML = `${top(`<div class="market-app-brand"><img class="logo" src="/img/logo-coast.svg" alt="Plug wa Keja" width="102" height="30"><span class="market-tagline"><span class="market-kenya" aria-hidden="true"></span>Plugging Kenyans into better homes</span></div><span class="grow"></span>${bell()}`)}
<section class="hx" aria-labelledby="hx-t"><h1 id="hx-t">Find your next home in Kenya, from people we have checked.</h1>
<p class="hx-lead">Every listing is reviewed before it goes live, and rentals show water, garbage and service charge up front.</p>
<div class="hx-card"><div class="hx-deal" role="radiogroup" aria-label="What are you looking for">${[["rent", "Rent"], ["sale", "Buy"], ["stay", "BnB stay"]].map(([v, t]) => `<button type="button" role="radio" data-deal="${v}" aria-checked="${v === d0}">${t}</button>`).join("")}</div>
<button type="button" class="hx-f" id="hloc"><small>Where</small><span>${esc(locLabel(S.search.loc))}</span>${ic("pin")}</button>
<label class="hx-f"><small id="hx-bl">${d0 === "stay" ? "Max per night (KES)" : d0 === "sale" ? "Max price (KES)" : "Max rent a month (KES)"}</small><input id="hmax" inputmode="numeric" placeholder="Any budget" value="${esc(S.search.max ? Number(S.search.max).toLocaleString("en-KE") : "")}"></label>
<div class="hx-go"><button type="button" class="btn" id="hgo">${ic("search")}Search homes</button><button type="button" class="fbtn" id="hf" aria-label="More filters">${ic("filter")}</button></div></div>
<p class="hx-pop"><span>Popular:</span>${[["kilimani", "Kilimani"], ["ruaka", "Ruaka"], ["westlands", "Westlands"], ["kitengela", "Kitengela"], ["nyali", "Nyali"]].map(([sl, t]) => `<button type="button" data-pop="${sl}">${t}</button>`).join("")}</p></section>
<form class="hx-check" id="hck" action="/mulika-mwizi" method="get"><div><b>About to pay a deposit or viewing fee?</b><span>Check the number on Mulika Mwizi first.</span></div>
<div class="hx-cf"><input name="check" type="tel" inputmode="tel" placeholder="0712 345 678" aria-label="Phone number to check" autocomplete="off"><button class="btn">Check</button></div></form>
<ul class="hx-facts"><li>${ic("check")}<span><b>Every listing</b> reviewed before it goes live</span></li><li>${ic("shield")}<span><b>BnB hosts</b> pass an ID check</span></li><li>${ic("home")}<span><b>Free</b> to list your home</span></li></ul>
<nav class="hx-also" aria-label="More on Plug wa Keja"><a href="/m/search?type=land">${ic("land")}Land</a><a href="/m/search?type=commercial">${ic("shop")}Offices and shops</a><a href="/find-an-agent">${ic("users")}Hire an agent</a><a href="/moving-request">${ic("truck")}Movers</a></nav>
<div class="sec" id="rv" hidden><div class="sec-h"><h2>Recently viewed</h2><a href="/m/recent">See all</a></div><div class="hrow"></div></div>
<div class="sec" id="latest"><div class="sec-h"><h2>Latest properties</h2><a href="/m/search">See all</a></div><div class="grid"></div><button class="more" hidden>Show more</button></div>`;
  let deal = d0;
  const bl = { rent: "Max rent a month (KES)", sale: "Max price (KES)", stay: "Max per night (KES)" };
  $$("[data-deal]", el).forEach((b) => b.onclick = () => { deal = b.dataset.deal; $$("[data-deal]", el).forEach((x) => x.setAttribute("aria-checked", x === b)); $("#hx-bl", el).textContent = bl[deal]; });
  const maxIn = $("#hmax", el);
  maxIn.oninput = () => { const v = maxIn.value.replace(/\D/g, "").slice(0, 10); maxIn.value = v ? Number(v).toLocaleString("en-KE") : ""; };
  const search = (o = {}) => { setSearch(Object.assign({ deal, max: maxIn.value.replace(/\D/g, ""), type: deal === "stay" ? "" : (["land", "commercial", ""].includes(S.search.type) ? "houses" : S.search.type) }, o)); go("/m/search"); };
  $("#hgo", el).onclick = () => search();
  $$("[data-pop]", el).forEach((b) => b.onclick = () => search({ loc: b.dataset.pop }));
  $("#hck", el).onsubmit = (e) => { const v = e.target.check.value.replace(/\D/g, ""); if (v.length < 9) { e.preventDefault(); toast("Type the full phone number, for example 0712 345 678."); } };
  $("#hf", el).onclick = () => { loadLocs(); setSearch({ deal }); filterSheet(() => go("/m/search")); };
  $("#hloc", el).onclick = async () => { await loadLocs(); locationSheet(S.search.loc, (v) => { setSearch({ loc: v }); $("#hloc span", el).textContent = locLabel(v); }); };
  const loc = () => qs({ loc: S.search.loc, sort: "new" });
  let lastLoc = S.search.loc;
  const f = feed($("#latest", el), loc);
  const showRecent = async () => {
    const ids = recent.get();
    if (!ids.length) return;
    try { const d = await api(`/m/api/cards?ids=${ids.slice(0, 10).join(",")}`); $("#rv", el).hidden = !d.items.length; $("#rv .hrow", el).innerHTML = d.items.map((x) => cardHtml(x)).join(""); } catch {}
  };
  showRecent();
  loadLocs().then(() => ($("#hloc span", el).textContent = locLabel(S.search.loc)));
  me.onShow = () => { $("#hloc span", el).textContent = locLabel(S.search.loc); if (lastLoc !== S.search.loc) { lastLoc = S.search.loc; f.reset(); } showRecent(); badge(); $$("[data-save]", el).forEach((b) => b.classList.toggle("on", S.saved.has(+b.dataset.save))); };
  loadMe().then(badge);
}

async function searchScreen(m, q, el, me) {
  if ([...q.keys()].some((k) => k in S.search)) setSearch(Object.fromEntries([...Object.keys(S.search)].map((k) => [k, q.get(k) || (k === "sort" ? "new" : "")])));
  await loadLocs();
  el.innerHTML = `${top(`<h1>Search</h1>${bell()}`)}
<form class="sbar" id="sf"><label class="sbox">${ic("search")}<input id="sq" type="search" enterkeyhint="search" placeholder="Estate, town or property" value="${esc(S.search.q)}"></label><button type="button" class="fbtn" id="sfb" aria-label="Filters">${ic("filter")}<span class="dot" hidden></span></button></form>
<div class="chips" id="sc"></div>
<div class="count"><span id="sn">Searching…</span><select id="ss" aria-label="Sort"><option value="new">Newest</option><option value="cheap">Lowest price</option><option value="dear">Highest price</option></select></div>
<div class="sec" id="res"><div class="grid"></div><div class="empty" hidden>${ic("search")}<b>No properties match</b>Try another area, a wider price range or fewer filters.<br><br><button class="btn ghost" id="sreset">Reset filters</button></div><button class="more" hidden>Show more</button></div>`;
  const chips = () => {
    const s = S.search;
    $("#sc", el).innerHTML = [["", "All"], ["rent", "Rent"], ["sale", "Buy"], ["stay", "BnB"]].map(([v, t]) => `<button class="chip${s.deal === v ? " on" : ""}" data-deal="${v}">${t}</button>`).join("")
      + `<button class="chip${s.loc ? " on" : ""}" id="sloc">${ic("pin")}${esc(locLabel(s.loc))}</button>`
      + (s.type ? `<button class="chip on" data-clear="type">${esc((S.types || []).find((t) => t.s === s.type)?.pl || s.type)} ✕</button>` : "")
      + (s.beds ? `<button class="chip on" data-clear="beds">${s.beds === "0" ? "Studio" : s.beds + (s.beds === "4" ? "+" : "") + " bed"} ✕</button>` : "")
      + (s.guests ? `<button class="chip on" data-clear="guests">${s.guests}+ guests ✕</button>` : "")
      + (s.min || s.max ? `<button class="chip on" data-clear="price">${s.min ? kes(s.min) : "Any"} – ${s.max ? kes(s.max) : "any"} ✕</button>` : "")
      + (s.viewing ? `<button class="chip on" data-clear="viewing">${s.viewing === "free" ? "Free viewing" : "Paid viewing"} ✕</button>` : "")
      + (s.lister ? `<button class="chip on" data-clear="lister">${s.lister === "agent" ? "Agents" : "Owners"} ✕</button>` : "")
      + (s.verified ? `<button class="chip on" data-clear="verified">Verified ✕</button>` : "");
    const n = filterCount(); $("#sfb .dot", el).textContent = n; $("#sfb .dot", el).hidden = !n;
    $("#ss", el).value = s.sort || "new";
    $("#sq", el).value = s.q;
  };
  const query = () => qs(S.search);
  const sync = () => history.replaceState(history.state, "", "/m/search" + (query() ? "?" + query() : ""));
  let f;
  const run = () => { me.last = query(); chips(); sync(); $("#sn", el).textContent = "Searching…"; f ? f.reset() : (f = feed($("#res", el), query, (n) => ($("#sn", el).innerHTML = `<b>${n.toLocaleString("en-KE")}</b> ${n === 1 ? "property" : "properties"}`))); };
  $("#sc", el).onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "sloc") return locationSheet(S.search.loc, (v) => { setSearch({ loc: v }); run(); });
    if (b.dataset.deal !== undefined) setSearch({ deal: b.dataset.deal, ...(b.dataset.deal !== "stay" ? { guests: "" } : {}) });
    const c = b.dataset.clear;
    if (c === "price") setSearch({ min: "", max: "" }); else if (c) setSearch({ [c]: "" });
    run();
  };
  $("#sfb", el).onclick = () => filterSheet(run);
  $("#ss", el).onchange = (e) => { setSearch({ sort: e.target.value }); run(); };
  $("#sf", el).onsubmit = (e) => { e.preventDefault(); setSearch({ q: $("#sq", el).value.trim() }); $("#sq", el).blur(); run(); };
  $("#sreset", el).onclick = () => { setSearch({ q: "", deal: "", type: "", loc: "", beds: "", guests: "", min: "", max: "", lister: "", viewing: "", verified: "", sort: "new" }); run(); };
  run();
  if (q.get("focus")) setTimeout(() => $("#sq", el).focus(), 50);
  me.onShow = (q2) => { if (q2 && [...q2.keys()].some((k) => k in S.search)) setSearch(Object.fromEntries([...Object.keys(S.search)].map((k) => [k, q2.get(k) || (k === "sort" ? "new" : "")]))); $$("[data-save]", el).forEach((b) => b.classList.toggle("on", S.saved.has(+b.dataset.save))); const now = query(); if (now !== me.last) run(); me.last = now; };
  me.last = query();
}

function viewer(photos, start) {
  const bx = document.createElement("div");
  bx.className = "lbx"; bx.setAttribute("role", "dialog"); bx.setAttribute("aria-label", "Photos");
  bx.innerHTML = `<div class="lbx-s">${photos.map((p) => `<div><img src="${p}" alt="" decoding="async"></div>`).join("")}</div><div class="lbx-h"><span class="lbx-n">${start + 1} of ${photos.length}</span><button class="ib" aria-label="Close photos">${ic("close")}</button></div>`;
  document.body.append(bx);
  history.pushState({ lb: 1 }, "");
  const s = $(".lbx-s", bx);
  s.scrollLeft = start * s.clientWidth;
  s.onscroll = () => ($(".lbx-n", bx).textContent = `${Math.round(s.scrollLeft / s.clientWidth) + 1} of ${photos.length}`);
  $(".lbx-h .ib", bx).onclick = () => { bx.remove(); popSilently(); };
  bx.tabIndex = -1; bx.focus();
  bx.onkeydown = (e) => { if (e.key === "Escape") $(".lbx-h .ib", bx).click(); if (e.key === "ArrowRight") s.scrollBy({ left: s.clientWidth }); if (e.key === "ArrowLeft") s.scrollBy({ left: -s.clientWidth }); };
}

async function share(title, url) {
  try {
    if (P.Share) return await P.Share.share({ title, text: title, url, dialogTitle: "Share this property" });
    if (navigator.share) return await navigator.share({ title, url });
    await navigator.clipboard.writeText(url); toast("Link copied");
  } catch {}
}

async function detail(m, q, el) {
  const id = +m[1];
  el.innerHTML = `<div class="gal"><div class="gal-s"></div></div><div class="d-main"><div class="card skel"><div class="ln"></div><div class="ln s"></div><div class="ln"></div></div></div>`;
  const d = await api(`/m/api/listing/${id}`);
  if (d.error) { el.innerHTML = `${top(`<a class="ib" href="/m/" aria-label="Back">${ic("back")}</a><h1>Not available</h1>`)}<div class="empty">${ic("home")}<b>This property is no longer listed</b>It may have been let, sold or removed.<br><br><a class="btn" href="/m/search">Search properties</a></div>`; return; }
  recent.add(id);
  if (d.saved) S.saved.add(id);
  const url = "https://plugwakeja.com" + d.url;
  const unit = d.deal === "rent" ? "<small> /month</small>" : d.deal === "stay" ? "<small> /night</small>" : "";
  const specs = [d.beds != null && [ic("bed"), d.beds ? `${d.beds} bedroom${d.beds > 1 ? "s" : ""}` : "Studio / bedsitter"], d.baths && [ic("bath"), `${d.baths} bathroom${d.baths > 1 ? "s" : ""}`], d.furnished && [ic("sofa"), "Furnished"], [ic("home"), d.typeName]].filter(Boolean);
  const extras = Object.entries({ Water: d.extras.water, Garbage: d.extras.garbage, "Service charge": d.extras.service }).filter(([, v]) => v > 0);
  const scam = d.scam === "bad" ? `<div class="safe bad">${ic("shield")}<span>This lister's number has confirmed scam reports on Mulika Mwizi. Do not send money. <a href="/mulika-mwizi">Learn more</a></span></div>`
    : d.scam === "pending" ? `<div class="safe bad">${ic("shield")}<span>This lister's number has a scam report waiting for review on Mulika Mwizi. Be very careful.</span></div>` : "";
  el.innerHTML = `<div class="gal"><div class="gal-s" id="gs">${d.photos.length ? d.photos.map((p, i) => `<img src="${p}" alt="Photo ${i + 1}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">`).join("") : `<div style="flex:0 0 100%;display:grid;place-items:center;color:#9AA8B6">No photos</div>`}</div>
${d.photos.length ? `<span class="n" id="gn">1 / ${d.photos.length}</span>` : ""}
<button class="ib back" data-back aria-label="Back">${ic("back")}</button>
<div class="acts"><button class="ib" id="dsh" aria-label="Share">${ic("share")}</button><button class="ib${d.saved ? " on" : ""}" data-save="${id}" aria-label="Save">${ic("heart")}</button></div></div>
<div class="d-main">
${d.status === "taken" ? `<div class="err">This property has been let or sold.</div>` : d.expired ? `<div class="err">Not confirmed in the last 30 days. It may no longer be available.</div>` : d.status !== "live" ? `<div class="ok">Only you can see this listing. Status: <b>${esc(d.status)}</b></div>` : ""}
${d.video ? `<video class="d-vid" src="${d.video}" controls preload="metadata" playsinline></video>` : ""}
<div class="d-price">${kes(d.price)}${unit}</div>
<h1 class="d-title">${esc(d.title)}</h1>
<div class="d-loc">${ic("pin")}${esc(d.where)}</div>
<div class="specs">${specs.map(([i, t]) => `<span>${i}${esc(t)}</span>`).join("")}</div>
<div class="d-box">${d.stay ? `<div class="d-row"><span>Guests</span><b>Up to ${d.stay.guests}</b></div><div class="d-row"><span>Minimum stay</span><b>${d.stay.minNights} night${d.stay.minNights > 1 ? "s" : ""}</b></div>${d.stay.checkin ? `<div class="d-row"><span>Check-in</span><b>From ${esc(d.stay.checkin)}</b></div>` : ""}${d.stay.checkout ? `<div class="d-row"><span>Check-out</span><b>By ${esc(d.stay.checkout)}</b></div>` : ""}`
  : `<div class="d-row"><span>Viewing</span><b>${d.fee ? `${kes(d.fee)} fee, paid to the agent` : "Free viewing"}</b></div>`}
${d.deposit ? `<div class="d-row"><span>Deposit</span><b>${d.deposit} month${d.deposit > 1 ? "s" : ""}</b></div>` : ""}
${extras.map(([k, v]) => `<div class="d-row"><span>${k}</span><b>${kes(v)}/mo</b></div>`).join("")}
<div class="d-row"><span>Listed by</span><b>${esc(d.listerName)}</b></div></div>
${scam}
<h3 style="margin:16px 0 6px">Description</h3><div class="d-desc clip" id="dd">${esc(d.description)}</div><button class="link" id="ddm" hidden>Read more</button>
${d.stay?.rules ? `<h3 style="margin:16px 0 6px">House rules</h3><div class="d-desc">${esc(d.stay.rules)}</div>` : ""}
${d.amenities.length ? `<h3 style="margin:16px 0 8px">Amenities</h3><div class="amen">${d.amenities.map((a) => `<span>${esc(a)}</span>`).join("")}</div>` : ""}
<div class="d-box"><div class="who"><div class="av">${esc((d.agent || d.by || "?")[0])}</div><div><b>${esc(d.agent || d.by)}</b>${d.verified ? `<span class="bdg ver">✓ Identity verified</span>` : ""}<span class="small muted">${d.agent ? "Verified agent handling viewings" : esc(d.listerName)} · since ${d.since}</span></div></div>
${d.agentId ? `<a class="btn ghost wide" style="margin-top:10px;height:42px" href="/agents/${d.agentId}">View agent profile</a>` : ""}</div>
${d.stay ? `<div class="safe">${ic("shield")}<span>Agree the dates, total price and house rules with the host in writing before you pay, and pay only to the host's own number. <a href="/mulika-mwizi">Check a number on Mulika Mwizi</a></span></div>` : ""}<div class="safe"${d.stay ? " hidden" : ""}>${ic("shield")}<span>Never pay a deposit or booking fee before you have viewed the house. Pay a viewing fee only to the verified agent, and only the amount shown. <a href="/mulika-mwizi">Check a number on Mulika Mwizi</a></span></div>
<button class="link" id="drep" style="color:var(--muted);font-weight:600">${ic("flag")} Report this listing</button>
</div>`;
  const gs = $("#gs", el);
  if (d.photos.length) {
    gs.onscroll = () => ($("#gn", el).textContent = `${Math.round(gs.scrollLeft / gs.clientWidth) + 1} / ${d.photos.length}`);
    gs.onclick = (e) => { if (e.target.tagName === "IMG") viewer(d.photos, Math.round(gs.scrollLeft / gs.clientWidth)); };
  }
  const dd = $("#dd", el);
  requestAnimationFrame(() => { if (dd.scrollHeight > dd.clientHeight + 4) { $("#ddm", el).hidden = false; } else dd.classList.remove("clip"); });
  $("#ddm", el).onclick = (e) => { dd.classList.remove("clip"); e.target.hidden = true; };
  $("[data-back]", el).onclick = () => (history.length > 1 && history.state ? history.back() : go("/m/", true));
  $("#dsh", el).onclick = () => share(d.title, url);
  $("#drep", el).onclick = () => {
    const s = sheet("Report this listing", `<p class="small muted" style="margin-top:0">Tell us what is wrong. Our team checks every report.</p><div class="opts" id="rr">${[["fee", "Asked me to pay before viewing"], ["fake", "Fake or not available"], ["wrong", "Wrong price or details"], ["agent", "Agent posing as owner"], ["other", "Something else"]].map(([v, t], i) => `<button type="button" data-v="${v}"${i ? "" : ' class="on"'}>${t}</button>`).join("")}</div>`, `<button class="btn wide" id="rgo">Send report</button>`);
    let reason = "fee";
    $("#rr", s.el).onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; reason = b.dataset.v; $$("#rr button", s.el).forEach((x) => x.classList.toggle("on", x === b)); };
    $("#rgo", s.el).onclick = async () => { const r = await send("/report", { kind: "listing", target: id, reason }).catch(() => null); s.close(); toast(r?.ok ? "Thank you. We will look at this." : "Could not send. Try again."); };
  };
  // Bottom contact bar. Phone and WhatsApp only for signed-in users, as on the website.
  const cta = document.createElement("div");
  cta.className = "cta";
  const next = encodeURIComponent(location.pathname);
  if (!d.signedIn) cta.innerHTML = `<a class="btn wide" href="/m/login?next=${next}">${ic("msg")}Sign in to contact</a>`;
  else if (d.mine) cta.innerHTML = `<a class="btn wide" href="/post?edit=${id}">Edit listing</a>`;
  else {
    const msg = encodeURIComponent(d.stay ? `Hi, I saw your place "${d.title}" on Plug wa Keja (${url}). Is it available on these dates: ?` : `Hi, I saw your listing "${d.title}" on Plug wa Keja (${url}). Is it still available?`);
    cta.innerHTML = (d.phone ? `<a class="btn ghost" href="tel:+${d.phone}">${ic("phone")}Call</a><a class="btn wa" href="https://wa.me/${d.phone}?text=${msg}" target="_blank" rel="noopener">${ic("wa")}WhatsApp</a>` : "") + (d.thread ? `<a class="btn" href="/m/inbox/${d.thread}">${ic("msg")}Chat</a>` : `<button class="btn" id="enq">${ic("msg")}Message</button>`);
  }
  document.body.append(cta); document.body.classList.add("has-cta");
  const enq = $("#enq", cta);
  if (enq) enq.onclick = () => {
    const s = sheet("Message the lister", `<label class="f"><span>Your message</span><textarea id="em" maxlength="1500">${d.stay ? "Hi, is your place available from [date] to [date] for [number] guests?" : "Hi, is this property still available? I would like to book a viewing."}</textarea></label><p class="small muted">Your name, phone number and email are shared with the lister so they can reply.</p>`, `<button class="btn wide" id="esend">Send message</button>`);
    $("#esend", s.el).onclick = async (e) => {
      const msg = $("#em", s.el).value.trim(); if (!msg) return;
      e.target.disabled = true;
      const r = await send("/enquire", { listing: id, message: msg }).catch(() => null);
      s.close();
      if (r && r.url.startsWith("/add-phone")) { location.href = r.url; return; }
      const th = r && /^\/inbox\/(\d+)/.exec(r.url);
      if (th) { toast("Message sent. Replies appear in your inbox."); go(`/m/inbox/${th[1]}`); }
      else if (r && r.status === 429) toast("Too many messages in the last hour. Try again later.");
      else toast("Could not send. Check your connection and try again.");
    };
  };
}

async function needLogin(el, what) {
  const me = await loadMe();
  if (me) return me;
  el.innerHTML = `${top(`<h1>${esc(what)}</h1>`)}<div class="empty">${ic("user")}<b>Sign in to continue</b>A free account lets you save properties, message listers and post your own.<br><br><a class="btn" href="/m/login?next=${encodeURIComponent(location.pathname)}">Sign in</a><br><br><a href="/m/signup?next=${encodeURIComponent(location.pathname)}">Create a free account</a></div>`;
  return null;
}

// Saved: what each home really costs each month and to move in, so homes can be compared before booking a viewing.
const num = (n) => Number(n || 0).toLocaleString("en-KE");
function costHtml(x) {
  const c = x.cost || {};
  if (c.kind === "rent") {
    const extra = c.month - c.rent;
    return `<div class="sv-bar" aria-hidden="true"><i class="r" style="flex:${c.rent}"></i>${extra ? `<i class="x" style="flex:${extra}"></i>` : ""}</div>
<dl class="sv-dl"><div><dt>Each month</dt><dd>${kes(c.month)}</dd></div>${c.dep ? `<div><dt>To move in</dt><dd>${kes(c.movein)}</dd></div>` : ""}</dl>
<p class="sv-key"><span class="k r">Rent ${num(c.rent)}</span>${(c.parts || []).map(([t, v]) => `<span class="k x">${esc(t)} ${num(v)}</span>`).join("")}</p>
<p class="sv-fine">${extra ? "" : "No other monthly charges listed. Ask about water, garbage and service charge. "}${c.dep ? `Moving in means the first month plus a ${c.dep}-month deposit.` : "Deposit not stated. Ask before you view."}</p>`;
  }
  if (c.kind === "stay") return `<dl class="sv-dl"><div><dt>Per night</dt><dd>${kes(c.night)}</dd></div>${c.nights > 1 ? `<div><dt>Shortest stay, ${c.nights} nights</dt><dd>${kes(c.total)}</dd></div>` : ""}</dl>`;
  return `<dl class="sv-dl"><div><dt>Asking price</dt><dd>${kes(x.price)}</dd></div></dl><p class="sv-fine">Do a land and title search before you pay anything.</p>`;
}
// Removes a saved home; true when the server confirms it is no longer saved.
const unsave = async (id) => { const r = await fetch("/favourite", { method: "POST", body: new URLSearchParams({ listing: id }), headers: { "x-fetch": "1" }, credentials: "same-origin" }).catch(() => null); if (!r || !r.ok) return false; const d = await r.json().catch(() => ({})); return d.saved === false; };
const DEAL = { rent: "For rent", sale: "For sale", stay: "BnB" };
async function saved(m, q, el) {
  el.innerHTML = `${top("<h1>Saved</h1>")}<div class="sec"><div class="grid">${skeleton(4)}</div></div>`;
  const me = await needLogin(el, "Saved"); if (!me) return;
  let filt = "", sort = "";
  const draw = () => {
    const items = (S.me && S.me.saved) || [], open = items.filter((x) => !x.gone), gone = items.filter((x) => x.gone);
    if (!items.length) {
      el.innerHTML = `${top("<h1>Saved</h1>")}<div class="sec"><div class="empty">${ic("heart")}<b>No saved homes yet</b>Tap the heart on any home and it appears here with its full monthly cost, so you can compare before you book viewings.<br><br><a class="btn" href="/m/search">Find homes</a></div></div>`;
      return;
    }
    const counts = ["rent", "sale", "stay"].map((d) => [d, open.filter((x) => x.deal === d).length]).filter(([, n]) => n);
    let list = open.filter((x) => !filt || x.deal === filt);
    if (sort) list = [...list].sort((a, b) => (sort === "low" ? 1 : -1) * ((a.cost?.sort || a.price) - (b.cost?.sort || b.price)));
    el.innerHTML = `${top(`<h1>Saved</h1><span class="small muted">${open.length} to compare</span>`, true)}
${open.length > 1 ? `<div class="chips sv-chips">${counts.length > 1 ? `<button class="chip${filt ? "" : " on"}" data-f="">All ${open.length}</button>${counts.map(([d, n]) => `<button class="chip${filt === d ? " on" : ""}" data-f="${d}">${DEAL[d]} ${n}</button>`).join("")}` : ""}
<button class="chip" id="svs">${ic("sort")}<span>${sort === "low" ? "Lowest cost" : sort === "high" ? "Highest cost" : "Newest"}</span></button></div>` : ""}
<div class="sec sv-list">${list.map((x) => `<article class="sv" data-id="${x.id}"><a class="sv-ph" href="/m/p/${x.id}">${x.photo ? `<img src="${x.photo}" alt="" loading="lazy" decoding="async">` : `<span class="noph">No photo</span>`}<span class="sv-tag">${DEAL[x.deal] || ""}</span></a>
<div class="sv-b"><a class="sv-t" href="/m/p/${x.id}">${esc(x.title)}</a><span class="sv-w">${esc(typeLine(x))} in ${esc(x.where)}</span>
<div class="sv-cost">${costHtml(x)}</div>
${x.deal === "stay" ? "" : `<p class="sv-fee${x.fee ? "" : " free"}">${x.fee ? `Viewing fee ${kes(x.fee)}` : "Free viewing"}</p>`}
<div class="sv-act"><a class="btn" href="/m/p/${x.id}">${x.deal === "stay" ? "Ask about dates" : "Book a viewing"}</a><button class="btn ghost" data-rm="${x.id}">Remove</button></div></div></article>`).join("")}</div>
${gone.length ? `<div class="sec"><div class="mh">No longer available</div>${gone.map((x) => `<div class="sv-gone">${x.photo ? `<img src="${x.photo}" alt="" loading="lazy">` : `<span class="noph"></span>`}<div><b>${esc(x.title)}</b><span class="small muted">${x.taken ? "Let or sold" : "Taken down"} · ${esc(x.where)}</span><a href="/m/search?deal=${x.deal}" class="small">Find similar</a></div><button class="ib" data-rm="${x.id}" aria-label="Remove">${ic("close")}</button></div>`).join("")}</div>` : ""}`;
    $$("[data-f]", el).forEach((b) => b.onclick = () => { filt = b.dataset.f; draw(); });
    if ($("#svs", el)) $("#svs", el).onclick = () => { sort = sort === "" ? "low" : sort === "low" ? "high" : ""; draw(); };
    $$("[data-rm]", el).forEach((b) => b.onclick = async () => {
      const id = +b.dataset.rm, keep = S.me.saved;
      S.me.saved = keep.filter((x) => x.id !== id); S.saved.delete(id); draw();
      const ok = await unsave(id);
      if (ok === false) { S.me.saved = keep; S.saved.add(id); draw(); toast("Could not remove. Check your connection."); return; }
      toast("Removed from Saved");
    });
  };
  draw();
  const before = JSON.stringify(S.me.saved);
  await loadMe(true);
  if (S.me && el.isConnected && JSON.stringify(S.me.saved) !== before) draw();
}

async function recentScreen(m, q, el) {
  const ids = recent.get();
  el.innerHTML = `${top(`<a class="ib" href="/m/account" aria-label="Back">${ic("back")}</a><h1>Recently viewed</h1>`)}<div class="sec"><div class="grid">${ids.length ? skeleton(4) : ""}</div></div>`;
  if (!ids.length) { $(".sec", el).innerHTML = `<div class="empty">${ic("clock")}<b>Nothing viewed yet</b>Properties you open appear here.</div>`; return; }
  const d = await api(`/m/api/cards?ids=${ids.join(",")}`);
  $(".grid", el).innerHTML = d.items.map((x) => cardHtml(x)).join("") || `<div class="empty">These properties are no longer listed.</div>`;
}

async function inbox(m, q, el) {
  const me = await needLogin(el, "Inbox"); if (!me) return;
  el.innerHTML = `${top(`<a class="ib" href="/m/account" aria-label="Back">${ic("back")}</a><h1>Inbox</h1>`)}<div class="pad"><div id="il"><div class="skel" style="height:72px;margin-bottom:8px"></div><div class="skel" style="height:72px"></div></div></div>`;
  const d = await api("/m/api/inbox").catch(() => null);
  if (!el.isConnected) return;
  const when = (t) => { const x = new Date(t), n = new Date(); return x.toDateString() === n.toDateString() ? x.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" }) : x.toLocaleDateString("en-KE", { day: "numeric", month: "short" }); };
  $("#il", el).innerHTML = !d ? `<p class="muted">Could not load your messages. Check your connection.</p>`
    : d.threads.map((t) => `<a class="thr${t.unread ? " new" : ""}" href="/m/inbox/${t.id}">${t.cover ? `<img src="${t.cover}" alt="" loading="lazy">` : `<div class="noimg"></div>`}<div class="tb"><div class="tt"><b>${esc(t.with)}</b><span>${when(t.at)}</span></div><div class="ts">${esc(t.title)}</div><div class="tl">${t.mine ? "You: " : ""}${esc(t.last)}</div></div></a>`).join("")
      || `<div class="empty">No chats yet. Tap “Message” on any property to start one. Messages about your own listings appear here too.</div>`;
  if (d) { S.me.unread = d.threads.filter((t) => t.unread).length; badge(); }
}

async function threadScreen(m, q, el) {
  const me = await needLogin(el, "Inbox"); if (!me) return;
  const id = +m[1];
  el.innerHTML = `${top(`<a class="ib" href="/m/inbox" aria-label="Back">${ic("back")}</a><h1>Chat</h1>`)}<div class="pad"><div class="skel" style="height:200px"></div></div>`;
  const d = await api(`/m/api/thread/${id}`).catch(() => null);
  if (!el.isConnected) return;
  if (!d || d.error) { $(".pad", el).innerHTML = `<div class="empty">This chat could not be opened.</div>`; return; }
  const when = (t) => new Date(t).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const bub = (x) => `<div class="bub ${x.mine ? "me" : "them"}" data-id="${x.id}"><div>${esc(x.body).replace(/\n/g, "<br>")}</div><time>${when(x.created)}</time></div>`;
  el.innerHTML = `${top(`<a class="ib" href="/m/inbox" aria-label="Back">${ic("back")}</a><h1 style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.with)}</h1>${d.phone ? `<a class="ib" href="tel:+${d.phone}" aria-label="Call">${ic("phone")}</a>` : ""}`)}
<a class="chat-l" href="/m/p/${d.listing.id}">${d.listing.cover ? `<img src="${d.listing.cover}" alt="">` : `<div class="noimg"></div>`}<div><b>${esc(d.listing.title)}</b><span>${esc(d.listing.place)}${d.listing.live ? "" : " · no longer advertised"}</span></div></a>
<div class="msgs" id="ms">${d.messages.map(bub).join("")}</div>
<p class="small muted" style="padding:0 16px 90px">Never pay a deposit or booking fee before you have seen the house and signed an agreement.</p>`;
  const box = document.createElement("div"); box.className = "chatbar";
  box.innerHTML = `<textarea id="cm" rows="1" maxlength="1500" placeholder="Write a message"></textarea><button class="btn" id="cs" aria-label="Send">${ic("send")}</button>`;
  document.body.append(box); document.body.classList.add("has-cta");
  const ms = $("#ms", el), cm = $("#cm", box), down = () => scrollTo(0, document.body.scrollHeight);
  const last = () => { const b = $$(".bub", ms); return b.length ? +b[b.length - 1].dataset.id : 0; };
  const add = (list) => { let n = 0; for (const x of list || []) if (!$(`.bub[data-id="${x.id}"]`, ms)) { ms.insertAdjacentHTML("beforeend", bub(x)); n++; } if (n) down(); };
  requestAnimationFrame(down);
  cm.oninput = () => { cm.style.height = "auto"; cm.style.height = Math.min(120, cm.scrollHeight) + "px"; };
  $("#cs", box).onclick = async () => {
    const body = cm.value.trim(); if (!body) return;
    $("#cs", box).disabled = true;
    const r = await fetch(`/m/api/thread/${id}?after=${last()}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) }).then((x) => x.json()).catch(() => null);
    $("#cs", box).disabled = false;
    if (!r || r.error) return toast(r?.error || "Could not send. Check your connection.");
    cm.value = ""; cm.oninput(); add(r.messages);
  };
  const poll = async () => { if (!el.isConnected || document.hidden) return; const r = await api(`/m/api/thread/${id}/poll?after=${last()}`).catch(() => null); add(r?.messages); };
  const t = setInterval(() => (el.isConnected ? poll() : clearInterval(t)), 5000);
  loadMe(true).then(badge);
}

async function mine(m, q, el) {
  const me = await needLogin(el, "My listings"); if (!me) return;
  await loadMe(true);
  el.innerHTML = `${top(`<a class="ib" href="/m/account" aria-label="Back">${ic("back")}</a><h1>My listings</h1>`)}<div class="pad">
${q.get("posted") ? `<div class="ok">Thank you. Your property was submitted. We check every listing before it goes live, usually within a day.</div>` : ""}
${S.me.mine.map((l) => `<a class="mine" href="/m/p/${l.id}">${l.photo ? `<img src="${l.photo}" alt="" loading="lazy">` : `<div class="noimg"></div>`}<div><b>${esc(l.title)}</b><span class="small">${kes(l.price)}</span><br><span class="st ${esc(l.status)}">${esc(l.status === "pending" ? "Waiting for review" : l.status)}</span> <span class="small muted">${l.views || 0} views</span>${l.note ? `<br><span class="small" style="color:var(--red)">${esc(l.note)}</span>` : ""}</div></a>`).join("") || `<div class="empty">${ic("list")}<b>No listings yet</b><a class="btn" href="/m/post">Post a property</a></div>`}
<p class="small muted" style="margin-top:14px">To edit, renew or mark a property as let, use <a href="/account">your account page</a>.</p></div>`;
}

// Account updates: approvals, listings going live, viewing requests. Opening the list marks them seen.
const NOTE_IC = { ok: "check", warn: "flag", info: "bell" };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString("en-KE", { day: "numeric", month: "short" }); };
async function notesScreen(m, q, el) {
  const me = await needLogin(el, "Notifications"); if (!me) return;
  el.innerHTML = `${top(`<a class="ib" href="/m/account" aria-label="Back">${ic("back")}</a><h1>Notifications</h1>`)}<div class="pad" id="nts"><div class="empty">Loading…</div></div>`;
  const d = await apiNet("/m/api/notifications").catch(() => null);
  const box = $("#nts", el);
  if (!d || !d.items) { box.innerHTML = `<div class="empty">Could not load your notifications. Check your connection.</div>`; return; }
  box.innerHTML = d.items.length ? `<ul class="nts">${d.items.map((n) => `<li class="nt nt-${esc(n.kind)}${n.seen ? "" : " new"}"><a href="${esc(n.url || "/m/account")}"><span class="nt-ic">${ic(NOTE_IC[n.kind] || "bell")}</span><span class="nt-tx"><b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ""}<small>${ago(n.at)}${n.seen ? "" : " · <i>New</i>"}</small></span></a></li>`).join("")}</ul>`
    : `<div class="empty">${ic("bell")}<b>No notifications yet</b>We will tell you here when an application is reviewed, a listing goes live or someone asks for a viewing.</div>`;
  if (d.unseen) { await send("/m/api/notifications", {}).catch(() => {}); if (S.me) S.me.notes = 0; badge(); }
}

async function account(m, q, el) {
  // Draw at once from what we already know, then check for changes once and redraw only if something changed.
  if (S.me !== undefined && !q.has("_fresh")) {
    const before = JSON.stringify(S.me);
    loadMe(true).then(() => { if (el.isConnected && JSON.stringify(S.me) !== before) account(m, new URLSearchParams("_fresh=1"), el); });
  }
  const me = await loadMe();
  const item = (href, icon, text, extra = "") => `<a href="${href}">${ic(icon)}<span>${text}</span>${extra}${ic("chev", "chev")}</a>`;
  const services = `<div class="mh">Services</div><div class="menu">
${item("/find-an-agent", "users", "Hire an agent")}${item("/moving-request", "truck", "Request a mover")}${item("/mulika-mwizi", "shield", "Mulika Mwizi: check a number")}
${item("/budget-planner", "wallet", "Budget planner")}${item("/#moving-calculator", "calc", "Moving cost calculator")}${item("/safety", "check", "Safety checklist")}</div>
<div class="mh">Help</div><div class="menu">${item("/contact", "help", "Help and support")}${item("/terms", "list", "Terms and privacy")}</div>`;
  if (!me) {
    el.innerHTML = `${top("<h1>Account</h1>")}<div class="pad"><p class="muted" style="margin-top:0">Sign in to save properties, message listers and post your own.</p>
<a class="btn wide" href="/m/login">Sign in</a><a class="btn ghost wide" style="margin-top:10px" href="/m/signup">Create a free account</a>
<div class="mh">Browsing</div><div class="menu">${item("/m/recent", "clock", "Recently viewed")}</div>${services}</div>`;
    return;
  }
  const u = me.user, unread = me.unread ?? me.inbox.filter((x) => x.unread).length;
  const RN = { tenant: "Looking for a home", landlord: "Landlord", host: "BnB host", agent: "Agent", mover: "Mover" };
  const ini = (String(u.name || "?").trim().split(/\s+/).filter(Boolean).map((w, k, a) => (k === 0 || k === a.length - 1 ? w[0] : "")).join("") || "?").toUpperCase().slice(0, 2);
  const vw = me.viewings || { count: 0, waiting: 0 }, roles = u.roles || [u.role], lister = me.mine.length || roles.some((r) => ["landlord", "host", "agent"].includes(r));
  const live = me.mine.filter((x) => x.status === "live").length, review = me.mine.filter((x) => x.status === "pending").length;
  const open = (me.saved || []).filter((x) => !x.gone), rents = open.filter((x) => x.deal === "rent").map((x) => x.cost?.month || x.price);
  const todo = [
    ...(me.setup || []).map((t) => `<a href="${t.href}">${esc(t.text)}${ic("chev", "chev")}</a>`),
    vw.waiting ? `<a href="/account#viewings">${vw.waiting === 1 ? "One viewing request is" : vw.waiting + " viewing requests are"} waiting for your reply${ic("chev", "chev")}</a>` : "",
    unread ? `<a href="/m/inbox">${unread === 1 ? "One new message" : unread + " new messages"} in your inbox${ic("chev", "chev")}</a>` : "",
    roles.includes("tenant") && !(me.saved || []).length ? `<a href="/m/search">Save homes while you search to compare their full cost${ic("chev", "chev")}</a>` : "",
  ].filter(Boolean);
  const tile = (href, icon, t, n, sub, hot) => `<a class="ov-t${hot ? " hot" : ""}" href="${href}">${ic(icon)}<b>${n}</b><span class="ov-l">${t}</span><span class="ov-s">${sub}</span></a>`;
  const tiles = [
    tile("/m/saved", "heart", "Saved", open.length, rents.length ? `From ${kes(Math.min(...rents))}/mo` : open.length ? "Ready to compare" : "Nothing saved yet"),
    tile("/account#viewings", "clock", "Viewings", vw.count || 0, vw.waiting ? `${vw.waiting} need a reply` : vw.next ? "Next one booked" : "None booked", vw.waiting),
    tile("/m/inbox", "msg", "Messages", me.inbox.length + (me.sent || []).length, unread ? `${unread} new` : "All read", unread),
    tile("/account#alerts", "bell", "Alerts", me.alerts || 0, me.alerts ? "We tell you about new homes" : "Get told about new homes"),
    lister ? tile("/m/mine", "home", u.role === "host" ? "My BnBs" : "My listings", me.mine.length, me.mine.length ? `${live} live · ${review} in review` : "Post your first") : "",
  ].join("");
  const recentSaved = open.slice(0, 6).map((x) => `<a class="ov-home" href="/m/p/${x.id}">${x.photo ? `<img src="${x.photo}" alt="" loading="lazy">` : `<span class="noph"></span>`}<b>${esc(x.title)}</b><small>${kes(x.cost?.month || x.price)}${x.deal === "rent" ? "/mo" : x.deal === "stay" ? "/night" : ""}</small></a>`).join("");
  el.innerHTML = `${top(`<h1>Account</h1>${bell()}`)}<div class="pad">
<div class="hello"><div class="av">${esc(ini)}</div><div><b>${esc(u.name)}</b>${u.verified ? `<span class="bdg ver">✓ Identity verified</span>` : ""}<span class="small muted">${esc(u.email)}</span>
<span class="ov-roles">${roles.map((r) => `<span${r === u.role ? ' class="on"' : ""}>${RN[r] || r}</span>`).join("")}</span></div></div>
<div class="ov-todo${todo.length ? "" : " done"}"><b>${todo.length ? "Needs your attention" : "You are all caught up"}</b>${todo.join("")}</div>
<div class="ov-tiles">${tiles}</div>
${recentSaved ? `<div class="sec-h"><h2>Recently saved</h2><a href="/m/saved">See all</a></div><div class="ov-homes">${recentSaved}</div>` : ""}
<div class="mh">More</div><div class="menu">${item("/m/recent", "clock", "Recently viewed")}${item("/account#profile", "user", "Profile, password and roles")}</div>
${services}
<div class="mh">Settings</div><div class="menu">${P.PushNotifications && S.push ? `<button id="pn-on">${ic("bell")}<span>Notifications for messages and new homes</span><span class="small muted" id="pn-st" style="margin-left:auto">Turn on</span></button>` : ""}${item("/account", "cog", "Account on the website")}${u.admin ? item("/admin", "shield", "Admin panel") : ""}<button id="lo">${ic("out")}<span>Sign out</span></button></div></div>`;
  if ($("#pn-on", el)) {
    P.PushNotifications.checkPermissions().then((p) => { if (p.receive === "granted") $("#pn-st", el).textContent = "On"; }).catch(() => {});
    $("#pn-on", el).onclick = async () => { const ok = await enablePush(true); $("#pn-st", el).textContent = ok ? "On" : "Off"; toast(ok ? "Notifications are on" : "Notifications are off. You can turn them on in your phone's settings."); };
  }
  $("#lo", el).onclick = async () => { await disablePush(); await send("/logout", {}).catch(() => {}); S.me = null; S.saved = new Set(); toast("Signed out"); go("/m/account", true); };
}

async function auth(kind, q) {
  const el = current.el, next = q.get("next") || "/m/account";
  const login = kind === "login";
  el.innerHTML = `${top(`<a class="ib" href="/m/account" aria-label="Back">${ic("back")}</a><span class="grow"></span>`)}<form class="auth" id="af" novalidate>
<h1>${login ? "Welcome back" : "Create your free account"}</h1><p class="muted">${login ? "Sign in to message listers, save and post properties." : "It takes a minute. We never show your number publicly."}</p>
<div class="err" id="ae" hidden></div>
${login ? "" : `<label class="f"><span>Full name</span><input name="name" autocomplete="name" required></label>`}
<label class="f"><span>Email</span><input name="email" type="email" autocomplete="email" inputmode="email" required></label>
${login ? "" : `<label class="f"><span>Phone (M-Pesa number)</span><input name="phone" type="tel" autocomplete="tel" placeholder="07XX XXX XXX" required></label>
<fieldset class="rolef"><span>I am (tick all that apply)</span>${[["tenant", "Looking for a home"], ["landlord", "A landlord or owner"], ["host", "A BnB host"], ["agent", "An estate agent"], ["mover", "A moving company"]].map(([v, t], i) => `<label class="chk"><input type="checkbox" name="roles" value="${v}"${i ? "" : " checked"}> <span>${t}</span></label>`).join("")}</fieldset>`}
<label class="f"><span>Password</span><input name="password" type="password" autocomplete="${login ? "current-password" : "new-password"}" minlength="8" required>${login ? "" : "<small>At least 8 characters.</small>"}</label>
${login ? "" : `<label class="chk"><input type="checkbox" id="terms"> <span>I agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy notice</a>.</span></label>`}
<button class="btn wide" id="ab">${login ? "Sign in" : "Create account"}</button>
<div id="gwrap" hidden><p class="muted small" style="text-align:center;margin:14px 0 10px">or</p><button type="button" class="btn ghost wide" id="gbtn"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" style="stroke:none"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z"/></svg>Continue with Google</button></div>
<p class="muted small" style="text-align:center;margin-top:16px">${login ? `New here? <a href="/m/signup?next=${encodeURIComponent(next)}">Create an account</a>` : `Have an account? <a href="/m/login?next=${encodeURIComponent(next)}">Sign in</a>`}</p>
${login ? `<p class="muted small" style="text-align:center"><a href="/forgot">Forgot password?</a></p>` : ""}</form>`;
  loadMe().then(() => { if (S.google) { $("#gwrap", el).hidden = false; if (q.get("google")) googleSignIn(next); } });
  if (q.get("err") === "expired") { $("#ae", el).textContent = "That Google sign-in took too long. Please try again."; $("#ae", el).hidden = false; }
  $("#gbtn", el).onclick = () => googleSignIn(next);
  { const pw = $('input[name="password"]', el), eb = document.createElement("button");
    const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    const OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.5M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m3 3 18 18"/></svg>';
    const w = document.createElement("span"); w.className = "pw"; pw.before(w); w.append(pw, eb);
    eb.type = "button"; eb.className = "pw-eye"; eb.innerHTML = EYE; eb.setAttribute("aria-label", "Show password");
    eb.onclick = () => { const s = pw.type === "password"; pw.type = s ? "text" : "password"; eb.innerHTML = s ? OFF : EYE; eb.setAttribute("aria-label", s ? "Hide password" : "Show password"); pw.focus(); }; }
  // Create account stays off until the terms box is ticked.
  if (!login) { const t = $("#terms", el), ab = $("#ab", el); ab.disabled = true; t.onchange = () => { ab.disabled = !t.checked; }; }
  $("#af", el).onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), err = $("#ae", el), b = $("#ab", el);
    if (!login && !$("#terms", el).checked) { err.textContent = "Please agree to the terms and privacy notice."; err.hidden = false; return; }
    f.set("next", "/m/account");
    b.disabled = true; b.innerHTML = '<span class="spin"></span> ' + (login ? "Signing in…" : "Creating your account…");
    const r = await send(login ? "/login" : "/signup", f).catch(() => null);
    b.disabled = false; b.textContent = login ? "Sign in" : "Create account";
    if (!r) { err.textContent = "No connection. Try again."; err.hidden = false; return; }
    if (r.ok && !/^\/(login|signup)/.test(r.url)) { await loadMe(true); enablePush(true); toast(login ? "Signed in" : "Welcome to Plug wa Keja"); go(next.startsWith("/m") ? next : "/m/account", true); return; }
    err.textContent = pageError(r.text) || "That did not work. Check your details and try again."; err.hidden = false;
  };
}

// ---------- push notifications (Android app only) ----------
let pushToken = "", pushWired = false;
async function enablePush(ask) {
  const PN = P.PushNotifications;
  if (!PN || !S.push || !S.me) return false;
  if (!pushWired) {
    pushWired = true;
    PN.addListener("registration", (t) => { pushToken = t.value; fetch("/m/api/push-token", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: t.value }) }).catch(() => {}); });
    PN.addListener("pushNotificationActionPerformed", (a) => { const u = a.notification?.data?.url; if (u && u.startsWith("/")) go(u); });
    PN.createChannel?.({ id: "default", name: "Messages and alerts", importance: 4 }).catch(() => {});
  }
  let p = await PN.checkPermissions().catch(() => ({}));
  if (p.receive === "prompt" && ask) p = await PN.requestPermissions().catch(() => ({}));
  if (p.receive !== "granted") return false;
  await PN.register().catch(() => {});
  return true;
}
async function disablePush() {
  if (!pushToken) return;
  await fetch("/m/api/push-token", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: pushToken, off: 1 }) }).catch(() => {});
}

// ---------- Google sign-in ----------
// In the Android app Google needs the phone's browser. We keep a secret here, send only its SHA-256,
// and get back a one-time code through com.plugwakeja.app://auth that only this secret can redeem.
async function googleSignIn(next) {
  const nx = next.startsWith("/m") ? next : "/m/account";
  const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  if (!native) { location.href = `/auth/google?next=${encodeURIComponent(nx)}`; return; }
  const v = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const cc = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  store.set("pwk_gv", v);
  const url = `${location.origin}/auth/google?app=1&cc=${cc}&next=${encodeURIComponent(nx)}`;
  if (P.Browser) await P.Browser.open({ url }); else location.href = url; // web view hands Google's page to the phone's browser
}

// ---------- posting ----------
// The post being written. It lives in memory only, so a half-finished post survives moving between
// screens. It is cleared after a successful post, when the user taps "Start a new post", and on its own
// after 3 hours untouched, so photos from an old post never turn up in a new one.
const freshDraft = () => ({ at: 0, deal: "rent", guests: "2", min_nights: "1", checkin: "2 pm", checkout: "11 am", rules: "", type: "", lister: "owner", location_id: "", locName: "", title: "", price: "", deposit: "", bedrooms: "", bathrooms: "1", furnished: false, description: "", earb: "", viewing_fee: "", consent: false, photos: [], video: null });
const draft = freshDraft();
function resetDraft() {
  draft.photos.forEach((p) => URL.revokeObjectURL(p.url));
  if (draft.video) URL.revokeObjectURL(draft.video.url);
  Object.assign(draft, freshDraft());
}
const VIDEO_MAX = 25 * 1024 * 1024, VIDEO_SECS = 90;
const videoSecs = (file) => new Promise((res) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => res(v.duration || 0); v.onerror = () => res(0); v.src = URL.createObjectURL(file); setTimeout(() => res(0), 8000); });
async function shrink(file) {
  // Phones take big photos. Make them at most 1600 px and well under the 2 MB limit, as JPEG.
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return null;
  let w = img.width, h = img.height, k = Math.min(1, 1600 / Math.max(w, h));
  w = Math.round(w * k); h = Math.round(h * k);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(img, 0, 0, w, h);
  for (const q of [0.82, 0.72, 0.6]) {
    const b = await new Promise((r) => c.toBlob(r, "image/jpeg", q));
    if (b && b.size < 1800000) return new File([b], (file.name || "photo").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  }
  return null;
}
async function post(m, q, el) {
  const me = await needLogin(el, "Post a property"); if (!me) return;
  // Only approved landlords, hosts and agents may post (the website checks this too).
  const can = me.canPost || { home: true, stay: true, agent: true };
  if (!can.home && !can.stay) {
    const rs = me.roleState || {};
    const row = (r, t, d) => { const s = rs[r] || "none"; return `<div class="ap-r"><div><b>${t}</b><span class="ap-t ap-${s}">${{ pending: "Waiting for review", rejected: "Not approved", revoked: "Removed", suspended: "Suspended", none: "Not applied", approved: "Approved" }[s] || s}</span></div><p>${d}</p>${s === "pending" ? `<p class="small muted">We usually reply within one working day.</p>` : `<a class="btn wide" href="${r === "agent" ? "/agents/join" : "/apply?role=" + r}">${s === "none" ? "Apply" : "Apply again"}</a>`}</div>`; };
    el.innerHTML = `${top("<h1>Post a property</h1>")}<div class="pad"><h2 class="ap-h">Get approved to list</h2>
<p class="muted">To keep scammers off Plug wa Keja, only people we have checked can post. Send your ID and proof that you own or manage the place. We review it, usually within one working day.</p>
${row("landlord", "Landlord", "Homes to rent or sell. Owners and caretakers.")}${row("host", "BnB host", "Furnished places guests book by the night.")}${row("agent", "Estate agent", "Registered agents with an EARB number.")}
<p class="small muted">Looking for a home? You can search, save, message and book viewings without approval.</p></div>`;
    return;
  }
  await loadLocs();
  let step = +(q.get("step") || 1);
  if (draft.deal === "stay" && !can.stay) draft.deal = "rent";
  if (draft.deal !== "stay" && !can.home) draft.deal = "stay";
  if (draft.lister === "agent" && !can.agent) draft.lister = "owner";
  if (draft.lister !== "agent" && can.agent && !(me.user.roles || []).includes("landlord") && draft.deal !== "stay") draft.lister = "agent";
  const busy = () => draft.photos.length || draft.video || draft.title || draft.location_id || draft.description;
  if (busy() && Date.now() - draft.at > 3 * 3600000) resetDraft();
  if (!busy()) step = 1;
  const types = (S.types || []).filter((t) => t.s !== "houses");
  const TI = { apartments: "home", bedsitters: "bed", "single-rooms": "bed", studios: "bed", maisonettes: "home", bungalows: "home", townhouses: "home", land: "land", mansions: "home", commercial: "shop" };
  const land = () => ["land", "commercial"].includes(draft.type);
  const steps = ["Category", "Location", "Details", "Photos", "Preview"];
  const paint = (error = "") => {
    const D = draft;
    let body = "";
    if (step === 1) body = `${busy() ? `<div class="ok" style="display:flex;gap:10px;align-items:center;justify-content:space-between"><span>You are continuing an unfinished post${D.photos.length ? ` with ${D.photos.length} photo${D.photos.length > 1 ? "s" : ""}` : ""}.</span><button type="button" class="btn ghost" id="pfresh" style="height:36px;flex:0 0 auto">Start a new post</button></div>` : ""}<div class="f"><span>I want to</span><div class="seg" id="pdeal">${can.home ? `<button type="button" data-v="rent" class="${D.deal === "rent" ? "on" : ""}">Rent it out</button><button type="button" data-v="sale" class="${D.deal === "sale" ? "on" : ""}">Sell it</button>` : ""}${can.stay ? `<button type="button" data-v="stay" class="${D.deal === "stay" ? "on" : ""}">BnB</button>` : ""}</div>
${!can.home ? `<p class="small muted">To post homes to rent or sell, <a href="/apply?role=landlord">apply to list</a>.</p>` : !can.stay ? `<p class="small muted">To post BnBs, <a href="/apply?role=host">apply to host</a>.</p>` : ""}
${D.deal === "stay" ? `<p class="small muted" style="margin-top:-6px">A BnB: a furnished place guests book by the night. Hosts complete a quick ID check before the place goes live.</p>` : ""}</div>
<div class="f"><span>Property type</span><div class="pick" id="ptype">${types.map((t) => `<button type="button" data-v="${t.s}" class="${D.type === t.s ? "on" : ""}">${ic(TI[t.s] || "home")}${esc(t.one)}</button>`).join("")}</div></div>
<label class="f"><span>I am the</span><select id="plister">${can.home && !(can.agent && !me.user.roles?.includes("landlord")) || D.deal === "stay" ? `<option value="owner"${D.lister === "owner" ? " selected" : ""}>Owner</option><option value="caretaker"${D.lister === "caretaker" ? " selected" : ""}>Caretaker</option><option value="tenant"${D.lister === "tenant" ? " selected" : ""}>Tenant moving out</option>` : ""}${can.agent && D.deal !== "stay" ? `<option value="agent"${D.lister === "agent" ? " selected" : ""}>Registered estate agent</option>` : ""}</select></label>`;
    if (step === 2) body = `<div class="f"><span>Where is the property?</span><button type="button" class="chip" id="ploc" style="width:100%;height:48px;border-radius:10px;justify-content:flex-start">${ic("pin")}${esc(D.locName || "Choose estate or area")}</button><small>Choose the estate. Your exact address is never shown publicly.</small></div>`;
    if (step === 3) body = `<label class="f"><span>Title</span><input id="ptitle" maxlength="90" value="${esc(D.title)}" placeholder="e.g. Spacious 2 bedroom with parking"></label>
<label class="f"><span>${D.deal === "rent" ? "Monthly rent (KES)" : D.deal === "stay" ? "Price per night (KES)" : "Price (KES)"}</span><input id="pprice" inputmode="numeric" value="${esc(D.price)}" placeholder="e.g. 35000"></label>
${D.deal === "rent" ? `<label class="f"><span>Deposit</span><select id="pdep"><option value="">No deposit stated</option>${[1, 2, 3].map((n) => `<option value="${n}"${+D.deposit === n ? " selected" : ""}>${n} month${n > 1 ? "s" : ""}</option>`).join("")}</select></label>` : ""}
${land() ? "" : `<div class="f2"><label class="f"><span>Bedrooms</span><select id="pbed">${[["0", "Studio / bedsitter"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5+"]].map(([v, t]) => `<option value="${v}"${D.bedrooms === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>
<label class="f"><span>Bathrooms</span><select id="pbath">${["1", "2", "3", "4"].map((v) => `<option${D.bathrooms === v ? " selected" : ""}>${v}</option>`).join("")}</select></label></div>
${D.deal === "stay" ? "" : `<label class="chk"><input type="checkbox" id="pfurn"${D.furnished ? " checked" : ""}> Furnished</label>`}`}
${D.deal === "stay" ? `<div class="f2"><label class="f"><span>Guests (max)</span><select id="pg">${["1", "2", "3", "4", "5", "6", "8", "10", "12", "16"].map((v) => `<option${D.guests === v ? " selected" : ""}>${v}</option>`).join("")}</select></label>
<label class="f"><span>Minimum stay</span><select id="pmin">${[["1", "1 night"], ["2", "2 nights"], ["3", "3 nights"], ["7", "1 week"], ["14", "2 weeks"], ["30", "1 month"]].map(([v, t]) => `<option value="${v}"${D.min_nights === v ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
<div class="f2"><label class="f"><span>Check-in from</span><input id="pin" maxlength="10" value="${esc(D.checkin)}"></label><label class="f"><span>Check-out by</span><input id="pout" maxlength="10" value="${esc(D.checkout)}"></label></div>
<label class="f"><span>House rules (optional)</span><textarea id="prules" maxlength="600" style="min-height:80px" placeholder="e.g. No smoking, no parties, quiet after 10 pm">${esc(D.rules)}</textarea></label>` : ""}
<label class="f"><span>Description</span><textarea id="pdesc" maxlength="4000" placeholder="Describe the property, water, security, parking and what is nearby.">${esc(D.description)}</textarea><small>At least 30 characters. Phone numbers and links are removed automatically.</small></label>
${D.lister === "agent" ? `<label class="f"><span>EARB registration or ID number</span><input id="pearb" value="${esc(D.earb)}"></label><label class="f"><span>Viewing fee (KES, optional)</span><input id="pfee" inputmode="numeric" value="${esc(D.viewing_fee)}" placeholder="0 for free viewing"></label>` : ""}
${["tenant", "caretaker"].includes(D.lister) ? `<label class="chk"><input type="checkbox" id="pcons"${D.consent ? " checked" : ""}> The landlord knows I am listing this property.</label>` : ""}`;
    if (step === 4) body = `<p class="muted small" style="margin-top:0">Add up to 12 clear photos. The first photo is the cover.</p>
<div class="addph"><label class="btn ghost">${ic("camera")}Camera<input type="file" accept="image/*" capture="environment" id="pcam"></label><label class="btn ghost">${ic("image")}Gallery<input type="file" accept="image/*" multiple id="pgal"></label></div>
<div class="thumbs" id="pth">${D.photos.map((p, i) => `<div><img src="${p.url}" alt="">${i ? "" : '<span class="cover">Cover</span>'}<button type="button" data-rm="${i}" aria-label="Remove photo">${ic("close")}</button></div>`).join("")}</div>
<p class="small muted" id="pcount">${D.photos.length} of 12 photos</p>
<h3 style="font-size:15px;margin:18px 0 6px">Short video (optional)</h3>
${D.video ? `<div class="pvid"><video src="${D.video.url}" controls playsinline preload="metadata"></video><button type="button" class="btn ghost" id="pvrm">${ic("close")}Remove video</button></div>`
  : `<div class="addph"><label class="btn ghost">${ic("video")}Record<input type="file" accept="video/*" capture="environment" id="pvcam"></label><label class="btn ghost">${ic("video")}Choose video<input type="file" accept="video/*" id="pvgal"></label></div>`}
<p class="small muted">A walk-through helps tenants decide. Up to ${VIDEO_SECS} seconds and 25 MB.</p>`;
    if (step === 5) {
      const t = types.find((x) => x.s === D.type);
      body = `<div class="card" style="max-width:320px"><div class="ph">${D.photos[0] ? `<img class="ok" src="${D.photos[0].url}" alt="">` : ""}</div>
<div class="price">${kes(D.price)}${D.deal === "rent" ? "<small>/mo</small>" : D.deal === "stay" ? "<small>/night</small>" : ""}</div><div class="meta">${esc(land() ? t?.one : +D.bedrooms ? `${D.bedrooms} bed ${String(t?.one).toLowerCase()}` : t?.one)}</div><div class="loc">${ic("pin")}${esc(D.locName)}</div></div>
<div class="d-box"><div class="d-row"><span>Title</span><b>${esc(D.title)}</b></div><div class="d-row"><span>Photos</span><b>${D.photos.length}</b></div><div class="d-row"><span>Listed by</span><b>${esc({ owner: "Owner", caretaker: "Caretaker", tenant: "Tenant moving out", agent: "Agent" }[D.lister])}</b></div>${D.lister === "agent" ? `<div class="d-row"><span>Viewing</span><b>${+D.viewing_fee ? kes(D.viewing_fee) : "Free"}</b></div>` : ""}</div>
<p class="small muted">We check every property before it goes live, usually within a day. You will get an email when it is approved.</p>`;
    }
    el.innerHTML = `${top(`${step > 1 ? `<button class="ib" id="pb" aria-label="Back">${ic("back")}</button>` : ""}<h1>Post a property</h1><span class="small muted">${step}/5</span>`)}
<div class="steps">${steps.map((s, i) => `<i class="${i < step ? "on" : ""}" title="${s}"></i>`).join("")}</div>
<div class="pad"><h2 style="font-size:18px;margin:0 0 12px">${steps[step - 1]}</h2>${error ? `<div class="err">${esc(error)}</div>` : ""}${body}</div>
<div class="post-f">${step > 1 ? `<button class="btn ghost" id="pb2">Back</button>` : ""}<button class="btn" id="pn">${step === 5 ? "Submit for review" : "Continue"}</button></div>`;
    wire();
  };
  const read = () => {
    const v = (id) => $(id, el)?.value ?? null, D = draft;
    if (step === 1) D.lister = v("#plister");
    if (step === 3) { D.title = v("#ptitle").trim(); D.price = v("#pprice").replace(/\D/g, ""); if ($("#pdep", el)) D.deposit = v("#pdep"); if ($("#pbed", el)) { D.bedrooms = v("#pbed"); D.bathrooms = v("#pbath"); D.furnished = $("#pfurn", el)?.checked || D.deal === "stay"; } if ($("#pg", el)) { D.guests = v("#pg"); D.min_nights = v("#pmin"); D.checkin = v("#pin").trim(); D.checkout = v("#pout").trim(); D.rules = v("#prules").trim(); } D.description = v("#pdesc").trim(); if ($("#pearb", el)) { D.earb = v("#pearb").trim(); D.viewing_fee = v("#pfee").replace(/\D/g, ""); } if ($("#pcons", el)) D.consent = $("#pcons", el).checked; }
  };
  const check = () => {
    const D = draft;
    if (step === 1 && !D.type) return "Choose the property type.";
    if (step === 2 && !D.location_id) return "Choose the estate or area.";
    if (step === 3) {
      if (!D.title) return "Add a title.";
      if (!+D.price) return "Add the price.";
      if (D.description.length < 30) return "Describe the property in at least 30 characters.";
      if (D.lister === "agent" && !D.earb) return "Agents must give their EARB registration or ID number.";
      if (["tenant", "caretaker"].includes(D.lister) && !D.consent) return "Please confirm the landlord knows you are listing the property.";
    }
    if (step === 4 && !D.photos.length) return "Add at least one photo.";
    return "";
  };
  const goStep = (n) => { step = n; history.replaceState(history.state, "", "/m/post?step=" + n); paint(); scrollTo(0, 0); };
  async function submit() {
    const D = draft, f = new FormData();
    Object.entries({ lister: D.lister, deal: D.deal, type: D.type, title: D.title, price: D.price, deposit: D.deposit, bedrooms: land() ? 0 : D.bedrooms || 0, bathrooms: land() ? 1 : D.bathrooms, description: D.description, location_id: D.location_id, earb: D.earb, viewing_fee: D.viewing_fee, viewings: "self",
      ...(D.deal === "stay" ? { s_guests: D.guests, s_min: D.min_nights, s_in: D.checkin, s_out: D.checkout, s_rules: D.rules } : {}) })
      .forEach(([k, v]) => f.append(k, v ?? ""));
    if ((D.furnished || D.deal === "stay") && !land()) f.append("furnished", "1");
    if (D.consent) f.append("consent", "1");
    D.photos.forEach((p) => f.append("photos", p.file));
    if (D.video) { f.append("video", D.video.file); f.append("video_secs", String(Math.round(D.video.secs || 0))); }
    const b = $("#pn", el); b.disabled = true; b.innerHTML = '<span class="spin"></span> ' + (D.video ? 'Uploading video…' : 'Posting…');
    const r = await send("/post", f).catch(() => null);
    if (r && r.ok && r.url.startsWith("/add-phone")) { location.href = r.url; return; }
    if (r && r.ok && r.url.startsWith("/host/verify")) { resetDraft(); location.href = r.url; return; }
    if (r && r.ok && r.url.startsWith("/account")) {
      resetDraft();
      await loadMe(true); go("/m/mine?posted=1", true); return;
    }
    b.disabled = false; b.textContent = "Submit for review";
    // Short-stay hosts who still need the ID check, and anything else the website asks for, continue there.
    if (r && r.ok && !r.url.startsWith("/post")) { location.href = r.url; return; }
    paint(r ? pageError(r.text) || "Could not submit. Check the details and try again." : "No connection. Your details are kept; try again.");
  }
  function wire() {
    const D = draft;
    D.at = Date.now();
    $("#pfresh", el) && ($("#pfresh", el).onclick = () => { resetDraft(); goStep(1); toast("Started a new post"); });
    const addVideo = async (file) => {
      if (!file) return;
      if (file.size > VIDEO_MAX) return toast(`Video is ${(file.size / 1048576).toFixed(0)} MB. Use one under 25 MB.`);
      const secs = await videoSecs(file);
      if (secs > VIDEO_SECS + 1) return toast(`Video is ${Math.round(secs)} seconds. Keep it under ${VIDEO_SECS} seconds.`);
      D.video = { file, url: URL.createObjectURL(file), secs }; paint();
    };
    ["#pvcam", "#pvgal"].forEach((sel) => $(sel, el) && ($(sel, el).onchange = (e) => addVideo(e.target.files[0])));
    $("#pvrm", el) && ($("#pvrm", el).onclick = () => { URL.revokeObjectURL(D.video.url); D.video = null; paint(); });
    const nxt = async () => { read(); const e = check(); if (e) return paint(e); if (step === 5) return submit(); goStep(step + 1); };
    $("#pn", el).onclick = nxt;
    [$("#pb", el), $("#pb2", el)].forEach((b) => b && (b.onclick = () => { read(); goStep(step - 1); }));
    $("#pdeal", el) && ($("#pdeal", el).onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) { read(); D.deal = b.dataset.v; paint(); } });
    $("#ptype", el) && ($("#ptype", el).onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) { D.type = b.dataset.v; $$("#ptype button", el).forEach((x) => x.classList.toggle("on", x === b)); } });
    $("#ploc", el) && ($("#ploc", el).onclick = () => estateSheet((l) => { D.location_id = l.id; D.locName = `${l.name}, ${l.town}`; paint(); }));
    const add = async (files) => {
      for (const f of [...files]) {
        if (D.photos.length >= 12) { toast("12 photos at most"); break; }
        const small = await shrink(f);
        if (small) D.photos.push({ file: small, url: URL.createObjectURL(small) }); else toast("One photo could not be used");
      }
      paint();
    };
    ["#pcam", "#pgal"].forEach((s) => $(s, el) && ($(s, el).onchange = (e) => add(e.target.files)));
    $("#pth", el) && ($("#pth", el).onclick = (e) => { const b = e.target.closest("[data-rm]"); if (b) { const [p] = D.photos.splice(+b.dataset.rm, 1); URL.revokeObjectURL(p.url); paint(); } });
  }
  paint();
}
function estateSheet(onPick) {
  const L = S.locs || [];
  const list = (f) => { f = f.trim().toLowerCase(); const r = L.filter((l) => !f || (l.name + " " + l.town + " " + (l.county || "")).toLowerCase().includes(f)).slice(0, 60); return `<div class="loclist">${r.map((l) => `<button data-id="${l.id}">${ic("pin")}<span>${esc(l.level === "town" ? l.town + " (other area)" : l.name)} <small>${esc(l.level === "town" ? l.county || "" : l.town)}</small></span></button>`).join("") || `<p class="muted">No place found.</p>`}</div>`; };
  const s = sheet("Choose the area", `<div class="sbox" style="margin-bottom:8px">${ic("search")}<input id="ef" placeholder="Search estate or town" autocomplete="off"></div><div id="el">${list("")}</div>`);
  const inp = $("#ef", s.el); inp.oninput = () => ($("#el", s.el).innerHTML = list(inp.value)); setTimeout(() => inp.focus(), 100);
  $("#el", s.el).onclick = (e) => { const b = e.target.closest("[data-id]"); if (b) { const l = L.find((x) => x.id === +b.dataset.id); s.close(() => onPick(l)); } };
}

// ---------- start ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/m/sw.js", { scope: "/m/" }).catch(() => {});
render();
loadMe().then(() => enablePush(false));
(window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => { api(`/m/api/search?${qs(S.search)}&page=1`).catch(() => {}); loadLocs(); }); // re-register quietly if notifications were allowed before
})();
