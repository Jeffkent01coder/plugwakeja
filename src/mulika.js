// Mulika Mwizi: a moderated forum where people share house-hunting scam stories, plus a number checker.
// Every story waits for an admin before it goes live; admins can edit, approve, reject or delete
// stories and delete comments. Public pages show phone numbers partly hidden and never show
// screenshots or the reporter's contact details.
import { page, esc, kes, ago, field, opts, empty, plural } from "./ui.js";
import { html, redirect, cleanPhone } from "./auth.js";

export const KINDS = [
  ["viewing", "Took a viewing fee, then disappeared"], ["deposit", "Took a deposit for a house that was not theirs"],
  ["fake", "Fake or non-existent house"], ["agent", "Fake agent or caretaker"], ["booking", "Booking or “goodwill” fee scam"],
  ["sale", "Land or house sale fraud"], ["mover", "Moving scam"], ["other", "Other"],
];
const KIND = Object.fromEntries(KINDS);
export const WHERE = [["facebook", "Facebook"], ["whatsapp", "WhatsApp"], ["tiktok", "TikTok"], ["telegram", "Telegram"], ["instagram", "Instagram"], ["x", "X (Twitter)"], ["site", "House Hunting Kenya"], ["street", "In person / signboard"], ["other", "Other"]];
const WHERE_ = Object.fromEntries(WHERE);

export const normNumber = (v) => {
  const d = String(v || "").replace(/\D/g, "");
  return cleanPhone(v) || (d.length >= 5 && d.length <= 8 ? d : "");
};
const show = (n) => (n.startsWith("254") ? "0" + n.slice(3) : n);
const mask = (n) => { const s = show(n); return s.length > 6 ? `${s.slice(0, 4)} ••• ${s.slice(-3)}` : `${s.slice(0, 2)}•••`; };
const author = (r) => (r.anon || !r.uname ? "Anonymous" : `${r.uname.split(" ")[0]} ${(r.uname.split(" ")[1] || "").charAt(0)}${(r.uname.split(" ")[1] || "") ? "." : ""}`);
const para = (t) => esc(t).replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>");
// Hide full phone numbers typed inside public text (comments): 0712 345 678 -> 0712 ••• 678
const maskText = (t) => String(t).replace(/(\+?254|0)([17]\d{2})[\s-]?\d{3}[\s-]?(\d{3})/g, (m, a, b, c) => `0${b} ••• ${c}`);

const RULES = `<div class="box"><h3>Forum rules</h3><ul class="small">
<li>Tell only what happened to you, truthfully. False stories get your account closed.</li>
<li>No home addresses, ID numbers, family details or photos of people.</li>
<li>No insults or threats. Report it, do not fight it.</li>
<li>Every story is checked by our team before it is published.</li></ul></div>`;

const POLICE = `<div class="box"><h3>Also report to the police</h3><p class="small">Fichua kwa DCI (free, anonymous): call <a href="tel:0800722203">0800 722 203</a> or WhatsApp <a href="https://wa.me/254709570000" target="_blank" rel="noopener">0709 570 000</a>. You can also report at any police station. Forward scam SMS to <b>333</b> if you use Safaricom.</p></div>`;

const adminDel = (c, kind, id, label = "Delete") => (c.user?.admin
  ? `<form method="post" action="/mulika-mwizi/mod" class="mm-mod"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="id" value="${id}"><button class="btn btn-ghost sm" name="act" value="delete" data-confirm="Delete this for good?">${label}</button></form>` : "");

