// Admin panel. Only users with admin=1. The first admin claims access with a one-time key.
import { deleteVideo } from "./video.js";
import { page, esc, kes, ago, listingUrl, field, opts, empty, plural } from "./ui.js";
import { pushTo } from "./push.js";
import { html, redirect, sha256, cleanPhone } from "./auth.js";
import { slugify } from "./locations.js";
import { THEMES } from "./ui.js";
import * as MM from "./mulika.js";
import * as TEAM from "./team.js";
import { send } from "./mail.js";
import * as J from "./jobs.js";
import { notifyMatches } from "./tenant.js";
import * as BA from "./backup-admin.js";
import * as AP from "./apply.js";
import { notify } from "./notify.js";
import { addRoles, removeRole } from "./roles.js";

const CLAIM_HASH = "2bb86d708648b3a1aa4ebc6376dc3170a4df6209d927402c5e0c160c83cb4f2e";
const TABS = [["", "Overview"], ["applications", "Applications"], ["roles", "Roles change"], ["listings", "Listings"], ["agents", "Agents"], ["jobs", "Agent jobs"], ["movers", "Movers"], ["users", "Users"], ["identity", "Identity checks"], ["mulika", "Mulika Mwizi"], ["reports", "Reports & messages"], ["locations", "Locations"], ["team", "Team"], ["settings", "Settings"], ["backups", "Backups"]];

export async function claim(c) {
  if (!c.user) return redirect("/login?next=/admin/claim");
  if (c.req.method === "POST") {
    const k = String((await c.req.formData()).get("key") || "");
    const have = await c.db.one("SELECT COUNT(*) AS n FROM users WHERE admin=1");
    if ((await sha256(k)) === CLAIM_HASH && !have.n) {
      await c.db.run("UPDATE users SET admin=1, verified=1 WHERE id=?", c.user.id);
      return redirect("/admin");
    }
    return html(page({ title: "Admin", body: `<div class="wrap narrow">${empty("That key did not work, or an admin already exists.")}</div>`, user: c.user, noindex: true }), 403);
  }
  return html(page({ title: "Admin access", user: c.user, noindex: true, body: `<div class="wrap narrow"><h1>Claim admin access</h1><form method="post" class="form">${field("Admin key", `<input name="key" type="password" required autocomplete="off">`)}<button class="btn">Continue</button></form></div>` }));
}

// Red counters on the tabs that have work waiting.
const WAITING = { applications: "SELECT COUNT(*) AS n FROM role_apps WHERE status='pending'", listings: "SELECT COUNT(*) AS n FROM listings WHERE status='pending'",
  agents: "SELECT COUNT(*) AS n FROM agents WHERE status='pending'", movers: "SELECT COUNT(*) AS n FROM movers WHERE status='pending'", reports: "SELECT COUNT(*) AS n FROM reports WHERE status='open'" };
async function shell(c, tab, inner) {
  const wait = {};
  for (const [k, q] of Object.entries(WAITING)) wait[k] = (await c.db.one(q).catch(() => null))?.n || 0;
  const tabs = TABS.map(([k, t]) => `<a href="/admin${k ? "/" + k : ""}"${k === tab ? ' aria-current="true"' : ""}>${t}${wait[k] ? `<span class="adm-n" aria-label="${wait[k]} waiting">${wait[k] > 99 ? "99+" : wait[k]}</span>` : ""}</a>`).join("");
  return html(page({ title: "Admin", user: c.user, noindex: true, body: `<div class="wrap admin"><h1>Admin panel</h1>
<nav class="tabs">${tabs}</nav>${inner}</div>` }));
}

const actBtn = (target, act, label, extra = "", cls = "btn btn-ghost sm") => `<button class="${cls}" name="act" value="${act}"${extra}>${label}</button>`;

