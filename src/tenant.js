import { PUBLIC_STAY } from "./stays.js";
// Tenant features: scrolling feed, saved homes, saved searches with alerts, viewing bookings, budget planner page.
import { page, card, esc, kes, ago, empty, plural, listingUrl, SITE, LISTER, AMENITY, HOME_TYPES, TYPE_ONE } from "./ui.js";
import { pushTo } from "./push.js";
import { notify } from "./notify.js";
import { html, json, redirect } from "./auth.js";
import { send } from "./mail.js";
import { parseSearch, searchPath, searchWhere, LIST_COLS, plannerHtml } from "./pages.js";

const DAY = 86400000;
const first = (n) => String(n || "").split(" ")[0];
const backTo = (c, fallback) => { try { const u = new URL(c.req.headers.get("referer") || ""); return u.origin === c.url.origin ? u.pathname + u.search : fallback; } catch { return fallback; } };

// ---------- Feed ----------
export async function feed(c) {
  const pg = Math.max(1, parseInt(c.url.searchParams.get("page")) || 1), per = 12;
  const rows = await c.db.all(`SELECT ${LIST_COLS} FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE l.status='live' AND l.expires>? AND ${PUBLIC_STAY} ORDER BY l.featured DESC, l.created DESC LIMIT ${per + 1} OFFSET ${8 + (pg - 2) * per}`, Date.now());
  return html(rows.slice(0, per).map((l) => card(l)).join(""), 200, { "x-more": rows.length > per ? "1" : "0", "cache-control": "public, max-age=60" });
}

export async function savedIds(c) {
  const ids = c.user ? (await c.db.all("SELECT listing_id AS id FROM favourites WHERE user_id=?", c.user.id)).map((r) => r.id) : [];
  return new Response(JSON.stringify({ user: !!c.user, ids }), { headers: { "content-type": "application/json", "cache-control": "private, no-store" } });
}

export async function favourite(c) {
  const { db, user } = c;
  const quiet = c.req.headers.get("x-fetch") === "1";
  if (!user) return quiet ? json({ login: true }, 401) : redirect("/login?next=" + encodeURIComponent(backTo(c, "/account")));
  const id = +(await c.req.formData()).get("listing");
  const had = await db.one("SELECT 1 AS y FROM favourites WHERE user_id=? AND listing_id=?", user.id, id);
  if (had) await db.run("DELETE FROM favourites WHERE user_id=? AND listing_id=?", user.id, id);
  else await db.run("INSERT OR IGNORE INTO favourites (user_id,listing_id) VALUES (?,?)", user.id, id);
  return quiet ? json({ saved: !had }) : redirect(backTo(c, "/account#saved"));
}

// ---------- Saved searches ----------
const specOf = (c, path) => {
  const u = new URL(path, c.url.origin);
  const m = u.pathname.match(/^\/([a-z-]+-for-(?:rent|sale))\/(?:([a-z0-9-]+)\/)?(?:(\d-bedroom)\/)?$/);
  if (!m) return null;
  const s = parseSearch(u, [m[1], m[2], m[3]]);
  return TYPE_ONE[s.type] ? { ...s, sort: "new", page: 1 } : null;
};

export async function saveSearch(c) {
  const { db, user } = c;
  const f = await c.req.formData(), path = String(f.get("path") || "");
  if (!user) return redirect("/login?next=" + encodeURIComponent(path || "/"));
  if (f.get("del")) { await db.run("DELETE FROM saved_searches WHERE id=? AND user_id=?", +f.get("del"), user.id); return redirect("/account#alerts"); }
  const s = specOf(c, path);
  if (!s) return redirect("/account#alerts");
  const clean = searchPath(s), label = String(f.get("label") || "Saved search").slice(0, 140);
  const had = await db.one("SELECT id FROM saved_searches WHERE user_id=? AND path=?", user.id, clean);
  if (had) await db.run("DELETE FROM saved_searches WHERE id=?", had.id);
  else if ((await db.one("SELECT COUNT(*) AS n FROM saved_searches WHERE user_id=?", user.id)).n < 20)
    await db.run("INSERT INTO saved_searches (user_id,path,label,spec,created,last_seen) VALUES (?,?,?,?,?,?)", user.id, clean, label, JSON.stringify(s), Date.now(), Date.now());
  return redirect(clean);
}