// ---------- Forum home ----------
export async function page_(c) {
  const { db, user } = c;
  const raw = c.url.searchParams.get("check") || "";
  const pg = Math.max(1, parseInt(c.url.searchParams.get("page")) || 1);
  const num = raw ? normNumber(raw) : "";
  let result = "";
  if (raw) {
    if (!num) result = `<div class="note note-warn">That does not look like a Kenyan phone, till or paybill number. Try again, e.g. 0712 345 678.</div>`;
    else {
      const v = await db.one("SELECT COUNT(*) AS n, COALESCE(SUM(amount),0) AS lost, MAX(created) AS last, GROUP_CONCAT(DISTINCT kind) AS kinds, MIN(id) AS first FROM scam_reports WHERE number=? AND status='verified'", num);
      const p = (await db.one("SELECT COUNT(*) AS n FROM scam_reports WHERE number=? AND status='pending'", num)).n;
      result = v.n
        ? `<div class="mm-result bad"><h2>Warning: ${esc(show(num))} has ${plural(v.n, "confirmed story", "confirmed stories")}</h2><p>People reported losing about <b>${kes(v.lost)}</b> to this number, most recently ${ago(v.last)}. Reported as: ${String(v.kinds).split(",").map((k) => esc(KIND[k] || k)).join("; ")}.</p><p><b>Do not send money to this number.</b> <a href="/mulika-mwizi/${v.first}">Read the story</a></p></div>`
        : p ? `<div class="mm-result mid"><h2>${esc(show(num))} has a story waiting for review</h2><p>Our team has not confirmed it yet. Be very careful, and do not pay before you view the house and sign an agreement.</p></div>`
        : `<div class="mm-result ok"><h2>No stories about ${esc(show(num))} yet</h2><p>That does not prove the number is safe. Pay viewing fees only to verified agents, and never pay a deposit before you have seen the house and signed an agreement.</p></div>`;
    }
  }
  const per = 20;
  const posts = await db.all(`SELECT r.*, u.name AS uname, loc.name AS loc, (SELECT COUNT(*) FROM mm_comments m WHERE m.post_id=r.id AND m.hidden=0) AS nc
    FROM scam_reports r LEFT JOIN users u ON u.id=r.reporter_id LEFT JOIN locations loc ON loc.id=r.location_id WHERE r.status='verified' ORDER BY r.verified_at DESC LIMIT ${per} OFFSET ${(pg - 1) * per}`);
  const stats = await db.one("SELECT COUNT(*) AS n, COALESCE(SUM(amount),0) AS lost FROM scam_reports WHERE status='verified'");
  const mine = user ? await db.all("SELECT id, title, status, created FROM scam_reports WHERE reporter_id=? AND status<>'verified' ORDER BY created DESC LIMIT 5", user.id) : [];
  const body = `<section class="mm-hero"><div class="wrap"><p class="mm-kicker">Mulika Mwizi</p><h1>Mulika Mwizi scam forum</h1>
<p class="lead">Read moderated scam stories, share what happened to you, and check a number before you pay.</p>
<nav class="sort" aria-label="Scam forum shortcuts"><a href="#scam-stories">Read scam stories</a><a href="/mulika-mwizi/report">Share your story</a><a href="#scam-check">Check a number</a></nav>
<form id="scam-check" class="mm-check" method="get" action="/mulika-mwizi"><input name="check" inputmode="tel" placeholder="Phone, till or paybill number" value="${esc(raw)}" aria-label="Number to check" required><button class="btn btn-sun">Check number</button></form>
</div></section>
<div class="wrap sec">${result}
${mine.length ? `<div class="note">Your stories: ${mine.map((m) => `<b>${esc(m.title || "Untitled")}</b> (${m.status === "pending" ? "waiting for review" : "not published"})`).join(", ")}</div>` : ""}
<div class="mm-grid"><section id="scam-stories"><div class="sec-h"><h2>Scam stories from house hunters</h2>${stats.n ? `<span class="muted small">${plural(stats.n, "story", "stories")} · about ${kes(stats.lost)} reported lost</span>` : ""}</div>
${posts.length ? `<div class="mm-list">${posts.map((r) => `<article class="mm-post"><a href="/mulika-mwizi/${r.id}"><h3>${esc(r.title || KIND[r.kind])}</h3></a>
<p class="mm-meta"><span class="mm-num">${esc(mask(r.number))}</span> · ${esc(KIND[r.kind] || r.kind)} · ${esc(WHERE_[r.platform] || r.platform)}${r.loc ? " · " + esc(r.loc) : ""}${r.amount ? ` · <b>${kes(r.amount)} lost</b>` : ""}</p>
<p>${esc(String(r.story).slice(0, 220))}${String(r.story).length > 220 ? "…" : ""}</p>
<p class="small muted">${esc(author(r))} · ${ago(r.created)} · ${plural(r.nc, "comment")} · ${plural(r.metoo || 0, "person", "people")} said “this happened to me too”</p></article>`).join("")}</div>
${stats.n > pg * per || pg > 1 ? `<nav class="pager">${pg > 1 ? `<a href="/mulika-mwizi?page=${pg - 1}">Newer</a>` : ""}${stats.n > pg * per ? `<a href="/mulika-mwizi?page=${pg + 1}">Older</a>` : ""}</nav>` : ""}`
    : empty("No stories yet. Were you scammed while house hunting? Share it to warn others.", `<a class="btn" href="/mulika-mwizi/report">Share your story</a>`)}</section>
<aside class="side"><div class="box warn"><h3>Signs of a house hunting scam</h3><ul class="small"><li>Asks for a booking or “goodwill” fee before you have seen the house</li><li>Asks for a viewing fee but is not a verified agent, or asks for more than the listed fee</li><li>The house is suddenly “taken” after you pay</li><li>Rent far below other homes in the area</li><li>Pressure to pay today because “many people want it”</li><li>The M-Pesa name does not match the landlord or agency</li><li>Refuses to show ID or an EARB registration number</li></ul></div>
${POLICE}${RULES}<div class="box"><h3>Named wrongly?</h3><p class="small">If a story about you is not true, <a href="/contact">contact us</a> with proof. We review every complaint.</p></div></aside></div></div>`;
  return html(page({ title: "Mulika Mwizi: expose house hunting scammers", desc: "Stories from Kenyan house hunters about scams, and a free check for phone, till and paybill numbers before you pay.", body, user, canonical: "/mulika-mwizi", origin: c.origin, noindex: !!raw || pg > 1 }));
}