export async function admin(c, tab) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/admin");
  if (!user.admin) return null;
  if (tab === "backups") return c.req.method === "POST" ? BA.backupsAct(c, shell) : BA.backupsTab(c, shell, BA.doneMsg[c.url.searchParams.get("done")] || "");
  if (c.req.method === "POST") return act(c, tab);
  if (tab === "applications") return shell(c, tab, await AP.adminTab(c));
  if (tab === "roles") return shell(c, tab, await AP.rolloutTab(c));
  const q = c.url.searchParams;
  const now = Date.now();

  if (!tab) {
    const n = async (sql, ...p) => (await db.one(sql, ...p)).n;
    const stats = [
      ["Live listings", await n("SELECT COUNT(*) AS n FROM listings WHERE status='live' AND expires>?", now)],
      ["Waiting for review", await n("SELECT COUNT(*) AS n FROM listings WHERE status='pending'")],
      ["Applications to list", await n("SELECT COUNT(*) AS n FROM role_apps WHERE status='pending'")],
      ["Users", await n("SELECT COUNT(*) AS n FROM users")],
      ["New users (7 days)", await n("SELECT COUNT(*) AS n FROM users WHERE created>?", now - 7 * 86400000)],
      ["Messages sent (7 days)", await n("SELECT COUNT(*) AS n FROM enquiries WHERE created>?", now - 7 * 86400000)],
      ["Agents waiting", await n("SELECT COUNT(*) AS n FROM agents WHERE status='pending'")],
      ["Movers waiting", await n("SELECT COUNT(*) AS n FROM movers WHERE status='pending'")],
      ["Open reports", await n("SELECT COUNT(*) AS n FROM reports WHERE status='open'")],
      ["Scam reports waiting", await n("SELECT COUNT(*) AS n FROM scam_reports WHERE status='pending'")],
      ["Open agent requests", await n("SELECT COUNT(*) AS n FROM agent_requests WHERE status='open'")],
      ["Open moving requests", await n("SELECT COUNT(*) AS n FROM move_requests WHERE status='open'")],
    ];
    const towns = await db.all("SELECT loc.town, COUNT(*) AS n FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE l.status='live' AND l.expires>? GROUP BY loc.town ORDER BY n DESC LIMIT 10", now);
    const log = await db.all("SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id=a.admin_id ORDER BY a.id DESC LIMIT 15");
    return shell(c, tab, `<div class="stats">${stats.map(([a, b]) => `<div><b>${b}</b><span>${a}</span></div>`).join("")}</div>
<div class="two"><section><h2>Live listings by town</h2>${towns.length ? `<table class="tbl">${towns.map((t) => `<tr><td>${esc(t.town)}</td><td>${t.n}</td></tr>`).join("")}</table>` : empty("No live listings yet.")}</section>
<section><h2>Recent admin actions</h2>${log.length ? `<table class="tbl">${log.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.action)} ${esc(l.target)}</td><td class="muted">${ago(l.created)}</td></tr>`).join("")}</table>` : empty("Nothing yet.")}</section></div>`);
  }

  if (tab === "listings") {
    const st = q.get("status") || "pending", s = (q.get("q") || "").trim();
    const where = st === "all" ? "1=1" : st === "expired" ? "l.status='live' AND l.expires<?" : "l.status=?";
    const p = st === "all" ? [] : st === "expired" ? [now] : [st];
    let sql = `SELECT l.*, loc.name AS loc, loc.town, u.name AS uname, u.phone, u.earb AS uearb, (SELECT COUNT(*) FROM photos ph WHERE ph.listing_id=l.id) AS np,
      (SELECT COUNT(*) FROM reports r WHERE r.kind='listing' AND r.target_id=l.id AND r.status='open') AS nrep FROM listings l JOIN locations loc ON loc.id=l.location_id JOIN users u ON u.id=l.user_id WHERE ${where}`;
    if (s) sql += " AND (l.title LIKE ? OR u.name LIKE ? OR l.id=?)", p.push(`%${s}%`, `%${s}%`, +s || -1);
    const rows = await db.all(sql + " ORDER BY l.created DESC LIMIT 100", ...p);
    return shell(c, tab, `${c.url.searchParams.get("hostcheck") ? `<p class="note note-warn">Not approved: this BnB's host has not passed the ID check yet. Ask them to complete it at plugwakeja.com/host/verify.</p>` : ""}<form class="inline-f" method="get"><select name="status">${opts([["pending", "Waiting for review"], ["live", "Live"], ["expired", "Expired"], ["rejected", "Rejected"], ["taken", "Let / sold"], ["all", "All"]], st)}</select><input name="q" value="${esc(s)}" placeholder="Search title, user or #id"><button class="btn">Filter</button></form>