export async function openSearch(c, id) {
  if (!c.user) return redirect("/login?next=/account%23alerts");
  const r = await c.db.one("SELECT * FROM saved_searches WHERE id=? AND user_id=?", id, c.user.id);
  if (!r) return redirect("/account#alerts");
  await c.db.run("UPDATE saved_searches SET last_seen=? WHERE id=?", Date.now(), id);
  return redirect(r.path);
}

export async function isSaved(c, s) {
  if (!c.user) return false;
  return !!(await c.db.one("SELECT 1 AS y FROM saved_searches WHERE user_id=? AND path=?", c.user.id, searchPath({ ...s, sort: "new", page: 1 })));
}

// Account page: saved searches with the number of new homes since the last visit.
export async function alertsSection(c) {
  const { db, user } = c;
  const rows = await db.all("SELECT * FROM saved_searches WHERE user_id=? ORDER BY created DESC", user.id);
  for (const r of rows) {
    const s = JSON.parse(r.spec || "{}"), loc = s.loc ? await db.one("SELECT * FROM locations WHERE slug=?", s.loc) : null;
    if (s.loc && !loc) { r.fresh = 0; continue; }
    const { W, p } = searchWhere(s, loc);
    r.fresh = (await db.one(`SELECT COUNT(*) AS n FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE ${W} AND l.created>?`, ...p, r.last_seen || 0)).n;
  }
  return `<section id="alerts" class="sec"><h2>Alerts</h2>
${rows.length ? `<div class="rows">${rows.map((r) => `<div class="row"><div class="row-b"><a href="/saved-search/${r.id}"><b>${esc(r.label)}</b></a>
<span class="small ${r.fresh ? "" : "muted"}">${r.fresh ? `<b>${plural(r.fresh, "new home")}</b> since your last visit` : "No new homes since your last visit"} · saved ${ago(r.created)}</span></div>
<form method="post" action="/save-search" class="row-a"><button class="btn btn-ghost sm" name="del" value="${r.id}">Remove</button></form></div>`).join("")}</div>
<p class="small muted">We email you when a new home matches one of these searches.</p>`
    : empty("Save a search and we will tell you when a new home matches. Open any search and tap “Save this search”.", `<a class="btn btn-ghost" href="/houses-for-rent/">Search homes</a>`)}</section>`;
}

const matches = (s, l, loc) => {
  if (s.deal !== l.deal) return false;
  if (s.type === "houses" ? !HOME_TYPES.includes(l.type) : s.type !== l.type) return false;
  if (s.loc && s.loc !== loc.slug && s.loc !== loc.town_slug) return false;
  if (s.beds !== "" && s.beds != null && (s.beds === "4" ? l.bedrooms < 4 : +s.beds !== l.bedrooms)) return false;
  if (s.min && l.price < +s.min) return false;
  if (s.max && l.price > +s.max) return false;
  if (s.furnished && !l.furnished) return false;
  if (LISTER[s.lister] && s.lister !== l.lister) return false;
  const am = JSON.parse(l.amenities || "[]");
  return (s.amen || []).every((a) => !AMENITY[a] || am.includes(a));
};

