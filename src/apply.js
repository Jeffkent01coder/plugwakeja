// Applying to list. Everyone starts as someone looking for a home. To post homes (landlord) or BnBs (host)
// a user sends their identity details (KYC) and proof that they own or may let the place; an admin reviews
// them and only then grants the role. Agents and movers apply through their own forms (services.js) and
// are granted their role when an admin approves them.
import { page, esc, field, empty, ago } from "./ui.js";
import { html, redirect } from "./auth.js";
import { send } from "./mail.js";
import { notify, notifyAdmins } from "./notify.js";
import { ROLE_INFO, rolesOf, addRoles, removeRole } from "./roles.js";

const APPLY_ROLES = ["landlord", "host"];
const MAX_DOC = 1_900_000; // a database row holds at most 2 MB
const DOCS = [
  ["id_front", "Photo of your ID", "The front of your national ID, passport or alien ID. All four corners, no glare."],
  ["selfie", "Selfie holding your ID", "Your face and the ID together, so we know the ID is yours."],
  ["proof", "Proof you own or manage the place", "Title deed, land rates receipt, a KPLC or water bill in your name, or a signed letter from the owner. A photo or PDF."],
];
const ID_TYPES = { national: "National ID", passport: "Passport", alien: "Alien ID" };
const RELATION = {
  landlord: { owner: "I own it", caretaker: "I am the caretaker", manager: "I manage it for the owner (agency or company)" },
  host: { owner: "I own it", tenant: "I rent it and the landlord allows short stays", manager: "I manage it for the owner" },
};
const STATE_TEXT = { approved: "Approved", pending: "Waiting for review", rejected: "Not approved", revoked: "Removed", suspended: "Suspended", none: "Not applied" };

// Where each role stands for this user: approved, pending, rejected, revoked/suspended or none.
export async function roleState(db, user) {
  const roles = rolesOf(user), out = { tenant: { state: "approved" } };
  const apps = await db.all("SELECT id, role, status, note, created FROM role_apps WHERE user_id=? ORDER BY id DESC", user.id);
  for (const r of APPLY_ROLES) {
    const a = apps.find((x) => x.role === r);
    out[r] = roles.includes(r) ? { state: "approved", id: a?.id } : a ? { state: a.status === "approved" ? "revoked" : a.status, note: a.note, id: a.id, at: a.created } : { state: "none" };
  }
  const ag = await db.one("SELECT status FROM agents WHERE user_id=?", user.id), mv = await db.one("SELECT status FROM movers WHERE user_id=?", user.id);
  out.agent = roles.includes("agent") ? { state: "approved" } : { state: ag ? ag.status : "none" };
  out.mover = roles.includes("mover") ? { state: "approved" } : { state: mv ? mv.status : "none" };
  return out;
}

// Who may post what. BnBs need the host role; homes to rent or sell need landlord, or agent for agent listings.
export function canPost(user, deal, lister = "") {
  if (!user) return false;
  if (user.admin) return true;
  const r = rolesOf(user);
  if (deal === "stay") return r.includes("host");
  if (lister === "agent") return r.includes("agent");
  if (lister) return r.includes("landlord");
  return r.includes("landlord") || r.includes("agent");
}
export const canPostAny = (user) => !!user && (user.admin || ["landlord", "host", "agent"].some((r) => rolesOf(user).includes(r)));

