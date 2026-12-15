import { activeRole, rolesOf } from "./roles.js";
import { identityCheckSQL } from "./ui.js";
import { identityApproved, PUBLIC_STAY } from "./stays.js";
import { canPost, roleState } from "./apply.js";
import * as NT from "./notify.js";
import { ROLE_INFO, cleanRoles } from "./roles.js";
// Mobile app (Android) for Plug wa Keja. Same Worker, same database, same accounts as the website.
// The app's screens live at /m/ (a small single-page app in public/m/), and read data from /m/api/*.
// Everything that changes data (sign in, save, message, report, post) goes through the website's own
// endpoints, so moderation, ID checks, rate limits and privacy rules stay exactly as they are.
import { googleOn } from "./google.js";
import { saveToken, pushOn } from "./push.js";
import * as IB from "./inbox.js";
import { videoFor } from "./video.js";
import { TYPES, TYPE_ONE, HOME_TYPES, LISTER, AMENITY, AMENITIES, listingUrl } from "./ui.js";

const LIVE = `l.status='live' AND l.expires>? AND ${PUBLIC_STAY}`;
const CARD = `l.id,l.title,l.price,l.deal,l.type,l.bedrooms,l.lister,l.cover,l.created,l.viewing_fee,l.featured,json_extract(l.extras,'$.guests') AS guests,
  loc.name AS loc_name,loc.town,loc.county,${identityCheckSQL("u.id")} AS u_verified`;
const FROM = "FROM listings l JOIN locations loc ON loc.id=l.location_id JOIN users u ON u.id=COALESCE(l.agent_id,l.user_id)";
const PER = 20;
const NO_STORE = { "cache-control": "private, no-store" };
const SHORT = { "cache-control": "public, max-age=60" };

const card = (l) => ({
  id: l.id, title: l.title, price: l.price, deal: l.deal, type: l.type, typeName: TYPE_ONE[l.type] || l.type, beds: l.bedrooms,
  lister: l.lister, listerName: l.deal === "stay" ? "Host" : LISTER[l.lister], photo: l.cover ? `/photo/${l.cover}` : null,
  where: `${l.loc_name}, ${l.town}`, fee: l.deal !== "stay" && l.lister === "agent" && l.viewing_fee ? l.viewing_fee : 0, verified: !!l.u_verified,
  featured: !!l.featured, created: l.created, guests: l.deal === "stay" ? l.guests || 1 : undefined,
});

// Search: the website's filters plus text, county, free/paid viewing and verified listers.
function where(q) {
  const w = [LIVE], p = [Date.now()];
  const deal = q.get("deal");
  if (["rent", "sale", "stay"].includes(deal)) w.push("l.deal=?"), p.push(deal);
  const guests = Math.min(16, parseInt(q.get("guests")) || 0);
  if (guests) w.push("CAST(json_extract(l.extras,'$.guests') AS INTEGER)>=?"), p.push(guests);
  const type = q.get("type") || "";
  if (type === "houses") w.push(`l.type IN (${HOME_TYPES.map(() => "?").join(",")})`), p.push(...HOME_TYPES);
  else if (TYPE_ONE[type]) w.push("l.type=?"), p.push(type);
  const loc = q.get("loc") || "";
  if (loc.startsWith("county:")) w.push("loc.county=?"), p.push(loc.slice(7));
  else if (loc.startsWith("town:")) w.push("loc.town_slug=?"), p.push(loc.slice(5));
  else if (loc) w.push("loc.slug=?"), p.push(loc);
  const beds = q.get("beds") || "";
  if (beds === "4") w.push("l.bedrooms>=4"); else if (/^[0-3]$/.test(beds)) w.push("l.bedrooms=?"), p.push(+beds);
  const min = +String(q.get("min") || "").replace(/\D/g, "").slice(0, 12), max = +String(q.get("max") || "").replace(/\D/g, "").slice(0, 12);
  if (min) w.push("l.price>=?"), p.push(min);
  if (max) w.push("l.price<=?"), p.push(max);
  const lister = q.get("lister") || "";
  if (lister === "owner") w.push("l.lister IN ('owner','caretaker','tenant')");
  else if (lister === "agent") w.push("l.lister='agent'");
  const view = q.get("viewing") || "";
  if (view === "free") w.push("l.deal<>'stay' AND (l.lister<>'agent' OR COALESCE(l.viewing_fee,0)=0)");
  else if (view === "paid") w.push("l.deal<>'stay' AND l.lister='agent' AND COALESCE(l.viewing_fee,0)>0");
  if (q.get("verified") === "1") w.push(identityCheckSQL("u.id"));
  const text = String(q.get("q") || "").trim().slice(0, 60);
  if (text) {
    for (const t of text.split(/\s+/).slice(0, 4)) {
      w.push("(l.title LIKE ? OR loc.name LIKE ? OR loc.town LIKE ? OR loc.county LIKE ?)");
      const like = `%${t.replace(/[%_]/g, "")}%`;
      p.push(like, like, like, like);
    }
  }
  return { W: w.join(" AND "), p };
}

