import { ROLE_INFO, cleanRoles, primaryRole, roleChecks, rolesOf, activeRole, hasRole, addRoles, setRoles } from "./roles.js";
import { identityApproved, PUBLIC_STAY } from "./stays.js";
import { canPost, canPostAny, postGate, rolesPanel, roleState } from "./apply.js";
// Sign up, sign in, account dashboard, posting and managing listings, enquiries.
import { page, esc, kes, ago, listingUrl, field, opts, empty, TYPES, TYPE_ONE, AMENITIES, LISTER, initials } from "./ui.js";
import { pushTo } from "./push.js";
import { googleOn, googleButton } from "./google.js";
import { hashPass, checkPass, startSession, redirect, html, cleanPhone, cleanEmail, sha256, cookie } from "./auth.js";
import { send } from "./mail.js";
import { listingJob } from "./jobs.js";
import { alertsSection, viewingsSection, notifyMatches } from "./tenant.js";
import { startChat } from "./inbox.js";
import { checkVideo, saveVideo, deleteVideo, videoFor, VIDEO_SECONDS, VIDEO_MAX } from "./video.js";

const DAY = 86400000;

const KINDS = [["owner", "I own the property"], ["caretaker", "I am the caretaker"], ["tenant", "I am the tenant moving out"]];

function signupBody(c, err, v, next) {
  const qs = c.url.searchParams;
  const roles = cleanRoles(v.roles || [...qs.getAll("roles"), ...qs.getAll("role")]);
  const q = next ? "&next=" + encodeURIComponent(next) : "";
  // Step 1: pick every role that fits. People often rent, own and host at the same time.
  if (!roles.length) return `<div class="wrap narrow-l"><h1>Create your free account</h1><p class="lead">What brings you to Plug wa Keja? Tick all that apply. You can add more later.</p>
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
<form method="get" action="/signup">${next ? `<input type="hidden" name="next" value="${esc(next)}">` : ""}${roleChecks(cleanRoles(qs.getAll("pick")))}
<button class="btn btn-sun wide">Continue</button></form>
<p>Already have an account? <a href="/login">Sign in</a></p></div>`;
  const role = primaryRole(roles), has = (r) => roles.includes(r);
  const extra = (has("tenant") ? `<fieldset><legend>What are you looking for? (optional)</legend>
${field("Estate or town", `<input name="where" placeholder="e.g. Kilimani" value="${esc(v.where || "")}">`)}
<div class="f2">${field("Rent or buy", `<select name="deal">${opts([["rent", "Rent"], ["sale", "Buy"]], v.deal || "rent")}</select>`)}
${field("Max budget (KES)", `<input name="budget" inputmode="numeric" value="${esc(v.budget || "")}">`)}</div></fieldset>` : "")
    + (has("landlord") ? field("Which describes you as a lister?", `<select name="kind">${opts(KINDS, v.kind || "owner")}</select>`, "Caretakers and tenants moving out can have one live listing at a time.") : "");
  const { head, lead, steps } = ROLE_INFO[role];
  const back = "/signup?" + new URLSearchParams([...roles.map((r) => ["pick", r]), ...(next ? [["next", next]] : [])]);
  return `<div class="wrap narrow"><p class="small">Joining as <b>${roles.map((r) => ROLE_INFO[r].label).join(" · ")}</b> · <a href="${esc(back)}">Change</a></p>
<h1>${head}</h1><p class="muted">${lead}</p>
${steps ? `<ol class="ob-steps">${steps.map((t, i) => `<li${i ? "" : ' class="on"'}>${t}</li>`).join("")}</ol>` : ""}
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
<form method="post" action="/signup" class="form"><input type="hidden" name="next" value="${next}">${roles.map((r) => `<input type="hidden" name="roles" value="${r}">`).join("")}
${field("Full name", `<input name="name" required autocomplete="name" value="${esc(v.name || "")}">`)}
${field("Email", `<input name="email" type="email" required autocomplete="email" value="${esc(v.email || "")}">`)}
${field("Phone (M-Pesa number)", `<input name="phone" type="tel" required placeholder="07XX XXX XXX" autocomplete="tel" value="${esc(v.phone || "")}">`, roles.length === 1 && has("tenant") ? "Shared only with listers you message." : "Shown only to signed-in users who open your listings.")}
${extra}
${field("Password", `<input name="password" type="password" minlength="8" required autocomplete="new-password">`, "At least 8 characters.")}
<label class="chk"><input type="checkbox" required> I agree to the <a href="/terms" target="_blank">terms</a> and <a href="/privacy" target="_blank">privacy notice</a>.</label>
<button class="btn btn-sun wide">${role === "tenant" ? "Create account" : "Create account and continue"}</button></form><p>Already have an account? <a href="/login">Sign in</a></p></div>`;
}

const authPage = (c, mode, err = "", v = {}) => {
  const next = esc(c.url.searchParams.get("next") || v.next || "");
  const g = googleOn(c.env) ? `<div class="g-sign">${googleButton(c.url.searchParams.get("next") || v.next || "/account")}<p class="small muted" style="text-align:center;margin:10px 0">or ${mode === "login" ? "sign in" : "sign up"} with your email</p></div>` : "";
  const body = mode === "login" ? `<div class="wrap narrow"><h1>Sign in</h1>${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
${c.url.searchParams.get("err") === "google" ? `<p class="note note-warn">Google sign-in is not available right now. Please use your email and password.</p>` : ""}${g}
<form method="post" action="/login" class="form"><input type="hidden" name="next" value="${next}">
${field("Email", `<input name="email" type="email" autocomplete="email" required value="${esc(v.email || "")}">`)}
${field("Password", `<input name="password" type="password" autocomplete="current-password" required>`)}
<p class="small" style="text-align:right;margin:-4px 0 12px"><a href="/forgot">Forgot password?</a></p>
<button class="btn btn-sun wide">Sign in</button></form>
<p>New here? <a href="/signup${next ? "?next=" + encodeURIComponent(next) : ""}">Create a free account</a></p></div>`
    : signupBody(c, err, v, next).replace("</h1>", "</h1>" + g);
  return page({ title: mode === "login" ? "Sign in" : "Create account", body, user: null, noindex: true });
};

const safeNext = (n) => (n && /^\/[^/\\]/.test(n) ? n : "/account");

export async function login(c) {
  if (c.req.method === "GET") return html(authPage(c, "login"));
  const f = await c.req.formData();
  const email = cleanEmail(f.get("email"));
  const u = email && await c.db.one("SELECT id,pass,banned FROM users WHERE email=?", email);
  if (!u || !(await checkPass(String(f.get("password") || ""), u.pass))) return html(authPage(c, "login", "Wrong email or password.", { email, next: f.get("next") }), 401);
  if (u.banned) return html(authPage(c, "login", "This account has been suspended. Contact us if you think this is a mistake."), 403);
  return redirect(safeNext(f.get("next")), { "set-cookie": await startSession(c.db, u.id, c.secure) });
}