${rows.length ? `<div class="rows">${rows.map((l) => `<div class="row">${l.cover ? `<img src="/photo/${l.cover}" alt="">` : `<div class="noimg sm"></div>`}<div class="row-b">
<a href="${listingUrl(l)}" target="_blank"><b>#${l.id} ${esc(l.title)}</b></a><span class="small">${kes(l.price)} ${l.deal} · ${esc(l.type)} · ${esc(l.loc)}, ${esc(l.town)} · ${l.np} photos · ${l.lister}${l.lister === "agent" ? " (EARB / ID " + esc(l.uearb || "?") + ")" : ""}${l.exact_pin ? " · exact pin" : " · area only"}</span>
<span class="small muted">By ${esc(l.uname)} (+${l.phone}) · ${ago(l.created)} · ${l.views} views · ${l.status}${l.featured ? " · featured" : ""}</span>
${l.note ? `<span class="small warn-t">${esc(l.note)}</span>` : ""}${l.nrep ? `<span class="small warn-t">${plural(l.nrep, "open report")}</span>` : ""}</div>
<form method="post" class="row-a"><input type="hidden" name="id" value="${l.id}">
${l.status !== "live" ? actBtn(l.id, "approve", "Approve", "", "btn btn-sun sm") : ""}${l.status !== "rejected" ? actBtn(l.id, "reject", "Reject", '') : ""}
${actBtn(l.id, l.featured ? "unfeature" : "feature", l.featured ? "Unfeature" : "Feature")}${actBtn(l.id, "delete", "Delete", ' data-confirm="Delete this listing and its photos?"')}<input name="note" class="sm-in" placeholder="Reason if rejecting"></form></div>`).join("")}</div>` : empty("Nothing here.")}`);
  }

  if (tab === "agents" || tab === "movers") {
    const T = tab === "agents" ? "agents" : "movers";
    const st = q.get("status") || "pending";
    const rows = await db.all(`SELECT t.*, u.name, u.email, u.phone, u.company AS ucompany, u.created AS joined FROM ${T} t JOIN users u ON u.id=t.user_id WHERE t.status=? ORDER BY t.created DESC LIMIT 200`, st);
    const names = {};
    for (const r of rows) for (const i of JSON.parse(r.areas || "[]")) names[i] ||= (await db.one("SELECT name FROM locations WHERE id=?", i))?.name;
    return shell(c, tab, `<form class="inline-f" method="get"><select name="status">${opts([["pending", "Waiting"], ["approved", "Approved"], ["rejected", "Rejected"], ["suspended", "Suspended"]], st)}</select><button class="btn">Show</button></form>
${tab === "agents" ? `<p class="small">Check each number against the <a href="https://estateagentsboard.or.ke" target="_blank" rel="noopener">EARB register</a> or the national register before approving.</p>` : `<p class="small">Ask for the business registration certificate${" "}and insurance certificate before approving.</p>`}
${rows.length ? `<div class="rows">${rows.map((r) => `<div class="row"><div class="row-b"><b>${esc(r.company || r.ucompany || r.name)}</b><span class="small">${esc(r.name)} · <a href="mailto:${esc(r.email)}">${esc(r.email)}</a> · <a href="tel:+${r.phone}">+${r.phone}</a></span>
<span class="small">${tab === "agents" ? `EARB / ID <b>${esc(r.earb)}</b> · KRA ${esc(r.kra || "not given")} · identity check: <b>${esc(r.kyc_status || "not started")}</b>${r.founding ? " · founding agent" : ""} · office ${esc(r.office)}` : `KRA ${esc(r.kra)} · ${r.insured ? "says insured" : "no insurance"} · ${esc(r.vehicles || "")}`}</span>
<span class="small muted">Areas: ${JSON.parse(r.areas || "[]").map((i) => esc(names[i])).join(", ")} · applied ${ago(r.created)}</span>${r.bio ? `<span class="small">${esc(r.bio)}</span>` : ""}</div>
<form method="post" class="row-a"><input type="hidden" name="id" value="${r.user_id}">${r.status !== "approved" ? actBtn(0, "approve", "Approve", "", "btn btn-sun sm") : ""}${r.status === "pending" ? actBtn(0, "reject", "Reject") : ""}${r.status === "approved" ? actBtn(0, "suspend", "Suspend") : ""}</form></div>`).join("")}</div>` : empty("Nothing here.")}`);
  }

  if (tab === "identity") return identityDirectory(c);

  if (tab === "users") {
    const s = (q.get("q") || "").trim();
    const rows = await db.all(`SELECT u.*, (SELECT COUNT(*) FROM listings l WHERE l.user_id=u.id) AS nl FROM users u ${s ? "WHERE u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?" : ""} ORDER BY u.created DESC LIMIT 100`, ...(s ? [`%${s}%`, `%${s}%`, `%${s.replace(/^0/, "")}%`] : []));
    return shell(c, tab, `<form class="inline-f" method="get"><input name="q" value="${esc(s)}" placeholder="Name, email or phone"><button class="btn">Search</button></form>