async function search(c) {
  const q = c.url.searchParams;
  const { W, p } = where(q);
  const order = { cheap: "l.price ASC, l.id DESC", dear: "l.price DESC, l.id DESC" }[q.get("sort")] || "l.featured DESC, l.created DESC, l.id DESC";
  const page = Math.max(1, Math.min(200, parseInt(q.get("page")) || 1));
  const [{ n }, rows] = await Promise.all([
    c.db.one(`SELECT COUNT(*) AS n ${FROM} WHERE ${W}`, ...p),
    c.db.all(`SELECT ${CARD} ${FROM} WHERE ${W} ORDER BY ${order} LIMIT ${PER} OFFSET ${(page - 1) * PER}`, ...p),
  ]);
  return json1({ total: n, page, per: PER, more: page * PER < n, items: rows.map(card) }, SHORT);
}

async function detail(c, id) {
  const { db, user } = c;
  const l = await db.one(`SELECT l.*, loc.name AS loc_name, loc.town, loc.county, u.name AS u_name, u.company AS u_company, ${identityCheckSQL("u.id")} AS u_verified, u.created AS u_created,
    COALESCE((SELECT phone FROM users ag WHERE ag.id=l.agent_id), u.phone) AS u_phone, (SELECT COALESCE(company,name) FROM users ag WHERE ag.id=l.agent_id) AS ag_name,
    ${identityCheckSQL("l.agent_id")} AS ag_verified
    FROM listings l JOIN locations loc ON loc.id=l.location_id JOIN users u ON u.id=l.user_id WHERE l.id=?`, id);
  const mine = user && (user.id === l?.user_id || user.id === l?.agent_id || user.admin);
  if (!l || (!mine && (!["live", "taken"].includes(l.status) || (l.deal === "stay" && !await identityApproved(db, l.user_id))))) return json1({ error: "not_found" }, NO_STORE, 404);
  if (!mine) c.ctx.waitUntil(db.run("UPDATE listings SET views=views+1 WHERE id=?", id));
  const [photos, fav, mm] = await Promise.all([
    db.all("SELECT id FROM photos WHERE listing_id=? ORDER BY ord", id),
    user ? db.one("SELECT 1 AS y FROM favourites WHERE user_id=? AND listing_id=?", user.id, id) : null,
    l.u_phone ? db.one("SELECT (SELECT COUNT(*) FROM scam_reports WHERE number=? AND status='verified') AS bad, (SELECT COUNT(*) FROM scam_reports WHERE number=? AND status='pending') AS pending", l.u_phone, l.u_phone) : null,
  ]);
  const ex = (() => { try { return JSON.parse(l.extras || "{}") || {}; } catch { return {}; } })();
  const land = ["land", "commercial"].includes(l.type);
  const out = {
    id: l.id, title: l.title, price: l.price, deal: l.deal, type: l.type, typeName: TYPE_ONE[l.type], status: l.status,
    expired: l.status === "live" && l.expires < Date.now(), url: listingUrl(l),
    where: `${l.loc_name}, ${l.town}`, county: l.county, photos: photos.map((p) => `/photo/${p.id}`),
    beds: land ? null : l.bedrooms, baths: land ? null : l.bathrooms, furnished: land ? null : !!l.furnished,
    deposit: l.deal === "rent" ? l.deposit || 0 : 0, extras: l.deal === "rent" ? { water: ex.water || 0, garbage: ex.garbage || 0, service: ex.service || 0 } : {},
    stay: l.deal === "stay" ? { guests: ex.guests || 1, minNights: ex.min_nights || 1, checkin: ex.checkin || "", checkout: ex.checkout || "", rules: ex.rules || "" } : null,
    description: l.description, amenities: JSON.parse(l.amenities || "[]").map((a) => AMENITY[a] || a),
    lister: l.lister, listerName: l.deal === "stay" ? "Host" : LISTER[l.lister], fee: l.deal !== "stay" && l.lister === "agent" && l.viewing_fee ? l.viewing_fee : 0,
    by: l.u_company || l.u_name, agent: l.ag_name || null, agentId: l.agent_id || null,
    verified: !!(l.agent_id ? l.ag_verified : l.u_verified), since: new Date(l.u_created).getFullYear(), created: l.created,
    scam: mm ? (mm.bad ? "bad" : mm.pending ? "pending" : "clear") : null,
    saved: !!fav, mine: !!(user && (user.id === l.user_id || user.id === l.agent_id)), signedIn: !!user,
  };
  const vid = await videoFor(db, id);
  out.video = vid ? `/video/${vid.id}` : null;
  out.thread = user ? await IB.threadIdFor(db, id, user.id) : 0;
  // Same rule as the website: phone and WhatsApp only for signed-in users, never for the lister themselves.
  if (user && !out.mine && l.u_phone) out.phone = l.u_phone;
  return json1(out, NO_STORE);
}