export async function signup(c) {
  if (c.req.method === "GET") return html(authPage(c, "signup"));
  const f = await c.req.formData();
  const v = Object.fromEntries(["name", "email", "phone", "next", "kind", "where", "deal", "budget"].map((k) => [k, String(f.get(k) || "").trim()]));
  // "role" is the single choice older app versions send.
  v.roles = cleanRoles([...f.getAll("roles"), ...f.getAll("role")]);
  if (!v.roles.length) v.roles = ["tenant"];
  const email = cleanEmail(v.email), phone = cleanPhone(v.phone), pw = String(f.get("password") || "");
  const err = !v.name || v.name.length > 80 ? "Please enter your name." : !email ? "Please enter a valid email." : !phone ? "Please enter a 10-digit Kenyan mobile number, e.g. 0712 345 678." : pw.length < 8 ? "Password must be at least 8 characters." : "";
  if (err) return html(authPage(c, "signup", err, v), 400);
  if (await c.db.one("SELECT id FROM users WHERE email=?", email)) return html(authPage(c, "signup", "An account with this email already exists. Sign in instead.", v), 400);
  // Only "looking for a home" is granted at sign-up. Other ticked roles need an application an admin approves.
  const wants = v.roles, role = primaryRole(wants), roles = ["tenant"];
  const kind = wants.includes("landlord") && KINDS.some(([k]) => k === v.kind) ? v.kind : null;
  const budget = parseInt(v.budget.replace(/\D/g, "")) || 0, deal = v.deal === "sale" ? "sale" : "rent";
  const looking = wants.includes("tenant") && (v.where || budget) ? JSON.stringify({ where: v.where.slice(0, 60), deal, budget }) : null;
  const { id } = await c.db.run("INSERT INTO users (name,email,phone,role,roles,wants,pass,created,kind,looking) VALUES (?,?,?,?,?,?,?,?,?,?)", v.name, email, phone, "tenant", roles.join(","), wants.join(","), await hashPass(pw), Date.now(), kind, looking);
  const first = v.name.split(" ")[0];
  const welcome = {
    tenant: { lines: ["Your account is ready. You can now save homes, message listers and book viewings.", "Before you pay anyone, check their number on Mulika Mwizi."], cta: ["Browse homes", "/houses-for-rent/"] },
    landlord: { lines: ["Your account is ready. To list homes, send your ID and proof that you own or manage the place. We usually approve within one working day.", "Once approved, listing is free and takes four short steps."], cta: ["Apply to list", "/apply?role=landlord"] },
    agent: { lines: ["Your account is ready. Next, send your agent details so we can verify you.", "Verified agents get a badge on their listings and receive client requests."], cta: ["Send agent details", "/agents/join"] },
    mover: { lines: ["Your account is ready. Next, send your company details so we can verify you.", "Verified movers receive quote requests from people who are moving."], cta: ["Send company details", "/movers/join"] },
    host: { lines: ["Your account is ready. To host BnBs, send your ID, a selfie and proof you may host the place. We usually approve within one working day.", "Once approved, you can post your BnB."], cta: ["Apply to host", "/apply?role=host"] } }[role];
  const also = wants.filter((r) => r !== role && r !== "tenant").map((r) => ROLE_INFO[r].label);
  send(c, { to: email, from: "hello", subject: "Welcome to Plug wa Keja", title: `Karibu, ${first}`,
    ...welcome, lines: [...welcome.lines, ...(also.length ? [`You also asked to join as ${also.join(" and ")}. Your account page has the application for each.`] : [])] });
  const search = looking ? `/search?deal=${deal}${v.where ? "&loc=" + encodeURIComponent(v.where) : ""}${budget ? "&max=" + budget : ""}` : "";
  const next = v.next ? safeNext(v.next) : ROLE_INFO[role].start || search || "/houses-for-rent/";
  return redirect(next, { "set-cookie": await startSession(c.db, id, c.secure) });
}

export async function logout(c) {
  const t = cookie(c.req, "pk_s");
  if (t) await c.db.run("DELETE FROM sessions WHERE token=?", t);
  return redirect("/", { "set-cookie": "pk_s=; Path=/; Max-Age=0" });
}