const stateTag = (s) => `<span class="ap-tag ap-${s}">${STATE_TEXT[s] || s}</span>`;
const roleCard = (r, st, cta) => `<div class="ap-role"><div><b>${ROLE_INFO[r].label}</b>${stateTag(st.state)}</div><p>${ROLE_INFO[r].desc}</p>
${st.state === "rejected" && st.note ? `<p class="ap-why"><b>Why:</b> ${esc(st.note)}</p>` : ""}${cta}</div>`;
const ctaFor = (r, st) => {
  if (st.state === "approved") return r === "host" ? `<a class="btn btn-sun sm" href="/post?deal=stay">Post a BnB</a>` : r === "landlord" ? `<a class="btn btn-sun sm" href="/post">Post a home</a>` : r === "agent" ? `<a class="btn btn-ghost sm" href="/agents/jobs">Open agent jobs</a>` : `<a class="btn btn-ghost sm" href="/movers/requests">Moving requests</a>`;
  if (st.state === "pending") return `<p class="small muted">We usually reply within one working day. We will email you.</p>`;
  if (st.state === "suspended") return `<p class="small muted">Contact us if you think this is a mistake.</p>`;
  const href = APPLY_ROLES.includes(r) ? `/apply?role=${r}` : ROLE_INFO[r].start;
  return `<a class="btn sm" href="${href}">${st.state === "none" ? "Apply" : "Apply again"}</a>`;
};
// The roles card on the account profile, and the page shown instead of the post form.
export async function rolesPanel(db, user) {
  const st = await roleState(db, user);
  return `<div class="ap-roles">${["landlord", "host", "agent", "mover"].map((r) => roleCard(r, st[r], ctaFor(r, st[r]))).join("")}</div>`;
}
export async function postGate(c, deal) {
  const { db, user } = c;
  const st = await roleState(db, user);
  const want = deal === "stay" ? ["host"] : deal ? ["landlord", "agent"] : ["landlord", "host", "agent"];
  const body = `<div class="wrap narrow-l ap"><h1>${deal === "stay" ? "Get approved to host BnBs" : "Get approved to list"}</h1>
<p class="muted">To keep scammers off Plug wa Keja, only people we have checked can post. Tell us who you are and show that you own or manage the place. We review it, usually within one working day, and then you can post.</p>
<div class="ap-roles">${want.map((r) => roleCard(r, st[r], ctaFor(r, st[r]))).join("")}</div>
<p class="small muted">Looking for a home? You do not need approval to search, save homes, message listers or book viewings.</p></div>`;
  return html(page({ title: "Get approved to list", body, user, noindex: true }));
}