// A listing has just gone live: email everyone whose saved search it matches (once per listing).
export async function notifyMatches(c, listingId) {
  const { db } = c;
  const l = await db.one("SELECT * FROM listings WHERE id=? AND status='live'", listingId);
  if (!l || l.alerted) return;
  await db.run("UPDATE listings SET alerted=1 WHERE id=?", listingId);
  const loc = await db.one("SELECT slug, town_slug, name, town FROM locations WHERE id=?", l.location_id);
  if (!loc) return;
  const rows = await db.all("SELECT s.*, u.email, u.name FROM saved_searches s JOIN users u ON u.id=s.user_id WHERE u.banned=0 AND s.user_id<>? LIMIT 2000", l.user_id);
  const told = new Set();
  for (const r of rows) {
    if (told.has(r.user_id) || !matches(JSON.parse(r.spec || "{}"), l, loc)) continue;
    told.add(r.user_id);
    c.ctx.waitUntil(pushTo(c, r.user_id, { title: `New home in ${loc.name}`, body: `${l.title}: ${kes(l.price)}${l.deal === "rent" ? " a month" : l.deal === "stay" ? " a night" : ""}`, url: `/m/p/${l.id}` }));
    send(c, { to: r.email, subject: `New home in ${loc.name}: ${kes(l.price)}${l.deal === "rent" ? " a month" : l.deal === "stay" ? " a night" : ""}`, title: "A new home matches your search",
      lines: [`Hello ${first(r.name)}, a new home matches “${r.label}”:`, `${l.title}, ${loc.name}. ${kes(l.price)}${l.deal === "rent" ? " a month" : l.deal === "stay" ? " a night" : ""}.`, "Good homes go fast. View it before you pay anything."], cta: ["See the home", listingUrl(l)] });
  }
}

// ---------- Viewings ----------
export const SLOTS = [["morning", "Morning, 9am to 12pm"], ["afternoon", "Afternoon, 12pm to 4pm"], ["evening", "Evening, 4pm to 6pm"]];
const SLOT = Object.fromEntries(SLOTS);
const dayLabel = (d) => new Date(d + "T12:00:00+03:00").toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" });
export const nextDays = (n = 10) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.now() + 3 * 3600000 + (i + 1) * DAY).toISOString().slice(0, 10); return [d, dayLabel(d)]; });
const VSTATE = { requested: "Waiting for a reply", confirmed: "Confirmed", declined: "Declined", cancelled: "Cancelled" };

export async function bookViewing(c) {
  const { db, user } = c;
  const f = await c.req.formData(), id = +f.get("listing");
  const l = await db.one("SELECT l.id,l.title,l.user_id,COALESCE(l.agent_id,l.user_id) AS host FROM listings l WHERE l.id=? AND l.status='live'", id);
  if (!l) return redirect("/");
  if (!user) return redirect("/login?next=" + encodeURIComponent(listingUrl(l)));
  const day = String(f.get("day") || ""), slot = String(f.get("slot") || "");
  if (user.id === l.user_id || user.id === l.host || !nextDays().some(([d]) => d === day) || !SLOT[slot]) return redirect(listingUrl(l));
  if ((await db.one("SELECT COUNT(*) AS n FROM viewings WHERE user_id=? AND created>?", user.id, Date.now() - DAY)).n >= 10) return redirect(listingUrl(l) + "?busy=1");
  await db.run("UPDATE viewings SET status='cancelled' WHERE listing_id=? AND user_id=? AND status IN ('requested','confirmed')", id, user.id);
  await db.run("INSERT INTO viewings (listing_id,user_id,to_user,day,slot,status,created) VALUES (?,?,?,?,?,'requested',?)", id, user.id, l.host, day, slot, Date.now());
  await notify(c, l.host, { title: "New viewing request", body: `${user.name.split(" ")[0]} wants to view "${l.title}" on ${day}.`, url: "/account#viewings" });
  await db.run("INSERT OR IGNORE INTO favourites (user_id,listing_id) VALUES (?,?)", user.id, id);
  const host = await db.one("SELECT email,name FROM users WHERE id=?", l.host);
  if (host) send(c, { to: host.email, subject: `Viewing request: ${l.title}`, title: "Someone wants to view your listing",
    lines: [`Hello ${first(host.name)}, ${first(user.name)} asked to view “${l.title}”.`, `${dayLabel(day)}. ${SLOT[slot]}.`, "Confirm or decline in your account so they know whether to come."], cta: ["Reply to the request", "/account#viewings"] });
  return redirect(listingUrl(l) + "?booked=1");
}