// ---------- One story ----------
export async function post(c, id) {
  const { db, user } = c;
  const r = await db.one("SELECT r.*, u.name AS uname, loc.name AS loc, loc.town FROM scam_reports r LEFT JOIN users u ON u.id=r.reporter_id LEFT JOIN locations loc ON loc.id=r.location_id WHERE r.id=?", id);
  if (!r) return null;
  const owner = user && user.id === r.reporter_id;
  if (r.status !== "verified" && !owner && !user?.admin) return null;
  if (c.req.method === "POST") {
    if (!user) return redirect(`/login?next=/mulika-mwizi/${id}`);
    const f = await c.req.formData();
    if (f.get("act") === "metoo") {
      await db.run("UPDATE scam_reports SET metoo=COALESCE(metoo,0)+1 WHERE id=?", id);
    } else if (r.status === "verified") {
      const b = String(f.get("body") || "").trim().slice(0, 2000);
      const recent = (await db.one("SELECT COUNT(*) AS n FROM mm_comments WHERE user_id=? AND created>?", user.id, Date.now() - 3600000)).n;
      if (b.length >= 2 && recent < 20) await db.run("INSERT INTO mm_comments (post_id,user_id,body,created) VALUES (?,?,?,?)", id, user.id, maskText(b), Date.now());
    }
    return redirect(`/mulika-mwizi/${id}#comments`);
  }
  const comments = await db.all("SELECT m.*, u.name AS uname FROM mm_comments m LEFT JOIN users u ON u.id=m.user_id WHERE m.post_id=? AND m.hidden=0 ORDER BY m.created", id);
  const same = (await db.one("SELECT COUNT(*) AS n FROM scam_reports WHERE number=? AND status='verified' AND id<>?", r.number, id)).n;
  const body = `<div class="wrap narrow-l mm-story"><p class="crumbs"><a href="/mulika-mwizi">Mulika Mwizi</a></p>
${r.status !== "verified" ? `<p class="note note-warn">Not published. Status: <b>${esc(r.status)}</b>. Only you${user?.admin ? " and admins" : ""} can see this.</p>` : ""}
<h1>${esc(r.title || KIND[r.kind])}</h1>
<p class="mm-meta"><span class="mm-num">${esc(user?.admin ? show(r.number) : mask(r.number))}</span> · ${esc(KIND[r.kind] || r.kind)} · found on ${esc(WHERE_[r.platform] || r.platform)}${r.loc ? ` · ${esc(r.loc)}, ${esc(r.town)}` : ""}${r.amount ? ` · <b>${kes(r.amount)} lost</b>` : ""}${r.happened ? ` · ${esc(r.happened)}` : ""}</p>
<p class="small muted">Shared by ${esc(author(r))} · ${ago(r.created)}${same ? ` · <b>${plural(same, "other story", "other stories")}</b> about this number` : ""}</p>
<div class="mm-body"><p>${para(r.story)}</p></div>
<div class="mm-actions"><form method="post"><button class="btn btn-ghost sm" name="act" value="metoo">This happened to me too (${r.metoo || 0})</button></form>
<a class="btn btn-ghost sm" href="/mulika-mwizi?check=${esc(show(r.number))}">Check this number</a>
<a class="btn btn-ghost sm" href="https://wa.me/?text=${encodeURIComponent(`Beware of this house hunting scam: ${c.origin}/mulika-mwizi/${id}`)}" target="_blank" rel="noopener">Share on WhatsApp</a>
${user?.admin ? `<a class="btn btn-ghost sm" href="/admin/mulika?status=${r.status}#r${id}">Edit in admin</a>` : ""}${adminDel(c, "post", id, "Delete story")}</div>
<section id="comments" class="sec"><h2>${plural(comments.length, "comment")}</h2>
${comments.map((m) => `<div class="mm-c"><p class="small"><b>${esc(author({ uname: m.uname }))}</b> <span class="muted">${ago(m.created)}</span></p><p>${para(m.body)}</p>${adminDel(c, "comment", m.id)}</div>`).join("") || `<p class="muted">No comments yet.</p>`}
${r.status !== "verified" ? "" : user ? `<form method="post" class="form"><label class="f"><span>Add a comment</span><textarea name="body" rows="3" required maxlength="2000" placeholder="Did this happen to you too? Any tips for others?"></textarea></label><button class="btn btn-sun">Post comment</button><p class="small muted">Phone numbers in comments are partly hidden automatically. Follow the forum rules.</p></form>`
    : `<p><a class="btn" href="/login?next=/mulika-mwizi/${id}">Sign in to comment</a></p>`}</section>
${POLICE}</div>`;
  return html(page({ title: `${r.title || KIND[r.kind]} | Mulika Mwizi`, desc: String(r.story).slice(0, 150), body, user, canonical: `/mulika-mwizi/${id}`, noindex: r.status !== "verified", origin: c.origin }));
}