// GET/POST /apply?role=landlord|host
export async function applyPage(c) {
  const { db, user } = c;
  const role = APPLY_ROLES.includes(c.url.searchParams.get("role")) ? c.url.searchParams.get("role") : "landlord";
  if (!user) return redirect(`/signup?next=${encodeURIComponent("/apply?role=" + role)}`);
  const st = (await roleState(db, user))[role];
  let err = "", v = { phone: user.phone ? "0" + String(user.phone).slice(3) : "", legal_name: user.name };
  if (c.req.method === "POST") {
    if (st.state === "approved") return redirect(role === "host" ? "/post?deal=stay" : "/post");
    if (st.state === "pending") return redirect(`/apply?role=${role}`);
    const f = await c.req.formData();
    const g = (k, n = 120) => String(f.get(k) || "").trim().slice(0, n);
    v = { legal_name: g("legal_name", 80), id_type: g("id_type"), id_number: g("id_number", 20).toUpperCase().replace(/\s/g, ""), kra: g("kra", 12).toUpperCase().replace(/\s/g, ""),
      relation: g("relation"), location: g("location", 80), units: Math.min(500, parseInt(g("units")) || 0), about: g("about", 600), phone: g("phone", 16) };
    const docs = DOCS.map(([k]) => [k, f.get(k)]);
    err = v.legal_name.length < 3 ? "Enter your full name as it appears on your ID."
      : !ID_TYPES[v.id_type] ? "Choose the type of ID."
      : !(v.id_type === "national" ? /^\d{6,9}$/ : /^[A-Z0-9]{6,12}$/).test(v.id_number) ? (v.id_type === "national" ? "A national ID number has 6 to 9 digits." : "Check the ID number. Use letters and numbers only.")
      : v.kra && !/^[AP]\d{9}[A-Z]$/.test(v.kra) ? "A KRA PIN looks like A123456789B."
      : role === "landlord" && !v.kra ? "Landlords need a KRA PIN (it looks like A123456789B)."
      : !RELATION[role][v.relation] ? "Tell us how you are connected to the place."
      : v.location.length < 2 ? "Tell us where the place is, for example Kilimani, Nairobi."
      : !v.units ? `How many ${role === "host" ? "places do you host" : "homes do you want to list"}?`
      : docs.find(([, x]) => !x || typeof x !== "object" || !x.size) ? `Add all three: ${DOCS.map(([, t]) => t.toLowerCase()).join(", ")}.`
      : docs.find(([, x]) => x.size > MAX_DOC) ? "Each file must be under 1.9 MB. Photos taken on this page are shrunk for you; for a PDF, send a smaller scan."
      : docs.find(([, x]) => !/^image\/|^application\/pdf$/.test(x.type || "")) ? "Send photos (JPG or PNG) or a PDF."
      : !f.get("consent") ? "Please confirm the details are true." : "";
    if (await db.one("SELECT 1 AS y FROM role_apps WHERE user_id=? AND created>? AND status<>'approved' GROUP BY user_id HAVING COUNT(*)>=5", user.id, Date.now() - 86400000)) err = "You have sent several applications today. Please wait for our reply.";
    if (!err) {
      const now = Date.now();
      const { id } = await db.run("INSERT INTO role_apps (user_id,role,status,data,created) VALUES (?,?, 'pending', ?, ?)", user.id, role, JSON.stringify(v), now);
      for (const [k, x] of docs) await db.run("INSERT INTO kyc_docs (app_id,kind,mime,data) VALUES (?,?,?,?)", id, k, x.type, await x.arrayBuffer());
      const first = user.name.split(" ")[0];
      send(c, { to: user.email, from: "hello", subject: `We received your ${ROLE_INFO[role].label.toLowerCase().replace("bnb", "BnB")} application`, title: "Thank you, we are checking your details",
        lines: [`Hello ${first}, we received your application to list as a ${ROLE_INFO[role].label.toLowerCase().replace("bnb", "BnB")}.`, "Our team checks your ID and proof, usually within one working day. We will email you as soon as you are approved, and then you can post."], cta: ["See your application", `/apply?role=${role}`] });
      for (const a of await db.all("SELECT email FROM users WHERE admin=1 AND banned=0 LIMIT 10"))
        send(c, { to: a.email, from: "alerts", subject: `New ${ROLE_INFO[role].label} application`, title: "An application is waiting", lines: [`${user.name} applied to list as a ${ROLE_INFO[role].label.toLowerCase().replace("bnb", "BnB")} (${v.location}).`], cta: ["Review applications", "/admin/applications"] });
      await notifyAdmins(c, { title: `New ${ROLE_INFO[role].label.toLowerCase().replace("bnb", "BnB")} application`, body: `${user.name} · ${v.location}`, url: "/admin/applications" });
      return redirect(`/apply?role=${role}&sent=1`);
    }
  }
  const other = role === "host" ? "landlord" : "host";
  const head = `<p class="ap-switch">Applying as <b>${ROLE_INFO[role].label}</b> · <a href="/apply?role=${other}">Apply as ${ROLE_INFO[other].label.toLowerCase().replace("bnb", "BnB")} instead</a></p>`;
  if (st.state !== "none" && st.state !== "rejected" && st.state !== "revoked") {
    const msg = st.state === "approved" ? `You are approved as a ${ROLE_INFO[role].label.toLowerCase().replace("bnb", "BnB")}.` : st.state === "pending" ? "We have your details and are checking them. We will email you, usually within one working day." : "";
    const body = `<div class="wrap narrow ap"><h1>${st.state === "approved" ? "You are approved" : "Application received"}</h1>${c.url.searchParams.get("sent") ? `<p class="note">Thank you. Your application was sent.</p>` : ""}
<div class="ap-status">${stateTag(st.state)}<p>${msg}</p>${ctaFor(role, st)}</div>
<p><a href="/account#profile">Back to your account</a></p></div>`;
    return html(page({ title: "Your application", body, user, noindex: true }));
  }
  const rel = RELATION[role];
  const body = `<div class="wrap narrow-l ap"><h1>${role === "host" ? "Apply to host BnBs" : "Apply to list homes"}</h1>
<p class="muted">Only people we have checked can post on Plug wa Keja. This keeps fake listings and deposit scams off the site. It takes about five minutes; we review it within one working day.</p>
${head}
${st.state === "rejected" || st.state === "revoked" ? `<p class="note note-warn"><b>${st.state === "revoked" ? "Our team removed this role." : "Your last application was not approved."}</b> ${esc(st.note || "")} ${st.state === "revoked" ? "You can apply again with up-to-date details." : "You can fix it and send it again."}</p>` : ""}
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
<form method="post" action="/apply?role=${role}" enctype="multipart/form-data" class="form ap-form" id="apform">
<fieldset><legend>About you</legend>
${field("Full name as on your ID", `<input name="legal_name" required maxlength="80" autocomplete="name" value="${esc(v.legal_name || "")}">`)}
<div class="f2">${field("Type of ID", `<select name="id_type" required>${Object.entries(ID_TYPES).map(([k, t]) => `<option value="${k}"${v.id_type === k ? " selected" : ""}>${t}</option>`).join("")}</select>`)}
${field("ID number", `<input name="id_number" required maxlength="20" autocomplete="off" value="${esc(v.id_number || "")}">`)}</div>
<div class="f2">${field(`KRA PIN${role === "host" ? " (optional)" : ""}`, `<input name="kra" maxlength="12" placeholder="A123456789B" autocomplete="off"${role === "landlord" ? " required" : ""} value="${esc(v.kra || "")}">`, "We do not share it. It confirms you are a real taxpayer.")}
${field("Phone (M-Pesa number)", `<input name="phone" type="tel" readonly value="${esc(v.phone || "")}">`, `Change it on <a href="/account#profile">your profile</a>.`)}</div></fieldset>
<fieldset><legend>The place</legend>
<div class="f"><span>How are you connected to it?</span><div class="ap-radios">${Object.entries(rel).map(([k, t]) => `<label class="chk"><input type="radio" name="relation" value="${k}" required${v.relation === k ? " checked" : ""}> ${t}</label>`).join("")}</div></div>
<div class="f2">${field("Where is it?", `<input name="location" required maxlength="80" placeholder="e.g. Kilimani, Nairobi" value="${esc(v.location || "")}">`)}
${field(role === "host" ? "How many places do you host?" : "How many homes will you list?", `<input name="units" type="number" min="1" max="500" required value="${esc(v.units || "")}">`)}</div>
${field("Anything we should know? (optional)", `<textarea name="about" rows="3" maxlength="600" placeholder="${role === "host" ? "e.g. Two furnished apartments I host on weekends" : "e.g. A block of 12 bedsitters I manage for my family"}">${esc(v.about || "")}</textarea>`)}</fieldset>
<fieldset><legend>Documents</legend><p class="small muted">Only our review team can see these. Photos are shrunk on your phone before upload.</p>
${DOCS.map(([k, t, h]) => field(t, `<input type="file" name="${k}" required accept="image/*,application/pdf"${k === "selfie" ? ' capture="user"' : ""} data-up data-shrink data-max-mb="1.9">`, h)).join("")}</fieldset>
<label class="chk"><input type="checkbox" name="consent" value="1" required> The details are true and the documents are mine. I agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy notice</a>.</label>
<button class="btn btn-sun">Send for review</button></form></div>`;
  return html(page({ title: role === "host" ? "Apply to host BnBs" : "Apply to list homes", body, user, noindex: true }));
}