// ---------- Posting ----------
export async function postForm(c, err = "", v = null) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/post");
  const editId = +c.url.searchParams.get("edit") || +v?.id || 0;
  const askDeal = c.url.searchParams.get("deal") || "";
  if (!editId && !(askDeal ? canPost(user, askDeal === "stay" ? "stay" : "rent") : canPostAny(user))) return postGate(c, askDeal);
  let l = v || {}, photos = [];
  if (editId && !v) {
    l = await db.one("SELECT * FROM listings WHERE id=?", editId);
    if (!l || (l.user_id !== user.id && !user.admin)) return redirect("/account");
    l.amen = JSON.parse(l.amenities || "[]");
  }
  // A new listing starts on the kind that fits: ?deal= from a link, or BnB when acting as a host.
  if (!editId && !v) { const d = c.url.searchParams.get("deal"); l.deal = ["rent", "sale", "stay"].includes(d) ? d : activeRole(user) === "host" || !canPost(user, "rent") ? "stay" : "rent"; }
  // Which kinds of listing and which "who is listing" options this account may use.
  const okHome = canPost(user, "rent"), okStay = canPost(user, "stay"), okAgent = canPost(user, "rent", "agent"), okLand = canPost(user, "rent", "owner");
  if (editId) photos = await db.all("SELECT id FROM photos WHERE listing_id=? ORDER BY ord", editId);
  const video = editId ? await videoFor(db, editId) : null;
  const locs = await db.all("SELECT id,name,town,level,lat,lng FROM locations WHERE hidden=0 ORDER BY town, level DESC, name");
  let lg = "", town = null;
  for (const o of locs) {
    if (o.town !== town) { if (town) lg += "</optgroup>"; town = o.town; lg += `<optgroup label="${esc(town)}">`; }
    lg += `<option value="${o.id}" data-lat="${o.lat}" data-lng="${o.lng}"${+l.location_id === o.id ? " selected" : ""}>${o.level === "town" ? esc(o.name) + " (other area)" : esc(o.name)}</option>`;
  }
  lg += "</optgroup>";
  const act = activeRole(user);
  const defLister = l.lister || (act === "agent" || (!canPost(user, "rent", "owner") && canPost(user, "rent", "agent")) ? "agent" : user.kind === "caretaker" ? "caretaker" : user.kind === "tenant" || (act === "tenant" && !hasRole(user, "landlord") && !hasRole(user, "host")) ? "tenant" : "owner");
  const amen = l.amen || [];
  const xs = l.extras && typeof l.extras === "object" ? l.extras : (() => { try { return JSON.parse(l.extras || "{}") || {}; } catch { return {}; } })();
  const stepped = !editId && !err;
  const body = `<div class="wrap narrow-l"><h1>${editId ? "Edit your listing" : "Post a property for free"}</h1>
<p class="muted">Every listing is checked by our team before it goes live, usually within a few hours.</p>
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
<form method="post" action="/post" enctype="multipart/form-data" class="form" id="postform"${stepped ? ' data-steps="4"' : ""}>
${editId ? `<input type="hidden" name="id" value="${editId}">` : ""}
<div class="st-head" hidden><div class="st-top"><b id="st-name">Photos</b><span id="st-count">Step 1 of 4</span></div><div class="st-bar"><i id="st-fill"></i></div></div>
<fieldset data-step="1" data-name="Photos"><legend>Photos</legend>
<p class="small muted">Start with photos. Homes with clear photos get more calls. They are shrunk on your phone before upload to save data.</p>
${photos.length ? `<div class="thumbs">${photos.map((p) => `<label><img src="/photo/${p.id}" alt=""><span class="chk"><input type="checkbox" name="remove" value="${p.id}"> Remove</span></label>`).join("")}</div>` : ""}
${field("Add photos", `<input type="file" name="photos" accept="image/*" multiple id="photoin" data-up data-max="12" data-cover data-shrink data-max-mb="1.9">`, "Up to 12 clear photos: living room, bedrooms, kitchen, bathroom and outside. Real photos only.")}
${video ? `<div class="vid-have"><video src="/video/${video.id}" controls preload="metadata" playsinline></video><label class="chk"><input type="checkbox" name="remove_video" value="1"> Remove this video</label></div>` : ""}
${field(video ? "Replace the video (optional)" : "Add a short video (optional)", `<input type="hidden" name="video_secs" id="videosecs"><input type="file" name="video" accept="video/*" id="videoin" data-up data-max-mb="25" data-max-secs="${VIDEO_SECONDS}" data-secs-into="videosecs">`, `A walk-through helps tenants decide. Up to ${VIDEO_SECONDS} seconds and ${VIDEO_MAX / 1048576} MB.`)}
</fieldset>
<fieldset data-step="2" data-name="The basics"><legend>The basics</legend>
<div class="f"><span>Who is listing?</span><div class="seg seg-3">${Object.entries(LISTER).filter(([k]) => k === "agent" ? okAgent || l.lister === k : okLand || okStay || l.lister === k).map(([k, t]) => `<label><input type="radio" name="lister" value="${k}"${defLister === k ? " checked" : ""}><span>${k === "owner" ? "Owner / landlord" : t}</span></label>`).join("")}</div></div>
<div data-show="agent">${field("EARB registration number / ID number", `<input name="earb" value="${esc(l.earb || "")}" placeholder="EARB number or national ID number">`, "We check it against the EARB register or the national register.")}</div>
<div data-show="agent">${field("Viewing fee (KES)", `<input name="viewing_fee" inputmode="numeric" value="${esc(l.viewing_fee ?? "")}" placeholder="0 for free viewing">`, "You set this. It is shown on the listing so tenants know the cost before they call.")}</div>
<div data-show="tenant"><label class="chk"><input type="checkbox" name="consent" value="1"${l.consent ? " checked" : ""}> The landlord or caretaker knows I am listing this house.</label></div>
<div data-show="caretaker"><label class="chk"><input type="checkbox" name="consent" value="1"${l.consent ? " checked" : ""}> The owner knows I am listing this house.</label></div>
<div class="seg seg-3">${okHome || l.deal === "rent" ? `<label><input type="radio" name="deal" value="rent"${!["sale", "stay"].includes(l.deal) ? " checked" : ""}><span>For rent</span></label>` : ""}${okHome || l.deal === "sale" ? `<label><input type="radio" name="deal" value="sale"${l.deal === "sale" ? " checked" : ""}><span>For sale</span></label>` : ""}${okStay || l.deal === "stay" ? `<label><input type="radio" name="deal" value="stay"${l.deal === "stay" ? " checked" : ""}><span>BnB</span></label>` : ""}</div>
${!okHome || !okStay ? `<p class="small muted">${okHome ? `To post BnBs, <a href="/apply?role=host">apply to host</a>.` : `To post homes to rent or sell, <a href="/apply?role=landlord">apply to list</a>.`}</p>` : ""}
<div data-deal="stay"><p class="small muted">BnBs are furnished places guests book by the night. Hosts complete a quick ID check before the place goes live.</p>
<div class="f2">${field("Guests (maximum)", `<select name="s_guests">${opts([1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 16].map((n) => [n, n]), xs.guests || 2)}</select>`)}
${field("Minimum stay", `<select name="s_min">${opts([[1, "1 night"], [2, "2 nights"], [3, "3 nights"], [7, "1 week"], [14, "2 weeks"], [30, "1 month"]], xs.min_nights || 1)}</select>`)}</div>
<div class="f2">${field("Check-in from", `<input name="s_in" maxlength="10" value="${esc(xs.checkin || "2 pm")}">`)}${field("Check-out by", `<input name="s_out" maxlength="10" value="${esc(xs.checkout || "11 am")}">`)}</div>
${field("House rules (optional)", `<textarea name="s_rules" rows="3" maxlength="600" placeholder="e.g. No smoking, no parties, quiet after 10 pm, ID needed at check-in">${esc(xs.rules || "")}</textarea>`)}</div>
${field("Type", `<select name="type" required>${opts(TYPES.filter(([s]) => s !== "houses").map(([s, , one]) => [s, one]), l.type || "apartments")}</select>`)}
<div class="f2">${field("Price (KES)", `<input name="price" inputmode="numeric" required value="${esc(l.price || "")}">`, "Monthly rent, full selling price, or price per night for BnBs.")}
${field("Deposit (rentals)", `<select name="deposit">${opts([[0, "Not stated"], [1, "1 month rent"], [2, "2 months rent"], [3, "3 months rent"]], l.deposit ?? 1)}</select>`)}</div>
<div class="f2">${field("Bedrooms", `<select name="bedrooms">${opts([[0, "Bedsitter / studio / none"], [1, 1], [2, 2], [3, 3], [4, 4], [5, "5+"]], l.bedrooms ?? 1)}</select>`)}
${field("Bathrooms", `<select name="bathrooms">${opts([[1, 1], [2, 2], [3, 3], [4, "4+"]], l.bathrooms ?? 1)}</select>`)}</div>
<label class="chk"><input type="checkbox" name="furnished" value="1"${l.furnished ? " checked" : ""}> Furnished</label>
<div class="f" data-deal="rent"><span>Other monthly charges for rentals (optional)</span><div class="f3">${[["water", "Water"], ["garbage", "Garbage"], ["service", "Service charge"]].map(([k, t]) => `<label class="f"><span class="small">${t}</span><input name="x_${k}" inputmode="numeric" placeholder="KES" value="${esc(xs[k] || "")}"></label>`).join("")}</div>
<small>Tenants see the true monthly cost. Listings with clear costs get more serious enquiries.</small></div></fieldset>
<fieldset data-step="3" data-name="The details"><legend>The details</legend>
${field("Title", `<input name="title" required maxlength="90" value="${esc(l.title || "")}" placeholder="e.g. Spacious 2 bedroom with balcony near Yaya Centre">`)}
${field("Description", `<textarea name="description" rows="6" required minlength="30" maxlength="4000" placeholder="What is great about it? Water, parking, security, distance to the stage, rules…">${esc(l.description || "")}</textarea>`, "At least 30 characters. Do not put your phone number here. Agents: do not name the building.")}
<div class="f"><span>What does it have?</span><div class="amen">${AMENITIES.map(([k, t]) => `<label class="chk"><input type="checkbox" name="amen" value="${k}"${amen.includes(k) ? " checked" : ""}> ${t}</label>`).join("")}</div></div></fieldset>
<fieldset data-step="3"><legend>Where is it?</legend>
${field("Estate or area", `<select name="location_id" id="locsel" required><option value="">Choose…</option>${lg}</select>`)}
<p class="small muted">Tap the map to place the pin on the building. <span data-show="agent">For agent listings, tenants see only a circle of about 400 m until they book a viewing with you.</span></p>
<div class="map map-pick" id="pickmap"></div><input type="hidden" name="lat" value="${esc(l.lat || "")}"><input type="hidden" name="lng" value="${esc(l.lng || "")}">
<div data-show="agent"><label class="chk"><input type="checkbox" name="exact_pin" value="1"${l.exact_pin && l.lister === "agent" ? " checked" : ""}> Show the exact building to everyone</label></div></fieldset>
<div data-step="4" data-name="Check and submit" class="st-last">
<div class="box st-sum" id="st-sum" hidden></div>
${editId ? "" : `<div class="f" data-hide="agent"><span>Who handles viewings?</span>
<label class="opt"><input type="radio" name="viewings" value="self" checked><span><b>I will show the house myself</b><small>Tenants message and call you directly.</small></span></label>
<label class="opt"><input type="radio" name="viewings" value="agent"><span><b>Assign a verified agent</b><small>Once the listing is live, the job is offered to three verified agents near the home. The first to accept handles viewings and enquiries for you.</small></span></label></div>`}
<label class="chk"><input type="checkbox" required> This listing is real, the price is correct, and I will not charge more than the viewing fee shown.</label>
<button class="btn btn-sun wide" id="postbtn">${editId ? "Save changes" : "Submit for review"}</button></div>
<div class="st-nav" hidden><button type="button" class="btn btn-ghost" id="st-back">Back</button><button type="button" class="btn btn-sun" id="st-next">Next</button></div>
</form></div>`;
  return html(page({ title: "Post a property", body, user, noindex: true,
    head: `<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" defer></script>` }), err ? 400 : 200);
}