// ---------- Share a story ----------
export async function report(c) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/mulika-mwizi/report");
  if (c.req.method === "POST") {
    const f = await c.req.formData();
    const g = (k, n = 200) => String(f.get(k) || "").trim().slice(0, n);
    const number = normNumber(g("number"));
    const files = f.getAll("evidence").filter((x) => typeof x === "object" && x.size > 0).slice(0, 3);
    const err = !g("title", 120) ? "Please give your story a short title." : !number ? "Please enter the scammer's phone, till or paybill number." : g("story", 5000).length < 50 ? "Please tell us what happened (at least 50 characters)." : !f.get("truth") ? "Please confirm your story is true." : files.some((x) => x.size > 1900000 || !/^image\//.test(x.type)) ? "Screenshots must be images under 2 MB." : "";
    if (err) return reportForm(c, err);
    const recent = (await db.one("SELECT COUNT(*) AS n FROM scam_reports WHERE reporter_id=? AND created>?", user.id, Date.now() - 86400000)).n;
    if (recent >= 5) return reportForm(c, "You have shared several stories today. Please try again tomorrow.");
    const { id } = await db.run("INSERT INTO scam_reports (title,number,used_name,kind,platform,link,location_id,amount,happened,story,reporter_id,anon,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      g("title", 120), number, g("used_name", 100), KIND[g("kind")] ? g("kind") : "other", WHERE_[g("platform")] ? g("platform") : "other", g("link", 300), +g("location_id") || null,
      parseInt(g("amount").replace(/\D/g, "")) || 0, g("happened", 20), g("story", 5000), user.id, f.get("show_name") ? 0 : 1, Date.now());
    for (const x of files) await db.run("INSERT INTO scam_evidence (report_id,mime,data) VALUES (?,?,?)", id, x.type, await x.arrayBuffer());
    return html(page({ title: "Story received", user, noindex: true, body: `<div class="wrap narrow">${empty("Thank you for speaking up. Our team will review your story. You will see it on Mulika Mwizi once it is approved.", `<a class="btn" href="/mulika-mwizi">Back to Mulika Mwizi</a>`)}<p class="small">If you lost money, please also report to Fichua kwa DCI on 0800 722 203 (free).</p></div>` }));
  }
  return reportForm(c);
}