async function locations(c) {
  const rows = await c.db.all("SELECT id,slug,name,town,town_slug,county,level FROM locations WHERE hidden=0 ORDER BY county, town, level DESC, name");
  return json1({ items: rows, types: TYPES.map(([s, pl, one]) => ({ s, pl, one })), amenities: AMENITIES }, { "cache-control": "public, max-age=3600" });
}

// What a saved home really costs, the same sums as the website's Saved section.
function savedCost(l) {
  let x = {}; try { x = JSON.parse(l.extras || "{}") || {}; } catch {}
  const n = (v) => Math.max(0, Math.round(+v || 0));
  if (l.deal === "rent") {
    const parts = [["Water", n(x.water)], ["Garbage", n(x.garbage)], ["Service charge", n(x.service)]].filter(([, v]) => v > 0);
    const extra = parts.reduce((a, [, v]) => a + v, 0), month = l.price + extra, dep = n(l.deposit);
    return { kind: "rent", rent: l.price, parts, month, dep, movein: month + dep * l.price, sort: month };
  }
  if (l.deal === "stay") { const nights = n(x.min_nights) || 1; return { kind: "stay", night: l.price, nights, total: l.price * nights, sort: l.price }; }
  return { kind: "sale", price: l.price, sort: l.price };
}

async function me(c) {
  const { db, user } = c;
  if (!user) return json1({ user: null, google: googleOn(c.env), push: pushOn(c.env) }, NO_STORE);
  const [saved, mine, inbox, sent, identity] = await Promise.all([
    db.all(`SELECT ${CARD}, l.extras, l.deposit, l.status, l.expires FROM favourites f JOIN listings l ON l.id=f.listing_id JOIN locations loc ON loc.id=l.location_id JOIN users u ON u.id=COALESCE(l.agent_id,l.user_id) WHERE f.user_id=? AND ${PUBLIC_STAY} ORDER BY l.created DESC`, user.id),
    db.all(`SELECT ${CARD}, l.status, l.note, l.views FROM listings l JOIN locations loc ON loc.id=l.location_id JOIN users u ON u.id=l.user_id WHERE l.user_id=? ORDER BY l.created DESC`, user.id),
    db.all("SELECT e.id, e.message, e.created, e.seen, l.id AS lid, l.title, u.name FROM enquiries e JOIN listings l ON l.id=e.listing_id JOIN users u ON u.id=e.from_user WHERE e.to_user=? ORDER BY e.id DESC LIMIT 50", user.id),
    db.all("SELECT e.id, e.message, e.created, l.id AS lid, l.title FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE e.from_user=? ORDER BY e.id DESC LIMIT 50", user.id),
    db.one(`SELECT ${identityCheckSQL("?")} AS approved`, user.id),
  ]);
  // Account overview: alerts, viewings and the setup still to do for each role (as on the website).
  const now = Date.now(), today = new Date(now + 3 * 3600000).toISOString().slice(0, 10), roles = rolesOf(user);
  const [alerts, vIn, vOut, agent, mover] = await Promise.all([
    db.one("SELECT COUNT(*) AS n FROM saved_searches WHERE user_id=?", user.id),
    db.all("SELECT v.status, v.day, l.title FROM viewings v JOIN listings l ON l.id=v.listing_id WHERE v.to_user=? AND v.day>=? AND v.status IN ('requested','confirmed') ORDER BY v.day", user.id, today),
    db.all("SELECT v.status, v.day, l.title FROM viewings v JOIN listings l ON l.id=v.listing_id WHERE v.user_id=? AND v.day>=? ORDER BY v.day LIMIT 30", user.id, today),
    db.one("SELECT status FROM agents WHERE user_id=?", user.id), db.one("SELECT status FROM movers WHERE user_id=?", user.id),
  ]);
  const hostOk = roles.includes("host") && await identityApproved(db, user.id);
  const rs = await roleState(db, user), wants = cleanRoles((await db.one("SELECT wants FROM users WHERE id=?", user.id))?.wants);
  const apply = ["landlord", "host", "agent", "mover"].filter((r) => wants.includes(r) || ["pending", "rejected"].includes(rs[r].state)).map((r) => {
    const s = rs[r].state, label = ROLE_INFO[r].label.toLowerCase().replace("bnb", "BnB"), href = ["landlord", "host"].includes(r) ? `/apply?role=${r}` : ROLE_INFO[r].start;
    return s === "none" ? { text: `Apply to join as ${label}`, href } : s === "pending" ? { text: `Your ${label} application is being reviewed`, href } : s === "rejected" ? { text: `Your ${label} application was not approved. See why`, href } : null;
  }).filter(Boolean);
  const setup = [...apply,
    roles.includes("agent") && !agent && { text: "Send your agent details so we can verify you", href: "/agents/join" },
    roles.includes("host") && !mine.some((l) => l.deal === "stay") && { text: "Post your first BnB", href: "/m/post" },
    roles.includes("host") && !hostOk && { text: "Complete the host ID check. BnBs go live only after it passes", href: "/host/verify" },
    roles.includes("landlord") && !mine.some((l) => l.deal !== "stay") && { text: "Post your first home. It takes four short steps", href: "/m/post" },
    roles.includes("mover") && !mover && { text: "Send your company details so we can verify you", href: "/movers/join" },
  ].filter(Boolean);
  const next = [...vIn, ...vOut].filter((v) => v.status === "confirmed").sort((a, b) => (a.day > b.day ? 1 : -1))[0];
  return json1({
    google: googleOn(c.env), push: pushOn(c.env), unread: await IB.unreadCount(db, user.id), notes: await NT.unseenCount(db, user.id),
    user: { name: user.name, first: String(user.name || "").split(" ")[0], email: user.email, phone: user.phone ? "0" + String(user.phone).slice(3) : "", role: activeRole(user), roles, admin: !!user.admin, verified: !!identity?.approved },
    alerts: alerts?.n || 0, setup,
    canPost: { home: canPost(user, "rent"), stay: canPost(user, "stay"), agent: canPost(user, "rent", "agent") },
    roleState: Object.fromEntries(Object.entries(rs).map(([k, v]) => [k, v.state])),
    viewings: { count: vIn.length + vOut.length, waiting: vIn.filter((v) => v.status === "requested").length, next: next ? { title: next.title, day: next.day } : null },
    saved: saved.map((l) => ({ ...card(l), cost: savedCost(l), gone: l.status !== "live" || l.expires < now, taken: l.status === "taken" })), mine: mine.map((l) => ({ ...card(l), status: l.status, note: l.note, views: l.views })),
    inbox: inbox.map((e) => ({ id: e.id, listing: e.lid, title: e.title, from: String(e.name || "").split(" ")[0], message: e.message, created: e.created, unread: !e.seen })),
    sent: sent.map((e) => ({ id: e.id, listing: e.lid, title: e.title, message: e.message, created: e.created })),
  }, NO_STORE);
}