<table class="tbl"><tr><th>Name</th><th>Contact</th><th>Roles</th><th>Listings</th><th>Joined</th><th></th></tr>${rows.map((u) => `<tr><td>${esc(u.name)}${u.admin ? " (admin)" : ""}${u.banned ? " <b class='warn-t'>banned</b>" : ""}${u.verified ? " ✓" : ""}</td><td class="small">${esc(u.email)}<br>+${u.phone}</td><td>${esc(String(u.roles || u.role || "").split(",").join(", "))}</td><td>${u.nl}</td><td class="small">${ago(u.created)}</td>
<td><form method="post" class="row-a"><input type="hidden" name="id" value="${u.id}">${u.id === user.id ? "" : actBtn(0, u.banned ? "unban" : "ban", u.banned ? "Unban" : "Ban", u.banned ? "" : ' data-confirm="Ban this user and hide their listings?"')}${actBtn(0, u.verified ? "unverify" : "verify", u.verified ? "Remove ID check" : "Mark ID checked")}${u.id === user.id ? "" : actBtn(0, u.admin ? "unadmin" : "makeadmin", u.admin ? "Remove admin" : "Make admin", ' data-confirm="Change admin rights for this user?"')}</form></td></tr>`).join("")}</table>`);
  }

  if (tab === "reports") {
    const st = q.get("status") || "open";
    const rows = await db.all("SELECT r.*, u.name FROM reports r LEFT JOIN users u ON u.id=r.user_id WHERE r.status=? ORDER BY r.created DESC LIMIT 200", st);
    const R = { fee: "Asked for money before viewing", fake: "Fake or not available", wrong: "Wrong price or details", agent: "Agent posing as owner", other: "Something else" };
    return shell(c, tab, `<form class="inline-f" method="get"><select name="status">${opts([["open", "Open"], ["done", "Resolved"]], st)}</select><button class="btn">Show</button></form>
${rows.length ? `<div class="rows">${rows.map((r) => `<div class="row"><div class="row-b"><b>${r.kind === "contact" ? "Contact message" : `Report on ${r.kind} #${r.target_id}`}</b>${r.kind === "listing" ? ` <a href="/listing/${r.target_id}" target="_blank">open</a>` : ""}
<span>${esc(R[r.reason] || r.reason)}</span><span class="small muted">${r.name ? esc(r.name) : "Visitor"} · ${ago(r.created)}</span></div>
${r.status === "open" ? `<form method="post" class="row-a"><input type="hidden" name="id" value="${r.id}">${actBtn(0, "resolve", "Mark resolved")}${r.kind === "listing" ? actBtn(0, "pause", "Pause listing") : ""}</form>` : ""}</div>`).join("")}</div>` : empty("Nothing here.")}`);
  }

  if (tab === "locations") {
    const town = q.get("town") || "nairobi";
    const towns = await db.all("SELECT slug,name FROM locations WHERE level='town' ORDER BY name");
    const rows = await db.all("SELECT loc.*, (SELECT COUNT(*) FROM listings l WHERE l.location_id=loc.id AND l.status='live') AS n FROM locations loc WHERE town_slug=? ORDER BY level DESC, name", town);
    return shell(c, tab, `<form class="inline-f" method="get"><select name="town">${opts(towns.map((t) => [t.slug, t.name]), town)}</select><button class="btn">Show</button></form>
<table class="tbl"><tr><th>Area</th><th>Live</th><th>Area guide (shown on location pages)</th><th></th></tr>${rows.map((l) => `<tr><td>${esc(l.name)}${l.level === "town" ? " (town)" : ""}${l.hidden ? " · hidden" : ""}<br><span class="small muted">/houses-for-rent/${l.slug}/</span></td><td>${l.n}</td>
<td><form method="post" class="guide-f"><input type="hidden" name="id" value="${l.id}"><textarea name="guide" rows="2">${esc(l.guide || "")}</textarea><button class="btn btn-ghost sm" name="act" value="guide">Save</button></form></td>
<td><form method="post"><input type="hidden" name="id" value="${l.id}">${actBtn(0, l.hidden ? "show" : "hide", l.hidden ? "Show" : "Hide")}</form></td></tr>`).join("")}</table>
<h2>Add an estate</h2><form method="post" class="form narrow"><input type="hidden" name="act" value="addloc"><input type="hidden" name="town" value="${esc(town)}">
${field("Estate name", `<input name="name" required>`)}<div class="f2">${field("Latitude", `<input name="lat" required>`)}${field("Longitude", `<input name="lng" required>`)}</div><p class="small muted">Right-click the place in Google Maps to copy its coordinates.</p><button class="btn">Add</button></form>`);
  }

  if (tab === "jobs") return shell(c, tab, await J.adminTab(c));
  if (tab === "mulika") return shell(c, tab, await MM.adminTab(c));
  if (tab === "team") return shell(c, tab, await TEAM.adminTab(c));
  if (tab === "settings") {
    const auto = (await db.one("SELECT v FROM settings WHERE k='auto_approve'"))?.v === "1";
    return shell(c, tab, `<form method="post" class="form narrow"><input type="hidden" name="act" value="settings">