async function reportForm(c, err = "") {
  const locs = await c.db.all("SELECT id,name,town,level FROM locations WHERE hidden=0 ORDER BY town, level DESC, name");
  let lo = "", town = null;
  for (const o of locs) { if (o.town !== town) { if (town) lo += "</optgroup>"; town = o.town; lo += `<optgroup label="${esc(town)}">`; } lo += `<option value="${o.id}">${o.level === "town" ? "Other area in " + esc(o.name) : esc(o.name)}</option>`; }
  const body = `<div class="wrap narrow-l"><p class="mm-kicker">Mulika Mwizi</p><h1>Share your story</h1>
<p class="muted">Our team reads every story before it is published. Your contact details are never shown.</p>
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
<form method="post" enctype="multipart/form-data" class="form">
${field("Title", `<input name="title" required maxlength="120" placeholder="e.g. Paid KES 2,500 viewing fee in Ruaka, agent disappeared">`)}
${field("Scammer's phone, till or paybill number", `<input name="number" inputmode="tel" required placeholder="e.g. 0712 345 678">`, "Shown partly hidden on the forum. Anyone who types the full number in the checker sees the warning.")}
${field("Name they used or the M-Pesa name shown", `<input name="used_name" maxlength="100">`, "Only our review team sees this.")}
<div class="f2">${field("What happened", `<select name="kind">${opts(KINDS)}</select>`)}${field("Where you found them", `<select name="platform">${opts(WHERE)}</select>`)}</div>
${field("Link to the post or profile (optional)", `<input name="link" type="url" placeholder="https://">`, "Only our review team sees this.")}
<div class="f2">${field("Area of the house", `<select name="location_id"><option value="">Not sure</option>${lo}</select>`)}${field("Amount lost (KES)", `<input name="amount" inputmode="numeric" placeholder="0 if you did not pay">`)}</div>
${field("When it happened", `<input name="happened" type="date">`)}
${field("Your story", `<textarea name="story" rows="8" required maxlength="5000" placeholder="How you found the house, what they said, what you paid and what happened after. Stick to the facts."></textarea>`, "No home addresses, ID numbers or family details.")}
${field("Screenshots (up to 3)", `<input type="file" name="evidence" accept="image/*" multiple data-up data-max="3" data-shrink data-max-mb="1.9">`, "M-Pesa messages, chats or the advert. Only our review team sees them; they help us approve your story faster.")}
<label class="chk"><input type="checkbox" name="show_name" value="1"> Show my first name on the story (otherwise it says “Anonymous”)</label>
<label class="chk"><input type="checkbox" name="truth" value="1" required> My story is true. I understand false stories get my account closed.</label>
<button class="btn btn-sun wide">Send for review</button></form>${RULES}</div>`;
  return html(page({ title: "Share your story", body, user: c.user, noindex: true }), err ? 400 : 200);
}