export async function viewingAction(c) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/account%23viewings");
  const f = await c.req.formData(), id = +f.get("id"), act = String(f.get("act") || "");
  const v = await db.one("SELECT v.*, l.title FROM viewings v JOIN listings l ON l.id=v.listing_id WHERE v.id=?", id);
  if (!v) return redirect("/account#viewings");
  if ((act === "confirm" || act === "decline") && v.to_user === user.id && v.status === "requested") {
    await db.run("UPDATE viewings SET status=? WHERE id=?", act === "confirm" ? "confirmed" : "declined", id);
    const t = await db.one("SELECT email,name FROM users WHERE id=?", v.user_id);
    if (t) send(c, act === "confirm"
      ? { to: t.email, subject: `Viewing confirmed: ${v.title}`, title: "Your viewing is confirmed", lines: [`Hello ${first(t.name)}, your viewing of “${v.title}” is confirmed.`, `${dayLabel(v.day)}. ${SLOT[v.slot]}.`, "Pay a viewing fee only if the listing shows one, and only that amount. Never pay a deposit before you have seen the house."], cta: ["What to check at a viewing", "/blog/house-viewing-checklist-kenya/"] }
      : { to: t.email, subject: `Viewing not available: ${v.title}`, title: "That viewing time is not available", lines: [`Hello ${first(t.name)}, the lister could not do ${dayLabel(v.day)} for “${v.title}”.`, "You can pick another day on the listing."], cta: ["Pick another time", `/listing/${v.listing_id}`] });
  }
  if (act === "cancel" && v.user_id === user.id && ["requested", "confirmed"].includes(v.status)) await db.run("UPDATE viewings SET status='cancelled' WHERE id=?", id);
  return redirect("/account#viewings");
}

// Listing page: the tenant's current viewing for this home, if any.
export async function myViewing(c, listingId) {
  if (!c.user) return null;
  const v = await c.db.one("SELECT * FROM viewings WHERE listing_id=? AND user_id=? AND status IN ('requested','confirmed') ORDER BY id DESC LIMIT 1", listingId, c.user.id);
  return v ? { ...v, when: `${dayLabel(v.day)}. ${SLOT[v.slot]}`, state: VSTATE[v.status] } : null;
}

export async function viewingsSection(c) {
  const { db, user } = c, today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const inc = await db.all("SELECT v.*, l.title, u.name, u.phone FROM viewings v JOIN listings l ON l.id=v.listing_id JOIN users u ON u.id=v.user_id WHERE v.to_user=? AND v.day>=? AND v.status IN ('requested','confirmed') ORDER BY v.day, v.slot", user.id, today);
  const out = await db.all("SELECT v.*, l.title FROM viewings v JOIN listings l ON l.id=v.listing_id WHERE v.user_id=? AND v.day>=? ORDER BY v.day LIMIT 30", user.id, today);
  const row = (v, mine) => `<div class="row"><div class="row-b"><a href="/listing/${v.listing_id}"><b>${esc(v.title)}</b></a><span class="small">${dayLabel(v.day)} · ${SLOT[v.slot] || ""}</span>
<span class="small ${v.status === "confirmed" ? "" : "muted"}">${VSTATE[v.status] || v.status}${mine ? "" : ` · ${esc(v.name)} · <a href="tel:+${v.phone}">+${v.phone}</a>`}</span></div>
<form method="post" action="/viewing-action" class="row-a"><input type="hidden" name="id" value="${v.id}">${mine ? (["requested", "confirmed"].includes(v.status) ? `<button class="btn btn-ghost sm" name="act" value="cancel">Cancel</button>` : "")
    : (v.status === "requested" ? `<button class="btn btn-sun sm" name="act" value="confirm">Confirm</button><button class="btn btn-ghost sm" name="act" value="decline">Decline</button>` : "")}</form></div>`;
  return { waiting: inc.filter((v) => v.status === "requested").length, count: inc.length + out.length, next: [...inc, ...out].filter((v) => v.status === "confirmed").sort((a, b) => (a.day > b.day ? 1 : -1))[0] || null, html: `<section id="viewings" class="sec"><h2>Viewings</h2>
${inc.length ? `<h3>People coming to view</h3><div class="rows">${inc.map((v) => row(v, false)).join("")}</div>` : ""}
${out.length ? `<h3>Viewings you booked</h3><div class="rows">${out.map((v) => row(v, true)).join("")}</div>` : ""}
${!inc.length && !out.length ? empty("No viewings yet. Book one from any listing.") : ""}</section>` };
}