// GET /kyc/doc/:id: admins only, never cached.
export async function kycDoc(c, id) {
  if (!c.user?.admin) return null;
  const d = await c.db.one("SELECT d.mime, d.data, d.kind, d.app_id FROM kyc_docs d WHERE d.id=?", id);
  if (!d) return null;
  // Every time someone opens an ID document it is recorded (privacy notice).
  await c.db.run("INSERT INTO audit (admin_id,action,target,created) VALUES (?,?,?,?)", c.user.id, "viewed ID document", `${d.kind} of application #${d.app_id}`, Date.now());
  return new Response(d.data, { headers: { "content-type": d.mime || "application/octet-stream", "cache-control": "private, no-store", "x-robots-tag": "noindex", "content-disposition": "inline" } });
}

// Admin tab: applications waiting, with their documents, and approve / reject.
export async function adminTab(c) {
  const { db } = c, q = c.url.searchParams;
  const status = ["pending", "approved", "rejected", "revoked"].includes(q.get("status")) ? q.get("status") : "pending";
  const apps = await db.all(`SELECT a.*, u.name, u.email, u.phone, u.created AS joined, u.roles,
    (SELECT COUNT(*) FROM listings l WHERE l.user_id=u.id) AS listings,
    (SELECT COUNT(*) FROM role_apps b WHERE b.user_id=a.user_id AND b.id<>a.id) AS earlier
    FROM role_apps a JOIN users u ON u.id=a.user_id WHERE a.status=? ORDER BY a.created ${status === "pending" ? "ASC" : "DESC"} LIMIT 100`, status);
  const docs = apps.length ? await db.all(`SELECT id, app_id, kind, mime FROM kyc_docs WHERE app_id IN (${apps.map(() => "?").join(",")})`, ...apps.map((a) => a.id)) : [];
  const counts = Object.fromEntries((await db.all("SELECT status, COUNT(*) AS n FROM role_apps GROUP BY status")).map((r) => [r.status, r.n]));
  const filt = `<p class="ap-filt">${["pending", "approved", "rejected", "revoked"].map((s) => `<a href="/admin/applications?status=${s}"${s === status ? ' aria-current="true"' : ""}>${STATE_TEXT[s]} (${counts[s] || 0})</a>`).join(" · ")}</p>`;
  const kindName = Object.fromEntries(DOCS.map(([k, t]) => [k, t]));
  const card = (a) => {
    let d = {}; try { d = JSON.parse(a.data || "{}"); } catch {}
    const mine = docs.filter((x) => x.app_id === a.id);
    return `<article class="ap-card"><div class="ap-card-h"><div><b>${esc(a.name)}</b> applied as <b>${ROLE_INFO[a.role]?.label || a.role}</b> ${stateTag(a.status)}
<div class="small muted">${esc(a.email)} · +${esc(String(a.phone || ""))} · joined ${ago(a.joined)} · sent ${ago(a.created)} · ${a.listings} listings · ${a.earlier} earlier applications</div></div></div>
${d.legal_name ? `<dl class="ap-dl"><div><dt>Name on ID</dt><dd>${esc(d.legal_name)}</dd></div><div><dt>${ID_TYPES[d.id_type] || "ID"}</dt><dd>${esc(d.id_number || "")}</dd></div><div><dt>KRA PIN</dt><dd>${esc(d.kra || "Not given")}</dd></div>
<div><dt>Connection</dt><dd>${esc(RELATION[a.role]?.[d.relation] || d.relation || "")}</dd></div><div><dt>Where</dt><dd>${esc(d.location || "")}</dd></div><div><dt>How many</dt><dd>${esc(String(d.units || ""))}</dd></div></dl>
${d.about ? `<p class="small">${esc(d.about)}</p>` : ""}` : `<p class="small muted">${esc(a.note || "")}</p>`}
${!mine.length && a.status !== "pending" && a.decided && a.decided < Date.now() - 90 * 86400000 ? `<p class="small muted">The documents were deleted 90 days after the decision, as our privacy notice promises.</p>` : ""}
${mine.length ? `<div class="ap-docs">${mine.map((x) => `<a href="/kyc/doc/${x.id}" target="_blank" rel="noopener">${/^image\//.test(x.mime) ? `<img src="/kyc/doc/${x.id}" alt="${esc(kindName[x.kind] || x.kind)}" loading="lazy">` : `<span class="ap-pdf">PDF</span>`}<small>${esc(kindName[x.kind] || x.kind)}</small></a>`).join("")}</div>` : ""}
${a.status === "pending" ? `<form method="post" class="ap-act"><input type="hidden" name="id" value="${a.id}"><input name="note" maxlength="300" placeholder="Reason if you reject, e.g. The ID photo is blurred"><button class="btn btn-sun sm" name="act" value="approve">Approve</button><button class="btn btn-ghost sm" name="act" value="reject">Reject</button></form>`
    : a.status === "approved" ? `<form method="post" class="ap-act"><input type="hidden" name="id" value="${a.id}"><input name="note" maxlength="300" placeholder="Reason for removing"><button class="btn btn-ghost sm" name="act" value="revoke" data-confirm="Remove this role? They will not be able to post new listings.">Remove role</button></form>`
    : a.note ? `<p class="small"><b>Reason:</b> ${esc(a.note)}</p>` : ""}</article>`;
  };
  return `<h2>Applications to list</h2><p class="small muted">Check that the name and photo on the ID match the selfie, the ID number looks right, and the proof names the applicant or carries the owner's signed permission. Approving lets them post; every listing is still reviewed.</p>
${filt}${apps.length ? apps.map(card).join("") : empty(status === "pending" ? "No applications are waiting." : "Nothing here.")}`;
}