export async function evidence(c, id) {
  if (!c.user?.admin) return null;
  const e = await c.db.one("SELECT mime,data FROM scam_evidence WHERE id=?", id);
  return e ? new Response(e.data, { headers: { "content-type": e.mime, "cache-control": "private, no-store" } }) : null;
}

// Admin delete from the public page
export async function mod(c) {
  if (!c.user?.admin) return null;
  const f = await c.req.formData();
  const id = +f.get("id"), kind = f.get("kind");
  if (kind === "comment") {
    const m = await c.db.one("SELECT post_id FROM mm_comments WHERE id=?", id);
    await c.db.run("DELETE FROM mm_comments WHERE id=?", id);
    await c.db.run("INSERT INTO audit (admin_id,action,target,created) VALUES (?,?,?,?)", c.user.id, "delete", `forum comment #${id}`, Date.now());
    return redirect(m ? `/mulika-mwizi/${m.post_id}#comments` : "/mulika-mwizi");
  }
  if (kind === "post") {
    await deletePost(c.db, id);
    await c.db.run("INSERT INTO audit (admin_id,action,target,created) VALUES (?,?,?,?)", c.user.id, "delete", `forum story #${id}`, Date.now());
  }
  return redirect("/mulika-mwizi");
}
const deletePost = (db, id) => db.tx([["DELETE FROM scam_evidence WHERE report_id=?", id], ["DELETE FROM mm_comments WHERE post_id=?", id], ["DELETE FROM scam_reports WHERE id=?", id]]);