<label class="chk"><input type="checkbox" name="auto_approve" value="1"${auto ? " checked" : ""}> Publish new listings without review (not recommended at launch)</label>
<p class="small muted">Listings with a photo used in another user's listing always wait for review.</p>
${field("WhatsApp number shown on Contact us and in the footer", `<input name="whatsapp" value="${esc((await db.one("SELECT v FROM settings WHERE k='whatsapp'"))?.v ? "+" + (await db.one("SELECT v FROM settings WHERE k='whatsapp'")).v : "")}" placeholder="e.g. 0712 345 678">`, "Leave empty to hide WhatsApp. Changes show within a minute.")}
${await (async () => { const pv = (await db.one("SELECT v FROM settings WHERE k='palette'"))?.v || "coast"; return field("Site colours", `<select name="palette"><option value="highland"${pv === "highland" ? " selected" : ""}>Highland: deep green</option><option value="coast"${pv === "coast" ? " selected" : ""}>Coast: strong blue</option></select>`, "Changes the website and the app within a minute. Preview first: add ?palette=coast or ?palette=highland to any page address."); })()}
<button class="btn">Save settings</button></form>
<h2 class="mt">Payments</h2><p class="muted">Everything is free. Paid features (featured listings, agent fees, mover plans) will be switched on here once M-Pesa payments are added.</p>`);
  }
  return null;
}

const LANDLORD = "(u.role='landlord' OR EXISTS (SELECT 1 FROM listings l WHERE l.user_id=u.id AND l.lister='owner'))";
const HOST = "EXISTS (SELECT 1 FROM listings l WHERE l.user_id=u.id AND l.deal='stay')";
const ID_STATUS = "CASE WHEN u.kyc_status='approved' OR a.kyc_status='approved' THEN 'verified' WHEN u.verified=1 THEN 'manual' ELSE 'unverified' END";
const ID_FILTERS = [["", "All statuses"], ["verified", "Identity verified"], ["manual", "Manually marked"], ["unverified", "Unverified"]];
const ID_ROLES = [["", "All listers"], ["agent", "Agents"], ["landlord", "Landlords"], ["host", "BnB hosts"]];

async function identityDirectory(c) {
  const q = c.url.searchParams;
  const role = q.get("role") || "", status = q.get("status") || "", query = (q.get("q") || "").trim().slice(0, 100);
  const submitted = q.get("submitted") === "1";
  const profile = /^\d{1,15}$/.test(q.get("profile") || "") ? Number(q.get("profile")) : 0;
  const chosen = ID_ROLES.some(([key]) => key === role) ? role : "";
  const checked = ID_FILTERS.some(([key]) => key === status) ? status : "";
  const clauses = { agent: "(u.role='agent' OR a.user_id IS NOT NULL)", landlord: LANDLORD, host: HOST };
  const where = [chosen ? clauses[chosen] : "(" + Object.values(clauses).join(" OR ") + ")"];
  const args = [];
  if (submitted) where.push("(NULLIF(u.kyc_session,'') IS NOT NULL OR NULLIF(a.kyc_session,'') IS NOT NULL)");
  if (profile) { where.push("u.id=?"); args.push(profile); }
  if (checked) { where.push("(" + ID_STATUS + ")=?"); args.push(checked); }
  if (query) { where.push("(u.name LIKE ? OR u.email LIKE ?)"); args.push("%" + query + "%", "%" + query + "%"); }
  const pg = Math.max(1, Math.min(10000, parseInt(q.get("page"), 10) || 1));
  const rows = await c.db.all(`SELECT u.id,u.name,u.email,u.role,u.banned,u.kyc_status,u.kyc_session,u.kyc_at,
    a.kyc_status AS agent_status,a.kyc_session AS agent_session,a.kyc_at AS agent_at,
    ${LANDLORD} AS landlord,${HOST} AS host, (u.role='agent' OR a.user_id IS NOT NULL) AS agent,
    ${ID_STATUS} AS identity FROM users u LEFT JOIN agents a ON a.user_id=u.id
    WHERE ${where.join(" AND ")} ORDER BY u.id DESC LIMIT 51 OFFSET ?`, ...args, (pg - 1) * 50);
  const result = { queued: "Reminder queued for email delivery.", recent: "A reminder was already queued within the last 24 hours.", unavailable: "Verification or email delivery is unavailable.", ineligible: "This account is not eligible for a reminder." }[q.get("reminder")];
  const link = (n) => "/admin/identity?" + new URLSearchParams({ role: chosen, status: checked, q: query, page: String(n), ...(submitted ? { submitted: "1" } : {}), ...(profile ? { profile: String(profile) } : {}) });
  return shell(c, "identity", `<h2>${submitted ? "Submitted IDs" : "Identity checks"}</h2>