export async function adminAct(c, f, log) {
  const { db, user } = c, now = Date.now();
  const a = String(f.get("act") || ""), id = +f.get("id") || 0, note = String(f.get("note") || "").trim().slice(0, 300);
  const app = await db.one("SELECT a.*, u.name, u.email FROM role_apps a JOIN users u ON u.id=a.user_id WHERE a.id=?", id);
  if (!app) return redirect("/admin/applications");
  const first = String(app.name || "").split(" ")[0], label = ROLE_INFO[app.role]?.label.toLowerCase().replace("bnb", "BnB") || app.role;
  if (a === "approve" && app.status === "pending") {
    await db.run("UPDATE role_apps SET status='approved', note=?, decided=?, admin_id=? WHERE id=?", note || null, now, user.id, id);
    const u = await db.one("SELECT id, role, roles FROM users WHERE id=?", app.user_id);
    await addRoles(db, u, [app.role]);
    await db.run("UPDATE users SET role=?, verified=1 WHERE id=?", app.role, app.user_id);
    // An approved host has passed our ID check, so their BnBs may go live.
    if (app.role === "host") {
      await db.run("UPDATE users SET kyc_status='approved', kyc_at=? WHERE id=?", now, app.user_id);
      await db.run("UPDATE listings SET note=NULL WHERE user_id=? AND status='pending' AND note='Host ID check needed'", app.user_id);
    }
    const start = app.role === "host" ? "/post?deal=stay" : "/post";
    send(c, { to: app.email, from: "hello", subject: `You are approved as a ${label} on Plug wa Keja`, title: "You are approved", lines: [`Hello ${first}, we checked your details and you can now post on Plug wa Keja as a ${label}.`, "Each listing is still checked by our team before it goes live."], cta: [app.role === "host" ? "Post your BnB" : "Post your home", start] });
    await notify(c, app.user_id, { kind: "ok", title: `You are approved as a ${label}`, body: "You can now post. Each listing is still checked before it goes live.", url: start });
    await log(`approved ${app.role} application #${id}`);
  }
  if (a === "reject" && app.status === "pending") {
    const why = note || "We could not confirm your details from the documents you sent.";
    await db.run("UPDATE role_apps SET status='rejected', note=?, decided=?, admin_id=? WHERE id=?", why, now, user.id, id);
    send(c, { to: app.email, from: "hello", subject: "Your application needs a change", title: "We could not approve you yet", lines: [`Hello ${first}, we could not approve your application to list as a ${label}.`, `Reason: ${why}`, "You can fix it and send it again."], cta: ["Apply again", `/apply?role=${app.role}`] });
    await notify(c, app.user_id, { kind: "warn", title: `Your ${label} application was not approved`, body: `Reason: ${why} You can fix it and apply again.`, url: `/apply?role=${app.role}` });
    await log(`rejected ${app.role} application #${id}`);
  }
  if (a === "revoke" && app.status === "approved") {
    await db.run("UPDATE role_apps SET status='revoked', note=?, decided=?, admin_id=? WHERE id=?", note || "Removed by our team", now, user.id, id);
    await removeRole(db, app.user_id, app.role);
    await notify(c, app.user_id, { kind: "warn", title: `Your ${label} role was removed`, body: note || "Contact us if you think this is a mistake. You can apply again.", url: `/apply?role=${app.role}` });
    await log(`removed ${app.role} role, application #${id}`);
  }
  return redirect("/admin/applications" + (app.status !== "pending" ? `?status=${app.status}` : ""));
}