// ---------- Admin tab ----------
export async function adminTab(c) {
  const st = c.url.searchParams.get("status") || "pending";
  if (st === "comments") {
    const cs = await c.db.all("SELECT m.*, u.name AS uname, u.phone, r.title FROM mm_comments m LEFT JOIN users u ON u.id=m.user_id LEFT JOIN scam_reports r ON r.id=m.post_id ORDER BY m.created DESC LIMIT 200");
    return tabNav(st) + (cs.length ? `<div class="rows">${cs.map((m) => `<div class="row"><div class="row-b"><span class="small muted">${esc(m.uname || "deleted user")} (+${esc(m.phone || "")}) on <a href="/mulika-mwizi/${m.post_id}#comments">${esc(m.title || "story")}</a> · ${ago(m.created)}</span><p>${esc(m.body)}</p></div>
<form method="post" class="row-a"><input type="hidden" name="id" value="${m.id}"><button class="btn btn-ghost sm" name="act" value="delcomment" data-confirm="Delete this comment?">Delete</button></form></div>`).join("")}</div>` : empty("No comments yet."));
  }
  const rows = await c.db.all(`SELECT r.*, u.name AS reporter, u.phone AS rphone, loc.name AS loc,
    (SELECT GROUP_CONCAT(id) FROM scam_evidence e WHERE e.report_id=r.id) AS ev,
    (SELECT id FROM users x WHERE x.phone=r.number) AS match_id,
    (SELECT COUNT(*) FROM scam_reports z WHERE z.number=r.number) AS same,
    (SELECT COUNT(*) FROM mm_comments m WHERE m.post_id=r.id) AS nc
    FROM scam_reports r LEFT JOIN users u ON u.id=r.reporter_id LEFT JOIN locations loc ON loc.id=r.location_id WHERE r.status=? ORDER BY r.created DESC LIMIT 100`, st);
  return tabNav(st) + `<p class="small muted">Read each story and its screenshots. You can correct the title and story (remove names of innocent people, addresses or insults) before you publish. Published stories show the number partly hidden.</p>
${rows.length ? `<div class="rows">${rows.map((r) => `<div class="row mm-adm" id="r${r.id}"><form method="post" class="row-b"><input type="hidden" name="id" value="${r.id}">
<label class="f"><span>Title</span><input name="title" value="${esc(r.title || "")}" maxlength="120"></label>
<label class="f"><span>Story</span><textarea name="story" rows="6" maxlength="5000">${esc(r.story)}</textarea></label>
<span><b>${esc(show(r.number))}</b>${r.used_name ? ` · used name: ${esc(r.used_name)}` : ""} · ${esc(KIND[r.kind] || r.kind)} · ${esc(WHERE_[r.platform] || r.platform)}${r.loc ? " · " + esc(r.loc) : ""} · ${kes(r.amount)} · happened ${esc(r.happened || "?")}</span>
${r.link ? `<span class="small"><a href="${esc(r.link)}" target="_blank" rel="noopener nofollow">${esc(r.link)}</a></span>` : ""}
<span class="small muted">By ${esc(r.reporter || "deleted user")} (+${esc(r.rphone || "")})${r.anon ? ", posting as Anonymous" : ""} · ${ago(r.created)} · ${plural(r.same, "story", "stories")} on this number · ${plural(r.nc, "comment")}${r.match_id ? ` · <b class="warn-t">number belongs to user #${r.match_id}</b> <a href="/admin/users?q=${esc(r.number.slice(3))}">open</a>` : ""}</span>
${r.ev ? `<span class="thumbs">${r.ev.split(",").map((e) => `<a href="/mulika-mwizi/evidence/${e}" target="_blank"><img src="/mulika-mwizi/evidence/${e}" alt="evidence"></a>`).join("")}</span>` : `<span class="small muted">No screenshots.</span>`}
<span class="row-a" style="justify-content:flex-start">${r.status !== "verified" ? `<button class="btn btn-sun sm" name="act" value="publish">Save and publish</button>` : `<button class="btn sm" name="act" value="save">Save changes</button><a class="btn btn-ghost sm" href="/mulika-mwizi/${r.id}" target="_blank">View</a>`}
${r.status !== "rejected" ? `<button class="btn btn-ghost sm" name="act" value="reject">${r.status === "verified" ? "Unpublish" : "Reject"}</button>` : ""}
<button class="btn btn-ghost sm" name="act" value="delete" data-confirm="Delete this story, its comments and screenshots for good?">Delete</button></span></form></div>`).join("")}</div>` : empty("Nothing here.")}`;
}
const tabNav = (st) => `<nav class="sort mt">${[["pending", "Waiting for review"], ["verified", "Published"], ["rejected", "Rejected"], ["comments", "Comments"]].map(([k, t]) => `<a href="/admin/mulika?status=${k}"${st === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav>`;

export async function adminAct(c, f) {
  const a = String(f.get("act")), id = +f.get("id");
  const title = String(f.get("title") || "").trim().slice(0, 120), story = String(f.get("story") || "").trim().slice(0, 5000);
  if ((a === "publish" || a === "save") && story) await c.db.run("UPDATE scam_reports SET title=?, story=? WHERE id=?", title || null, story, id);
  if (a === "publish") await c.db.run("UPDATE scam_reports SET status='verified', verified_at=? WHERE id=?", Date.now(), id);
  if (a === "reject") await c.db.run("UPDATE scam_reports SET status='rejected' WHERE id=?", id);
  if (a === "delete") await deletePost(c.db, id);
  if (a === "delcomment") await c.db.run("DELETE FROM mm_comments WHERE id=?", id);
}