// ---------- Budget planner page ----------
export function budgetPage(c) {
  const body = `<div class="wrap narrow-l"><h1>Budget planner</h1><p class="lead">Work out the rent you can afford and the cash you need to move in. We remember your limit on this phone and mark homes that fit it.</p></div>
<div class="wrap">${plannerHtml(true)}</div>
<div class="wrap narrow-l sec"><div class="guide"><h2>How to use your number</h2>
<p>Many people aim to keep rent at about a third of take-home pay or less. Your true monthly cost is higher than the rent: add water, garbage, service charge, power tokens and transport. Each listing shows the extras the landlord has declared.</p>
<p>Read our guides on <a href="/blog/cost-of-living-nairobi-renter-budget/">a realistic monthly budget for Nairobi renters</a>, <a href="/blog/hidden-charges-nairobi-rentals/">extra charges to ask about</a> and <a href="/blog/get-rent-deposit-back-kenya/">protecting your deposit</a>.</p></div></div>`;
  return html(page({ title: "Rent budget planner: how much keja can you afford?", desc: "Work out how much rent you can afford in Kenya, your other monthly costs and the cash you need to move in.", body, user: c.user, canonical: "/budget-planner", origin: c.origin }));
}

// ---------- Get the app ----------
export function appPage(c) {
  const link = SITE.play + "&referrer=utm_source%3Dsite%26utm_medium%3Dapp-page";
  const body = `<div class="wrap narrow-l sec"><h1>Get the Plug wa Keja app</h1>
<p class="lead">The same verified homes, in an app that opens fast and stays signed in. Free for Android on Google Play, where it is listed as “Plug wa Keja: Kenya Homes”.</p>
<p class="no-app"><a class="btn btn-sun app-get" href="${link}">Get it on Google Play</a></p>
<ul class="rules"><li>Scroll fresh homes and save the ones you like with one tap.</li><li>Chat with agents and owners about a property in your inbox, and get a notification when they reply.</li><li>Watch video tours of homes before you go for a viewing.</li><li>Find BnBs by the night, and sign in with Google in one tap.</li><li>Get alerts when a new home matches your search.</li><li>Book viewings and message listers.</li><li>Check any phone, till or paybill number on Mulika Mwizi before you pay.</li><li>Post a listing from your phone, photos first.</li></ul>
<div class="box mt"><h2>No space for another app?</h2><p>Add the website to your home screen: open the browser menu and tap “Add to Home screen” or “Install app”. It works like an app and uses very little storage.</p></div>
<p class="small muted mt">An iPhone app is not available yet. On iPhone, use the website and add it to your home screen from the Share menu.</p></div>`;
  return html(page({ title: "Get the Plug wa Keja app for Android", desc: "Download the free Plug wa Keja house hunting app for Android on Google Play: verified homes for rent and sale across Kenya.", body, user: c.user, canonical: "/app", origin: c.origin }));
}
