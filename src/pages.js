import { identityCheckSQL, identityBadge, appPromo } from "./ui.js";
import { identityApproved, PUBLIC_STAY } from "./stays.js";
// Public pages: home, search and location pages, listing details, info pages, sitemap.
import { latestPosts, blogCards } from "./blog.js";
import { sitemapUrls } from "./blog.js";
import { isSaved, myViewing, nextDays, SLOTS } from "./tenant.js";
import { videoFor } from "./video.js";
import { threadIdFor } from "./inbox.js";
import { page, card, esc, kes, ago, plural, listingUrl, empty, opts, SITE, TYPES, TYPE_ONE, TYPE_PLURAL, HOME_TYPES, AMENITIES, AMENITY, LISTER, ICON } from "./ui.js";

const LIVE = `l.status='live' AND l.expires>? AND ${PUBLIC_STAY}`;
export const LIST_COLS = `l.id,l.title,l.price,l.deal,l.type,l.bedrooms,l.lister,l.cover,l.created,l.viewing_fee,l.lat,l.lng,l.exact_pin,loc.name AS loc_name,loc.town,${identityCheckSQL("COALESCE(l.agent_id,l.user_id)")} AS identity_verified`;

export async function home(c) {
  const { db, user } = c;
  const now = Date.now();
  const latest = await db.all(`SELECT ${LIST_COLS} FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE ${LIVE} ORDER BY l.featured DESC, l.created DESC LIMIT 8`, now);
  const locs = await db.all("SELECT slug,name,town FROM locations WHERE hidden=0 ORDER BY town='Nairobi' DESC, name");
  const counts = await db.one(`SELECT COUNT(*) AS live FROM listings l WHERE ${LIVE}`, now);
  const scams = (await db.one("SELECT COUNT(DISTINCT number) AS n FROM scam_reports WHERE status='verified'"))?.n || 0;
  const body = `
<div class="market-home">
<section class="home-hero" aria-labelledby="hero-title"><div class="wrap hero-in">
<div class="hero-main">
<h1 id="hero-title">Find your next home in Kenya, from people we have checked.</h1>
<p class="hero-lead">Houses, bedsitters, BnBs and land from owners and registered agents. Our team reviews every listing before it goes live, and rentals show water, garbage and service charge up front.</p>
<form class="hero-search" action="/search" method="get" role="search" aria-label="Find a property">
<div class="hero-deal" role="radiogroup" aria-label="I want to">${[["rent", "Rent"], ["sale", "Buy"], ["stay", "BnB stay"]].map(([v, t], i) => `<label><input type="radio" name="deal" value="${v}"${i ? "" : " checked"}><span>${t}</span></label>`).join("")}</div>
<div class="hero-fields"><label class="hero-where"><span>Where</span><input name="loc" list="loclist" placeholder="Estate or town, e.g. Kilimani" autocomplete="off"></label>
<label class="hero-budget"><span>Max budget (KES)</span><input name="max" inputmode="numeric" placeholder="Any"></label>
<button class="btn btn-sun hero-go" type="submit">Search homes</button></div>
<details class="hero-more"><summary>More filters</summary><div class="hero-more-f">
<label class="f"><span>Property type</span><select name="type">${opts(TYPES.map(([s, p]) => [s, p]), "houses")}</select></label>
<label class="f"><span>Bedrooms</span><select name="beds">${opts([["", "Any"], ["0", "Bedsitter / studio"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4 or more"]], "")}</select></label></div></details>
<datalist id="loclist">${locs.map((l) => `<option value="${esc(l.name)}${l.name === l.town ? "" : ", " + esc(l.town)}">`).join("")}</datalist>
</form>
<p class="hero-pop"><span>Popular:</span>${[["kilimani", "Kilimani"], ["ruaka", "Ruaka"], ["westlands", "Westlands"], ["kitengela", "Kitengela"], ["nyali", "Nyali"]].map(([s, n]) => `<a href="/houses-for-rent/${s}/">${n}</a>`).join("")}</p>
</div>
<aside class="hero-check" aria-labelledby="hero-check-title">
<h2 id="hero-check-title">About to pay a deposit or viewing fee?</h2>
<p>Check the number first. Renters report scammers on Mulika Mwizi, and we verify each report.</p>
<form action="/mulika-mwizi" method="get" class="hero-check-f"><label class="market-visually-hidden" for="hero-num">Phone, till or paybill number</label><input id="hero-num" name="check" inputmode="tel" placeholder="0712 345 678" required><button class="btn">Check number</button></form>
${scams ? `<p class="hero-check-n">${scams.toLocaleString("en-KE")} ${scams === 1 ? "number has" : "numbers have"} been reported and verified so far.</p>` : ""}
</aside>
</div>
<ul class="wrap hero-facts">
<li><b>${counts.live.toLocaleString("en-KE")}</b> ${counts.live === 1 ? "home" : "homes"} listed now</li>
<li><b>Every listing</b> reviewed before it goes live</li>
<li><b>BnB hosts</b> pass an ID check</li>
<li><b>Free</b> to list your home</li>
</ul>
<nav class="wrap hero-also" aria-label="More ways to search"><a href="/land-for-sale/">Land for sale</a><a href="/commercial-for-rent/">Offices and shops</a><a href="/find-an-agent">Hire an agent</a><a href="/movers/">Book movers</a></nav>
</section>
<section class="wrap hp-sec"><div class="hp-h hp-row"><div><h2>Latest properties</h2></div><a class="hp-more" href="/houses-for-rent/">See all →</a></div>
${latest.length ? `<div class="grid" id="feed" data-more="${counts.live > latest.length ? 1 : 0}">${latest.map(card).join("")}</div><p class="feed-end" id="feed-end" hidden>You have seen every home. New ones are added daily.</p>` : `<div class="hp-emptyc"><div><b>Your next home could be the next listing.</b><p>Be among the first landlords and agents to list in your area. It's free.</p></div><a class="btn btn-sun" href="/post">Post a property free</a></div>`}
</section>
<section class="wrap hp-sec recent-section" id="recent-homes" hidden aria-labelledby="recent-title"><div class="recent-head"><h2 id="recent-title">Pick up where you left off.</h2><button type="button" id="recent-clear">Clear history</button></div><p class="muted">Recently viewed properties on this device.</p><div class="recent-grid" id="recent-grid"></div></section>

<section class="wrap market-section">
<div class="market-section-title"><h2>Explore neighbourhoods</h2><a href="/locations/">See all</a></div>
<div class="market-areas"><a href="/houses-for-rent/kilimani/"><img src="/img/marketplace/kilimani.jpg" width="360" height="240" alt="" loading="lazy" decoding="async"><span>Kilimani</span></a><a href="/houses-for-rent/westlands/"><img src="/img/marketplace/westlands.jpg" width="360" height="240" alt="" loading="lazy" decoding="async"><span>Westlands</span></a><a href="/houses-for-rent/ruaka/"><img src="/img/marketplace/ruaka.jpg" width="360" height="240" alt="" loading="lazy" decoding="async"><span>Ruaka</span></a><a href="/houses-for-rent/nyali/"><img src="/img/marketplace/nyali.jpg" width="360" height="240" alt="" loading="lazy" decoding="async"><span>Nyali</span></a></div>
</section>
<section class="wrap market-section">
<h2>Plan your move</h2>
<div class="market-tools"><a href="/budget-planner">Budget planner <span aria-hidden="true">→</span></a><a href="#moving-calculator" data-open-tool="moving-calculator">Moving cost calculator <span aria-hidden="true">→</span></a><a href="/mulika-mwizi">Mulika Mwizi scam forum <span aria-hidden="true">→</span></a></div>
<details class="tool-disclosure" id="moving-calculator"><summary>Moving cost calculator <span>Estimate your upfront expenses</span></summary><div class="moving-calc"><div><span class="hp-eyebrow">PLAN BEFORE YOU MOVE</span><h2>New keja. No budget surprises.</h2><p>Estimate your upfront moving costs in Kenyan shillings. Enter the amounts agreed with your landlord and mover.</p><form id="move-cost-form" class="move-cost-form">${[["rent","First month's rent"],["deposit","Security deposit"],["transport","Moving transport"],["viewing","Viewing fees"],["utilities","Utility connections"],["other","Other expenses"]].map(([k,t])=>`<label class="f"><span>${t} (KES)</span><input name="${k}" type="number" min="0" max="1000000000" step="1" inputmode="numeric" placeholder="0"></label>`).join("")}<button type="reset" class="btn btn-ghost">Reset amounts</button></form></div><div class="move-cost-summary"><span>ESTIMATED UPFRONT TOTAL</span><output id="move-cost-total" for="move-cost-form" aria-live="polite">KSh 0</output><p>Planning estimate only, not a mover's quote. Confirm all charges before paying.</p><a class="btn" href="/moving-request">Request moving quotes →</a><a href="/mulika-mwizi">Check a number before paying →</a></div></div></details>
<details class="smart-finder tool-disclosure" id="smart-finder"><summary>Advanced property finder <span>Choose bedrooms, location and budget</span></summary><div class="finder-intro"><span class="hp-eyebrow">YOUR HOME, YOUR TERMS</span><h2 id="finder-title">Find my kind of keja.</h2><p>Tell us what matters. We’ll show you available listings that fit your choices.</p></div><form action="/search" method="get" class="finder-form"><label class="f"><span>I'm looking to</span><select name="deal"><option value="rent">Rent a home</option><option value="sale">Buy property</option></select></label><label class="f"><span>Preferred estate or town</span><input name="loc" list="loclist" placeholder="Anywhere in Kenya"></label><label class="f"><span>Property type</span><select name="type">${opts(TYPES.map(([s,p])=>[s,p]),"houses")}</select></label><label class="f"><span>Bedrooms</span><select name="beds">${opts([["","Any"],["0","Bedsitter / studio"],["1","1"],["2","2"],["3","3"],["4","4 or more"]],"")}</select></label><label class="f"><span>Maximum budget (KES)</span><input name="max" type="number" min="0" step="1" inputmode="numeric" placeholder="No limit"></label><button class="btn btn-sun" type="submit">Show matching properties →</button></form></details>
</section>
${latestPosts(3).length ? `<section class="wrap hp-sec"><div class="hp-h hp-row"><div><h2>Property guides</h2></div><a class="hp-more" href="/blog/">All guides →</a></div>${blogCards(latestPosts(3))}</section>` : ""}
<section class="wrap hp-sec">${appPromo("home")}</section>
<section class="wrap market-section"><div class="market-post"><h2>Have a property to list?</h2><a href="/post" class="btn btn-sun">Post a property</a></div></section>
</div>`;
  const ld = [{ "@context": "https://schema.org", "@type": "Organization", name: SITE.brand, alternateName: SITE.name, url: c.origin, logo: `${c.origin}/img/icon-512.png`, email: SITE.email, slogan: SITE.tagline, areaServed: "KE",
      parentOrganization: { "@type": "Organization", name: SITE.company } },
    { "@context": "https://schema.org", "@type": "WebSite", name: SITE.brand, alternateName: SITE.name, url: c.origin + "/", inLanguage: "en-KE",
      potentialAction: { "@type": "SearchAction", target: `${c.origin}/search?loc={search_term_string}`, "query-input": "required name=search_term_string" } }];
  return page({ body, user, canonical: "/", origin: c.origin, title: "", desc: "Verified houses, apartments, bedsitters and land for rent and sale in Nairobi, Mombasa, Kisumu, Nakuru and across Kenya. Every listing checked. No fake listings.",
    head: `<link rel="preload" as="image" href="/img/nairobi-hero.webp?v=3" fetchpriority="high"><link rel="stylesheet" href="/css/property-start.css?v=8"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` });
}

// The budget planner (homepage and /budget-planner). `full` adds the other-costs inputs.
export function plannerHtml(full) {
  return `<div class="kb" id="kb">
<div class="kb-l">
<span class="kb-k">Budget planner</span>
<h2>Live well. Rent wisely.</h2>
<p class="kb-sub">Plan your monthly rent and upfront costs before you start house hunting.</p>
<label class="kb-lab" for="kb-inc">Monthly take-home pay</label>
<div class="kb-inc"><b id="kb-incv">KES 60,000</b></div>
<input type="range" id="kb-inc" min="10000" max="500000" step="5000" value="60000" aria-describedby="kb-out">
<div class="kb-row"><span>Share of income for rent</span><div class="kb-seg" role="radiogroup" aria-label="Share of pay for rent">
<button type="button" data-p="25">25%</button><button type="button" data-p="30" class="on">30%</button><button type="button" data-p="35">35%</button></div></div>
<div class="kb-row"><span>Security deposit</span><div class="kb-seg" role="radiogroup" aria-label="Deposit months">
<button type="button" data-d="1" class="on">1 month</button><button type="button" data-d="2">2 months</button><button type="button" data-d="3">3 months</button></div></div>
${full ? `<div class="kb-xs"><span class="kb-lab">Your other monthly costs (optional)</span><div class="kb-xg">
<label>Transport<input class="kb-x" inputmode="numeric" placeholder="KES"></label><label>Food<input class="kb-x" inputmode="numeric" placeholder="KES"></label>
<label>Power and water<input class="kb-x" inputmode="numeric" placeholder="KES"></label><label>Everything else<input class="kb-x" inputmode="numeric" placeholder="KES"></label></div>
<p class="kb-left" id="kb-left" hidden></p></div>` : ""}
</div>
<div class="kb-r kb-summary">
<p class="kb-summary-k">YOUR RENT PLAN</p>
<div class="kb-out" id="kb-out" aria-live="polite">
<div><small>Suggested monthly rent</small><b id="kb-rent">KES 18,000</b><i>per month</i></div>
<div><small>Estimated move-in cash</small><b id="kb-cash">KES 36,000</b><i id="kb-cashi">1st month + 1 month deposit</i></div></div>
<div class="kb-breakdown"><span>Rent <b id="kb-share">30%</b></span><span>Remaining income <b id="kb-rest-share">70%</b></span></div>
<div class="kb-meter" aria-hidden="true"><span id="kb-meter-fill" style="width:30%"></span></div>
<p class="kb-balance">Income after rent <strong id="kb-balance">KES 42,000</strong></p>
<a class="btn btn-sun kb-go" id="kb-go" href="/search?deal=rent&amp;max=18000">Find homes up to <span id="kb-gov">KES 18,000</span> →</a>
<p class="kb-note">An estimate, not a guarantee of affordability. Allow for bills, transport, savings and any viewing fees.</p>
</div>
</div>${full ? "" : `<p class="kb-note"><a href="/budget-planner">Open the full budget planner</a> to add transport, food and bills.</p>`}`;
}

// Parse /{type}-for-{deal}/{loc}/{n}-bedroom/ or /search?...
export function parseSearch(url, segs) {
  const q = url.searchParams;
  const s = { deal: "rent", type: "houses", loc: "", beds: "", min: q.get("min") || "", max: q.get("max") || "", furnished: q.get("furnished") || "",
    lister: q.get("lister") || "", amen: q.getAll("amen"), sort: q.get("sort") || "new", page: Math.max(1, parseInt(q.get("page")) || 1), text: (q.get("q") || "").trim().slice(0, 60) };
  if (segs) {
    const m = segs[0].match(/^([a-z-]+)-for-(rent|sale|stay)$/);
    s.type = m[1]; s.deal = m[2];
    if (s.deal === "stay" && Object.hasOwn(TYPE_ONE, q.get("type"))) s.type = q.get("type");
    s.loc = segs[1] || "";
    const b = segs[2]?.match(/^(\d)-bedroom$/);
    if (b) s.beds = b[1];
    if (q.get("beds")) s.beds = q.get("beds");
  } else {
    s.deal = ["sale", "stay"].includes(q.get("deal")) ? q.get("deal") : "rent";
    s.type = Object.hasOwn(TYPE_ONE, q.get("type")) ? q.get("type") : "houses";
    s.beds = q.get("beds") || "";
  }
  s.beds = ["","0","1","2","3","4"].includes(s.beds) ? s.beds : "";
  s.min = s.min.replace(/\D/g, "").slice(0, 12); s.max = s.max.replace(/\D/g, "").slice(0, 12);
  s.guests = s.deal === "stay" ? String(Math.min(16, parseInt(q.get("guests")) || 0) || "") : "";
  return s;
}

// Short stays live at /short-stays/ (with an optional area), other searches at /<type>-for-<rent|sale>/.
export const searchBase = (s) => (s.deal === "stay" ? "/short-stays/" : `/${s.type}-for-${s.deal}/`);

export function searchPath(s, extra = {}) {
  const t = { ...s, ...extra };
  let p = searchBase(t);
  if (t.loc) p += `${t.loc}/`;
  const stay = t.deal === "stay";
  if (!stay && t.loc && t.beds && t.beds !== "0") p += `${t.beds}-bedroom/`;
  const q = new URLSearchParams();
  if (stay && t.type !== "houses") q.set("type", t.type);
  if (t.beds && (stay || !t.loc || t.beds === "0")) q.set("beds", t.beds);
  if (stay && t.guests) q.set("guests", t.guests);
  for (const k of ["min", "max", "furnished", "lister"]) if (t[k]) q.set(k, t[k]);
  for (const a of t.amen || []) q.append("amen", a);
  if (t.text) q.set("q", t.text);
  if (t.sort && t.sort !== "new") q.set("sort", t.sort);
  if (t.page > 1) q.set("page", t.page);
  const qs = q.toString();
  return p + (qs ? "?" + qs : "");
}

export function searchWhere(s, loc) {
  const where = [LIVE, "l.deal=?"], p = [Date.now(), s.deal];
  if (s.type === "houses") where.push(`l.type IN (${HOME_TYPES.map(() => "?").join(",")})`), p.push(...HOME_TYPES);
  else where.push("l.type=?"), p.push(s.type);
  if (loc) {
    if (loc.level === "town") where.push("loc.town_slug=?"), p.push(loc.town_slug);
    else where.push("l.location_id=?"), p.push(loc.id);
  }
  if (s.beds !== "" && s.beds != null) { if (s.beds === "4") where.push("l.bedrooms>=4"); else where.push("l.bedrooms=?"), p.push(+s.beds); }
  for (const word of (s.text || "").split(/\s+/).slice(0, 4)) {
    const term = word.replace(/[%_]/g, "");
    if (!term) continue;
    where.push("(l.title LIKE ? OR loc.name LIKE ? OR loc.town LIKE ? OR loc.county LIKE ?)");
    const pattern = `%${term}%`;
    p.push(pattern, pattern, pattern, pattern);
  }
  if (s.min) where.push("l.price>=?"), p.push(+s.min);
  if (s.max) where.push("l.price<=?"), p.push(+s.max);
  if (s.furnished) where.push("l.furnished=1");
  if (LISTER[s.lister]) where.push("l.lister=?"), p.push(s.lister);
  if (s.guests) where.push("CAST(json_extract(l.extras,'$.guests') AS INTEGER)>=?"), p.push(+s.guests);
  for (const a of s.amen || []) if (AMENITY[a]) where.push("l.amenities LIKE ?"), p.push(`%"${a}"%`);
  return { W: where.join(" AND "), p };
}

export async function results(c, s) {
  const { db, user } = c;
  let loc = null;
  if (s.loc) {
    loc = await db.one("SELECT * FROM locations WHERE slug=?", s.loc);
    if (!loc) return null;
  }
  const { W, p } = searchWhere(s, loc);
  const order = { new: "l.featured DESC, l.created DESC", cheap: "l.price ASC", dear: "l.price DESC", views: "l.views DESC" }[s.sort] || "l.created DESC";
  const total = (await db.one(`SELECT COUNT(*) AS n FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE ${W}`, ...p)).n;
  const per = 24;
  const rows = await db.all(`SELECT ${LIST_COLS} FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE ${W} ORDER BY ${order} LIMIT ${per} OFFSET ${(s.page - 1) * per}`, ...p);

  const what = s.beds && s.beds !== "0" ? `${s.beds === "4" ? "4+" : s.beds}-bedroom ${TYPE_PLURAL[s.type].toLowerCase()}` : s.beds === "0" ? "Bedsitters and studios" : TYPE_PLURAL[s.type];
  const where_ = loc ? (loc.level === "town" ? loc.name : `${loc.name}, ${loc.town}`) : "Kenya";
  const stay = s.deal === "stay";
  const h1 = stay ? `BnBs in ${where_}${s.type !== "houses" ? `: ${TYPE_PLURAL[s.type].toLowerCase()}` : ""}` : `${what} for ${s.deal === "rent" ? "rent" : "sale"} in ${where_}`;
  const desc = stay ? `${total ? plural(total, "furnished place") : "Furnished places"} to stay by the night in ${where_}, listed by ID-checked hosts on ${SITE.brand}.`
    : `${total ? plural(total, "verified listing") : "Verified listings"} of ${what.toLowerCase()} for ${s.deal} in ${where_}. Posted by owners and registered agents on ${SITE.brand}.`;
  const estates = loc?.level === "town" ? await db.all("SELECT slug,name FROM locations WHERE town_slug=? AND level='estate' AND hidden=0 ORDER BY name", loc.town_slug) : [];
  const locs = await db.all("SELECT slug,name,town,level FROM locations WHERE hidden=0 ORDER BY town, level DESC, name");
  const filters = `<form class="filters" method="get" action="/search" id="filters">
<input type="hidden" name="sort" value="${esc(s.sort)}">
<label class="f"><span>Search properties</span><input name="q" type="search" value="${esc(s.text)}" maxlength="60"></label>
<div class="seg seg-3"><label><input type="radio" name="deal" value="rent"${s.deal === "rent" ? " checked" : ""}><span>Rent</span></label><label><input type="radio" name="deal" value="sale"${s.deal === "sale" ? " checked" : ""}><span>Buy</span></label><label><input type="radio" name="deal" value="stay"${stay ? " checked" : ""}><span>BnBs</span></label></div>
${stay ? `<label class="f"><span>Guests</span><select name="guests">${opts([["", "Any"], ...[1, 2, 3, 4, 5, 6, 8, 10].map((n) => [String(n), n + "+"])], s.guests)}</select></label>` : ""}
<label class="f"><span>Location</span><select name="loc"><option value="">All of Kenya</option>${groupLocs(locs, s.loc)}</select></label>
<label class="f"><span>Property type</span><select name="type">${opts(TYPES.map(([a, b]) => [a, b]), s.type)}</select></label>
<label class="f"><span>Bedrooms</span><select name="beds">${opts([["", "Any"], ["0", "Bedsitter / studio"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4 or more"]], s.beds)}</select></label>
<div class="f2"><label class="f"><span>Min KES${stay ? " a night" : ""}</span><input name="min" inputmode="numeric" value="${esc(s.min)}"></label><label class="f"><span>Max KES${stay ? " a night" : ""}</span><input name="max" inputmode="numeric" value="${esc(s.max)}"></label></div>
<label class="f"><span>Listed by</span><select name="lister">${opts([["", "Anyone"], ["owner", "Owner (no agent)"], ["caretaker", "Caretaker"], ["tenant", "Outgoing tenant"], ["agent", "Registered agent"]], s.lister)}</select></label>
<label class="chk"><input type="checkbox" name="furnished" value="1"${s.furnished ? " checked" : ""}> Furnished only</label>
<details${s.amen.length ? " open" : ""}><summary>Amenities</summary><div class="amen">${AMENITIES.map(([k, t]) => `<label class="chk"><input type="checkbox" name="amen" value="${k}"${s.amen.includes(k) ? " checked" : ""}> ${t}</label>`).join("")}</div></details>
<button class="btn btn-sun">Show homes</button></form>`;
  const word = s.deal === "rent" ? "rent" : "buy";
  const intro = stay ? `<div class="guide"><h2>BnBs in ${esc(where_)}</h2><p>Furnished apartments and homes to book by the night, straight from the host. Every host completes an ID check and our team reviews every place before it goes live. Agree the dates, price and house rules with the host before you pay, never pay before you are sure the place is real, and <a href="/mulika-mwizi">check the host's number on Mulika Mwizi</a>.</p></div>`
    : !loc || loc.level === "town" ? `<div class="guide"><h2>${esc(what)} for ${s.deal} in ${esc(where_)}</h2>
<p>Looking to ${word} in ${esc(where_)}? ${SITE.brand} lists ${esc(what.toLowerCase())} posted by owners, outgoing tenants and EARB-registered agents, and our team checks every listing before it goes live.${estates.length ? ` Popular areas include ${estates.slice(0, 8).map((e) => `<a href="${searchBase(s)}${e.slug}/">${esc(e.name)}</a>`).join(", ")}.` : ""}</p>
<p>Filter by price, bedrooms, furnishing and amenities such as reliable water, backup power, parking and security. Agents show their viewing fee up front, and you can <a href="/mulika-mwizi">check any phone or M-Pesa number</a> before you pay. Too busy to search? <a href="/find-an-agent">Hire a verified agent</a> to find a home for you, and read our <a href="/blog/">house hunting guides</a>.</p></div>` : "";
  const saved = await isSaved(c, s);
  const pager = total > per ? `<nav class="pager">${s.page > 1 ? `<a href="${searchPath(s, { page: s.page - 1 })}">Previous</a>` : ""}<span>Page ${s.page} of ${Math.ceil(total / per)}</span>${s.page * per < total ? `<a href="${searchPath(s, { page: s.page + 1 })}">Next</a>` : ""}</nav>` : "";
  const sorts = [["new", "Newest"], ["cheap", "Cheapest"], ["dear", "Most expensive"], ["views", "Most viewed"]];
  const body = `<div class="wrap crumbs"><a href="/">Home</a> › <a href="${searchBase(s)}">${stay ? "BnBs" : `${esc(TYPE_PLURAL[s.type])} for ${s.deal}`}</a>${loc ? (loc.level === "estate" ? ` › <a href="${searchBase(s)}${loc.town_slug}/">${esc(loc.town)}</a> › ${esc(loc.name)}` : ` › ${esc(loc.name)}`) : ""}</div>
<div class="wrap results"><aside><button class="btn btn-ghost show-f" onclick="document.getElementById('filters').classList.toggle('open')">Filters</button>${filters}</aside>
<section id="results"><div class="r-head"><div><h1>${esc(h1)}</h1><p class="muted">${plural(total, stay ? "place" : "home")} found</p></div>
<div class="sort">${sorts.map(([k, t]) => `<a href="${searchPath(s, { sort: k, page: 1 })}"${s.sort === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</div></div>
${estates.length ? `<div class="chips chips-l">${estates.map((e) => `<a href="${searchBase(s)}${e.slug}/">${esc(e.name)}</a>`).join("")}</div>` : ""}
<div class="r-tools"><form method="post" action="/save-search"><input type="hidden" name="path" value="${esc(searchPath(s, { sort: "new", page: 1 }))}"><input type="hidden" name="label" value="${esc(h1 + (s.max ? ", up to " + kes(s.max) : ""))}">
<button class="btn btn-ghost sm r-save"${saved ? ' aria-pressed="true"' : ""}>${ICON.bell}${saved ? "Alert on: we email you new matches" : "Save this search and get alerts"}</button></form>
${rows.length ? `<button type="button" class="btn btn-ghost sm" id="map-btn" aria-expanded="false">${ICON.pin}Map</button>` : ""}</div>
${rows.length ? `<div id="rmap" class="map rmap" hidden></div><script type="application/json" id="pts">${JSON.stringify(rows.map((l) => { const pt = publicPoint(l); return { u: listingUrl(l), t: l.title, p: kes(l.price), lat: pt.lat, lng: pt.lng, x: pt.exact ? 1 : 0 }; })).replace(/</g, "\\u003c")}</script>` : ""}
${rows.length ? `<div class="grid">${rows.map(card).join("")}</div>${pager}` : empty(stay ? `No BnBs in ${esc(where_)} yet. Hosts: list your place free.` : `No ${what.toLowerCase()} for ${s.deal} in ${esc(where_)} yet.`, `<a class="btn" href="/find-an-agent${loc ? "?loc=" + loc.slug : ""}">Ask a verified agent to find one</a> <a class="btn btn-ghost" href="/post">List a property here</a>`)}
${loc?.guide ? `<div class="guide"><h2>Living in ${esc(loc.name)}</h2>${esc(loc.guide).replace(/\n/g, "<br>")}</div>` : intro}
</section></div>`;
  const filtered = s.min || s.max || s.furnished || s.lister || s.guests || (stay && s.type !== "houses") || s.amen.length || s.sort !== "new" || s.page > 1;
  const core = ["houses", "land", "commercial", "apartments", "bedsitters"].includes(s.type) && !s.beds && (!loc || loc.level === "town");
  const cpath = searchPath({ ...s, min: "", max: "", furnished: "", lister: "", guests: "", amen: [], sort: "new", page: 1 });
  const crumbs = [["Home", "/"], [stay ? "BnBs" : `${TYPE_PLURAL[s.type]} for ${s.deal}`, searchBase(s)]];
  if (loc) { if (loc.level === "estate") crumbs.push([loc.town, `${searchBase(s)}${loc.town_slug}/`]); crumbs.push([loc.name, `${searchBase(s)}${loc.slug}/`]); }
  const ld = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: c.origin + u })) };
  return page({ title: h1, desc, body, user, canonical: cpath, noindex: filtered || (!total && !core), origin: c.origin,
    head: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` });
}

function groupLocs(locs, sel) {
  let out = "", town = null;
  for (const l of locs) {
    if (l.town !== town) { if (town) out += "</optgroup>"; town = l.town; out += `<optgroup label="${esc(town)}">`; }
    out += `<option value="${l.slug}"${l.slug === sel ? " selected" : ""}>${l.level === "town" ? "All of " + esc(l.name) : esc(l.name)}</option>`;
  }
  return out + "</optgroup>";
}

// Turn the home search box (free text) into a location page.
export async function searchRedirect(c, url) {
  const q = url.searchParams;
  const raw = (q.get("loc") || "").split(",")[0].trim().toLowerCase();
  let slug = q.get("loc") && /^[a-z0-9-]+$/.test(q.get("loc")) ? q.get("loc") : "";
  if (raw && !slug) {
    const m = await c.db.one("SELECT slug FROM locations WHERE lower(name)=? ORDER BY level='town' DESC LIMIT 1", raw)
      || await c.db.one("SELECT slug FROM locations WHERE lower(name) LIKE ? ORDER BY level='town' DESC LIMIT 1", `%${raw}%`);
    slug = m?.slug || "";
  }
  const s = parseSearch(url, null);
  s.loc = slug;
  return searchPath(s);
}

// Agent listings never send the exact point to the browser: the circle centre is moved
// 120-220 m in a direction fixed per listing, and the circle (400 m) still covers the building.
export function publicPoint(l) {
  if (l.exact_pin) return { lat: l.lat, lng: l.lng, exact: true };
  const ang = ((l.id * 137.508) % 360) * Math.PI / 180, d = 120 + (l.id * 53) % 100;
  return {
    lat: +(l.lat + (d * Math.cos(ang)) / 111320).toFixed(5),
    lng: +(l.lng + (d * Math.sin(ang)) / (111320 * Math.cos(l.lat * Math.PI / 180))).toFixed(5),
    exact: false,
  };
}

export async function listing(c, id) {
  const { db, user } = c;
  const l = await db.one(`SELECT l.*, loc.name AS loc_name, loc.town, loc.town_slug, loc.slug AS loc_slug, u.name AS u_name, COALESCE((SELECT phone FROM users ag WHERE ag.id=l.agent_id), u.phone) AS u_phone, (SELECT COALESCE(company,name) FROM users ag WHERE ag.id=l.agent_id) AS ag_name, u.company AS u_company, ${identityCheckSQL("l.user_id")} AS owner_identity_verified, ${identityCheckSQL("l.agent_id")} AS agent_identity_verified, u.created AS u_created
    FROM listings l JOIN locations loc ON loc.id=l.location_id JOIN users u ON u.id=l.user_id WHERE l.id=?`, id);
  const mine = user && (user.id === l?.user_id || user.admin);
  if (!l || (!mine && (!["live", "taken"].includes(l.status) || (l.deal === "stay" && !await identityApproved(db, l.user_id))))) return null;
  if (!mine) c.ctx.waitUntil(db.run("UPDATE listings SET views=views+1 WHERE id=?", id));
  const photos = await db.all("SELECT id FROM photos WHERE listing_id=? ORDER BY ord", id);
  const video = await videoFor(db, id);
  const thread = user ? await threadIdFor(db, id, user.id) : 0;
  const pt = publicPoint(l);
  const amen = JSON.parse(l.amenities || "[]");
  const fav = user ? await db.one("SELECT 1 AS y FROM favourites WHERE user_id=? AND listing_id=?", user.id, id) : null;
  const mm = l.u_phone ? await db.one("SELECT (SELECT COUNT(*) FROM scam_reports WHERE number=? AND status='verified') AS bad, (SELECT COUNT(*) FROM scam_reports WHERE number=? AND status='pending') AS pending", l.u_phone, l.u_phone) : null;
  const mmLine = !mm ? "" : mm.bad
    ? `<p class="l-check bad">${ICON.shield}<span>Warning: this lister's number has ${plural(mm.bad, "confirmed scam story", "confirmed scam stories")} on Mulika Mwizi. Do not send money. <a href="/mulika-mwizi?check=${l.u_phone}">See details</a></span></p>`
    : mm.pending ? `<p class="l-check bad">${ICON.shield}<span>This lister's number has a story waiting for review on Mulika Mwizi. Be very careful. <a href="/mulika-mwizi?check=${l.u_phone}">See details</a></span></p>`
    : `<p class="l-check">${ICON.shield}<span>Lister's number checked on Mulika Mwizi: no scam stories. That does not prove it is safe, so view first and pay later.</span></p>`;
  const ex = (() => { try { return JSON.parse(l.extras || "{}") || {}; } catch { return {}; } })();
  const stay = l.deal === "stay";
  const facts = [
    ["Type", stay ? `${TYPE_ONE[l.type]} (BnB)` : TYPE_ONE[l.type]],
    ...(stay ? [["Guests", `Up to ${ex.guests || 1}`], ["Minimum stay", plural(ex.min_nights || 1, "night")], ...(ex.checkin ? [["Check-in", `From ${ex.checkin}`]] : []), ...(ex.checkout ? [["Check-out", `By ${ex.checkout}`]] : [])] : []),
    ...(["land", "commercial"].includes(l.type) ? [] : [["Bedrooms", l.bedrooms || "Bedsitter / studio"], ["Bathrooms", l.bathrooms || "–"], ["Furnished", l.furnished ? "Yes" : "No"]]),
    ["Location", `${l.loc_name}, ${l.town}`],
    ["Listed", ago(l.created)],
    ["Listed by", stay ? "Host" + (l.lister === "agent" ? " (agent)" : "") : LISTER[l.lister]],
    ...(l.deal === "rent" && l.deposit ? [["Deposit", plural(l.deposit, "month") + " rent"]] : []),
    ...(stay ? [] : [["Viewing", l.lister === "agent" && l.viewing_fee ? `${kes(l.viewing_fee)} viewing fee, paid to the agent` : "Free viewing"]]),
  ];
  const exRows = [["Water (estimate)", ex.water], ["Garbage", ex.garbage], ["Service charge", ex.service]].filter(([, v]) => v > 0);
  const exSum = exRows.reduce((a, [, v]) => a + v, 0);
  const cost = stay ? (ex.rules ? `<div class="box"><h2>House rules</h2><p>${esc(ex.rules).replace(/\n/g, "<br>")}</p></div>` : "") : l.deal !== "rent" ? "" : `<div class="box cost" data-total="${l.price + exSum}"><h2>True monthly cost</h2>
<div><span>Rent</span><span>${kes(l.price)}</span></div>${exRows.map(([k, v]) => `<div><span>${k}</span><span>${kes(v)}</span></div>`).join("")}
<div class="cost-t"><span>Total each month</span><span>${kes(l.price + exSum)}</span></div>
${l.deposit ? `<div class="cost-m"><span>Cash to move in (first month + ${plural(l.deposit, "month")} deposit)</span><span>${kes(l.price * (1 + l.deposit))}</span></div>` : ""}
<p class="small muted">${exRows.length ? "Extras are the lister's own figures. Power tokens are not included." : `The lister has not given water, garbage or service charges. <a href="/blog/hidden-charges-nairobi-rentals/">Ask about these before you pay</a>.`}</p>
<p class="small cost-fit" id="cost-fit" hidden></p></div>`;
  const mine2 = user && (user.id === l.user_id || user.id === l.agent_id);
  const view = l.status !== "live" || mine2 ? "" : await (async () => {
    const v = await myViewing(c, l.id), fee = l.lister === "agent" && l.viewing_fee ? `Viewing fee ${kes(l.viewing_fee)}, paid to the agent at the viewing.` : "Viewing is free.";
    if (v) return `<div class="box" id="viewing"><b>Your viewing</b><p>${esc(v.when)}</p><p class="small"><b>${v.state}</b>. ${fee}</p>
<form method="post" action="/viewing-action"><input type="hidden" name="id" value="${v.id}"><button class="btn btn-ghost sm" name="act" value="cancel">Cancel viewing</button></form></div>`;
    return `<div class="box" id="viewing"><b>Book a viewing</b>
${user ? `<form method="post" action="/viewing" class="enq"><input type="hidden" name="listing" value="${l.id}">
<label class="f"><span>Day</span><select name="day">${opts(nextDays(), "")}</select></label>
<label class="f"><span>Time</span><select name="slot">${opts(SLOTS, "morning")}</select></label>
<p class="small muted">${fee} Never pay a deposit before you have seen the house.</p>
<button class="btn btn-sun wide">Request this viewing</button></form>` : `<p class="small muted">${fee}</p><a class="btn btn-sun wide" href="/login?next=${encodeURIComponent(listingUrl(l))}">Sign in to book a viewing</a>`}</div>`;
  })();
  const flash = c.url.searchParams.get("booked") ? `<div class="note">Viewing requested. The lister will confirm, and this home is now in your Saved list.</div>` : c.url.searchParams.get("sent") ? `<div class="note">Message sent.</div>` : "";
  const expired = l.status === "live" && l.expires < Date.now();
  const status = l.status === "taken" ? `<div class="note note-warn">This home has been let or sold.</div>`
    : expired ? `<div class="note note-warn">This listing has not been confirmed in the last 30 days and may no longer be available.</div>`
    : l.status !== "live" ? `<div class="note">Only you can see this listing. Status: <b>${esc(l.status)}</b>${l.note ? ` — ${esc(l.note)}` : ""}</div>` : "";
  const msg = encodeURIComponent(`Hi, I saw your listing "${l.title}" on House Hunting Kenya (${c.origin}${listingUrl(l)}). Is it still available?`);
  const contact = !user
    ? `<a class="btn btn-sun wide" href="/login?next=${encodeURIComponent(listingUrl(l))}">Sign in to contact</a><p class="muted small">A free account keeps scammers out and lets you save homes.</p>`
    : user.id === l.user_id ? `<a class="btn wide" href="/post?edit=${l.id}">Edit listing</a>`
    : `${thread ? `<a class="btn btn-ghost wide" href="/inbox/${thread}">Open your chat about this home</a>` : ""}<form method="post" action="/enquire" class="enq"><input type="hidden" name="listing" value="${l.id}">
<label class="f"><span>Message ${esc((l.ag_name || l.u_name).split(" ")[0])}</span><textarea name="message" rows="4" required>Hi, is this home still available? I would like to book a viewing.</textarea></label>
<button class="btn btn-sun wide">Send message</button></form>
${l.u_phone ? `<div class="reveal"><a class="btn btn-ghost wide" href="tel:+${l.u_phone}">Call +${l.u_phone}</a><a class="btn btn-wa wide" href="https://wa.me/${l.u_phone}?text=${msg}" target="_blank" rel="noopener">WhatsApp</a></div>` : ""}`;
  const body = `<div class="wrap crumbs"><a href="/">Home</a> › <a href="/${l.type === "land" || l.type === "commercial" ? l.type : "houses"}-for-${l.deal}/${l.town_slug}/">${esc(l.town)}</a> › <a href="/${l.type === "land" || l.type === "commercial" ? l.type : "houses"}-for-${l.deal}/${l.loc_slug}/">${esc(l.loc_name)}</a></div>
<div class="wrap">${status}${flash}
${l.status === "live" && l.expires > Date.now() ? `<div hidden id="recent-property" data-url="${esc(listingUrl(l))}" data-title="${esc(l.title)}" data-price="${esc(kes(l.price) + (l.deal === "rent" ? "/month" : l.deal === "stay" ? "/night" : ""))}" data-location="${esc(l.loc_name + ", " + l.town)}" data-photo="${photos[0] ? esc("/photo/" + photos[0].id) : ""}"></div>` : ""}
<div class="gallery" id="gallery">${photos.length ? photos.map((p, i) => `<img src="/photo/${p.id}" alt="${esc(l.title)} photo ${i + 1}"${i ? ' loading="lazy" decoding="async"' : ' fetchpriority="high" decoding="async"'}>`).join("") : `<div class="noimg big">No photos yet</div>`}</div>
${video ? `<div class="vtour"><h2>Video tour</h2><video src="/video/${video.id}" controls preload="metadata" playsinline></video></div>` : ""}
<div class="detail"><div>
<div class="d-head"><div><span class="tag tag-${l.lister}">${LISTER[l.lister]}</span><h1>${esc(l.title)}</h1><p class="muted">${esc(l.loc_name)}, ${esc(l.town)}</p></div>
<div class="price big">${kes(l.price)}${l.deal === "rent" ? "<small>/month</small>" : l.deal === "stay" ? "<small>/night</small>" : ""}</div></div>
<dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
${cost}
<h2>About this ${l.type === "land" ? "land" : "property"}</h2><div class="desc">${esc(l.description).replace(/\n/g, "<br>")}</div>
${amen.length ? `<h2>Amenities</h2><ul class="amen-list">${amen.map((a) => `<li>${esc(AMENITY[a] || a)}</li>`).join("")}</ul>` : ""}
<h2>Location</h2><div class="map" id="map" data-lat="${pt.lat}" data-lng="${pt.lng}" data-exact="${pt.exact ? 1 : 0}"></div>
<p class="muted small">${pt.exact ? "The pin shows the exact building." : "The circle shows the general area. The agent shares the exact building when you book a viewing."}</p>
</div><aside class="side">${view}<div class="box" id="contact">${contact}
<form method="post" action="/favourite"><input type="hidden" name="listing" value="${l.id}"><button class="btn btn-ghost wide" data-save="${l.id}"${fav ? ' aria-pressed="true"' : ""}>${ICON.heart}<span>${fav ? "Saved" : "Save home"}</span></button></form></div>
<div class="box warn"><b>Stay safe.</b> Pay a viewing fee only to the verified agent, and only the amount shown on the listing. Never pay a deposit or booking fee before you have seen the house and signed an agreement. <a href="/mulika-mwizi">Check a number on Mulika Mwizi</a> before you pay.</div>
<div class="box">${l.ag_name ? `<p class="small"><b>Viewings by <a href="/agents/${l.agent_id}">${esc(l.ag_name)}</a></b> ${l.agent_identity_verified ? identityBadge : ""} handles viewings for this home. Messages and calls go to them.</p>` : ""}<p class="small"><b>${esc(l.u_company || l.u_name)}</b> ${l.owner_identity_verified ? identityBadge : ""}<br>${l.deal === "stay" ? "BnB host" : LISTER[l.lister]} · on House Hunting Kenya since ${new Date(l.u_created).getFullYear()}</p>${mmLine}
<details><summary class="small">Report this listing</summary><form method="post" action="/report" class="small"><input type="hidden" name="kind" value="listing"><input type="hidden" name="target" value="${l.id}">
<select name="reason">${opts([["fee", "Asked me to pay before viewing"], ["fake", "Fake or not available"], ["wrong", "Wrong price or details"], ["agent", "Agent posing as owner"], ["other", "Something else"]])}</select>
<button class="btn btn-ghost">Send report</button></form></details></div></aside></div></div>
<div class="wrap"><div class="box l-links mt"><b>Before you decide</b>
<a href="/blog/house-viewing-checklist-kenya/">What to check when viewing a house</a>
${l.deal === "rent" ? `<a href="/blog/hidden-charges-nairobi-rentals/">Extra charges to ask about: water, garbage, service charge</a><a href="/blog/get-rent-deposit-back-kenya/">How to protect your deposit from day one</a>` : `<a href="/blog/land-search-kenya-ardhisasa-steps/">How to do a land search before you buy</a>`}
<a href="/moving-request">Moving soon? Get quotes from verified movers</a></div></div>
<div class="sticky-cta"><div class="price">${kes(l.price)}${l.deal === "rent" ? "<small>/month</small>" : l.deal === "stay" ? "<small>/night</small>" : ""}</div><a class="btn btn-sun" href="#contact">${user && user.id === l.user_id ? "Manage" : "Contact"}</a></div>`;
  const ldKind = stay ? "Accommodation" : ["apartments", "bedsitters", "single-rooms", "studios"].includes(l.type) ? "Apartment" : HOME_TYPES.includes(l.type) ? "House" : "Place", ldHome = !["land", "commercial"].includes(l.type), ldUrl = c.origin + listingUrl(l), ldIso = (t) => (t ? new Date(t).toISOString() : undefined);
  const ld = [{ "@context": "https://schema.org", "@type": "RealEstateListing", name: l.title, description: String(l.description || "").slice(0, 300), url: ldUrl, datePosted: ldIso(l.created), image: photos.slice(0, 6).map((p) => `${c.origin}/photo/${p.id}`),
    mainEntity: { "@type": ldKind, name: l.title, ...(ldHome ? { numberOfBedrooms: +l.bedrooms || 0, numberOfRooms: (+l.bedrooms || 0) + 1, ...(+l.bathrooms ? { numberOfBathroomsTotal: +l.bathrooms } : {}), ...(stay ? {} : { furnished: !!l.furnished }) } : {}),
      address: { "@type": "PostalAddress", addressLocality: l.loc_name, addressRegion: l.town, addressCountry: "KE" }, ...(l.lat && l.lng ? { geo: { "@type": "GeoCoordinates", latitude: pt.lat, longitude: pt.lng } } : {}),
      ...(amen.length ? { amenityFeature: amen.map((a) => ({ "@type": "LocationFeatureSpecification", name: AMENITY[a] || a, value: true })) } : {}) },
    offers: { "@type": "Offer", url: ldUrl, price: l.price, priceCurrency: "KES", businessFunction: l.deal === "sale" ? "http://purl.org/goodrelations/v1#Sell" : "http://purl.org/goodrelations/v1#LeaseOut",
      availability: l.status === "taken" ? "https://schema.org/SoldOut" : "https://schema.org/InStock", ...(l.expires ? { validThrough: ldIso(l.expires) } : {}),
      ...(l.deal === "sale" ? {} : { priceSpecification: { "@type": "UnitPriceSpecification", price: l.price, priceCurrency: "KES", unitCode: stay ? "DAY" : "MON" } }) } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Home", "/"], [l.town, `/${ldHome ? "houses" : l.type}-for-${l.deal}/${l.town_slug}/`], [l.loc_name, `/${ldHome ? "houses" : l.type}-for-${l.deal}/${l.loc_slug}/`], [l.title, listingUrl(l)]].map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: c.origin + u })) }];
  return page({
    title: `${l.title}, ${l.loc_name}`, desc: `${kes(l.price)}${l.deal === "rent" ? " a month" : l.deal === "stay" ? " a night" : ""}. ${String(l.description).slice(0, 130)}`, body, user,
    canonical: listingUrl(l), noindex: l.status !== "live", origin: c.origin, ogImage: photos[0] ? `/photo/${photos[0].id}` : "",
    head: `<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" defer></script><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
  });
}

export async function locationsIndex(c) {
  const locs = await c.db.all("SELECT slug,name,town,town_slug,level FROM locations WHERE hidden=0 ORDER BY town, level DESC, name");
  const counts = await c.db.all("SELECT loc.slug,loc.town_slug,l.deal,COUNT(*) AS n FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE loc.hidden=0 AND "+LIVE+" GROUP BY loc.slug,loc.town_slug,l.deal",Date.now());
  const byTown = new Map(), townCounts = new Map(), estateCounts = new Map();
  for(const l of locs){if(!byTown.has(l.town))byTown.set(l.town,[]);byTown.get(l.town).push(l);}
  for(const x of counts){const k=x.town_slug+":"+x.deal;townCounts.set(k,(townCounts.get(k)||0)+Number(x.n));estateCounts.set(x.slug+":"+x.deal,Number(x.n));}
  const body = `<div class="wrap sec explorer"><span class="hp-eyebrow">EXPLORE KENYA</span><h1>Where do you want to call home?</h1><p class="lead">Explore towns and estates, and see how many active listings are available today.</p>
<div class="explorer-tools"><label class="f"><span>Find a town or estate</span><input id="explorer-search" type="search" placeholder="e.g. Kilimani, Ruiru, Nyali"></label><label class="f"><span>Show locations</span><select id="explorer-mode"><option value="all">All locations</option><option value="rent">With rentals</option><option value="sale">With properties for sale</option></select></label></div><p id="explorer-status" role="status"></p>
<div class="explorer-grid">${Array.from(byTown,([t,ls])=>{const slug=ls[0].town_slug,r=townCounts.get(slug+":rent")||0,s=townCounts.get(slug+":sale")||0;return `<section class="explorer-town" data-town="${esc(t)}" data-rent="${r}" data-sale="${s}"><h2>${esc(t)}</h2><div class="explorer-counts"><a href="/houses-for-rent/${esc(slug)}/">Rent · ${r}</a><a href="/houses-for-sale/${esc(slug)}/">Buy · ${s}</a></div><div class="explorer-estates">${ls.filter(l=>l.level==="estate").map(l=>{const er=estateCounts.get(l.slug+":rent")||0,es=estateCounts.get(l.slug+":sale")||0;return `<div class="explorer-estate" data-name="${esc(l.name)}" data-rent="${er}" data-sale="${es}"><strong>${esc(l.name)}</strong><a href="/houses-for-rent/${esc(l.slug)}/">Rent (${er})</a><a href="/houses-for-sale/${esc(l.slug)}/">Buy (${es})</a></div>`;}).join("")}</div><a class="small" href="/land-for-sale/${esc(slug)}/">Explore land for sale →</a></section>`;}).join("")}</div><p class="muted small">Counts include active, unexpired listings across property types. Availability can change.</p></div>`;
  return page({title:"Neighbourhood explorer",desc:"Explore Kenyan towns and estates and discover active rental and sale listings.",body,user:c.user,canonical:"/locations/",origin:c.origin});
}

const INFO = {
  safety: ["Avoid house hunting scams", "How to spot fake listings and fee scams when looking for a house in Kenya.", `
<p class="lead">Most house hunting scams follow the same pattern: pay first, see nothing. These rules keep you safe on House Hunting Kenya and anywhere else.</p>
<ol class="rules"><li><b>Pay viewing fees only to verified agents.</b> Agents set their own viewing fee and show it on the listing. Pay only that amount, only to the agent named on the listing. Owners and outgoing tenants should not charge you to view.</li>
<li><b>View before you pay anything.</b> No deposit, booking fee or "goodwill" until you have seen the house in person.</li>
<li><b>Check the agent.</b> Real estate agents must be registered with the Estate Agents Registration Board (EARB). Ask for their registration number and confirm it on the EARB register.</li>
<li><b>Pay to the right name.</b> Rent and deposits should go to the landlord or the management company, against a signed agreement and a receipt. Be careful if the M-Pesa name does not match.</li>
<li><b>Meet the caretaker and neighbours.</b> Ask a tenant in the building who the landlord is.</li>
<li><b>Too cheap is a warning.</b> A two-bedroom in Kilimani for half the usual rent is almost always a scam.</li>
<li><b>Get it in writing.</b> Agree in writing how and when your deposit will be refunded, and photograph the house when you move in.</li></ol>
<p>Lost money or nearly did? <a href="/mulika-mwizi/report">Report the scammer on Mulika Mwizi</a> so others are warned, and <a href="/mulika-mwizi">check any number</a> before you pay.</p>`],
  about: ["About House Hunting Kenya", "House Hunting Kenya (Plug wa Keja) connects tenants and buyers with checked owners, outgoing tenants and registered agents.", `
<p class="lead">${SITE.tagline}.</p>
<p>Kenyans find homes on Facebook groups, WhatsApp, Telegram and TikTok, but those places are full of fake listings, unknown agents taking viewing fees, and houses that are suddenly "taken". House Hunting Kenya keeps what works about them, people sharing real homes, and adds the checks that keep you safe.</p>
<ul><li>Every listing is reviewed before it goes live.</li><li>Agents must be registered with EARB before they can be hired.</li><li>Agents show their viewing fee up front, so you know the cost before you go.</li><li>Listings expire unless the lister confirms they are still available.</li></ul>
<p>House Hunting Kenya is free for everyone while we grow. It is run by ${SITE.company}, Nairobi.</p>`],
  terms: ["Terms of use", "Terms of use for Plug wa Keja (House Hunting Kenya): listing rules, viewing fees, your account, privacy and how we handle scams and complaints.", `
<p>By using House Hunting Kenya you agree to these terms. The service is run by ${SITE.company} ("we").</p>
<h2>Listings</h2><p>You may only list a property you own, manage, are leaving as a tenant with the landlord's knowledge, or are authorised to market as a registered estate agent. Listings must be accurate, show the real property and the real price. We may edit, pause or remove any listing.</p>
<h2>Fees</h2><p>Using House Hunting Kenya is currently free. Agents may charge a viewing fee that they set themselves. They must show it on the listing and must not charge more than the amount shown. Owners and outgoing tenants must not charge a viewing fee.</p>
<h2>Agents and movers</h2><p>Agents offering to find homes for clients must hold a valid EARB registration and practising certificate. Movers must be registered businesses. We check documents but do not guarantee anyone's work; agreements are between you and them.</p>
<h2>Your account</h2><p>Keep your password private. We may suspend accounts that post fake listings, ask for fees, harass users or break the law.</p>
<h2>Liability</h2><p>House Hunting Kenya is a listings platform. We are not a party to rental or sale agreements. Always view a property and confirm ownership before paying.</p>`],
  privacy: ["Privacy notice", "How House Hunting Kenya collects and uses personal data under Kenya's Data Protection Act, 2019.", `
<p>${SITE.company} is the data controller for House Hunting Kenya and handles personal data under Kenya's Data Protection Act, 2019.</p>
<h2>What we collect</h2><p>Your name, email, phone number and password (stored scrambled), the listings, photos and messages you post, and for agents and movers the registration details you send for checking. We also keep basic logs to keep the service secure.</p>
<p><b>Sign in with Google.</b> If you choose it, Google shares your name and email address with us. We do not get your Google password.</p>
<p><b>Applying to list.</b> Before you can list homes or host BnBs, you send us your full name as on your ID, your ID type and number, your KRA PIN (required for landlords), where the place is and how you are connected to it, plus a photo of your ID, a selfie holding it and proof that you own or manage the place (such as a title deed, rates receipt, utility bill or owner's letter). Only our review team can open these documents, and each time they do it is recorded. We delete the documents 90 days after we decide on your application, and straight away if you delete your account. We keep the decision and the details you typed so we can show who is allowed to list.</p>
<p><b>Identity checks.</b> Some agents and hosts also confirm their identity with Didit, our identity partner. For that check you give your ID document and a selfie to Didit, not to us. We only receive the result (passed or not) and keep a reference to the check.</p>
<p><b>App notifications.</b> If you allow notifications in the Android app, we keep a notification code for your phone (from Google Firebase Cloud Messaging) so we can tell you about messages, viewing requests and your listings. Turn notifications off in the app or in your phone's settings at any time.</p>
<p><b>On your phone.</b> The app keeps your recently viewed properties, last search and place names on your phone to make it faster. The app uses the camera only when you choose to take photos of a property you are posting, or a selfie for your application to list.</p>
<h2>Why</h2><p>To run your account, show your listings, pass your messages to the person you contact, send the notifications you asked for, check landlords, agents, movers and BnB hosts before they can list, and stop fraud.</p>
<h2>Service providers</h2><p>We use Cloudflare to host the website and store data, Google for sign-in and app notifications, Didit for identity checks and Resend to send emails. They handle data for us only to provide those services.</p>
<h2>Who sees it</h2><p>Your name is shown on your listings. Your phone number is shown only to signed-in users who open your listing. We do not sell your data.</p>
<h2>Your rights</h2><p>You can ask to see, correct or delete your data at any time from your account or by emailing <a href="mailto:${SITE.email}">${SITE.email}</a>. Deleting your account removes your listings and photos, and any ID documents you sent when applying to list.</p>`],
  "delete-account": ["Delete your account", "How to delete your House Hunting Kenya (Plug wa Keja) account and data.", `
<p class="lead">You can delete your House Hunting Kenya account and data at any time, on the website or in the House Hunting Kenya app.</p>
<h2>Delete it yourself</h2><ol class="rules"><li>Sign in at <a href="/login?next=/account%23profile">plugwakeja.com/login</a> (or in the app).</li><li>Open <b>My account</b>, then <b>Profile</b>.</li><li>Open <b>Delete my account</b>, type <b>DELETE</b> and confirm.</li></ol>
<h2>Or ask us</h2><p>Email <a href="mailto:${SITE.email}">${SITE.email}</a> from the email address on your account and ask us to delete it. We do this within 7 days.</p>
<h2>What is deleted</h2><p>Your account (name, email, phone number, password), your listings and their photos, your saved homes, your app notification codes, your notifications, your agent or mover profile, and your applications to list with the ID photos, selfies and proof documents you sent are deleted straight away.</p>
<h2>What is kept</h2><p>Messages you already sent stay with the people you sent them to. Stories you shared on Mulika Mwizi stay published as “Anonymous” without your name or contact details; ask us if you want them removed too. Records of admin actions are kept for up to 12 months for security.</p>
<h2>Delete only some data</h2><p>You can delete any single listing from <b>My account</b>, or email us to remove a specific story, comment or message.</p>`],
  contact: ["Contact us", "Contact Plug wa Keja (House Hunting Kenya) by email or WhatsApp for help with listings, your account, agents, movers or reporting a scam.", `
<p class="lead">Questions about a listing, your account, agents, movers or Mulika Mwizi? We are happy to help.</p>
<div class="contact-cards"><div class="box"><h3>Email</h3><p><a href="mailto:${SITE.email}">${SITE.email}</a></p><p class="small muted">We reply within one working day.</p></div>
<div class="box"><h3>WhatsApp</h3>__WA_CONTACT__<p class="small muted">Monday to Saturday, 8 am – 6 pm.</p></div></div>
<p class="small">To report a scam, use <a href="/mulika-mwizi/report">Mulika Mwizi</a>. To report a listing, open it and tap "Report this listing". We never ask for your password or for payment by phone.</p>
<h2>Send us a message</h2>
<form method="post" action="/contact" class="form"><label class="f"><span>Your name</span><input name="name" required></label>
<label class="f"><span>Email or phone</span><input name="reply" required></label><label class="f"><span>Message</span><textarea name="message" rows="5" required></textarea></label>
<button class="btn btn-sun">Send</button></form>`],
};

function safetyChecklist() {
  const checks = ["I checked the agent’s registration and confirmed who is authorised to let the property.","I confirmed the advertised viewing fee, if any, and who should receive it.","I checked the payment number on Mulika Mwizi.","I visited the actual property before agreeing to a deposit or booking fee.","I confirmed the landlord or management company and the payment recipient.","I reviewed the written agreement, including deposit refund terms.","I arranged to obtain receipts and document the property’s condition at handover."];
  return `<section class="safety-checklist" aria-labelledby="safety-check-title"><span class="hp-eyebrow">BEFORE YOU PAY</span><h2 id="safety-check-title">Check first. Move with confidence.</h2><p>Use this checklist for one property at a time. Reset it when you start considering another home.</p><div class="safety-progress"><progress id="safety-progress" max="${checks.length}" value="0" aria-label="Safety checks completed"></progress><span id="safety-count" role="status">0 of ${checks.length} checked</span></div><div id="safety-items">${checks.map((t,i)=>`<label class="safety-item"><input type="checkbox" value="${i}"><span>${esc(t)}</span></label>`).join("")}</div><p class="muted small">Completing these checks does not guarantee a property or payment is safe. A number with no reports may still be fraudulent.</p><div class="safety-actions"><a class="btn btn-sun" href="/mulika-mwizi">Check a number</a><a class="btn btn-ghost" href="/mulika-mwizi/report">Report a scam</a><button type="button" class="btn btn-ghost" id="safety-reset">Reset checklist</button></div></section>`;
}

export function info(c, key) {
  const [title, desc, html] = INFO[key];
  return page({ title, desc, body: `<div class="wrap prose"><h1>${title}</h1>${key === "safety" ? safetyChecklist() : ""}${html}</div>`, user: c.user, canonical: "/" + key, origin: c.origin });
}

export async function sitemap(c) {
  const now = Date.now();
  const urls = ["/", "/locations/", "/agents/", "/movers/", "/find-an-agent", "/safety", "/about"];
  for (const [t] of [["houses"], ["land"], ["commercial"]]) for (const d of ["rent", "sale"]) urls.push(`/${t}-for-${d}/`);
  const have = await c.db.all(`SELECT DISTINCT loc.slug, loc.town_slug, l.deal, l.type FROM listings l JOIN locations loc ON loc.id=l.location_id WHERE ${LIVE}`, now);
  const set = new Set();
  for (const h of have) {
    const t = HOME_TYPES.includes(h.type) ? "houses" : h.type;
    set.add(`/${t}-for-${h.deal}/${h.slug}/`); set.add(`/${t}-for-${h.deal}/${h.town_slug}/`);
    if (t === "houses") set.add(`/${h.type}-for-${h.deal}/${h.slug}/`);
  }
  urls.push(...set);
  const towns = await c.db.all("SELECT slug FROM locations WHERE level='town' AND hidden=0");
  for (const t of towns) for (const d of ["rent", "sale"]) urls.push(`/houses-for-${d}/${t.slug}/`);
  for (const t of ["apartments", "bedsitters"]) urls.push(`/${t}-for-rent/`);
  urls.push("/short-stays/");
  urls.push("/mulika-mwizi", "/movers/", "/moving-request", "/terms", "/privacy", "/contact");
  const ls = await c.db.all(`SELECT id,title,updated FROM listings l WHERE ${LIVE} ORDER BY id DESC LIMIT 20000`, now);
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...new Set(urls)].map((u) => `<url><loc>${c.origin}${u}</loc></url>`).join("")}${sitemapUrls(c.origin).join("")}${ls.map((l) => `<url><loc>${c.origin}${listingUrl(l)}</loc><lastmod>${new Date(l.updated).toISOString().slice(0, 10)}</lastmod></url>`).join("")}</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml" } });
}