// Recently viewed is kept on the phone; this returns current cards for those ids (live ones only).
async function cards(c) {
  const ids = String(c.url.searchParams.get("ids") || "").split(",").map(Number).filter((n) => n > 0).slice(0, 30);
  if (!ids.length) return json1({ items: [] }, NO_STORE);
  const rows = await c.db.all(`SELECT ${CARD} ${FROM} WHERE ${LIVE} AND l.id IN (${ids.map(() => "?").join(",")})`, Date.now(), ...ids);
  const by = new Map(rows.map((r) => [r.id, card(r)]));
  return json1({ items: ids.map((i) => by.get(i)).filter(Boolean) }, NO_STORE);
}

const json1 = (data, headers = {}, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

// The app shell. Every /m/... path returns the same page; the app's own router shows the screen.
async function shell(c) {
  const r = await c.env.ASSETS.fetch(new Request(new URL("/m/index.html", c.url)));
  return new Response(r.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-robots-tag": "noindex" } });
}

export async function app(c, path) {
  if (path === "/m") return Response.redirect(new URL("/m/", c.url), 301);
  if (path === "/m/api/search") return search(c);
  if (path === "/m/api/locations") return locations(c);
  if (path === "/m/api/me") return me(c);
  if (path === "/m/api/notifications") return NT.notificationsApi(c);
  if (path === "/m/api/cards") return cards(c);
  if (path === "/m/api/push-token") return saveToken(c);
  let x;
  if ((x = path.match(/^\/m\/api\/listing\/(\d+)$/))) return detail(c, +x[1]);
  if (path === "/m/api/inbox") return IB.inboxApi(c);
  if (path === "/m/api/chat" && c.req.method === "POST") return IB.chatStartApi(c);
  if ((x = path.match(/^\/m\/api\/thread\/(\d+)$/))) return c.req.method === "POST" ? IB.threadReply(c, +x[1]) : IB.threadApi(c, +x[1]);
  if ((x = path.match(/^\/m\/api\/thread\/(\d+)\/poll$/))) return IB.threadPoll(c, +x[1]);
  if (path.startsWith("/m/api/")) return json1({ error: "not_found" }, NO_STORE, 404);
  if (/^\/m\/[^.]*$/.test(path)) return shell(c); // screens; files with a dot are static assets
  return null;
}