<nav class="sort" aria-label="Identity views"><a href="/admin/identity"${submitted ? "" : ' aria-current="page"'}>All identity checks</a><a href="/admin/identity?submitted=1"${submitted ? ' aria-current="page"' : ""}>Submitted IDs</a></nav>
<p>Each Didit session is listed with the Plug wa Keja profile that started it. Copy the session reference, then open <a href="https://business.didit.me/" target="_blank" rel="noopener noreferrer">Didit Business Console</a> and search under <b>Identity verification → User verifications</b>. Didit sign-in is required to view retained documents. A started session may still be waiting for an upload.</p>
${profile ? `<p>Showing profile #${profile}. <a href="/admin/identity${submitted ? "?submitted=1" : ""}">Show all profiles</a></p>` : ""}
${result ? `<p class="note" role="status">${result}</p>` : ""}
<form class="inline-f" method="get" action="/admin/identity">
${submitted ? '<input type="hidden" name="submitted" value="1">' : ""}
${profile ? `<input type="hidden" name="profile" value="${profile}">` : ""}
${field("Lister", `<select name="role">${opts(ID_ROLES, chosen)}</select>`)}
${field("Identity status", `<select name="status">${opts(ID_FILTERS, checked)}</select>`)}
${field("Name or email", `<input name="q" value="${esc(query)}" maxlength="100">`)}
<button class="btn">Filter</button></form>
${rows.length ? `<div class="box" style="overflow-x:auto"><table class="tbl"><thead><tr><th>Account</th><th>Lister type</th><th>Identity status</th><th>ID verification submissions</th><th>Reminder</th></tr></thead><tbody>
${rows.slice(0, 50).map(u => `<tr><td><a href="/admin/identity?profile=${u.id}${submitted ? "&amp;submitted=1" : ""}"><b>${esc(u.name)}</b></a><br><span class="small">Profile #${u.id} · ${esc(u.email)}</span></td>
<td>${[u.agent && "Agent", u.landlord && "Landlord", u.host && "BnB host"].filter(Boolean).join(", ")}</td>
<td>${ID_FILTERS.find(([k]) => k === u.identity)[1]}${u.host && u.kyc_status !== "approved" ? "<br>Host check required" : ""}</td>
<td>${[["Lister",u.kyc_session,u.kyc_status,u.kyc_at],["Agent",u.agent_session,u.agent_status,u.agent_at]].filter(([,sid])=>sid).map(([label,sid,status,date])=>`<div class="small">${label}: <code>${esc(sid)}</code><br>${esc(status || "started")}${date ? " · " + esc(ago(date)) : ""}</div>`).join("") || "No verification session"}</td>
<td>${(u.landlord || u.host) && u.kyc_status !== "approved" && !u.banned && u.email ? `<form action="/admin/identity" method="post"><input type="hidden" name="id" value="${u.id}"><button class="btn btn-ghost sm" name="act" value="identity-reminder">Email reminder</button></form>` : "—"}</td></tr>`).join("")}</tbody></table></div>` : empty("No listers match these filters.")}
<nav class="pager" aria-label="Identity results">${pg > 1 ? `<a href="${esc(link(pg - 1))}">Previous</a>` : ""}${rows.length > 50 ? `<a href="${esc(link(pg + 1))}">Next</a>` : ""}</nav>`);
}

async function identityReminder(c, id, now) {
  const { db, env, user } = c;
  const back = (status) => redirect("/admin/identity?reminder=" + status);
  if (!env.RESEND_API_KEY || !env.DIDIT_API_KEY || !env.DIDIT_WORKFLOW_ID) return back("unavailable");
  const recipient = await db.one(`SELECT u.email FROM users u WHERE u.id=? AND u.banned=0 AND COALESCE(u.kyc_status,'')<>'approved' AND (${LANDLORD} OR ${HOST})`, id);
  if (!recipient?.email) return back("ineligible");
  const target = "user #" + id;
  const reserved = await db.run(`INSERT INTO audit(admin_id,action,target,created)
    SELECT ?, 'identity-reminder', ?, ? WHERE NOT EXISTS (SELECT 1 FROM audit WHERE action='identity-reminder' AND target=? AND created>?)`, user.id, target, now, target, now - 86400000);
  if (!reserved.changes) return back("recent");
  send(c, { to: recipient.email, from: "hello", subject: "Please verify your identity on Plug wa Keja", title: "Complete your identity check",
    lines: ["Sign in to Plug wa Keja to start your identity check.", "Submit your ID through the secure verification flow. Please do not send ID photos by email."], cta: ["Verify my identity", "/host/verify"] });
  return back("queued");
}

async function act(c, tab) {
  const { db, user } = c;
  const f = await c.req.formData();
  const a = String(f.get("act") || ""), id = +f.get("id") || 0, now = Date.now();
  const log = (what) => db.run("INSERT INTO audit (admin_id,action,target,created) VALUES (?,?,?,?)", user.id, a, what, now);
  if (tab === "identity") return a === "identity-reminder" ? identityReminder(c, id, now) : redirect("/admin/identity");
  if (tab === "roles") return AP.rolloutAct(c, f, (what) => db.run("INSERT INTO audit (admin_id,action,target,created) VALUES (?,?,?,?)", user.id, "roles change", what, now));
  if (tab === "applications") return AP.adminAct(c, f, (what) => db.run("INSERT INTO audit (admin_id,action,target,created) VALUES (?,?,?,?)", user.id, a, what, now));
  if (tab === "jobs") { await J.adminAct(c, f); await log(`job #${id}`); }
  if (tab === "listings") {
    const m = { approve: ["UPDATE listings SET status='live', note=NULL, expires=MAX(expires, ?) WHERE id=?", now + 30 * 86400000, id], reject: ["UPDATE listings SET status='rejected', note=? WHERE id=?", String(f.get("note") || "Did not meet our listing rules"), id],
      feature: ["UPDATE listings SET featured=1 WHERE id=?", id], unfeature: ["UPDATE listings SET featured=0 WHERE id=?", id] }[a];
    // Short stays need a host who has passed the ID check.
    const unchecked = a === "approve" && await db.one("SELECT 1 AS y FROM listings l JOIN users u ON u.id=l.user_id WHERE l.id=? AND l.deal='stay' AND COALESCE(u.kyc_status,'')<>'approved'", id);
    if (unchecked) { await db.run("UPDATE listings SET note='Host ID check needed' WHERE id=?", id); return redirect("/admin/listings?hostcheck=1"); }
    if (m) await db.run(...m);
    if (a === "approve" || a === "reject") {
      const o = await db.one("SELECT l.title, l.note, u.email, u.name FROM listings l JOIN users u ON u.id=l.user_id WHERE l.id=?", id);
      if (o) send(c, a === "approve"
        ? { to: o.email, from: "hello", subject: "Your listing is live on Plug wa Keja", title: "Your listing is live", lines: [`Hello ${o.name.split(" ")[0]}, "${o.title}" has been checked and is now live.`, "Tenants can now find it and message you. We will ask you every 30 days whether it is still available."], cta: ["View your listing", `/listing/${id}`] }
        : { to: o.email, from: "hello", subject: "Your listing needs a change", title: "Your listing was not approved yet", lines: [`Hello ${o.name.split(" ")[0]}, "${o.title}" was not approved.`, `Reason: ${o.note || "It did not meet our listing rules."}`, "You can fix it and send it again."], cta: ["Edit your listing", `/post?edit=${id}`] });
    }
    if (a === "approve") { await J.listingJob(c, id); await notifyMatches(c, id); const o = await db.one("SELECT user_id, title FROM listings WHERE id=?", id); if (o) await notify(c, o.user_id, { kind: "ok", title: "Your listing is live", body: `"${o.title}" is now live on Plug wa Keja.`, url: listingUrl({ id, title: o.title }), appUrl: `/m/p/${id}` }); }
    if (a === "reject") { const o = await db.one("SELECT user_id, title, note FROM listings WHERE id=?", id); if (o) await notify(c, o.user_id, { kind: "warn", title: "Your listing needs a change", body: `"${o.title}": ${o.note || "It did not meet our listing rules."}`, url: `/post?edit=${id}` }); }
    if (a === "delete") { await deleteVideo(db, id); await db.tx([["DELETE FROM photos WHERE listing_id=?", id], ["DELETE FROM listings WHERE id=?", id], ["DELETE FROM favourites WHERE listing_id=?", id]]); }
    await log(`listing #${id}`);
  }
  if (tab === "agents" || tab === "movers") {
    const s = { approve: "approved", reject: "rejected", suspend: "suspended" }[a];
    if (s) await db.run(`UPDATE ${tab} SET status=? WHERE user_id=?`, s, id);
    if (a === "approve") await db.run("UPDATE users SET verified=1 WHERE id=?", id);
    // The agent or mover role is granted only when approved, and taken away on reject or suspend.
    const role = tab === "agents" ? "agent" : "mover";
    if (a === "approve") { const u = await db.one("SELECT id, role, roles FROM users WHERE id=?", id); if (u) await addRoles(db, u, [role]); }
    if (a === "reject" || a === "suspend") await removeRole(db, id, role);
    const what = tab === "agents" ? "agent" : "mover";
    if (s) await notify(c, id, s === "approved" ? { kind: "ok", title: `You are approved as a ${what}`, body: tab === "agents" ? "Jobs near your areas will be offered to you." : "Moving requests near you will be sent to you.", url: tab === "agents" ? "/agents/jobs" : "/movers/requests" }
      : { kind: "warn", title: s === "suspended" ? `Your ${what} account is suspended` : `Your ${what} details were not approved`, body: "Contact us if you think this is a mistake.", url: tab === "agents" ? "/agents/join" : "/movers/join" });
    if (a === "approve" && tab === "agents") {
      await J.markFounding(db, id);
      const u = await db.one("SELECT email,name FROM users WHERE id=?", id);
      if (u) send(c, { to: u.email, from: "hello", subject: "You are approved as a Plug wa Keja agent", title: "You are approved", lines: [`Hello ${u.name.split(" ")[0]}, your agent details are approved.`, "Jobs near your areas are offered to you between 7am and 8pm. The first of three agents to accept gets each job, so answer quickly."], cta: ["Open my jobs", "/agents/jobs"] });
    }
    await log(`${tab.slice(0, -1)} user #${id}`);
  }
  if (tab === "users" && id !== user.id) {
    const m = { ban: [["UPDATE users SET banned=1 WHERE id=?", id], ["DELETE FROM sessions WHERE user_id=?", id], ["UPDATE listings SET status='rejected', note='Account suspended' WHERE user_id=? AND status IN ('live','pending')", id]],
      unban: [["UPDATE users SET banned=0 WHERE id=?", id]], verify: [["UPDATE users SET verified=1 WHERE id=?", id]], unverify: [["UPDATE users SET verified=0 WHERE id=?", id]],
      makeadmin: [["UPDATE users SET admin=1 WHERE id=?", id]], unadmin: [["UPDATE users SET admin=0 WHERE id=?", id]] }[a];
    if (m) await db.tx(m);
    await log(`user #${id}`);
  }
  if (tab === "users" && ["verify", "unverify"].includes(a) && id === user.id) await db.run("UPDATE users SET verified=? WHERE id=?", a === "verify" ? 1 : 0, id);
  if (tab === "reports") {
    if (a === "pause") { const r = await db.one("SELECT target_id FROM reports WHERE id=?", id); if (r) await db.run("UPDATE listings SET status='pending', note='Paused after a report' WHERE id=?", r.target_id); }
    await db.run("UPDATE reports SET status='done' WHERE id=?", id);
    await log(`report #${id}`);
  }
  if (tab === "locations") {
    if (a === "guide") await db.run("UPDATE locations SET guide=? WHERE id=?", String(f.get("guide") || "").slice(0, 3000), id);
    if (a === "hide" || a === "show") await db.run("UPDATE locations SET hidden=? WHERE id=?", a === "hide" ? 1 : 0, id);
    if (a === "addloc") {
      const t = await db.one("SELECT * FROM locations WHERE slug=? AND level='town'", String(f.get("town")));
      const name = String(f.get("name") || "").trim(), lat = parseFloat(f.get("lat")), lng = parseFloat(f.get("lng"));
      if (t && name && Number.isFinite(lat) && Number.isFinite(lng)) {
        let slug = slugify(name);
        if (await db.one("SELECT id FROM locations WHERE slug=?", slug)) slug = `${slug}-${t.slug}`;
        await db.run("INSERT OR IGNORE INTO locations (slug,name,town,town_slug,county,lat,lng,level) VALUES (?,?,?,?,?,?,?,'estate')", slug, name, t.name, t.slug, t.county, lat, lng);
      }
      await log(`location ${name}`);
      return redirect(`/admin/locations?town=${encodeURIComponent(String(f.get("town")))}`);
    }
    await log(`location #${id}`);
  }
  if (tab === "settings") {
    await db.run("INSERT OR REPLACE INTO settings (k,v) VALUES ('auto_approve',?)", f.get("auto_approve") ? "1" : "0");
    const wa = cleanPhone(f.get("whatsapp"));
    await db.run("INSERT OR REPLACE INTO settings (k,v) VALUES ('whatsapp',?)", wa);
    if (["highland", "coast"].includes(f.get("palette"))) {
      await db.run("INSERT OR REPLACE INTO settings (k,v) VALUES ('palette',?)", f.get("palette"));
      // Saving always resets every earlier preview, so all visitors see the chosen colours.
      await db.run("INSERT OR REPLACE INTO settings (k,v) VALUES ('palette_at',?)", String(Date.now()));
    }
    if (THEMES[f.get("theme")]) await db.run("INSERT OR REPLACE INTO settings (k,v) VALUES ('theme',?)", f.get("theme"));
    await log("settings");
  }
  if (tab === "mulika") { await MM.adminAct(c, f); await log(`scam report #${id}`); }
  if (tab === "team") { await TEAM.adminAct(c, f); await log(`team ${a}`); return redirect("/admin/team"); }
  return redirect(c.req.headers.get("referer") || `/admin/${tab}`);
}