// Admin tab "Roles change": who the switch to applications affects, and the button that applies it.
export async function rolloutTab(c) {
  const r = await c.db.rolesChangeReport(), q = c.url.searchParams;
  const label = (x) => ROLE_INFO[x]?.label || x;
  if (r.done) return `<h2>Roles change</h2>${q.get("done") ? `<p class="note">Done. A restore point was saved first.</p>` : ""}
<p>Applied on ${new Date(+r.done).toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}. Accounts now hold only the roles our team has approved, and people who lost a role were told in their notifications how to apply.</p>`;
  const rows = r.sample.map((u) => `<tr><td>${esc(u.name)}<br><small class="muted">${esc(u.email)}</small></td><td>${u.lose.map(label).join(", ")}</td><td>${u.live || ""}</td></tr>`).join("");
  return `<h2>Roles change: review before switching on</h2>
<p>New sign-ups already start as "looking for a home" and must apply to list. Existing accounts still have the roles they ticked themselves until you switch this on. When you do:</p>
<ul><li>Each account keeps only what it has earned: landlord or host if it has posted such a listing, host if it passed the ID check, agent or mover if our team approved it.</li>
<li>Everyone who loses a role gets a notification explaining how to apply for it.</li><li>Live listings stay live. Their owners keep the roles they need to manage them.</li>
<li>A restore point is saved first, so it can be undone from Backups.</li></ul>
<div class="stats"><div><b>${r.users}</b><span>accounts</span></div><div><b>${r.affected}</b><span>would lose a role</span></div>
${Object.entries(r.byRole).map(([k, n]) => `<div><b>${n}</b><span>lose ${esc(label(k).toLowerCase().replace("bnb", "BnB"))}</span></div>`).join("")}</div>
${r.affected ? `<table class="tbl"><thead><tr><th>Account</th><th>Would lose</th><th>Live or waiting listings</th></tr></thead><tbody>${rows}</tbody></table>${r.affected > r.sample.length ? `<p class="small muted">Showing the first ${r.sample.length} of ${r.affected}.</p>` : ""}` : empty("No account would lose a role.")}
<form method="post" class="form" style="margin-top:16px"><input type="hidden" name="act" value="apply"><label class="chk"><input type="checkbox" name="sure" value="1" required> I have reviewed the list above</label>
<button class="btn btn-sun" data-busy="Switching on the roles change…">Switch on the roles change</button></form>`;
}
export async function rolloutAct(c, f, log) {
  if (f.get("act") !== "apply" || !f.get("sure")) return redirect("/admin/roles");
  const r = await c.db.rolesChangeReport();
  if (r.done) return redirect("/admin/roles");
  await c.db.restorePointNow({ label: "Before the roles change", by: c.user.id });
  await c.db.applyRolesChange();
  await log(`switched on the roles change (${r.affected} accounts lost a role)`);
  return redirect("/admin/roles?done=1");
}