export async function postSave(c) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/post");
  const f = await c.req.formData();
  const g = (k) => String(f.get(k) || "").trim();
  const id = +g("id") || 0;
  let old = null;
  if (id) {
    old = await db.one("SELECT * FROM listings WHERE id=?", id);
    if (!old || (old.user_id !== user.id && !user.admin)) return redirect("/account");
  }
  const v = {
    id, lister: LISTER[g("lister")] ? g("lister") : "owner", deal: ["sale", "stay"].includes(g("deal")) ? g("deal") : "rent",
    type: TYPE_ONE[g("type")] && g("type") !== "houses" ? g("type") : "apartments", title: g("title").slice(0, 90),
    price: parseInt(g("price").replace(/\D/g, "")) || 0, bedrooms: Math.min(5, +g("bedrooms") || 0), bathrooms: Math.min(4, +g("bathrooms") || 1),
    furnished: f.get("furnished") ? 1 : 0, description: g("description").slice(0, 4000), location_id: +g("location_id") || 0,
    lat: parseFloat(g("lat")), lng: parseFloat(g("lng")), exact_pin: 0, earb: g("earb").slice(0, 40), viewing_fee: g("lister") === "agent" ? parseInt(g("viewing_fee").replace(/\D/g, "")) || 0 : null, consent: f.get("consent") ? 1 : 0,
    extras: Object.fromEntries(["water", "garbage", "service"].map((k) => [k, Math.min(500000, parseInt(g("x_" + k).replace(/\D/g, "")) || 0)])),
    want_agent: !id && g("viewings") === "agent" && g("lister") !== "agent" ? 1 : 0,
    deposit: g("deal") !== "rent" ? null : Math.min(3, +g("deposit") || 0) || null,
    stay: { guests: Math.max(1, Math.min(16, +g("s_guests") || 2)), min_nights: Math.max(1, Math.min(30, +g("s_min") || 1)), checkin: g("s_in").slice(0, 10), checkout: g("s_out").slice(0, 10), rules: g("s_rules").slice(0, 600) },
    amen: f.getAll("amen").map(String).filter((a) => AMENITIES.some(([k]) => k === a)),
  };
  // Only approved listers may post: a host for BnBs, a landlord for homes, an agent for agent listings. Admins may edit anything.
  if (!canPost(user, v.deal, v.deal === "stay" ? "" : v.lister)) return postGate(c, v.deal);
  const loc = v.location_id && await db.one("SELECT * FROM locations WHERE id=?", v.location_id);
  const removed = f.getAll("remove").map(Number);
  const files = f.getAll("photos").filter((x) => typeof x === "object" && x.size > 0);
  const vfile = (() => { const x = f.get("video"); return typeof x === "object" && x && x.size > 0 ? x : null; })();
  const vsecs = parseFloat(g("video_secs")) || 0;
  const keep = id ? (await db.all("SELECT id FROM photos WHERE listing_id=?", id)).filter((p) => !removed.includes(p.id)).length : 0;
  const single = ["tenant", "caretaker"].includes(v.lister) && !user.admin
    ? (await db.one("SELECT COUNT(*) AS n FROM listings WHERE user_id=? AND lister IN ('tenant','caretaker') AND status IN ('live','pending') AND id<>?", user.id, id)).n : 0;
  const err = single ? "Caretakers and outgoing tenants can have one listing at a time. Mark your other listing as let, or delete it, then post this one."
    : !v.title ? "Please add a title." : !v.price ? "Please add the price." : !v.description || v.description.length < 30 ? "Please describe the property (at least 30 characters)." : !loc ? "Please choose the estate or area."
    : v.lister === "agent" && !v.earb ? "Agents must give their EARB registration number or ID number." : v.lister === "tenant" && !v.consent ? "Please confirm the landlord knows you are listing the house." : v.lister === "caretaker" && !v.consent ? "Please confirm the owner knows you are listing the house."
    : keep + files.length > 12 ? "You can have at most 12 photos." : files.some((x) => x.size > 1900000) ? "One photo is too large. Please use photos under 2 MB." : files.some((x) => !/^image\//.test(x.type)) ? "Photos must be images." : checkVideo(vfile, vsecs);
  if (err) return postForm(c, err, v);
  // Pin: must be within ~25 km of the chosen area, otherwise use the area centre.
  const near = Number.isFinite(v.lat) && Number.isFinite(v.lng) && Math.abs(v.lat - loc.lat) < 0.25 && Math.abs(v.lng - loc.lng) < 0.25;
  if (!near) { v.lat = loc.lat; v.lng = loc.lng; }
  v.exact_pin = v.lister === "agent" ? (f.get("exact_pin") ? 1 : 0) : 1;
  // Strip phone numbers and links from public text.
  const scrub = (s) => s.replace(/(\+?254|0)[\s-]?[17](?:[\s-]?\d){8}/g, "[number removed]").replace(/https?:\/\/\S+/g, "[link removed]");
  v.description = scrub(v.description); v.title = scrub(v.title); v.stay.rules = scrub(v.stay.rules);
  if (v.deal === "stay") v.furnished = 1;
  // Short-stay hosts must pass the ID check before their place can go live.
  const hostCheck = v.deal === "stay" && !await identityApproved(db, old?.user_id || user.id);
  if (v.lister === "agent" && v.earb) await db.run("UPDATE users SET earb=? WHERE id=?", v.earb, user.id);
  // Posting makes the role real: a BnB makes you a host, your own home to rent or sell makes you a landlord.

  // Duplicate photo check
  const hashes = await Promise.all(files.map(async (x) => sha256(await x.arrayBuffer())));
  let note = "";
  for (const h of hashes) {
    const d = await db.one("SELECT p.listing_id FROM photos p JOIN listings l ON l.id=p.listing_id WHERE p.hash=? AND l.user_id<>? LIMIT 1", h, user.id);
    if (d) { note = `Photo also used in listing #${d.listing_id}`; break; }
  }
  const auto = (await db.one("SELECT v FROM settings WHERE k='auto_approve'"))?.v === "1";
  const now = Date.now();
  if (hostCheck) note = note || "Host ID check needed";
  const status = hostCheck ? "pending" : user.admin ? "live" : auto && !note && (old?.status === "live" || !old) ? "live" : "pending";
  const cols = [v.lister, v.deal, v.type, v.title, v.description, v.price, v.bedrooms, v.bathrooms, v.furnished, v.location_id, v.lat, v.lng, v.exact_pin, JSON.stringify(v.amen), v.viewing_fee, v.deposit];
  let lid = id;
  if (id) {
    await db.run(`UPDATE listings SET lister=?,deal=?,type=?,title=?,description=?,price=?,bedrooms=?,bathrooms=?,furnished=?,location_id=?,lat=?,lng=?,exact_pin=?,amenities=?,viewing_fee=?,deposit=?,status=?,note=?,updated=? WHERE id=?`,
      ...cols, old.status === "live" && !note && !files.length && !vfile ? "live" : status, note || null, now, id);
    for (const r of removed) await db.run("DELETE FROM photos WHERE id=? AND listing_id=?", r, id);
  } else {
    lid = (await db.run(`INSERT INTO listings (lister,deal,type,title,description,price,bedrooms,bathrooms,furnished,location_id,lat,lng,exact_pin,amenities,viewing_fee,deposit,status,note,created,updated,expires,user_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...cols, status, note || null, now, now, now + 30 * DAY, user.id)).id;
  }
  let ord = keep;
  for (let i = 0; i < files.length; i++) {
    await db.run("INSERT INTO photos (listing_id,ord,mime,hash,data) VALUES (?,?,?,?,?)", lid, ord++, files[i].type, hashes[i], await files[i].arrayBuffer());
  }
  if (vfile) await saveVideo(db, lid, vfile, vsecs);
  else if (id && f.get("remove_video")) await deleteVideo(db, lid);
  const cover = await db.one("SELECT id FROM photos WHERE listing_id=? ORDER BY ord LIMIT 1", lid);
  await db.run("UPDATE listings SET cover=? WHERE id=?", cover?.id || null, lid);
  await db.run("UPDATE listings SET extras=? WHERE id=?", v.deal === "rent" ? JSON.stringify(v.extras) : v.deal === "stay" ? JSON.stringify(v.stay) : null, lid);
  if (!id && v.want_agent) { await db.run("UPDATE listings SET want_agent=1 WHERE id=?", lid); await listingJob(c, lid); }
  if (status === "live") await notifyMatches(c, lid);
  if (!id) send(c, { to: user.email, from: "hello", subject: status === "live" ? "Your listing is live on Plug wa Keja" : "We have your listing",
    title: status === "live" ? "Your listing is live" : "Your listing is being reviewed",
    lines: [`Hello ${user.name.split(" ")[0]}, we have "${v.title}".`, status === "live" ? "It is live now and tenants can message you." : "Our team checks every listing before it goes live, usually within a few hours. We will email you when it is live.", "Messages from tenants appear in your account."], cta: ["Open my listings", "/account#listings"] });
  return redirect(hostCheck ? `/host/verify?posted=${lid}` : `/account?posted=${lid}`);
}

export async function photo(c, id) {
  const p = await c.db.one("SELECT mime,data FROM photos WHERE id=?", id);
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(p.data, { headers: { "content-type": p.mime || "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "content-length": String(p.data.byteLength) } });
}

// ---------- Actions ----------
export async function listingAction(c) {
  const { db, user } = c;
  if (!user) return redirect("/login");
  const f = await c.req.formData();
  const id = +f.get("id"), act = String(f.get("act"));
  const l = await db.one("SELECT user_id,status,deal FROM listings WHERE id=?", id);
  if (!l || (l.user_id !== user.id && !user.admin)) return redirect("/account");
  const now = Date.now();
  if (act === "renew" && l.deal === "stay" && !await identityApproved(db, l.user_id)) return redirect(l.user_id === user.id ? "/host/verify" : "/account#listings");
  if (act === "renew" && !user.admin && !canPost(user, l.deal)) return redirect(`/apply?role=${l.deal === "stay" ? "host" : "landlord"}`);
  if (act === "renew") await db.run("UPDATE listings SET expires=?, updated=?, status=CASE WHEN status='taken' THEN 'live' ELSE status END WHERE id=?", now + 30 * DAY, now, id);
  if (act === "taken") await db.run("UPDATE listings SET status='taken', updated=? WHERE id=?", now, id);
  if (act === "delete") { await deleteVideo(db, id); await db.tx([["DELETE FROM photos WHERE listing_id=?", id], ["DELETE FROM listings WHERE id=?", id], ["DELETE FROM favourites WHERE listing_id=?", id]]); }
  return redirect("/account#listings");
}

export async function enquire(c) {
  const { user } = c;
  if (!user) return redirect("/login");
  const f = await c.req.formData();
  const r = await startChat(c, +f.get("listing"), f.get("message"));
  if (r.error) return html(page({ title: "Message not sent", body: `<div class="wrap narrow">${empty(r.error, `<a class="btn" href="/inbox">Open inbox</a>`)}</div>`, user }), 400);
  return redirect(`/inbox/${r.thread}?sent=1`);
}

export async function favourite(c) {
  const { db, user } = c;
  if (!user) return redirect("/login");
  const id = +(await c.req.formData()).get("listing");
  const had = await db.one("SELECT 1 AS y FROM favourites WHERE user_id=? AND listing_id=?", user.id, id);
  if (had) await db.run("DELETE FROM favourites WHERE user_id=? AND listing_id=?", user.id, id);
  else await db.run("INSERT OR IGNORE INTO favourites (user_id,listing_id) VALUES (?,?)", user.id, id);
  return redirect(c.req.headers.get("referer") || "/account");
}

export async function report(c) {
  const f = await c.req.formData();
  const kind = ["listing", "agent", "mover", "user"].includes(f.get("kind")) ? f.get("kind") : "listing";
  await c.db.run("INSERT INTO reports (kind,target_id,user_id,reason,created) VALUES (?,?,?,?,?)", kind, +f.get("target") || 0, c.user?.id || null, String(f.get("reason") || "").slice(0, 300), Date.now());
  return html(page({ title: "Thank you", body: `<div class="wrap narrow">${empty("Thank you. Our team will look at this report.", `<a class="btn" href="/">Back home</a>`)}</div>`, user: c.user, noindex: true }));
}

export async function contactSave(c) {
  const f = await c.req.formData();
  const msg = `${String(f.get("name") || "").slice(0, 80)} (${String(f.get("reply") || "").slice(0, 120)}): ${String(f.get("message") || "").slice(0, 2000)}`;
  await c.db.run("INSERT INTO reports (kind,target_id,user_id,reason,created) VALUES ('contact',0,?,?,?)", c.user?.id || null, msg, Date.now());
  return html(page({ title: "Message sent", body: `<div class="wrap narrow">${empty("Thank you. We will get back to you soon.", `<a class="btn" href="/">Back home</a>`)}</div>`, user: c.user, noindex: true }));
}

export async function profileSave(c) {
  const { db, user } = c;
  if (!user) return redirect("/login");
  const f = await c.req.formData();
  if (f.get("act") === "roles") {
    // Roles can be given up here; new ones need an application (apply.js), so additions go to it instead.
    const before = rolesOf(user), asked = cleanRoles(f.getAll("roles"));
    await setRoles(db, user, ["tenant", ...asked.filter((r) => before.includes(r))]);
    const added = asked.find((r) => !before.includes(r) && r !== "tenant");
    return redirect(added ? ROLE_INFO[added].start : "/account?saved=roles#profile");
  }
  if (f.get("act") === "delete") {
    if (String(f.get("confirm")) !== "DELETE") return redirect("/account?err=confirm#profile");
    const ids = (await db.all("SELECT id FROM listings WHERE user_id=?", user.id)).map((r) => r.id);
    for (const i of ids) await deleteVideo(db, i);
    const ops = ids.flatMap((i) => [["DELETE FROM photos WHERE listing_id=?", i], ["DELETE FROM favourites WHERE listing_id=?", i]]);
    ops.push(["DELETE FROM messages WHERE thread_id IN (SELECT id FROM threads WHERE client_id=? OR owner_id=?)", user.id, user.id], ["DELETE FROM threads WHERE client_id=? OR owner_id=?", user.id, user.id]);
    await db.tx([...ops, ["DELETE FROM listings WHERE user_id=?", user.id], ["DELETE FROM favourites WHERE user_id=?", user.id], ["DELETE FROM agents WHERE user_id=?", user.id],
      ["DELETE FROM movers WHERE user_id=?", user.id], ["DELETE FROM sessions WHERE user_id=?", user.id], ["DELETE FROM push_tokens WHERE user_id=?", user.id],
      // ID photos, selfies and ownership proof go with the account, as do its applications, notifications and reset links.
      ["DELETE FROM kyc_docs WHERE app_id IN (SELECT id FROM role_apps WHERE user_id=?)", user.id], ["DELETE FROM role_apps WHERE user_id=?", user.id],
      ["DELETE FROM notifications WHERE user_id=?", user.id], ["DELETE FROM password_resets WHERE user_id=?", user.id], ["DELETE FROM users WHERE id=?", user.id]]);
    return redirect("/", { "set-cookie": "pk_s=; Path=/; Max-Age=0" });
  }
  const name = String(f.get("name") || "").trim().slice(0, 80) || user.name;
  const phone = cleanPhone(f.get("phone")) || user.phone;
  await db.run("UPDATE users SET name=?, phone=? WHERE id=?", name, phone, user.id);
  const pw = String(f.get("password") || "");
  if (pw.length >= 8) await db.run("UPDATE users SET pass=? WHERE id=?", await hashPass(pw), user.id);
  return redirect("/account?saved=1#profile");
}

// ---------- Saved homes ----------
// A shortlist that shows what each home really costs: rent plus monthly charges, the cash needed to
// move in, or the minimum-stay price for BnBs. Homes that are no longer available sit apart below.
const num = (n) => Number(n || 0).toLocaleString("en-KE");
const jsonOf = (t) => { try { return JSON.parse(t || "{}") || {}; } catch { return {}; } };
const DEAL_NAME = { rent: "For rent", sale: "For sale", stay: "BnB" };
function savedCost(l) {
  const x = jsonOf(l.extras);
  if (l.deal === "rent") {
    const parts = [["Water", x.water], ["Garbage", x.garbage], ["Service charge", x.service]].filter(([, v]) => v > 0);
    const extra = parts.reduce((a, [, v]) => a + v, 0), month = l.price + extra;
    const dep = +l.deposit || 0, movein = month + dep * l.price;
    return { sort: month, html: `<div class="sv-bar" aria-hidden="true"><i class="r" style="flex:${l.price}"></i>${extra ? `<i class="x" style="flex:${extra}"></i>` : ""}</div>
<dl class="sv-dl"><div><dt>Each month</dt><dd>KES ${num(month)}</dd></div>${dep ? `<div><dt>To move in</dt><dd>KES ${num(movein)}</dd></div>` : ""}</dl>
<p class="sv-key"><span class="k r">Rent ${num(l.price)}</span>${parts.map(([t, v]) => `<span class="k x">${t} ${num(v)}</span>`).join("")}</p>
<p class="sv-fine">${extra ? "" : "No other monthly charges listed. Ask about water, garbage and service charge before you view. "}${dep ? `Moving in means the first month plus a ${dep}-month deposit.` : "Deposit not stated."}</p>` };
  }
  if (l.deal === "stay") {
    const n = +x.min_nights || 1;
    return { sort: l.price, html: `<dl class="sv-dl"><div><dt>Per night</dt><dd>KES ${num(l.price)}</dd></div>${n > 1 ? `<div><dt>Shortest stay, ${n} nights</dt><dd>KES ${num(l.price * n)}</dd></div>` : ""}</dl>
<p class="sv-fine">${x.guests ? `Up to ${x.guests} guests. ` : ""}${x.checkin ? `Check-in from ${esc(x.checkin)}.` : ""}</p>` };
  }
  return { sort: l.price, html: `<dl class="sv-dl"><div><dt>Asking price</dt><dd>KES ${num(l.price)}</dd></div></dl><p class="sv-fine">Do a land and title search before you pay anything.</p>` };
}
function savedSection(favs, now) {
  const ok = (l) => l.status === "live" && l.expires >= now;
  const open = favs.filter(ok), gone = favs.filter((l) => !ok(l));
  const what = (l) => l.type === "land" || l.type === "commercial" || !l.bedrooms ? TYPE_ONE[l.type] || "Home" : `${l.bedrooms} bedroom ${String(TYPE_ONE[l.type] || "home").toLowerCase()}`;
  const where = (l) => l.loc_name ? `${esc(l.loc_name)}${l.town && l.town !== l.loc_name ? ", " + esc(l.town) : ""}` : "";
  const similar = (l) => l.loc_slug ? (l.deal === "stay" ? `/short-stays/${l.loc_slug}/` : `/${TYPE_ONE[l.type] ? l.type : "houses"}-for-${l.deal === "sale" ? "sale" : "rent"}/${l.loc_slug}/`) : "/houses-for-rent/";
  const rm = (l, label) => `<form method="post" action="/favourite" class="sv-rm"><input type="hidden" name="listing" value="${l.id}"><button class="sv-x">${label}</button></form>`;
  const counts = Object.keys(DEAL_NAME).map((d) => [d, open.filter((l) => l.deal === d).length]).filter(([, n]) => n);
  const cards = open.map((l, i) => {
    const cost = savedCost(l), url = listingUrl(l);
    const fee = l.deal === "stay" ? "" : l.lister === "agent" && l.viewing_fee ? `Viewing fee KES ${num(l.viewing_fee)}` : "Free viewing";
    return `<article class="sv" data-deal="${l.deal}" data-cost="${cost.sort}" data-i="${i}">
<a class="sv-ph" href="${url}" tabindex="-1" aria-hidden="true">${l.cover ? `<img src="/photo/${l.cover}" alt="" loading="lazy" decoding="async">` : `<span class="noimg">No photo yet</span>`}<span class="sv-tag">${DEAL_NAME[l.deal] || ""}</span></a>
<div class="sv-b"><h3><a href="${url}">${esc(l.title)}</a></h3><p class="sv-where">${esc(what(l))}${where(l) ? ` in ${where(l)}` : ""}</p>
<div class="sv-cost">${cost.html}</div>
${fee ? `<p class="sv-fee${fee === "Free viewing" ? " free" : ""}">${fee}</p>` : ""}<div class="sv-act"><a class="btn btn-sun sm" href="${url}#${l.deal === "stay" ? "contact" : "viewing"}">${l.deal === "stay" ? "Ask about dates" : "Book a viewing"}</a><a class="btn btn-ghost sm" href="${url}#contact">Message</a>${rm(l, "Remove")}</div></div></article>`;
  }).join("");
  const goneRows = gone.map((l) => `<li class="sv-gone-r">${l.cover ? `<img src="/photo/${l.cover}" alt="" loading="lazy">` : `<span class="noimg sm"></span>`}<div><b>${esc(l.title)}</b><span>${l.status === "taken" ? (l.deal === "sale" ? "Sold" : "Let") : "No longer listed"}${where(l) ? ` in ${where(l)}` : ""}</span></div>
<a class="btn btn-ghost sm" href="${similar(l)}">Find similar${l.loc_name ? " in " + esc(l.loc_name) : ""}</a>${rm(l, "Remove")}</li>`).join("");
  if (!favs.length) return `<section id="saved" class="sec sv-sec"><h2>Saved homes</h2>${empty("Save homes while you search and they appear here with their full monthly cost, so you can compare before you book viewings.", `<a class="btn" href="/houses-for-rent/">Find homes to rent</a> <a class="btn btn-ghost" href="/short-stays/">Browse BnBs</a>`)}</section>`;
  return `<section id="saved" class="sec sv-sec"><div class="sv-h"><div><h2>Saved homes</h2><p class="muted">${open.length ? `${open.length} ${open.length === 1 ? "home" : "homes"} you can still view. Compare what each one really costs before you book.` : "None of your saved homes are available any more."}</p></div>
${open.length > 1 ? `<div class="sv-tools">${counts.length > 1 ? `<div class="sv-filt" role="group" aria-label="Show"><button type="button" data-f="" aria-pressed="true">All ${open.length}</button>${counts.map(([d, n]) => `<button type="button" data-f="${d}" aria-pressed="false">${DEAL_NAME[d]} ${n}</button>`).join("")}</div>` : ""}
<label class="sv-sort"><span>Sort</span><select><option value="">Newest listings first</option><option value="low">Lowest cost first</option><option value="high">Highest cost first</option></select></label></div>` : ""}</div>
${open.length ? `<div class="sv-grid">${cards}</div>` : ""}
${gone.length ? `<div class="sv-gone"><h3>No longer available</h3><p class="small muted">These homes have been let, sold or taken down. Remove them or look for similar ones nearby.</p><ul>${goneRows}</ul></div>` : ""}</section>`;
}

// ---------- Dashboard ----------
// Put the account page's sections in the order of the tabs for the role the user is acting as.
function orderSections(body, order) {
  const re = /<section id="([a-z]+)"[\s\S]*?<\/section>/g, found = [...body.matchAll(re)];
  if (found.length < 2) return body;
  const first = found[0].index, last = found.at(-1).index + found.at(-1)[0].length;
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? 99 : i; };
  const sorted = [...found].sort((a, b) => rank(a[1]) - rank(b[1])).map((m) => m[0]);
  return body.slice(0, first) + sorted.join("\n") + body.slice(last);
}
// Account home: what needs doing, a summary of each area, and the latest saved homes.
function overviewSection({ user, act, roles, order, tabInfo, setup, todo, favs, now, mine, live, views, waiting, inbox, unseen, vw, lister }) {
  const unread = user.unread || inbox.filter((e) => !e.seen).length;
  const attention = [
    ...setup,
    todo,
    unread && `${unread === 1 ? "One new message" : unread + " new messages"} from people interested in your listings. <a href="/inbox">Open inbox</a>.`,
    roles.includes("tenant") && !favs.length && `Save homes while you search to compare their full monthly cost. <a href="/houses-for-rent/">Find homes</a>.`,
  ].filter(Boolean);
  const okSaved = favs.filter((l) => l.status === "live" && (!l.expires || l.expires >= now));
  const rents = okSaved.filter((l) => l.deal === "rent").map((l) => l.price).filter(Boolean);
  const sub = {
    saved: favs.length ? (rents.length ? `From ${kes(Math.min(...rents))} a month` : `${okSaved.length} still available`) : "Nothing saved yet",
    alerts: tabInfo.alerts[1] ? "We email you when a new home matches" : "Get told when a new home matches",
    viewings: vw.waiting ? `${vw.waiting} waiting for your reply` : vw.next ? `Next: ${esc(vw.next.title)}` : "None booked",
    messages: unseen ? "You have new messages" : inbox.length ? "All read" : "No messages yet",
    requests: tabInfo.requests[1] ? "Agent and moving requests" : "Hire an agent or book movers",
    listings: mine.length ? `${live} live · ${waiting} waiting for review` : (act === "host" ? "Post your first BnB" : "Post your first home"),
  };
  const tiles = order.filter((k) => k !== "overview" && k !== "profile").map((k) => {
    const [t, n, dot] = tabInfo[k];
    return `<a class="ov-tile${dot ? " hot" : ""}" href="#${k}" data-go="${k}"><span class="ov-t">${t}</span><b>${n || 0}</b><span class="ov-s">${sub[k]}</span></a>`;
  }).join("");
  const recent = favs.slice(0, 4).map((l) => `<a class="ov-home" href="${listingUrl(l)}">${l.cover ? `<img src="/photo/${l.cover}" alt="" loading="lazy">` : `<span class="noimg"></span>`}<span><b>${esc(l.title)}</b><small>${kes(l.price)}${l.deal === "rent" ? " a month" : l.deal === "stay" ? " a night" : ""}</small></span></a>`).join("");
  const primary = act === "host" ? ["/post?deal=stay", "Post a BnB"] : ["landlord", "agent"].includes(act) ? ["/post", "Post a property"] : act === "mover" ? ["/movers/requests", "See moving requests"] : ["/houses-for-rent/", "Search homes"];
  return `<section id="overview" class="sec ov"><h2 class="sr-only">Overview</h2>
<div class="ov-grid"><div class="ov-main">
<div class="ov-card ov-todo"><h3>${attention.length ? "Needs your attention" : "You are all caught up"}</h3>${attention.length ? `<ul>${attention.map((t) => `<li>${t}</li>`).join("")}</ul>` : `<p class="muted">Nothing is waiting for you right now.</p>`}</div>
${lister && mine.length ? `<div class="ov-stats"><div><b>${live}</b><span>live</span></div><div><b>${views}</b><span>views</span></div><div><b>${inbox.length}</b><span>messages</span></div><div><b>${waiting}</b><span>in review</span></div></div>` : ""}
<div class="ov-tiles">${tiles}</div>
${recent ? `<div class="ov-card"><div class="ov-h"><h3>Recently saved</h3><a href="#saved" data-go="saved">See all ${favs.length}</a></div><div class="ov-homes">${recent}</div></div>` : ""}
</div>
<aside class="ov-side"><div class="ov-card ov-me"><span class="acc-av" aria-hidden="true">${esc(initials(user.name))}</span><b>${esc(user.name)}</b><span class="muted small">${esc(user.email || "")}</span><span class="muted small">+${esc(String(user.phone || ""))}</span>
<div class="ov-roles">${roles.map((r) => `<span${r === act ? ' class="on"' : ""}>${ROLE_INFO[r].label}</span>`).join("")}</div>
<a class="btn btn-ghost sm" href="#profile" data-go="profile">Edit profile</a></div>
<div class="ov-card ov-quick"><a class="btn btn-sun" href="${primary[0]}">${primary[1]}</a><a href="/mulika-mwizi">Check a number before you pay</a><a href="/budget-planner">Plan your budget</a></div></aside></div></section>`;
}

export async function account(c) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/account");
  const now = Date.now();
  const mine = await db.all("SELECT l.id,l.title,l.status,l.note,l.views,l.expires,l.price,l.deal,l.cover,l.want_agent,(SELECT COALESCE(u.company,u.name) FROM users u WHERE u.id=l.agent_id) AS agent_name,(SELECT COUNT(*) FROM enquiries e WHERE e.listing_id=l.id) AS enq FROM listings l WHERE user_id=? ORDER BY created DESC", user.id);
  const inbox = await db.all("SELECT e.*, l.title, l.id AS lid, u.name, u.phone, u.email FROM enquiries e JOIN listings l ON l.id=e.listing_id JOIN users u ON u.id=e.from_user WHERE e.to_user=? ORDER BY e.created DESC LIMIT 100", user.id);
  await db.run("UPDATE enquiries SET seen=1 WHERE to_user=?", user.id);
  const sent = await db.all("SELECT e.*, l.title, l.id AS lid FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE e.from_user=? ORDER BY e.created DESC LIMIT 50", user.id);
  const favs = await db.all("SELECT l.id,l.title,l.price,l.deal,l.status,l.cover,l.type,l.bedrooms,l.expires,l.extras,l.deposit,l.lister,l.viewing_fee,loc.name AS loc_name,loc.town,loc.slug AS loc_slug FROM favourites f JOIN listings l ON l.id=f.listing_id LEFT JOIN locations loc ON loc.id=l.location_id WHERE f.user_id=? ORDER BY l.created DESC", user.id);
  const alerts = await alertsSection(c), vw = await viewingsSection(c);
  const reqs = await db.all("SELECT r.*, loc.name AS loc, (SELECT COUNT(*) FROM agent_offers o WHERE o.request_id=r.id) AS offers FROM agent_requests r JOIN locations loc ON loc.id=r.location_id WHERE client_id=? ORDER BY created DESC", user.id);
  const moves = await db.all("SELECT m.*, a.name AS f, b.name AS t, (SELECT COUNT(*) FROM move_bids x WHERE x.request_id=m.id) AS bids FROM move_requests m JOIN locations a ON a.id=m.from_loc JOIN locations b ON b.id=m.to_loc WHERE client_id=? ORDER BY created DESC", user.id);
  const agent = await db.one("SELECT status FROM agents WHERE user_id=?", user.id);
  const mover = await db.one("SELECT status FROM movers WHERE user_id=?", user.id);
  const posted = c.url.searchParams.get("posted");
  const roles = rolesOf(user), act = activeRole(user);
  const lister = mine.length > 0 || roles.some((r) => ["landlord", "agent", "host"].includes(r));
  const live = mine.filter((l) => l.status === "live" && l.expires >= now).length, waiting = mine.filter((l) => l.status === "pending").length, views = mine.reduce((a, l) => a + (l.views || 0), 0);
  const soon = mine.filter((l) => l.status === "live" && l.expires >= now && l.expires - now < 7 * DAY).length;
  // Setup still to do, for every role the user holds (not only the one they are acting as).
  const hostOk = roles.includes("host") && await identityApproved(db, user.id);
  const rs = await roleState(db, user), wants = cleanRoles(((await db.one("SELECT wants FROM users WHERE id=?", user.id)) || {}).wants);
  const setup = [
    ...["landlord", "host", "agent", "mover"].filter((r) => wants.includes(r) || rs[r].state === "pending" || rs[r].state === "rejected").map((r) => {
      const s = rs[r].state, label = ROLE_INFO[r].label.toLowerCase().replace("bnb", "BnB"), href = ["landlord", "host"].includes(r) ? `/apply?role=${r}` : ROLE_INFO[r].start;
      return s === "none" ? `<a href="${href}">Apply to join as ${label}</a>. We check your details before you can ${r === "mover" ? "quote" : "post"}.`
        : s === "pending" ? `Your ${label} application is being reviewed. We will email you.`
        : s === "rejected" ? `Your ${label} application was not approved. <a href="${href}">See why and apply again</a>.` : "";
    }),
    roles.includes("agent") && !agent && `<a href="/agents/join">Send your agent details</a> so we can verify you.`,
    roles.includes("host") && !mine.some((l) => l.deal === "stay") && `<a href="/post?deal=stay">Post your first BnB</a>.`,
    roles.includes("host") && !hostOk && `<a href="/host/verify">Complete the host ID check</a>. BnBs go live only after it passes.`,
    roles.includes("landlord") && !mine.some((l) => l.deal !== "stay") && `<a href="/post">Post your first home</a>. It takes four short steps.`,
    roles.includes("mover") && !mover && `<a href="/movers/join">Send your company details</a> so we can verify you.`,
  ].filter(Boolean);
  const todo = act === "agent" && agent ? `Your agent jobs, identity check and membership are on the <a href="/agents/jobs">jobs page</a>.`
    : vw.waiting ? `${vw.waiting === 1 ? "One viewing request is" : vw.waiting + " viewing requests are"} waiting for your reply. <a href="#viewings">Confirm or decline</a>.`
    : soon ? `${soon === 1 ? "One listing expires" : soon + " listings expire"} within 7 days. Tap “Still available” to keep ${soon === 1 ? "it" : "them"} live.` : "";
  // In host view BnBs come first; in landlord view homes to rent or sell come first.
  if (act === "host") mine.sort((a, b) => (b.deal === "stay") - (a.deal === "stay"));
  else if (act === "landlord") mine.sort((a, b) => (a.deal === "stay") - (b.deal === "stay"));
  const TABS = { tenant: ["overview", "saved", "alerts", "viewings", "messages", "requests", "listings", "profile"], landlord: ["overview", "listings", "viewings", "messages", "saved", "alerts", "requests", "profile"],
    host: ["overview", "listings", "messages", "viewings", "saved", "alerts", "requests", "profile"], agent: ["overview", "listings", "requests", "viewings", "messages", "saved", "alerts", "profile"],
    mover: ["overview", "requests", "messages", "saved", "alerts", "viewings", "listings", "profile"] };
  const switcher = roles.length > 1 ? `<form method="post" action="/switch-role" class="acc-seg" aria-label="Viewing as">${roles.map((r) => `<button name="role" value="${r}"${r === act ? ' class="on" aria-pressed="true"' : ""}>${ROLE_INFO[r].label}</button>`).join("")}</form>` : "";
  const st = (l) => l.status === "live" && l.expires < now ? "Expired" : { live: "Live", pending: "Waiting for review", rejected: "Not approved", taken: "Let / sold" }[l.status] || l.status;
  // "My listings" only for approved landlords, hosts and agents, or anyone who still has listings to manage.
  const order = (TABS[act] || TABS.tenant).filter((k) => k !== "listings" || lister), unseen = inbox.some((e) => !e.seen);
  const nAlerts = (await db.one("SELECT COUNT(*) AS n FROM saved_searches WHERE user_id=?", user.id))?.n || 0;
  const tabInfo = { overview: ["Overview", 0], listings: [act === "host" ? "My BnBs" : "My listings", mine.length], messages: ["Messages", inbox.length + sent.length, unseen], saved: ["Saved", favs.length], alerts: ["Alerts", nAlerts],
    viewings: ["Viewings", vw.count || 0, vw.waiting > 0], requests: ["Requests", reqs.length + moves.length], profile: ["Profile", 0] };
  const body = `<div class="wrap acc"><div class="acc-top"><span class="acc-av" aria-hidden="true">${esc(initials(user.name))}</span>
<div class="acc-id"><h1>Hello, ${esc(user.name.split(" ")[0])}</h1><p>${roles.length > 1 ? "Switch what you see with the buttons on the right." : ROLE_INFO[act].label}</p></div>
${switcher ? `<div class="acc-tools">${switcher}</div>` : ""}</div>
${posted ? `<p class="note">Thank you! Your listing has been saved. ${mine.find((m) => m.id == posted)?.status === "live" ? "It is now live." : "Our team will review it shortly."}</p>` : ""}
<nav class="acc-tabs" aria-label="Account sections"><div class="acc-tabs-in">${order.map((k) => { const [t, n, dot] = tabInfo[k]; return `<a href="#${k}" data-tab="${k}">${t}${n ? `<span class="acc-n">${n}</span>` : ""}${dot ? '<i class="acc-dot" aria-label="needs attention"></i>' : ""}</a>`; }).join("")}</div></nav>
${overviewSection({ user, act, roles, order, tabInfo, setup, todo, favs, now, mine, live, views, waiting, inbox, unseen, vw, lister })}
<section id="listings" class="sec"><div class="sec-h"><h2>${act === "host" ? "My BnBs and listings" : "My listings"}</h2><a class="btn btn-sun" href="${act === "host" ? "/post?deal=stay" : "/post"}">${act === "host" ? "Post a BnB" : "Post a property"}</a></div>
${mine.length ? `<div class="rows">${mine.map((l) => `<div class="row">${l.cover ? `<img src="/photo/${l.cover}" alt="">` : `<div class="noimg sm"></div>`}
<div class="row-b"><a href="${listingUrl(l)}"><b>${esc(l.title)}</b></a><span class="muted small">${kes(l.price)} · ${st(l)} · ${l.views} views · ${l.enq} messages${l.status === "live" ? ` · expires ${new Date(l.expires).toLocaleDateString("en-KE")}` : ""}</span>${l.note && l.status !== "live" ? `<span class="small warn-t">${esc(l.note)}</span>` : ""}${l.want_agent ? `<span class="small">${l.agent_name ? `Viewings handled by ${esc(l.agent_name)}` : l.status === "live" ? "Finding a verified agent for viewings" : "A verified agent is assigned once the listing is live"}</span>` : ""}</div>
<form method="post" action="/listing-action" class="row-a"><input type="hidden" name="id" value="${l.id}">
<button name="act" value="renew" class="btn btn-ghost sm">Still available</button>${l.status === "live" ? `<button name="act" value="taken" class="btn btn-ghost sm">Mark let / sold</button>` : ""}
<a class="btn btn-ghost sm" href="/post?edit=${l.id}">Edit</a><button name="act" value="delete" class="btn btn-ghost sm" data-confirm="Delete this listing for good?">Delete</button></form></div>`).join("")}</div>`
    : empty(act === "host" ? "You have not posted a BnB yet. Guests see it once the host ID check passes." : "You have not posted anything yet. It takes four short steps, and our team reviews it before it goes live.")}</section>
<section id="messages" class="sec"><h2>Messages about your listings</h2>
<p><a class="btn" href="/inbox">Open inbox${user.unread ? ` (${user.unread} new)` : ""}</a> <span class="small muted">Reply to clients and agents in one place.</span></p>
${inbox.length ? `<div class="rows">${inbox.map((e) => `<div class="row msg${e.seen ? "" : " new"}"><div class="row-b"><b>${esc(e.name)}</b> about <a href="/listing/${e.lid}">${esc(e.title)}</a> <span class="muted small">${ago(e.created)}</span><p>${esc(e.message)}</p>
<span class="small"><a href="tel:+${e.phone}">+${e.phone}</a> · <a href="https://wa.me/${e.phone}" target="_blank" rel="noopener">WhatsApp</a> · <a href="mailto:${esc(e.email)}">${esc(e.email)}</a></span></div></div>`).join("")}</div>` : empty("No messages yet.")}
${sent.length ? `<h3>Messages you sent</h3><div class="rows">${sent.map((e) => `<div class="row"><div class="row-b"><a href="/listing/${e.lid}">${esc(e.title)}</a> <span class="muted small">${ago(e.created)}</span><p class="small">${esc(e.message)}</p></div></div>`).join("")}</div>` : ""}</section>
${savedSection(favs, now)}
${alerts}${vw.html}
<section id="requests" class="sec"><h2>Agent and moving requests</h2>
${reqs.map((r) => `<div class="row"><div class="row-b"><a href="/find-an-agent/${r.id}"><b>Home search in ${esc(r.loc)}</b></a><span class="muted small">${r.status} · ${r.offers} offers · ${ago(r.created)}</span></div></div>`).join("")}
${moves.map((m) => `<div class="row"><div class="row-b"><a href="/moving-request/${m.id}"><b>Move from ${esc(m.f)} to ${esc(m.t)}</b></a><span class="muted small">${m.status} · ${m.bids} quotes · ${esc(m.move_date)}</span></div></div>`).join("")}
${!reqs.length && !moves.length ? empty("No requests yet.", `<a class="btn btn-ghost" href="/find-an-agent">Hire an agent</a> <a class="btn btn-ghost" href="/moving-request">Request a move</a>`) : ""}
${user.role === "agent" || agent ? `<p><b>House-finder agent:</b> ${agent ? esc(agent.status) : "not applied"} · <a href="/agents/join">${agent ? "Update profile" : "Apply now"}</a>${agent ? ` · <a href="/agents/jobs">Jobs and verification</a>` : ""}</p>` : ""}
${user.role === "mover" || mover ? `<p><b>Mover:</b> ${mover ? esc(mover.status) : "not applied"} · <a href="/movers/join">${mover ? "Update profile" : "Apply now"}</a>${mover?.status === "approved" ? ` · <a href="/movers/requests">Open moving requests</a>` : ""}</p>` : ""}</section>
<section id="profile" class="sec"><h2>Profile</h2>${c.url.searchParams.get("saved") ? `<p class="note">${c.url.searchParams.get("saved") === "password" ? "Your new password is saved. You were signed out on other devices." : "Saved."}</p>` : ""}
<div class="acc-prof"><div class="acc-card"><h3>Your details</h3><form method="post" action="/profile" class="form">${field("Name", `<input name="name" value="${esc(user.name)}" autocomplete="name">`)}${field("Phone", `<input name="phone" type="tel" value="0${esc(String(user.phone).slice(3))}" autocomplete="tel">`)}
${field("New password", `<input name="password" type="password" minlength="8" autocomplete="new-password">`, "Leave empty to keep your current password.")}<button class="btn">Save details</button></form></div>
<div class="acc-card" id="roles"><h3>My roles</h3><p class="small muted">Anyone can look for a home. To list homes, host BnBs, work as an agent or quote as a mover, apply and our team checks your details first.</p>
${await rolesPanel(db, user)}</div></div>
<details class="danger"><summary>Delete my account</summary><form method="post" action="/profile" class="form narrow"><input type="hidden" name="act" value="delete">
${field('Type "DELETE" to confirm', `<input name="confirm" autocomplete="off">`, "This removes your account, listings and photos for good.")}<button class="btn btn-ghost">Delete account</button></form></details></section></div>`;
  const shown = lister ? body : body.replace(/<section id="listings"[\s\S]*?<\/section>\n?/, "");
  return html(page({ title: "My account", body: orderSections(shown, order), user, noindex: true }));
}
