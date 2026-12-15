// Roles: agent and mover are granted by an admin (admin.js).
import { identityCheckSQL, identityBadge } from "./ui.js";
// Hire-an-agent and verified movers.
import { page, esc, kes, ago, field, opts, empty, plural, card } from "./ui.js";
import { html, redirect } from "./auth.js";
import { createJob, jobStatus } from "./jobs.js";

// A national ID number is private: only show EARB numbers publicly. Plain 6–9 digit values are treated as ID numbers.
const isIdNumber = (v) => /^\s*\d{6,9}\s*$/.test(String(v || ""));
const regLabel = (v, long) => isIdNumber(v) ? "Identity verified" : (long ? "EARB registration " : "EARB ") + esc(v || "");

async function locOptions(db, sel, townsOnly = false) {
  const locs = await db.all(`SELECT id,slug,name,town,level FROM locations WHERE hidden=0 ${townsOnly ? "AND level='town'" : ""} ORDER BY town, level DESC, name`);
  let out = "", town = null;
  const isSel = (o) => (Array.isArray(sel) ? sel.includes(o.id) : String(sel) === String(o.id) || sel === o.slug);
  for (const o of locs) {
    if (o.town !== town) { if (town) out += "</optgroup>"; town = o.town; out += `<optgroup label="${esc(town)}">`; }
    out += `<option value="${o.id}"${isSel(o) ? " selected" : ""}>${o.level === "town" ? "All of " + esc(o.name) : esc(o.name)}</option>`;
  }
  return out + "</optgroup>";
}
// Does a pro who covers `areas` (location ids) serve location `loc`?
const covers = (areas, loc, townId) => areas.includes(loc.id) || areas.includes(townId);
async function townIdOf(db, loc) { return (await db.one("SELECT id FROM locations WHERE slug=?", loc.town_slug))?.id; }
const areaNames = async (db, ids) => ids.length ? (await db.all(`SELECT name FROM locations WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids)).map((r) => r.name).join(", ") : "";
const need = (c, next) => (!c.user ? redirect("/login?next=" + encodeURIComponent(next)) : null);
const msg = (c, title, text, cta = "") => html(page({ title, body: `<div class="wrap narrow">${empty(text, cta)}</div>`, user: c.user, noindex: true }));

// ---------------- Agents ----------------
export async function agentsDir(c) {
  const { db } = c;
  const slug = c.url.searchParams.get("loc") || "";
  const loc = slug ? await db.one("SELECT * FROM locations WHERE slug=? OR id=?", slug, +slug || -1) : null;
  let rows = await db.all(`SELECT a.*, u.name, u.company, u.created AS joined, ${identityCheckSQL("u.id")} AS identity_verified, (SELECT COUNT(*) FROM listings l WHERE l.user_id=u.id AND l.status='live') AS n FROM agents a JOIN users u ON u.id=a.user_id WHERE a.status='approved' AND u.banned=0 ORDER BY n DESC`);
  if (loc) { const t = await townIdOf(db, loc); rows = rows.filter((a) => covers(JSON.parse(a.areas || "[]"), loc, t)); }
  for (const a of rows) a.areaNames = await areaNames(db, JSON.parse(a.areas || "[]"));
  const body = `<div class="wrap sec agent-directory"><h1>Verified estate agents${loc ? " in " + esc(loc.name) : " in Kenya"}</h1>
<p class="lead">Every agent here is registered with the Estate Agents Registration Board (EARB), and we have checked their registration.</p>
<form class="inline-f" method="get"><select name="loc"><option value="">All areas</option>${await locOptions(db, loc?.id)}</select><button class="btn">Show agents</button></form>
${rows.length ? `<div class="pros">${rows.map((a) => `<article class="pro agent-card"><div class="agent-identity"><span class="agent-monogram" aria-hidden="true">${esc((a.company || a.name).trim().slice(0,1).toUpperCase())}</span><div>${a.identity_verified ? identityBadge : '<span class="agent-verified">Approved agent</span>'}<h3><a href="/agents/${a.user_id}">${esc(a.company || a.name)}</a></h3></div></div><p class="small">${esc(a.name)} · ${regLabel(a.earb)} · ${plural(a.n, "live listing")}</p>
<p class="small muted">Covers: ${esc(a.areaNames)}</p><p>${esc(String(a.bio || "").slice(0, 180))}</p><a class="btn btn-sun sm" href="/find-an-agent?agent=${a.user_id}${loc ? "&loc=" + loc.id : ""}">Hire to find me a home</a><a class="agent-profile-link" href="/agents/${a.user_id}">View profile →</a></article>`).join("")}</div>`
    : empty(`No verified agents ${loc ? "cover " + esc(loc.name) + " " : ""}yet.`, `<a class="btn" href="/find-an-agent${loc ? "?loc=" + loc.id : ""}">Post a request anyway</a> <a class="btn btn-ghost" href="/agents/join">I am an agent</a>`)}
<div class="box mt"><h2>Are you a registered agent?</h2><p>Get house-hunting clients in your areas, free while we launch.</p><a class="btn" href="/agents/join">Join as a house-finding agent</a></div></div>`;
  return html(page({ title: `Verified estate agents${loc ? " in " + loc.name : ""}`, desc: "Hire an EARB-registered estate agent to find you a house anywhere in Kenya.", body, user: c.user, canonical: "/agents/", origin: c.origin }));
}

export async function agentProfile(c, id) {
  const { db } = c;
  const a = await db.one(`SELECT a.*, u.name, u.company, u.created AS joined, ${identityCheckSQL("u.id")} AS identity_verified FROM agents a JOIN users u ON u.id=a.user_id WHERE a.user_id=? AND a.status='approved' AND u.banned=0`, id);
  if (!a) return null;
  const ls = await db.all("SELECT l.id,l.title,l.price,l.deal,l.type,l.bedrooms,l.lister,l.cover,loc.name AS loc_name,loc.town FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE l.user_id=? AND l.status='live' AND l.expires>? ORDER BY l.created DESC LIMIT 24", id, Date.now());
  const done = (await db.one("SELECT COUNT(*) AS n FROM agent_offers WHERE agent_id=? AND status='hired'", id)).n;
  const body = `<div class="wrap sec agent-profile"><section class="agent-profile-intro"><div class="agent-identity"><span class="agent-monogram" aria-hidden="true">${esc((a.company || a.name).trim().slice(0,1).toUpperCase())}</span><div>${a.identity_verified ? identityBadge : '<span class="agent-verified">Approved agent</span>'}<h1>${esc(a.company || a.name)}</h1></div></div>
<p class="muted">${esc(a.name)} · ${regLabel(a.earb, true)} · ${esc(a.office || "")} · on House Hunting Kenya since ${new Date(a.joined).getFullYear()} · hired ${plural(done, "time")}</p>
<p>${esc(a.bio || "")}</p><p class="small">Covers: ${esc(await areaNames(db, JSON.parse(a.areas || "[]")))}</p>
<a class="btn btn-sun" href="/find-an-agent?agent=${id}">Hire ${esc(a.name.split(" ")[0])} to find me a home</a></section>
<h2 class="mt">Listings by this agent</h2>${ls.length ? `<div class="grid">${ls.map(card).join("")}</div>` : empty("No live listings right now.")}</div>`;
  return html(page({ title: `${a.company || a.name}, verified estate agent`, body, user: c.user, canonical: `/agents/${id}`, origin: c.origin }));
}

export async function agentJoin(c) {
  const { db, user } = c;
  const n = need(c, "/agents/join"); if (n) return n;
  const cur = await db.one("SELECT * FROM agents WHERE user_id=?", user.id);
  if (c.req.method === "POST") {
    const f = await c.req.formData();
    const areas = f.getAll("areas").map(Number).filter(Boolean).slice(0, 10);
    const earb = String(f.get("earb") || "").trim().slice(0, 40), office = String(f.get("office") || "").trim().slice(0, 120), bio = String(f.get("bio") || "").trim().slice(0, 1200);
    const company = String(f.get("company") || "").trim().slice(0, 100), kra = String(f.get("kra") || "").trim().toUpperCase().slice(0, 20);
    if (!earb || !areas.length || !office) return msg(c, "Missing details", "Please give your EARB registration number or ID number, office location and at least one area.", `<a class="btn" href="/agents/join">Back</a>`);
    if (cur) await db.run("UPDATE agents SET earb=?, areas=?, bio=?, office=?, kra=?, status=CASE WHEN earb<>? THEN 'pending' ELSE status END WHERE user_id=?", earb, JSON.stringify(areas), bio, office, kra || null, earb, user.id);
    else await db.run("INSERT INTO agents (user_id,earb,areas,bio,office,kra,created) VALUES (?,?,?,?,?,?,?)", user.id, earb, JSON.stringify(areas), bio, office, kra || null, Date.now());
    await db.run("UPDATE users SET earb=?, company=? WHERE id=?", earb, company || null, user.id);
    // The role itself is granted when an admin approves (admin.js).
    return msg(c, "Application received", cur?.status === "approved" ? "Your profile has been updated." : "Thank you. We will check it against the EARB register or the national register and let you know, usually within one working day.", `<a class="btn btn-sun" href="/agents/jobs">Go to my jobs and verification</a>`);
  }
  const body = `<div class="wrap narrow-l"><h1>Join as a verified agent</h1>
<p class="lead">Tenants and landlords post what they need. Each job is offered to three verified agents near it, and the first to accept gets it. Free during the founding period.</p>
${cur ? `<p class="note">Your application status: <b>${esc(cur.status)}</b></p>` : ""}
<form method="post" class="form">
${field("Agency or trading name", `<input name="company" value="${esc(user.company || "")}">`, "Leave empty to use your own name.")}
${field("EARB registration number / ID number", `<input name="earb" required value="${esc(cur?.earb || "")}" placeholder="EARB number or national ID number">`, "Only agents registered with the Estate Agents Registration Board and holding a current practising certificate are approved.")}
${field("KRA PIN", `<input name="kra" value="${esc(cur?.kra || "")}" placeholder="e.g. A012345678Z" autocapitalize="characters">`, "Seen only by our review team.")}
${field("Office location", `<input name="office" required value="${esc(cur?.office || "")}" placeholder="e.g. Ngong Road, Kilimani">`)}
${field("Areas you cover (up to 10)", `<select name="areas" multiple size="10" required>${await locOptions(db, JSON.parse(cur?.areas || "[]"))}</select>`, "Hold Ctrl (or Cmd) to pick several. Choose “All of Nairobi” to cover the whole town.")}
${field("About you", `<textarea name="bio" rows="5" placeholder="Experience, languages, the kind of homes you find best">${esc(cur?.bio || "")}</textarea>`)}
<p class="small muted">After you apply, you verify your identity online and our team checks your EARB and KRA details.</p>
<button class="btn btn-sun wide">${cur ? "Update profile" : "Apply"}</button></form></div>`;
  return html(page({ title: "Join as an agent", body, user, noindex: true }));
}

export async function agentRequestForm(c) {
  const { db, user } = c;
  const q = c.url.searchParams;
  if (c.req.method === "POST") {
    const n = need(c, "/find-an-agent"); if (n) return n;
    const f = await c.req.formData();
    const loc = +f.get("location_id");
    if (!loc) return msg(c, "Choose an area", "Please choose the area you want to live in.", `<a class="btn" href="/find-an-agent">Back</a>`);
    const { id } = await db.run("INSERT INTO agent_requests (client_id,location_id,deal,budget,bedrooms,move_date,needs,created) VALUES (?,?,?,?,?,?,?,?)",
      user.id, loc, f.get("deal") === "sale" ? "sale" : "rent", parseInt(String(f.get("budget")).replace(/\D/g, "")) || 0, +f.get("bedrooms") || 0,
      String(f.get("move_date") || "").slice(0, 20), String(f.get("needs") || "").slice(0, 1500), Date.now());
    const pick = +f.get("agent");
    const r = await db.one("SELECT r.*, loc.name AS loc FROM agent_requests r JOIN locations loc ON loc.id=r.location_id WHERE r.id=?", id);
    await createJob(c, { kind: "request", ref: id, loc, owner: user.id, prefer: pick || null,
      title: `${r.deal === "rent" ? "Tenant" : "Buyer"} looking for ${r.bedrooms ? r.bedrooms + " bedroom" : "a bedsitter or studio"} in ${r.loc}`,
      detail: `Budget up to ${kes(r.budget)}${r.deal === "rent" ? " a month" : ""}.${r.move_date ? " Wants to move by " + r.move_date + "." : ""}${r.needs ? " Needs: " + r.needs.slice(0, 300) : ""}` });
    return redirect(`/find-an-agent/${id}`);
  }
  const agent = +q.get("agent") ? await db.one("SELECT u.name, u.company FROM agents a JOIN users u ON u.id=a.user_id WHERE a.user_id=? AND a.status='approved'", +q.get("agent")) : null;
  const body = `<div class="wrap narrow-l"><h1>Hire an agent to find you a home</h1>
<p class="lead">Tell us what you need. We offer your request to three verified agents who cover that area, and the first to accept contacts you within 24 hours.</p>
<ol class="steps"><li>Post what you need</li><li>A verified agent accepts</li><li>They contact you with homes</li></ol>
<form method="post" class="form">${agent ? `<input type="hidden" name="agent" value="${+q.get("agent")}"><p class="note">You asked for <b>${esc(agent.company || agent.name)}</b>. They are offered the job first, along with two other verified agents nearby.</p>` : ""}
<div class="seg"><label><input type="radio" name="deal" value="rent" checked><span>To rent</span></label><label><input type="radio" name="deal" value="sale"><span>To buy</span></label></div>
${field("Where do you want to live?", `<select name="location_id" required><option value="">Choose…</option>${await locOptions(db, q.get("loc"))}</select>`)}
<div class="f2">${field("Budget (KES)", `<input name="budget" inputmode="numeric" required placeholder="e.g. 35000">`, "Per month, or total if buying.")}
${field("Bedrooms", `<select name="bedrooms">${opts([[0, "Bedsitter / studio"], [1, 1], [2, 2], [3, 3], [4, "4+"]], 1)}</select>`)}</div>
${field("Moving date", `<input name="move_date" type="date">`)}
${field("Must-haves", `<textarea name="needs" rows="4" placeholder="Parking, reliable water, near a school, pets, ground floor…"></textarea>`)}
<p class="small muted">Agents set their own fee and must tell you before they start. Never pay anyone before you have agreed in writing.</p>
<button class="btn btn-sun wide">${user ? "Post my request" : "Sign in and post"}</button></form></div>`;
  return html(page({ title: "Hire an agent to find you a house", desc: "Post what you need and get offers from EARB-registered agents in that area.", body, user, canonical: "/find-an-agent", origin: c.origin }));
}

export async function agentRequestView(c, id) {
  const { db, user } = c;
  const n = need(c, `/find-an-agent/${id}`); if (n) return n;
  const r = await db.one("SELECT r.*, loc.name AS loc FROM agent_requests r JOIN locations loc ON loc.id=r.location_id WHERE r.id=?", id);
  if (!r) return null;
  const isClient = r.client_id === user.id || user.admin;
  if (c.req.method === "POST") {
    const f = await c.req.formData();
    if (isClient && f.get("hire")) {
      await db.tx([["UPDATE agent_offers SET status='hired' WHERE id=? AND request_id=?", +f.get("hire"), id], ["UPDATE agent_offers SET status='declined' WHERE request_id=? AND id<>?", id, +f.get("hire")], ["UPDATE agent_requests SET status='hired' WHERE id=?", id]]);
    } else if (isClient && f.get("close")) { await db.run("UPDATE agent_requests SET status='closed' WHERE id=?", id); await db.run("UPDATE jobs SET status='closed' WHERE kind='request' AND ref_id=? AND status<>'done'", id); }
    return redirect(`/find-an-agent/${id}`);
  }
  const offers = await db.all("SELECT o.*, u.name, u.company, u.phone, a.earb FROM agent_offers o JOIN users u ON u.id=o.agent_id JOIN agents a ON a.user_id=o.agent_id WHERE o.request_id=? ORDER BY o.created", id);
  const myOffer = offers.find((o) => o.agent_id === user.id);
  const mine = await db.one("SELECT 1 AS y FROM jobs WHERE kind='request' AND ref_id=? AND agent_id=?", id, user.id);
  if (!isClient && !myOffer && !mine) return null;
  const job = isClient ? await jobStatus(c, "request", id) : "";
  const body = `<div class="wrap narrow-l"><p class="crumbs"><a href="/account#requests">My requests</a></p>
<h1>Home search in ${esc(r.loc)}</h1><p class="muted">${r.deal === "rent" ? "To rent" : "To buy"} · ${r.bedrooms || "Bedsitter/studio"} bedrooms · budget ${kes(r.budget)} · move ${esc(r.move_date || "flexible")} · ${esc(r.status)}</p>
${r.needs ? `<p>${esc(r.needs)}</p>` : ""}
${job || (offers.length ? "" : empty("This request is waiting to be offered to agents."))}
${offers.some((o) => o.status !== "invited") ? `<h2>Earlier offers</h2><div class="rows">${offers.filter((o) => o.status !== "invited").map((o) => `<div class="row"><div class="row-b"><b><a href="/agents/${o.agent_id}">${esc(o.company || o.name)}</a></b> <span class="small muted">${regLabel(o.earb)} · ${o.status}</span><p>${o.fee ? `<b>Fee: ${kes(o.fee)}</b> · ` : ""}${esc(o.message)}</p></div></div>`).join("")}</div>` : ""}
${isClient && r.status === "open" ? `<form method="post" class="mt"><button class="btn btn-ghost sm" name="close" value="1">Close this request</button></form>` : ""}</div>`;
  return html(page({ title: "Home search request", body, user, noindex: true }));
}

export async function agentOffer(c) {
  const { db, user } = c;
  const n = need(c, "/agents/requests"); if (n) return n;
  const f = await c.req.formData();
  const rid = +f.get("request");
  const a = await db.one("SELECT areas FROM agents WHERE user_id=? AND status='approved'", user.id);
  const r = await db.one("SELECT r.*, loc.town_slug, loc.id AS lid FROM agent_requests r JOIN locations loc ON loc.id=r.location_id WHERE r.id=? AND r.status='open'", rid);
  if (!a || !r) return redirect("/agents/requests");
  const fee = parseInt(String(f.get("fee")).replace(/\D/g, "")) || 0, text = String(f.get("message") || "").slice(0, 1500);
  const ex = await db.one("SELECT id FROM agent_offers WHERE request_id=? AND agent_id=?", rid, user.id);
  if (ex) await db.run("UPDATE agent_offers SET fee=?, message=?, status='sent', created=? WHERE id=?", fee, text, Date.now(), ex.id);
  else await db.run("INSERT INTO agent_offers (request_id,agent_id,fee,message,created) VALUES (?,?,?,?,?)", rid, user.id, fee, text, Date.now());
  return redirect(`/find-an-agent/${rid}`);
}

export async function agentInbox(c) {
  const { db, user } = c;
  const n = need(c, "/agents/requests"); if (n) return n;
  const a = await db.one("SELECT areas FROM agents WHERE user_id=? AND status='approved'", user.id);
  if (!a) return msg(c, "Not approved yet", "Only verified agents can see client requests.", `<a class="btn" href="/agents/join">Apply or check status</a>`);
  const areas = JSON.parse(a.areas || "[]");
  const all = await db.all("SELECT r.*, loc.name AS loc, loc.id AS lid, (SELECT id FROM locations t WHERE t.slug=loc.town_slug) AS tid, (SELECT status FROM agent_offers o WHERE o.request_id=r.id AND o.agent_id=?) AS mine FROM agent_requests r JOIN locations loc ON loc.id=r.location_id WHERE r.status='open' ORDER BY r.created DESC LIMIT 200", user.id);
  const rows = all.filter((r) => areas.includes(r.lid) || areas.includes(r.tid) || r.mine);
  const body = `<div class="wrap"><h1>Client requests in your areas</h1>${rows.length ? `<div class="rows">${rows.map((r) => `<div class="row"><div class="row-b"><a href="/find-an-agent/${r.id}"><b>${r.deal === "rent" ? "Rent" : "Buy"} in ${esc(r.loc)}</b></a><span class="small muted">${r.bedrooms || "Bedsitter/studio"} bed · ${kes(r.budget)} · ${ago(r.created)}${r.mine ? " · " + (r.mine === "invited" ? "you were invited" : "offer sent") : ""}</span></div></div>`).join("")}</div>` : empty("No open requests in your areas right now.")}</div>`;
  return html(page({ title: "Client requests", body, user, noindex: true }));
}

// ---------------- Movers ----------------
export async function moversDir(c) {
  const { db } = c;
  const slug = c.url.searchParams.get("loc") || "";
  const loc = slug ? await db.one("SELECT * FROM locations WHERE slug=? OR id=?", slug, +slug || -1) : null;
  let rows = await db.all("SELECT m.*, u.name, (SELECT COUNT(*) FROM move_bids b WHERE b.mover_id=m.user_id AND b.status='hired') AS jobs FROM movers m JOIN users u ON u.id=m.user_id WHERE m.status='approved' AND u.banned=0 ORDER BY jobs DESC");
  if (loc) { const t = await townIdOf(db, loc); rows = rows.filter((m) => covers(JSON.parse(m.areas || "[]"), loc, t)); }
  for (const m of rows) m.areaNames = await areaNames(db, JSON.parse(m.areas || "[]"));
  const body = `<div class="wrap sec"><h1>Verified movers${loc ? " in " + esc(loc.name) : " in Kenya"}</h1>
<p class="lead">Registered moving companies we have checked. Post your move once and compare quotes.</p>
<a class="btn btn-sun" href="/moving-request">Get moving quotes</a>
<form class="inline-f mt" method="get"><select name="loc"><option value="">All areas</option>${await locOptions(db, loc?.id, true)}</select><button class="btn">Show movers</button></form>
${rows.length ? `<div class="pros">${rows.map((m) => `<article class="pro"><h3>${esc(m.company)}</h3><p class="small">${m.insured ? "Goods-in-transit insurance ✓ · " : ""}${plural(m.jobs, "job")} through House Hunting Kenya</p>
<p class="small muted">Serves: ${esc(m.areaNames)}</p><p>${esc(String(m.bio || "").slice(0, 180))}</p></article>`).join("")}</div>` : empty("Our first verified movers are being checked now. Post your move and we will connect you.")}
<div class="box mt"><h2>Run a moving company?</h2><p>Get moving jobs from people who just found a home. Free while we launch.</p><a class="btn" href="/movers/join">Join as a mover</a></div></div>`;
  return html(page({ title: `Verified movers${loc ? " in " + loc.name : " in Kenya"}`, desc: `Compare quotes from checked, insured moving companies${loc ? " in " + loc.name : " in Nairobi, Mombasa and across Kenya"}. Post your move once and choose the best price.`, body, user: c.user, canonical: "/movers/", origin: c.origin }));
}

export async function moverJoin(c) {
  const { db, user } = c;
  const n = need(c, "/movers/join"); if (n) return n;
  const cur = await db.one("SELECT * FROM movers WHERE user_id=?", user.id);
  if (c.req.method === "POST") {
    const f = await c.req.formData();
    const g = (k, m = 200) => String(f.get(k) || "").trim().slice(0, m);
    const areas = f.getAll("areas").map(Number).filter(Boolean).slice(0, 15);
    if (!g("company") || !g("kra") || !areas.length) return msg(c, "Missing details", "Please give your company name, KRA PIN and at least one town you serve.", `<a class="btn" href="/movers/join">Back</a>`);
    const v = [g("company", 100), g("kra", 20), JSON.stringify(areas), g("bio", 1200), f.get("insured") ? 1 : 0, g("vehicles", 300)];
    if (cur) await db.run("UPDATE movers SET company=?,kra=?,areas=?,bio=?,insured=?,vehicles=? WHERE user_id=?", ...v, user.id);
    else await db.run("INSERT INTO movers (company,kra,areas,bio,insured,vehicles,user_id,created) VALUES (?,?,?,?,?,?,?,?)", ...v, user.id, Date.now());
    await db.run("UPDATE users SET company=? WHERE id=?", g("company", 100), user.id);
    // The role itself is granted when an admin approves (admin.js).
    return msg(c, "Application received", cur?.status === "approved" ? "Your profile has been updated." : "Thank you. We will check your details and may call you for documents.", `<a class="btn" href="/account">Go to my account</a>`);
  }
  const body = `<div class="wrap narrow-l"><h1>Join as a verified mover</h1><p class="lead">See moving requests from people in your towns and send quotes. Free while we launch.</p>
${cur ? `<p class="note">Status: <b>${esc(cur.status)}</b></p>` : ""}<form method="post" class="form">
${field("Registered company name", `<input name="company" required value="${esc(cur?.company || user.company || "")}">`)}
${field("KRA PIN", `<input name="kra" required value="${esc(cur?.kra || "")}">`)}
${field("Towns you serve", `<select name="areas" multiple size="8" required>${await locOptions(db, JSON.parse(cur?.areas || "[]"), true)}</select>`, "Hold Ctrl (or Cmd) to pick several.")}
${field("Vehicles", `<input name="vehicles" value="${esc(cur?.vehicles || "")}" placeholder="e.g. 2 x 3-tonne trucks, 1 pickup">`)}
<label class="chk"><input type="checkbox" name="insured" value="1"${cur?.insured ? " checked" : ""}> We have goods-in-transit insurance</label>
${field("About your company", `<textarea name="bio" rows="5">${esc(cur?.bio || "")}</textarea>`)}
<p class="small muted">Before approval we will ask for your business registration certificate and, if you ticked it, your insurance certificate.</p>
<button class="btn btn-sun wide">${cur ? "Update profile" : "Apply"}</button></form></div>`;
  return html(page({ title: "Join as a mover", body, user, noindex: true }));
}

export async function moveRequestForm(c) {
  const { db, user } = c;
  if (c.req.method === "POST") {
    const n = need(c, "/moving-request"); if (n) return n;
    const f = await c.req.formData();
    if (!+f.get("from_loc") || !+f.get("to_loc")) return msg(c, "Missing details", "Please choose where you are moving from and to.", `<a class="btn" href="/moving-request">Back</a>`);
    const { id } = await db.run("INSERT INTO move_requests (client_id,from_loc,to_loc,move_date,size,items,packing,created) VALUES (?,?,?,?,?,?,?,?)",
      user.id, +f.get("from_loc"), +f.get("to_loc"), String(f.get("move_date") || "").slice(0, 20), String(f.get("size") || "").slice(0, 40), String(f.get("items") || "").slice(0, 1500), f.get("packing") ? 1 : 0, Date.now());
    return redirect(`/moving-request/${id}`);
  }
  const lo = await locOptions(db, "");
  const body = `<div class="wrap narrow-l"><h1>Get quotes from verified movers</h1><p class="lead">Post your move once. Checked moving companies send quotes, and you pick the one you like.</p>
<form method="post" class="form"><div class="f2">${field("Moving from", `<select name="from_loc" required><option value="">Choose…</option>${lo}</select>`)}${field("Moving to", `<select name="to_loc" required><option value="">Choose…</option>${lo}</select>`)}</div>
<div class="f2">${field("Moving date", `<input name="move_date" type="date" required>`)}${field("Home size", `<select name="size">${opts([["Bedsitter / studio", "Bedsitter / studio"], ["1 bedroom", "1 bedroom"], ["2 bedrooms", "2 bedrooms"], ["3 bedrooms", "3 bedrooms"], ["4+ bedrooms", "4+ bedrooms"], ["Office", "Office"]], "1 bedroom")}</select>`)}</div>
${field("Special items or notes", `<textarea name="items" rows="4" placeholder="Fridge, piano, glass table, 4th floor with no lift…"></textarea>`)}
<label class="chk"><input type="checkbox" name="packing" value="1"> I need packing too</label>
<button class="btn btn-sun wide">${user ? "Get quotes" : "Sign in and get quotes"}</button></form></div>`;
  return html(page({ title: "Get moving quotes", desc: "Post your move once and get quotes from verified moving companies in Kenya. Free to use, no obligation: compare prices and choose the mover you trust.", body, user, canonical: "/moving-request", origin: c.origin }));
}

export async function moveRequestView(c, id) {
  const { db, user } = c;
  const n = need(c, `/moving-request/${id}`); if (n) return n;
  const r = await db.one("SELECT m.*, a.name AS f, a.town AS ft, b.name AS t, b.town AS tt FROM move_requests m JOIN locations a ON a.id=m.from_loc JOIN locations b ON b.id=m.to_loc WHERE m.id=?", id);
  if (!r) return null;
  const isClient = r.client_id === user.id || user.admin;
  if (c.req.method === "POST") {
    const f = await c.req.formData();
    if (isClient && f.get("hire")) await db.tx([["UPDATE move_bids SET status='hired' WHERE id=? AND request_id=?", +f.get("hire"), id], ["UPDATE move_bids SET status='declined' WHERE request_id=? AND id<>?", id, +f.get("hire")], ["UPDATE move_requests SET status='booked' WHERE id=?", id]]);
    else if (isClient && f.get("close")) await db.run("UPDATE move_requests SET status='closed' WHERE id=?", id);
    else if (!isClient) {
      if (!(await db.one("SELECT 1 AS y FROM movers WHERE user_id=? AND status='approved'", user.id)) || r.status !== "open") return redirect(`/moving-request/${id}`);
      const price = parseInt(String(f.get("price")).replace(/\D/g, "")) || 0, text = String(f.get("message") || "").slice(0, 1200);
      const ex = await db.one("SELECT id FROM move_bids WHERE request_id=? AND mover_id=?", id, user.id);
      if (ex) await db.run("UPDATE move_bids SET price=?, message=?, created=? WHERE id=?", price, text, Date.now(), ex.id);
      else await db.run("INSERT INTO move_bids (request_id,mover_id,price,message,created) VALUES (?,?,?,?,?)", id, user.id, price, text, Date.now());
    }
    return redirect(`/moving-request/${id}`);
  }
  const bids = await db.all("SELECT b.*, m.company, m.insured, u.phone FROM move_bids b JOIN movers m ON m.user_id=b.mover_id JOIN users u ON u.id=b.mover_id WHERE b.request_id=? ORDER BY b.price", id);
  const mine = bids.find((b) => b.mover_id === user.id);
  const isMover = await db.one("SELECT 1 AS y FROM movers WHERE user_id=? AND status='approved'", user.id);
  if (!isClient && !isMover) return null;
  const body = `<div class="wrap narrow-l"><p class="crumbs"><a href="/account#requests">My requests</a></p>
<h1>Move from ${esc(r.f)} to ${esc(r.t)}</h1><p class="muted">${esc(r.ft)} → ${esc(r.tt)} · ${esc(r.move_date)} · ${esc(r.size)}${r.packing ? " · packing needed" : ""} · ${esc(r.status)}</p>${r.items ? `<p>${esc(r.items)}</p>` : ""}
<h2>Quotes</h2>${bids.length ? `<div class="rows">${bids.filter((b) => isClient || b.mover_id === user.id).map((b) => `<div class="row"><div class="row-b"><b>${esc(b.company)}</b> <span class="small muted">${b.insured ? "insured · " : ""}${b.status}</span><p><b>${kes(b.price)}</b> · ${esc(b.message)}</p>
${b.status === "hired" && isClient ? `<p class="small">Contact: <a href="tel:+${b.phone}">+${b.phone}</a> · <a href="https://wa.me/${b.phone}" target="_blank" rel="noopener">WhatsApp</a></p>` : ""}</div>
${isClient && r.status === "open" ? `<form method="post"><button class="btn btn-sun sm" name="hire" value="${b.id}">Book</button></form>` : ""}</div>`).join("")}</div>` : empty("No quotes yet. Verified movers serving these towns can see your request.")}
${!isClient && r.status === "open" ? `<h2>${mine ? "Update your quote" : "Send a quote"}</h2><form method="post" class="form">${field("Price (KES)", `<input name="price" inputmode="numeric" required value="${mine?.price || ""}">`)}
${field("What is included", `<textarea name="message" rows="3" required>${esc(mine?.message || "")}</textarea>`, "Truck size, number of movers, packing, insurance.")}<button class="btn btn-sun">Send quote</button></form>` : ""}
${isClient && r.status === "open" ? `<form method="post" class="mt"><button class="btn btn-ghost sm" name="close" value="1">Close this request</button></form>` : ""}</div>`;
  return html(page({ title: "Moving request", body, user, noindex: true }));
}

export async function moverInbox(c) {
  const { db, user } = c;
  const n = need(c, "/movers/requests"); if (n) return n;
  const m = await db.one("SELECT areas FROM movers WHERE user_id=? AND status='approved'", user.id);
  if (!m) return msg(c, "Not approved yet", "Only verified movers can see moving requests.", `<a class="btn" href="/movers/join">Apply or check status</a>`);
  const areas = JSON.parse(m.areas || "[]");
  const all = await db.all("SELECT r.*, a.name AS f, b.name AS t, (SELECT id FROM locations x WHERE x.slug=a.town_slug) AS ft, (SELECT id FROM locations x WHERE x.slug=b.town_slug) AS tt, (SELECT 1 FROM move_bids z WHERE z.request_id=r.id AND z.mover_id=?) AS mine FROM move_requests r JOIN locations a ON a.id=r.from_loc JOIN locations b ON b.id=r.to_loc WHERE r.status='open' ORDER BY r.created DESC LIMIT 200", user.id);
  const rows = all.filter((r) => areas.includes(r.ft) || areas.includes(r.tt) || areas.includes(r.from_loc) || r.mine);
  const body = `<div class="wrap"><h1>Moving requests in your towns</h1>${rows.length ? `<div class="rows">${rows.map((r) => `<div class="row"><div class="row-b"><a href="/moving-request/${r.id}"><b>${esc(r.f)} → ${esc(r.t)}</b></a><span class="small muted">${esc(r.size)} · ${esc(r.move_date)} · ${ago(r.created)}${r.mine ? " · quote sent" : ""}</span></div></div>`).join("")}</div>` : empty("No open moving requests in your towns right now.")}</div>`;
  return html(page({ title: "Moving requests", body, user, noindex: true }));
}
